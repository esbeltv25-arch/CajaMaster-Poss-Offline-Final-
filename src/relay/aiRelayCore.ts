/**
 * «CajaMaster IA» relay: the owner's server answers the AI questions of the
 * clients that bought the AI add-on. The client never sees the owner's AI key.
 *
 * Runs on Vercel (api/ai/chat.ts) and on the Node server (server.ts).
 * Configuration (environment variables of the server, never in the app):
 *   AI_UPSTREAM_API_KEY   key of the AI service the owner pays / uses (required)
 *   AI_UPSTREAM_BASE_URL  OpenAI-compatible base URL (default Z.ai)
 *   AI_UPSTREAM_MODELS    comma separated models, tried in order (default glm-4.7-flash,glm-4.5-flash)
 *   AI_UPSTREAM_THINKING  "on" to let GLM models think (slower); default off
 *   AI_UPSTREAM_BUDGET_MS / AI_UPSTREAM_TRY_TIMEOUT_MS / AI_UPSTREAM_PAUSE_MS
 *                         retry timing (optional; defaults 50000 / 20000 / 2000)
 *   UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL / KV_REST_API_TOKEN)
 *                         monthly counters that survive restarts (optional; memory otherwise)
 *   AI_BLOCKED_DEVICES    comma separated device IDs to cut off (optional)
 *
 * The Cloudflare Worker (api-worker/) passes its own counters (a free D1 database) instead.
 */
import { verifyAiCodeWithKey, normalizeDeviceId, formatLicenseExpiry } from "../utils/licenseFormat.js";
import { LICENSE_PUBLIC_KEY_HEX } from "../utils/licensePublicKey.js";

type Env = Record<string, string | undefined>;

export interface RelayRequest {
  action?: "chat" | "status" | "test";
  deviceId?: string;
  code?: string;
  system?: string;
  prompt?: string;
  json?: boolean;
}

export interface RelayResult {
  status: number;
  body: any;
}

const MAX_PROMPT = 40000;
const PER_MINUTE = 8;

// ---- counters -------------------------------------------------------------
/** Where the per-minute and monthly counters live. */
export interface RelayCounters {
  get(key: string): Promise<number>;
  incr(key: string, ttlSeconds: number): Promise<number>;
  decr(key: string): Promise<void>;
}

const memory = new Map<string, { n: number; exp: number }>();

function redisConfig(env: Env): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL || env.KV_REST_API_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN || env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ""), token } : null;
}

async function redis(env: Env, cmd: (string | number)[]): Promise<any> {
  const cfg = redisConfig(env)!;
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify(cmd),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new Error("contador no disponible");
  return data.result;
}

/** Default counters: Upstash/Vercel KV if configured, memory otherwise. */
export function envCounters(env: Env): RelayCounters {
  return {
    async get(key) {
      if (redisConfig(env)) return Number((await redis(env, ["GET", key])) || 0);
      const m = memory.get(key);
      return m && m.exp > Date.now() ? m.n : 0;
    },
    async incr(key, ttlSeconds) {
      if (redisConfig(env)) {
        const n = Number(await redis(env, ["INCR", key]));
        if (n === 1) await redis(env, ["EXPIRE", key, ttlSeconds]);
        return n;
      }
      const m = memory.get(key);
      const now = Date.now();
      const cur = m && m.exp > now ? m : { n: 0, exp: now + ttlSeconds * 1000 };
      cur.n++;
      memory.set(key, cur);
      return cur.n;
    },
    async decr(key) {
      if (redisConfig(env)) await redis(env, ["DECR", key]);
      else {
        const m = memory.get(key);
        if (m && m.n > 0) m.n--;
      }
    },
  };
}

function monthKey(deviceId: string, now = new Date()) {
  return `cmia:${deviceId}:${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ---- upstream -------------------------------------------------------------
/** Total time the relay keeps trying (the app waits ~65 s). */
const TOTAL_BUDGET_MS = 50000;
/** One try of one model gets at most this long; a slow model must not eat the whole budget. */
const PER_TRY_TIMEOUT_MS = 20000;
/** Pause after a round in which every model was busy: 2 s, 4 s, 6 s… */
const ROUND_PAUSE_MS = 2000;

/** Z.ai errors that will not fix themselves by waiting (no balance, bad key, unknown model…). */
function isPermanent(status: number, code: string): boolean {
  if (code === "1113") return true; // insufficient balance (comes as 429)
  if (status === 429 || status >= 500) return false;
  return status >= 400;
}

async function askUpstream(env: Env, system: string, prompt: string, json: boolean, maxTokens = 1200): Promise<{ text: string; model: string; ms: number }> {
  const started = Date.now();
  const key = env.AI_UPSTREAM_API_KEY;
  if (!key) throw Object.assign(new Error("El servicio CajaMaster IA aún no está configurado en el servidor."), { status: 503 });
  const base = (env.AI_UPSTREAM_BASE_URL || "https://api.z.ai/api/paas/v4").replace(/\/+$/, "");
  const models = (env.AI_UPSTREAM_MODELS || "glm-4.7-flash,glm-4.5-flash").split(",").map((m) => m.trim()).filter(Boolean);
  const budget = Number(env.AI_UPSTREAM_BUDGET_MS) || TOTAL_BUDGET_MS;
  const perTry = Number(env.AI_UPSTREAM_TRY_TIMEOUT_MS) || PER_TRY_TIMEOUT_MS;
  const pause = env.AI_UPSTREAM_PAUSE_MS !== undefined ? Number(env.AI_UPSTREAM_PAUSE_MS) : ROUND_PAUSE_MS;
  const isZai = /z\.ai|bigmodel/.test(base);
  const messages: any[] = [];
  const sys = (system || "") + (json ? "\nResponde SOLO con un objeto JSON válido, sin texto adicional." : "");
  if (sys.trim()) messages.push({ role: "system", content: sys.trim() });
  messages.push({ role: "user", content: prompt });
  const lastErrOf = new Map<string, string>(); // last error of each model, for the «Detalle técnico»
  let alive = [...models];
  let tries = 0;
  // The free models are often «overloaded» (429 1305) for a few seconds: instead of giving up,
  // go round the models again and again (with a short pause after each busy round) until the
  // time budget runs out. A model with a permanent error (no balance, unknown model) is dropped.
  const slow = new Set<string>(); // models that did not answer in time: tried after the others
  for (let round = 1; alive.length; round++) {
    const order = [...alive.filter((m) => !slow.has(m)), ...alive.filter((m) => slow.has(m))];
    for (const model of order) {
      const left = budget - (Date.now() - started);
      if (left < 3000) break;
      tries++;
      const body: any = { model, messages, temperature: 0.6, stream: false, max_tokens: maxTokens };
      if (isZai && env.AI_UPSTREAM_THINKING !== "on") body.thinking = { type: "disabled" };
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), Math.min(perTry, left));
      try {
        const res = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
        const data: any = await res.json().catch(() => ({}));
        if (!res.ok || data.error) {
          const code = String(data?.error?.code ?? "");
          lastErrOf.set(model, `${model}: ${res.status} ${code} ${String(data?.error?.message || "").slice(0, 160)}`.replace(/\s+/g, " ").trim());
          if (isPermanent(res.status, code)) alive = alive.filter((m) => m !== model);
        } else {
          const text = String(data?.choices?.[0]?.message?.content || "").trim();
          if (text) {
            const ms = Date.now() - started;
            const before = [...lastErrOf.values()].join(" · ");
            console.log(`[CajaMaster IA] ${model} respondió en ${ms} ms (intento ${tries})${before ? ` (antes falló: ${before})` : ""}`);
            return { text, model, ms };
          }
          lastErrOf.set(model, `${model}: respuesta vacía (${String(data?.choices?.[0]?.finish_reason || "?")})`);
        }
      } catch (e: any) {
        lastErrOf.set(model, `${model}: ${e?.name === "AbortError" ? "sin respuesta a tiempo" : "sin conexión"}`);
        if (e?.name === "AbortError") slow.add(model);
      } finally {
        clearTimeout(timer);
      }
    }
    const wait = Math.min(pause * round, 6000);
    if (!alive.length || budget - (Date.now() - started) < wait + 3000) break;
    await new Promise((r) => setTimeout(r, wait));
  }
  const detail = [...lastErrOf.values()].join(" · ") || "sin respuesta";
  console.error(`[CajaMaster IA] upstream failed tras ${tries} intentos en ${Date.now() - started} ms:`, detail);
  throw Object.assign(new Error("El servicio de IA no respondió. Inténtalo de nuevo en un momento."), { status: 502, detail });
}

// ---- handler --------------------------------------------------------------
export async function handleAiRelay(
  req: RelayRequest,
  env: Env,
  publicKeyHex = LICENSE_PUBLIC_KEY_HEX,
  counters: RelayCounters = envCounters(env)
): Promise<RelayResult> {
  const decr = (key: string) => counters.decr(key).catch(() => undefined);
  const deviceId = normalizeDeviceId(String(req.deviceId || ""));
  const code = String(req.code || "");
  if (!deviceId || !code) return { status: 400, body: { error: "Falta el ID del dispositivo o el código de CajaMaster IA." } };

  const check = verifyAiCodeWithKey(publicKeyHex, deviceId, code);
  if (!check.valid) {
    const msg =
      check.reason === "expired"
        ? `Tu suscripción a CajaMaster IA caducó el ${formatLicenseExpiry(check.expiresAt)}. Renuévala con tu proveedor.`
        : check.reason === "signature"
          ? "El código de CajaMaster IA no corresponde a este dispositivo."
          : "El código de CajaMaster IA no es válido. Cópialo completo.";
    return { status: 403, body: { error: msg, reason: check.reason } };
  }
  const blocked = (env.AI_BLOCKED_DEVICES || "").split(",").map((d) => normalizeDeviceId(d)).filter(Boolean);
  if (blocked.includes(deviceId)) return { status: 403, body: { error: "Este dispositivo tiene CajaMaster IA desactivado. Contacta con tu proveedor." } };

  const quota = check.monthlyQuota || 0;
  const mk = monthKey(deviceId);
  const info = (used: number) => ({
    used,
    quota,
    remaining: quota ? Math.max(0, quota - used) : null,
    expires: check.expiresAt ? formatLicenseExpiry(check.expiresAt) : "permanente",
  });

  try {
    if (req.action === "status") {
      return { status: 200, body: { ok: true, ...info(await counters.get(mk)) } };
    }
    // «Probar Conexión»: a tiny real question to the AI, not counted in the monthly quota
    if (req.action === "test") {
      const perMinT = await counters.incr(`cmia:${deviceId}:min:${Math.floor(Date.now() / 60000)}`, 120);
      if (perMinT > PER_MINUTE) return { status: 429, body: { error: "Demasiadas consultas seguidas. Espera un minuto." } };
      const usedNow = await counters.get(mk);
      try {
        const r = await askUpstream(env, "", "Responde únicamente: OK", false, 40);
        return { status: 200, body: { ok: true, model: r.model, ms: r.ms, ...info(usedNow) } };
      } catch (e: any) {
        return { status: e?.status || 502, body: { error: e?.message || "Error del servicio de IA.", detail: e?.detail, ...info(usedNow) } };
      }
    }
    const prompt = String(req.prompt || "");
    if (!prompt.trim()) return { status: 400, body: { error: "La pregunta está vacía." } };
    if (prompt.length > MAX_PROMPT) return { status: 413, body: { error: "La consulta es demasiado larga." } };

    const perMin = await counters.incr(`cmia:${deviceId}:min:${Math.floor(Date.now() / 60000)}`, 120);
    if (perMin > PER_MINUTE) return { status: 429, body: { error: "Demasiadas consultas seguidas. Espera un minuto." } };

    const used = await counters.incr(mk, 40 * 86400);
    if (quota && used > quota) {
      await decr(mk);
      return {
        status: 429,
        body: { error: `Has usado las ${quota} consultas de IA de este mes. Se renuevan el día 1 (o amplía tu plan con tu proveedor).`, ...info(quota) },
      };
    }
    try {
      const r = await askUpstream(env, String(req.system || ""), prompt, Boolean(req.json));
      return { status: 200, body: { text: r.text, model: r.model, ms: r.ms, ...info(used) } };
    } catch (e: any) {
      await decr(mk); // a failed answer does not count
      return { status: e?.status || 502, body: { error: e?.message || "Error del servicio de IA.", detail: e?.detail } };
    }
  } catch (e: any) {
    console.error("[CajaMaster IA]", e);
    return { status: 500, body: { error: "El servicio CajaMaster IA tuvo un problema. Inténtalo de nuevo." } };
  }
}

export const RELAY_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
