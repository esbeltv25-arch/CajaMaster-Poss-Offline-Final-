/**
 * Sync relay for «Sincronización multidispositivo» (cloud mode), on port 443.
 *
 * Some networks (offices, hotels, some ISPs) block the public MQTT brokers (ports 8084/8884/8081)
 * and the WebRTC signalling server. This relay is a plain secure WebSocket on
 * api.cajamasterpos.com, so it gets through wherever ordinary web pages do.
 *
 *   wss://api.cajamasterpos.com/sync?room=<roomTag>
 *
 * One Durable Object per room. Every text message a device sends is copied to the other devices
 * of the same room, never back to the sender. Messages are already sealed with the room key
 * on the device, so the server only sees ciphertext. «ping» is answered with «pong» without
 * waking the object (keeps mobile NATs open at no cost).
 */

/** The room tag the app derives from the room key (hex, does not reveal the key). */
export const ROOM_TAG = /^[0-9a-f]{16,64}$/;
/** More than enough for a shop: tills, waiters, kitchen screens, the owner's phone. */
export const MAX_DEVICES_PER_ROOM = 40;
/** A full catalog snapshot fits easily; anything bigger is dropped. */
export const MAX_MESSAGE_BYTES = 900 * 1024;

/** The parts of the Durable Object state the relay uses (replaced in tests). */
export interface RoomState {
  acceptWebSocket(ws: WebSocket): void;
  getWebSockets(): WebSocket[];
  setWebSocketAutoResponse?(pair: unknown): void;
}

export class SyncRoom {
  constructor(private ctx: RoomState, _env?: unknown) {
    const Pair = (globalThis as any).WebSocketRequestResponsePair;
    if (Pair && ctx.setWebSocketAutoResponse) ctx.setWebSocketAutoResponse(new Pair("ping", "pong"));
  }

  async fetch(request: Request): Promise<Response> {
    if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") {
      return new Response("Se esperaba WebSocket", { status: 426 });
    }
    if (this.ctx.getWebSockets().length >= MAX_DEVICES_PER_ROOM) {
      return new Response("Sala llena", { status: 429 });
    }
    const pair = new (globalThis as any).WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    return new Response(null, { status: 101, webSocket: client } as any);
  }

  webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): void {
    if (typeof message !== "string") return; // the app only sends JSON text
    if (message === "ping") {
      try {
        ws.send("pong");
      } catch {}
      return;
    }
    if (message.length > MAX_MESSAGE_BYTES) return;
    for (const other of this.ctx.getWebSockets()) {
      if (other === ws) continue;
      try {
        other.send(message);
      } catch {}
    }
  }

  webSocketClose(ws: WebSocket, code: number): void {
    try {
      ws.close(code === 1005 || code === 1006 ? 1000 : code, "bye");
    } catch {}
  }

  webSocketError(ws: WebSocket): void {
    try {
      ws.close(1011, "error");
    } catch {}
  }
}
