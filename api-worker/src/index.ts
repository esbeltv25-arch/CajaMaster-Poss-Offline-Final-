/**
 * CajaMaster API — https://api.cajamasterpos.com
 *
 *   GET /eltoque            elTOQUE rates. Without «Authorization» it uses the server key
 *                           (secret ELTOQUE_TOKEN) and the answer is cached 10 minutes, so
 *                           thousands of phones mean at most a few calls to elTOQUE per hour.
 *                           With «Authorization: Bearer <key>» it uses that key (not cached).
 *   GET /eltoque?check=1    {"serverKey": true|false} — never the key itself.
 *   GET /health             {"ok": true}
 *
 * Phones call it with native HTTP (no Origin, CORS does not apply). Browser pages may call it
 * only from CajaMaster's own sites (see ALLOWED_ORIGIN).
 */
import { eltoqueProxy, eltoqueServerKeyStatus } from "../../src/relay/eltoqueRelayCore";

interface Env {
  ELTOQUE_TOKEN?: string;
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
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Accept",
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

export async function handle(request: Request, env: Env, cache: RatesCache = cfCache(), now = Date.now()): Promise<Response> {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const h = cors(origin);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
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

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
};
