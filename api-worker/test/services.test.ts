/**
 * «CajaMaster IA» and «Dueño a distancia» on the Worker.
 *  - AI: real SQLite (node:sqlite) in place of D1, fake Z.ai, test signing key.
 *  - Owner: a real MQTT broker (aedes) on a local port, reached through MqttLite over TCP.
 * Run: npx -y tsx test/services.test.ts   (needs «aedes» resolvable, see README)
 */
import { DatabaseSync } from "node:sqlite";
import net from "node:net";
import { Duplex } from "node:stream";
import { createRequire } from "node:module";
import { handle, type Deps } from "../src/index";
import { d1Counters, type D1Like } from "../src/d1Counters";
import { generateKeyPair, createAiCode } from "../../src/utils/licenseFormat";

let fails = 0;
const t = (label: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + label + (extra ? " -> " + extra : ""));
  if (!cond) fails++;
};

// ---------- D1 on SQLite ----------
function sqliteD1(): D1Like {
  const db = new DatabaseSync(":memory:");
  return {
    exec: async (sql) => db.exec(sql),
    prepare: (sql) => ({
      bind: (...v: any[]) => ({
        first: async () => (db.prepare(sql).get(...v) as any) ?? null,
        run: async () => db.prepare(sql).run(...v),
      }),
    }),
  };
}

// ---------- fake Z.ai ----------
let upstreamCalls = 0;
let upstreamFail = false;
(globalThis as any).fetch = async (url: string, init: any) => {
  if (!String(url).startsWith("https://api.z.ai/")) throw new Error("solo Z.ai: " + url);
  upstreamCalls++;
  if (init.headers.Authorization !== "Bearer zai-test") return new Response("{}", { status: 401 });
  if (upstreamFail) return new Response(JSON.stringify({ error: { message: "caído" } }), { status: 500 });
  return new Response(JSON.stringify({ choices: [{ message: { content: "Vendiste 10 cafés." } }] }), { status: 200 });
};

const keys = generateKeyPair();
const DEV = "ABCD-EFGH-JKLM";
const future = new Date(Date.now() + 30 * 86400000);
const code = createAiCode(keys.privateKeyHex, DEV, future, 3);
const env: any = { AI_UPSTREAM_API_KEY: "zai-test", AI_UPSTREAM_MODELS: "glm-4.5-flash", AI_UPSTREAM_BUDGET_MS: "4000", AI_UPSTREAM_PAUSE_MS: "100" };

const ai = (body: any, deps: Deps, origin?: string) =>
  handle(
    new Request("https://api.cajamasterpos.com/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}) },
      body: JSON.stringify(body),
    }),
    env,
    undefined,
    Date.now(),
    deps
  );

async function testAi() {
  const deps: Deps = { counters: d1Counters(sqliteD1()), publicKeyHex: keys.publicKeyHex };
  let r = await ai({ action: "status", deviceId: DEV, code }, deps);
  let b: any = await r.json();
  t("IA: estado de la suscripción", r.status === 200 && b.used === 0 && b.quota === 3 && b.remaining === 3, JSON.stringify(b));

  r = await ai({ action: "chat", deviceId: DEV, code, prompt: "¿Cuánto vendí?" }, deps, "https://cajamaster-poss-offline-final.vercel.app");
  b = await r.json();
  t("IA: responde y cuenta 1", r.status === 200 && b.text === "Vendiste 10 cafés." && b.used === 1 && b.remaining === 2, JSON.stringify(b));
  t("IA: CORS para la versión de escritorio", r.headers.get("Access-Control-Allow-Origin") === "https://cajamaster-poss-offline-final.vercel.app");

  upstreamFail = true;
  r = await ai({ action: "chat", deviceId: DEV, code, prompt: "x" }, deps);
  b = await r.json();
  upstreamFail = false;
  t("IA: si Z.ai falla, la consulta no cuenta", r.status === 502 && b.error, JSON.stringify(b));
  b = await (await ai({ action: "status", deviceId: DEV, code }, deps)).json();
  t("IA: sigue en 1 usada", b.used === 1, JSON.stringify(b));

  await ai({ action: "chat", deviceId: DEV, code, prompt: "x" }, deps);
  await ai({ action: "chat", deviceId: DEV, code, prompt: "x" }, deps);
  r = await ai({ action: "chat", deviceId: DEV, code, prompt: "x" }, deps);
  b = await r.json();
  t("IA: límite del mes (3) respetado", r.status === 429 && /3 consultas/.test(b.error) && b.used === 3, JSON.stringify(b));

  r = await ai({ action: "chat", deviceId: "ZZZZ-ZZZZ-ZZZZ", code, prompt: "x" }, deps);
  t("IA: código de otro dispositivo rechazado", r.status === 403);

  const before = upstreamCalls;
  const dev2 = "QQQQ-RRRR-SSSS";
  const code2 = createAiCode(keys.privateKeyHex, dev2, future, 100);
  const codes: number[] = [];
  for (let i = 0; i < 10; i++) codes.push((await ai({ action: "chat", deviceId: dev2, code: code2, prompt: "x" }, deps)).status);
  t("IA: máximo 8 consultas por minuto", codes.filter((c) => c === 200).length === 8 && codes.slice(8).every((c) => c === 429), codes.join(","));
  t("IA: Z.ai solo recibe las permitidas", upstreamCalls - before === 8);

  r = await handle(new Request("https://api.cajamasterpos.com/api/ai/chat", { method: "POST", body: "{}" }), env);
  t("IA: sin base de datos → 503 claro", r.status === 503);
  r = await handle(new Request("https://api.cajamasterpos.com/api/ai/chat"), env);
  t("IA: GET → 405", r.status === 405);

  // D1 counters: expiry resets the counter
  let clock = 1_000_000;
  const c = d1Counters(sqliteD1(), () => clock);
  await c.incr("k", 60);
  await c.incr("k", 60);
  t("Contador: suma", (await c.get("k")) === 2);
  clock += 61_000;
  t("Contador: caduca", (await c.get("k")) === 0);
  t("Contador: vuelve a empezar en 1", (await c.incr("k", 60)) === 1);
}

// ---------- owner over a real local broker ----------
async function testOwner() {
  const require = createRequire(process.env.AEDES_DIR ? process.env.AEDES_DIR + "/" : import.meta.url);
  const aedes = require("aedes");
  const broker = aedes.Aedes ? await aedes.Aedes.createBroker() : aedes();
  const server = net.createServer(broker.handle);
  await new Promise<void>((r) => server.listen(0, r));
  const port = (server.address() as any).port;
  const dial = async () => {
    const sock = net.connect(port, "127.0.0.1");
    await new Promise((r) => sock.once("connect", r));
    const web = Duplex.toWeb(sock) as any;
    return { readable: web.readable, writable: web.writable, close: () => void sock.destroy() };
  };
  const deps: Deps = { dial };
  const tag = "0123456789abcdef01234567";
  const owner = (method: string, q = "", body?: any) =>
    handle(
      new Request("https://api.cajamasterpos.com/api/owner" + q, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body: body ? JSON.stringify(body) : undefined,
      }),
      {},
      undefined,
      Date.now(),
      deps
    );

  let r = await owner("GET", `?tag=${tag}`);
  let b: any = await r.json();
  t("Dueño: sin resumen → null", r.status === 200 && b.box === null, JSON.stringify(b));

  const box = { v: 2, iv: "abc", d: "sellado".repeat(500) };
  r = await owner("POST", "", { tag, kind: "summary", box });
  t("Dueño: publicar resumen", r.status === 200, await r.text());
  r = await owner("GET", `?tag=${tag}`);
  b = await r.json();
  t("Dueño: leer el resumen guardado", r.status === 200 && b.box?.d === box.d, JSON.stringify(b).slice(0, 80));

  let reqSeen = "";
  broker.subscribe(`cajamaster/owner/${tag}/req`, (p: any, cb: () => void) => ((reqSeen = p.payload.toString()), cb()), () => {});
  r = await owner("POST", "", { tag, kind: "request", box: { v: 2, iv: "x", d: "pide" } });
  await new Promise((res) => setTimeout(res, 100));
  t("Dueño: petición al negocio llega al broker", r.status === 200 && reqSeen.includes("pide"));

  r = await owner("POST", "", { tag, kind: "clear" });
  b = await (await owner("GET", `?tag=${tag}`)).json();
  t("Dueño: «clear» borra el resumen", r.status === 200 && b.box === null, JSON.stringify(b));

  t("Dueño: tag inválido → 400", (await owner("GET", "?tag=xyz")).status === 400);
  t("Dueño: caja inválida → 400", (await owner("POST", "", { tag, kind: "summary", box: { v: 1 } })).status === 400);
  const bad = await handle(new Request("https://api.cajamasterpos.com/api/owner?tag=" + tag), {}, undefined, Date.now(), {
    dial: async () => {
      throw new Error("sin red");
    },
  });
  t("Dueño: broker inalcanzable → 502", bad.status === 502);

  server.close();
  await new Promise((r) => broker.close(r));
}

await testAi();
await testOwner();
console.log(fails ? `\n${fails} FALLOS` : "\nTodo bien");
process.exit(fails ? 1 : 0);
