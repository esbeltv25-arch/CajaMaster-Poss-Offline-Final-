/**
 * elTOQUE rates through our own server, for the web/desktop version.
 *
 * The elTOQUE API sends no CORS headers, so a browser page cannot call it directly (the Android
 * APK can, with its native HTTP layer). The web app asks /api/eltoque on its OWN server instead,
 * passing the user's token; the server makes the call and returns the answer.
 *
 * - Only the two elTOQUE rates addresses (v2, and v1 as a fallback) are ever called: it is not an open proxy.
 * - No CORS headers: only pages served from the same site (the web app) can use it.
 * - The token is not stored or logged: it is only forwarded to elTOQUE.
 * - If the page sends no token, the server uses its own (secret ELTOQUE_TOKEN), so everyone
 *   using the web version gets the rates without typing a key and nobody sees it.
 *   GET /api/eltoque?check=1 only tells whether the server has that key (true/false).
 */
export const ELTOQUE_UPSTREAM = "https://tasas.eltoque.com/v2/tasas";
/** The old API, used when v2 does not answer (it keeps working with the same key). */
export const ELTOQUE_UPSTREAM_V1 = "https://tasas.eltoque.com/v1/trmi";

type Env = { ELTOQUE_TOKEN?: string } | Record<string, string | undefined>;

const serverToken = (env: Env) => String((env as any)?.ELTOQUE_TOKEN || "").trim();

export function eltoqueServerKeyStatus(env: Env): { status: number; body: { serverKey: boolean } } {
  return { status: 200, body: { serverKey: Boolean(serverToken(env)) } };
}

export async function eltoqueProxy(authorization: string | undefined, env: Env = {}): Promise<{ status: number; body: unknown }> {
  const sent = String(authorization || "").trim();
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(sent);
  // The user's own key has priority; without one, the server's key
  const token = m ? m[1] : sent ? "" : serverToken(env);
  if (!token) return { status: 400, body: { error: "Falta la clave de la API de elTOQUE." } };
  // v2 first (all currencies, how each rate was calculated); v1 if v2 fails for any reason
  // other than «too many requests». The app understands both answers.
  const v2 = await callElToque(ELTOQUE_UPSTREAM, token, 6000);
  if (v2.status >= 200 && v2.status < 300) return v2;
  if (v2.status === 429) return v2;
  const v1 = await callElToque(ELTOQUE_UPSTREAM_V1, token, 7000);
  return v1.status === 502 && v2.status !== 502 ? v2 : v1;
}

async function callElToque(url: string, token: string, ms: number): Promise<{ status: number; body: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: controller.signal,
    });
    const body = await res.json().catch(() => ({ error: `Respuesta no válida de elTOQUE (${res.status}).` }));
    return { status: res.status, body };
  } catch {
    return { status: 502, body: { error: "No se pudo conectar con elTOQUE desde el servidor." } };
  } finally {
    clearTimeout(timer);
  }
}
