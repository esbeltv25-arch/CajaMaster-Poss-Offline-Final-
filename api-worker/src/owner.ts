/**
 * «Dueño a distancia» over HTTPS on the Worker (same API as api/owner.ts on Vercel):
 *   GET  /api/owner?tag=<24 hex>           → {box} the last summary, still encrypted (or null)
 *   POST /api/owner {tag, kind, box?}      → publishes «summary» / «request» / «clear»
 *
 * Used when the owner's network blocks the MQTT port. It only moves sealed boxes: it never has
 * the owner code, so it cannot read the summary.
 */
import { MqttLite, type ByteStream } from "./mqttLite";

const MAX_BOX = 96 * 1024;
const TAG_RE = /^[0-9a-f]{24}$/;
const isBox = (b: any) => b && b.v === 2 && typeof b.iv === "string" && typeof b.d === "string" && b.iv.length < 64;

/** Opens the connection to the broker (TCP+TLS on the Worker; plain TCP in tests). */
export type Dial = () => Promise<ByteStream>;
type Result = { status: number; body: any };

async function withBroker<T>(dial: Dial, ms: number, run: (c: MqttLite) => Promise<T>): Promise<T> {
  let c: MqttLite | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        c = new MqttLite(await dial());
        await c.connect(`cmo_w_${Math.random().toString(36).slice(2, 10)}`);
        return run(c);
      })(),
      new Promise<T>((_, rej) => (timer = setTimeout(() => rej(new Error("timeout")), ms))),
    ]);
  } finally {
    clearTimeout(timer);
    if (c) await (c as MqttLite).end();
  }
}

export async function ownerGet(tag: string, dial: Dial): Promise<Result> {
  if (!TAG_RE.test(tag)) return { status: 400, body: { error: "tag" } };
  const topic = `cajamaster/owner/${tag}`;
  try {
    const box = await withBroker(dial, 9000, async (c) => {
      let found: any = null;
      let got!: () => void;
      const arrived = new Promise<void>((r) => (got = r));
      c.onPublish = (tp, payload) => {
        if (tp !== topic) return;
        if (payload.length) {
          try {
            const b = JSON.parse(new TextDecoder().decode(payload));
            found = isBox(b) ? b : null;
          } catch {
            found = null;
          }
        }
        got();
      };
      await c.subscribe(topic, 1);
      // The retained message arrives right after subscribing; if there is none, answer «null».
      await c.listen(2500, arrived);
      return found;
    });
    return { status: 200, body: { box } };
  } catch (e: any) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}

export async function ownerPost(body: any, dial: Dial): Promise<Result> {
  const tag = String(body?.tag || "");
  const kind = body?.kind;
  if (!TAG_RE.test(tag)) return { status: 400, body: { error: "tag" } };
  if (kind !== "summary" && kind !== "request" && kind !== "clear") return { status: 400, body: { error: "kind" } };
  let payload = "";
  if (kind !== "clear") {
    if (!isBox(body.box)) return { status: 400, body: { error: "box" } };
    payload = JSON.stringify(body.box);
    if (payload.length > MAX_BOX) return { status: 413, body: { error: "too_big" } };
  }
  const topic = kind === "request" ? `cajamaster/owner/${tag}/req` : `cajamaster/owner/${tag}`;
  try {
    await withBroker(dial, 9000, (c) => c.publish(topic, payload, kind !== "request"));
    return { status: 200, body: { ok: true } };
  } catch (e: any) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}
