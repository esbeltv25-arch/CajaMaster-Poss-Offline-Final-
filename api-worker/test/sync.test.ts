// Sync relay (SyncRoom + the /sync route) with a fake Durable Object state and fake sockets.
import { handle } from "../src/index";
import { SyncRoom, MAX_DEVICES_PER_ROOM, MAX_MESSAGE_BYTES, type RoomState } from "../src/syncRoom";

let fails = 0;
const t = (label: string, cond: boolean, extra = "") => {
  console.log((cond ? "OK   " : "FALLA") + " " + label + (extra ? " -> " + extra : ""));
  if (!cond) fails++;
};

class FakeWs {
  got: string[] = [];
  closed = false;
  send(m: string) {
    if (this.closed) throw new Error("closed");
    this.got.push(m);
  }
  close() {
    this.closed = true;
  }
}
(globalThis as any).WebSocketPair = class {
  0 = new FakeWs();
  1 = new FakeWs();
};
const sockets: FakeWs[] = [];
const state: RoomState = {
  acceptWebSocket: (ws) => void sockets.push(ws as any),
  getWebSockets: () => sockets.filter((s) => !s.closed) as any,
};
const room = new SyncRoom(state);
const wsReq = () => new Request("https://api.cajamasterpos.com/sync?room=" + "ab".repeat(12), { headers: { Upgrade: "websocket" } });

(async () => {
  // In Node, Response refuses status 101: count accepted sockets instead
  const accept = async () => {
    try {
      await room.fetch(wsReq());
    } catch {}
  };
  await accept(); await accept(); await accept();
  const [a, b, c] = sockets;
  t("Acepta 3 equipos", sockets.length === 3);
  room.webSocketMessage(a as any, '{"x":1}');
  t("Reenvía a los demás", b.got[0] === '{"x":1}' && c.got[0] === '{"x":1}');
  t("No lo devuelve al remitente", a.got.length === 0);
  room.webSocketMessage(a as any, "ping");
  t("ping -> pong solo al que pregunta", a.got[0] === "pong" && b.got.length === 1);
  room.webSocketMessage(a as any, "x".repeat(MAX_MESSAGE_BYTES + 1));
  t("Descarta mensajes demasiado grandes", b.got.length === 1);
  room.webSocketMessage(a as any, new ArrayBuffer(4));
  t("Ignora binarios", b.got.length === 1);
  c.close();
  room.webSocketMessage(b as any, '{"x":2}');
  t("Un equipo cerrado no rompe el reenvío", a.got.includes('{"x":2}'));
  while (state.getWebSockets().length < MAX_DEVICES_PER_ROOM) await accept();
  const full = await room.fetch(wsReq());
  t("Sala llena -> 429", full.status === 429, String(full.status));
  const noUp = await room.fetch(new Request("https://x/sync"));
  t("Sin Upgrade -> 426", noUp.status === 426);

  // The /sync route of the Worker
  const calls: string[] = [];
  const env: any = {
    SYNC_ROOMS: {
      idFromName: (n: string) => n,
      get: (id: string) => ({ fetch: async () => (calls.push(id), new Response("relayed", { status: 200 })) }),
    },
  };
  const r = (q: string, h: Record<string, string> = {}) => handle(new Request("https://api.cajamasterpos.com/sync" + q, { headers: h }), env);
  const room24 = "0908f34d7a3a0b3e08c1c0c6";
  t("Sala no válida -> 400", (await r("?room=NOHEX", { Upgrade: "websocket" })).status === 400);
  t("Origen ajeno -> 403", (await r("?room=" + room24, { Upgrade: "websocket", Origin: "https://evil.example" })).status === 403);
  const ok = await r("?room=" + room24.toUpperCase(), { Upgrade: "websocket", Origin: "https://localhost" });
  t("App -> va a la sala (en minúsculas)", ok.status === 200 && calls[0] === room24, calls.join());
  await r("?room=" + room24, { Upgrade: "websocket" });
  t("Sin Origin (teléfono nativo) -> permitido", calls.length === 2);
  const info = await (await r("?room=" + room24)).json();
  t("GET sin Upgrade dice si el relé está activo", info.relay === true);
  const off = await handle(new Request("https://api.cajamasterpos.com/sync?room=" + room24, { headers: { Upgrade: "websocket" } }), {} as any);
  t("Sin Durable Objects -> 503", off.status === 503);

  console.log(fails ? `\n${fails} FALLOS` : "\nTodo OK");
  process.exit(fails ? 1 : 0);
})();
