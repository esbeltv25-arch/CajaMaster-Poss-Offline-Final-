/**
 * CajaMaster API — https://api.cajamasterpos.com
 *
 *   GET /eltoque            elTOQUE rates. Without «Authorization» it uses the server key
 *                           (secret ELTOQUE_TOKEN) and the answer is cached 10 minutes, so
 *                           thousands of phones mean at most a few calls to elTOQUE per hour.
 *                           With «Authorization: Bearer <key>» it uses that key (not cached).
 *   GET /eltoque?check=1    {"serverKey": true|false} — never the key itself.
 *   GET /health             {"ok": true}
 *   POST /api/ai/chat       «CajaMaster IA» (same as the Vercel version). Secret AI_UPSTREAM_API_KEY
 *                           (the Z.ai key); monthly counters in the free D1 database «DB».
 *   GET|POST /api/owner     «Dueño a distancia» over HTTPS, talking MQTT to the broker over TCP.
 *   GET /sync?room=<tag>    WebSocket relay for multi-device sync (Durable Object «SyncRoom», see
 *                           syncRoom.ts): the 443 fallback for networks that block MQTT and WebRTC.
 *
 * Phones call it with native HTTP (no Origin, CORS does not apply). Browser pages may call it
 * only from CajaMaster's own sites (see ALLOWED_ORIGIN).
 */
import { eltoqueProxy, eltoqueServerKeyStatus } from "../../src/relay/eltoqueRelayCore";
import { handleAiRelay, type RelayCounters } from "../../src/relay/aiRelayCore";
import { LICENSE_PUBLIC_KEY_HEX } from "../../src/utils/licensePublicKey";
import { d1Counters, type D1Like } from "./d1Counters";
import { ownerGet, ownerPost, type Dial } from "./owner";
import { ROOM_TAG } from "./syncRoom";

/** The parts of a Durable Object namespace the sync relay uses. */
export interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

export interface Env {
  ELTOQUE_TOKEN?: string;
  AI_UPSTREAM_API_KEY?: string;
  AI_UPSTREAM_BASE_URL?: string;
  AI_UPSTREAM_MODELS?: string;
  AI_UPSTREAM_THINKING?: string;
  AI_BLOCKED_DEVICES?: string;
  /** host:port of the MQTT broker (TLS). Default broker.hivemq.com:8883 */
  OWNER_MQTT_HOST?: string;
  DB?: D1Like;
  /** Durable Objects «SyncRoom»: one per sync room. */
  SYNC_ROOMS?: RoomNamespace;
}

/** Things tests replace: the broker connection and the AI counters. */
export type Deps = { dial?: Dial; counters?: RelayCounters; publicKeyHex?: string };

function brokerDial(env: Env): Dial {
  return async () => {
    const [hostname, port] = (env.OWNER_MQTT_HOST || "broker.hivemq.com:8883").split(":");
    // @ts-ignore — module of the Workers runtime
    const { connect } = await import("cloudflare:sockets");
    const socket = connect({ hostname, port: Number(port) || 8883 }, { secureTransport: "on" });
    return { readable: socket.readable, writable: socket.writable, close: () => socket.close() };
  };
}

const MAX_BODY = 64 * 1024;
async function readJson(request: Request): Promise<any> {
  const text = await request.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error("too_big"), { status: 413 });
  try {
    return JSON.parse(text || "{}") || {};
  } catch {
    return {};
  }
}

export const CACHE_SECONDS = 600;
const CACHE_KEY = "https://api.cajamasterpos.com/__cache/eltoque-v1";

/** CajaMaster's own web addresses (and the app inside the phone, and local tests). */
export const ALLOWED_ORIGIN =
  /^(https:\/\/([a-z0-9-]+\.)*cajamasterpos\.com|https:\/\/[a-z0-9-]+\.vercel\.app|capacitor:\/\/localhost|https?:\/\/localhost(:\d+)?)$/i;

function cors(origin: string | null): Record<string, string> {
  if (!origin || !ALLOWED_ORIGIN.test(origin)) return {};
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Accept, Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

/** The cache, replaceable in tests. */
export type RatesCache = {
  get(): Promise<{ body: unknown; fetchedAt: number } | null>;
  put(v: { body: unknown; fetchedAt: number }): Promise<void>;
};

function cfCache(): RatesCache {
  const c = (globalThis as any).caches?.default as Cache | undefined;
  return {
    async get() {
      if (!c) return null;
      const r = await c.match(CACHE_KEY);
      return r ? ((await r.json()) as any) : null;
    },
    async put(v) {
      if (!c) return;
      await c.put(CACHE_KEY, new Response(JSON.stringify(v), { headers: { "Cache-Control": `max-age=${CACHE_SECONDS}` } }));
    },
  };
}

export async function handle(
  request: Request,
  env: Env,
  cache: RatesCache = cfCache(),
  now = Date.now(),
  deps: Deps = {}
): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const h = cors(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });

  if (url.pathname === "/api/ai/chat") {
    if (request.method !== "POST") return json({ error: "Usa POST" }, 405, h);
    if (!deps.counters && !env.DB) return json({ error: "El servicio CajaMaster IA aún no está configurado en el servidor." }, 503, h);
    try {
      const body = await readJson(request);
      const counters = deps.counters || d1Counters(env.DB!);
      const r = await handleAiRelay(body, env as any, deps.publicKeyHex || LICENSE_PUBLIC_KEY_HEX, counters);
      return json(r.body, r.status, h);
    } catch (e: any) {
      return json({ error: e?.status === 413 ? "La consulta es demasiado larga." : "Error del servidor." }, e?.status || 500, h);
    }
  }

  if (url.pathname === "/api/owner") {
    const dial = deps.dial || brokerDial(env);
    if (request.method === "GET") {
      const r = await ownerGet(url.searchParams.get("tag") || "", dial);
      return json(r.body, r.status, h);
    }
    if (request.method === "POST") {
      try {
        const r = await ownerPost(await readJson(request), dial);
        return json(r.body, r.status, h);
      } catch {
        return json({ error: "too_big" }, 413, h);
      }
    }
    return json({ error: "Usa GET o POST" }, 405, h);
  }

  if (url.pathname === "/sync") {
    // A browser page from another site may not use the relay (phones send CajaMaster's own origin)
    if (origin && !ALLOWED_ORIGIN.test(origin)) return json({ error: "Origen no permitido" }, 403);
    const room = (url.searchParams.get("room") || "").toLowerCase();
    if (!ROOM_TAG.test(room)) return json({ error: "Sala no válida" }, 400, h);
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return json({ ok: true, relay: Boolean(env.SYNC_ROOMS) }, 200, h);
    }
    if (!env.SYNC_ROOMS) return json({ error: "El relé de sincronización aún no está configurado." }, 503, h);
    const stub = env.SYNC_ROOMS.get(env.SYNC_ROOMS.idFromName(room));
    return stub.fetch(request);
  }

  if (request.method !== "GET") return json({ error: "Usa GET" }, 405, h);

  if (url.pathname === "/health") return json({ ok: true }, 200, h);

  if (url.pathname === "/eltoque") {
    if (url.searchParams.get("check")) {
      const c = eltoqueServerKeyStatus(env as any);
      return json(c.body, c.status, h);
    }
    const auth = request.headers.get("Authorization") || undefined;
    if (!auth) {
      // Server key: shared, cached answer
      const hit = await cache.get().catch(() => null);
      if (hit && now - hit.fetchedAt < CACHE_SECONDS * 1000) return json(hit.body, 200, { ...h, "X-Cache": "HIT" });
      const r = await eltoqueProxy(undefined, env as any);
      if (r.status === 200) await cache.put({ body: r.body, fetchedAt: now }).catch(() => undefined);
      // elTOQUE failing: an older cached answer is better than nothing
      else if (hit && r.status >= 500) return json(hit.body, 200, { ...h, "X-Cache": "STALE" });
      return json(r.body, r.status, { ...h, "X-Cache": "MISS" });
    }
    const r = await eltoqueProxy(auth, env as any);
    return json(r.body, r.status, h);
  }

  return json({ error: "No encontrado" }, 404, h);
}
