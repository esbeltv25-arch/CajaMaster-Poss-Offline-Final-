/**
 * elTOQUE rates through our own server, for the web/desktop version.
 *
 * The elTOQUE API sends no CORS headers, so a browser page cannot call it directly (the Android
 * APK can, with its native HTTP layer). The web app asks /api/eltoque on its OWN server instead,
 * passing the user's token; the server makes the call and returns the answer.
 *
 * - Only this one elTOQUE address is ever called: it is not an open proxy.
 * - No CORS headers: only pages served from the same site (the web app) can use it.
 * - The token is not stored or logged: it is only forwarded to elTOQUE.
 */
export const ELTOQUE_UPSTREAM = "https://tasas.eltoque.com/v1/trmi";

export async function eltoqueProxy(authorization: string | undefined): Promise<{ status: number; body: unknown }> {
  const m = /^Bearer\s+([A-Za-z0-9._~+/=-]{10,4096})$/.exec(String(authorization || "").trim());
  if (!m) return { status: 400, body: { error: "Falta la clave de la API de elTOQUE." } };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(ELTOQUE_UPSTREAM, {
      headers: { Authorization: `Bearer ${m[1]}`, Accept: "application/json" },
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
