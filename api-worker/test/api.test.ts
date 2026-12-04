import { handle, CACHE_SECONDS, type RatesCache } from "../src/index";

let fails = 0;
const t = (label: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + label + (extra ? " -> " + extra : ""));
  if (!cond) fails++;
};

// Fake elTOQUE
let upstreamCalls = 0;
let upstreamAuth = "";
let upstreamStatus = 200;
(globalThis as any).fetch = async (url: string, init: any) => {
  upstreamCalls++;
  upstreamAuth = init?.headers?.Authorization || "";
  if (!String(url).startsWith("https://tasas.eltoque.com/")) throw new Error("solo elTOQUE");
  if (upstreamStatus !== 200) return new Response(JSON.stringify({ error: "x" }), { status: upstreamStatus });
  return new Response(JSON.stringify({ tasas: { USD: 515, ECU: 560, MLC: 230 }, date: "2026-12-04" }), { status: 200 });
};
const mem = (): RatesCache & { v: any } => {
  const o: any = { v: null };
  o.get = async () => o.v;
  o.put = async (v: any) => {
    o.v = v;
  };
  return o;
};
const req = (path: string, headers: Record<string, string> = {}, method = "GET") =>
  new Request("https://api.cajamasterpos.com" + path, { method, headers });

(async () => {
  const env = { ELTOQUE_TOKEN: "clave-del-servidor-123456" };
  let r = await handle(req("/health"), env);
  t("/health", r.status === 200);

  r = await handle(req("/eltoque?check=1"), env);
  t("check con clave → serverKey true (sin la clave)", JSON.stringify(await r.json()) === '{"serverKey":true}');
  r = await handle(req("/eltoque?check=1"), {});
  t("check sin clave → serverKey false", JSON.stringify(await r.json()) === '{"serverKey":false}');

  const cache = mem();
  const T = 1_000_000;
  upstreamCalls = 0;
  r = await handle(req("/eltoque"), env, cache, T);
  const b: any = await r.json();
  t("Sin clave del teléfono: usa la del servidor", r.status === 200 && b.tasas.USD === 515 && upstreamAuth === "Bearer clave-del-servidor-123456");
  r = await handle(req("/eltoque"), env, cache, T + 60_000);
  t("Segunda petición en 10 min: desde la caché, sin llamar a elTOQUE", upstreamCalls === 1 && r.headers.get("X-Cache") === "HIT");
  r = await handle(req("/eltoque"), env, cache, T + CACHE_SECONDS * 1000 + 1);
  t("Pasados 10 min: vuelve a consultar", upstreamCalls === 2 && r.headers.get("X-Cache") === "MISS");
  upstreamStatus = 502;
  r = await handle(req("/eltoque"), env, cache, T + 2 * CACHE_SECONDS * 1000 + 5);
  t("elTOQUE caído: devuelve la última respuesta guardada", r.status === 200 && r.headers.get("X-Cache") === "STALE");
  upstreamStatus = 200;

  upstreamCalls = 0;
  r = await handle(req("/eltoque", { Authorization: "Bearer clave-propia-9876543210" }), env, mem(), T);
  t("Con clave propia: usa esa clave", r.status === 200 && upstreamAuth === "Bearer clave-propia-9876543210");
  r = await handle(req("/eltoque"), {}, mem(), T);
  t("Sin clave en ningún sitio → 400", r.status === 400);

  r = await handle(req("/eltoque?check=1", { Origin: "https://app.cajamasterpos.com" }), env);
  t("CORS para webs de CajaMaster", r.headers.get("Access-Control-Allow-Origin") === "https://app.cajamasterpos.com");
  r = await handle(req("/eltoque?check=1", { Origin: "https://sitio-ajeno.com" }), env);
  t("Sin CORS para webs ajenas", r.headers.get("Access-Control-Allow-Origin") === null);
  r = await handle(req("/eltoque", {}, "OPTIONS"), env);
  t("OPTIONS → 204", r.status === 204);
  r = await handle(req("/otra"), env);
  t("Rutas desconocidas → 404", r.status === 404);
  r = await handle(req("/eltoque", {}, "POST"), env);
  t("POST → 405", r.status === 405);

  console.log(fails ? `\n${fails} FALLAS` : "\nTodas las pruebas del servidor pasaron");
  if (fails) process.exit(1);
})();
