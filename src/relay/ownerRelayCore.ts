/**
 * HTTPS fallback for «Dueño a distancia» (GET/POST /api/owner).
 *
 * Some networks (company firewalls, some hotels) block the MQTT WebSocket port (8884), so the owner's
 * browser can't reach the broker directly. Then the app talks to this function over normal HTTPS
 * (port 443, the same site that serves the web app), and the function talks MQTT to the broker.
 *
 * It only moves sealed boxes: it never has the owner code, so it can't read the summary.
 */
import mqtt from "mqtt";

export const OWNER_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

const MAX_BOX = 96 * 1024;
const TAG_RE = /^[0-9a-f]{24}$/;

type Env = Record<string, string | undefined>;
type Result = { status: number; body: any };

const isBox = (b: any) => b && b.v === 2 && typeof b.iv === "string" && typeof b.d === "string" && b.iv.length < 64;

function connect(env: Env) {
  const url = env.OWNER_MQTT_URL || "mqtts://broker.hivemq.com:8883";
  return mqtt.connect(url, {
    clientId: `cmo_h_${Math.random().toString(36).slice(2, 10)}`,
    clean: true,
    connectTimeout: 7000,
    reconnectPeriod: 0,
  });
}

function withClient<T>(env: Env, ms: number, run: (c: mqtt.MqttClient, done: (v: T) => void, fail: (e: string) => void) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    const c = connect(env);
    let over = false;
    const end = () => {
      over = true;
      clearTimeout(t);
      try {
        c.end(true);
      } catch {
        /* ignore */
      }
    };
    const t = setTimeout(() => {
      if (over) return;
      end();
      reject(new Error("timeout"));
    }, ms);
    c.on("error", (e) => {
      if (over) return;
      end();
      reject(e);
    });
    c.on("connect", () =>
      run(
        c,
        (v) => {
          if (over) return;
          end();
          resolve(v);
        },
        (e) => {
          if (over) return;
          end();
          reject(new Error(e));
        }
      )
    );
  });
}

/** GET: the last summary (still encrypted). */
export async function ownerGet(tag: string, env: Env): Promise<Result> {
  if (!TAG_RE.test(tag)) return { status: 400, body: { error: "tag" } };
  const topic = `cajamaster/owner/${tag}`;
  try {
    const box = await withClient<any>(env, 9000, (c, done, fail) => {
      // The retained message arrives right after subscribing; if there is none, answer «null».
      let quiet: ReturnType<typeof setTimeout> | undefined;
      c.on("message", (tp, payload) => {
        if (tp !== topic) return;
        clearTimeout(quiet);
        if (!payload.length) return done(null);
        try {
          const b = JSON.parse(payload.toString());
          done(isBox(b) ? b : null);
        } catch {
          done(null);
        }
      });
      c.subscribe(topic, { qos: 1 }, (err) => {
        if (err) return fail("subscribe");
        quiet = setTimeout(() => done(null), 2500);
      });
    });
    return { status: 200, body: { box } };
  } catch (e: any) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}

/** POST {tag, kind: "summary" | "request" | "clear", box?}: publish on behalf of the app. */
export async function ownerPost(body: any, env: Env): Promise<Result> {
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
    await withClient<void>(env, 9000, (c, done, fail) => {
      c.publish(topic, payload, { qos: 1, retain: kind !== "request" }, (err) => (err ? fail("publish") : done()));
    });
    return { status: 200, body: { ok: true } };
  } catch (e: any) {
    return { status: 502, body: { error: "broker", detail: String(e?.message || e).slice(0, 120) } };
  }
}
