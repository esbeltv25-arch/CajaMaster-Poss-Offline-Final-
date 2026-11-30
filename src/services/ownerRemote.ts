/**
 * «Modo dueño a distancia»: the shop's device publishes an encrypted summary of the business
 * so the owner can see it from anywhere (another country included) with a private code.
 *
 * - Transport: the same public MQTT broker the cloud sync uses (WSS 8884).
 * - The summary is published as a RETAINED message: the owner sees the last one even when the
 *   shop's phone is offline at that moment. The owner can also ask for a fresh one (request topic).
 * - Encryption: AES-256-GCM with a key derived (PBKDF2, 120k) from the owner code; the topic name is
 *   a hash of it. The broker and anyone listening only see random bytes.
 * - Read-only: the owner's device never sends data that changes the shop.
 */
import mqtt, { type MqttClient } from "mqtt";
import { getRoomCrypto, sealMessage, openMessage, type RoomCrypto } from "./syncCrypto";
import { randomBytes } from "@noble/ciphers/webcrypto";
import { buildOwnerSummary, type OwnerSummary } from "./ownerSummary";
import { getState, subscribeStore } from "../store";

const BROKER = "wss://broker.hivemq.com:8884/mqtt";
const SETTINGS_KEY = "cajamaster_owner_remote_v1";
const VIEW_KEY = "cajamaster_owner_view_v1";
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";

export interface OwnerRemoteSettings {
  enabled: boolean;
  code: string;
  lastPublishedAt?: number;
}

export function generateOwnerCode(): string {
  const b = randomBytes(16);
  let s = "";
  for (let i = 0; i < 16; i++) s += ALPHABET[b[i] % ALPHABET.length];
  return `CMD-${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8, 12)}-${s.slice(12)}`;
}

export function normalizeOwnerCode(code: string): string {
  const c = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = c.startsWith("CMD") ? c.slice(3) : c;
  if (body.length !== 16) return String(code || "").toUpperCase().trim();
  return `CMD-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}-${body.slice(12)}`;
}

export function isValidOwnerCode(code: string): boolean {
  return /^CMD-[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(normalizeOwnerCode(code));
}

export function getOwnerRemoteSettings(): OwnerRemoteSettings {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (s && typeof s.code === "string") return s;
  } catch {
    /* ignore */
  }
  return { enabled: false, code: "" };
}

function saveSettings(s: OwnerRemoteSettings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event("cajamaster-owner-remote"));
  } catch {
    /* ignore */
  }
}

/** Link for the owner: the code goes after «#», so it is never sent to any server. */
export function ownerLink(code: string, base = "https://cajamaster-poss-offline-final.vercel.app/"): string {
  return `${base}?dueno#${normalizeOwnerCode(code)}`;
}

const topics = (rc: RoomCrypto) => ({ data: `cajamaster/owner/${rc.tag}`, req: `cajamaster/owner/${rc.tag}/req` });

// ---------------------------------------------------------------------------
// Shop side (publisher)
// ---------------------------------------------------------------------------
let pub: { client: MqttClient; stop: () => void } | null = null;

export function enableOwnerRemote(): OwnerRemoteSettings {
  const cur = getOwnerRemoteSettings();
  const next = { ...cur, enabled: true, code: cur.code || generateOwnerCode() };
  saveSettings(next);
  void startOwnerPublisher();
  return next;
}

export function disableOwnerRemote(): void {
  const cur = getOwnerRemoteSettings();
  // clear the retained summary so the old code stops showing data
  void clearRetained(cur.code);
  saveSettings({ ...cur, enabled: false });
  stopOwnerPublisher();
}

/** New code: the previous one stops working (useful if someone else got it). */
export function regenerateOwnerCode(): OwnerRemoteSettings {
  const cur = getOwnerRemoteSettings();
  void clearRetained(cur.code);
  stopOwnerPublisher();
  const next = { ...cur, code: generateOwnerCode() };
  saveSettings(next);
  if (next.enabled) void startOwnerPublisher();
  return next;
}

async function clearRetained(code: string) {
  if (!code) return;
  try {
    const rc = await getRoomCrypto(code);
    const c = mqtt.connect(BROKER, { clientId: `cmo_c_${Math.random().toString(36).slice(2, 10)}`, clean: true, connectTimeout: 7000 });
    c.on("connect", () => c.publish(topics(rc).data, "", { qos: 1, retain: true }, () => c.end(true)));
    setTimeout(() => c.end(true), 9000);
  } catch {
    /* ignore */
  }
}

export function stopOwnerPublisher() {
  pub?.stop();
  pub = null;
}

/** Starts publishing (if enabled). Safe to call more than once. */
export async function startOwnerPublisher(): Promise<void> {
  const s = getOwnerRemoteSettings();
  if (!s.enabled || !s.code || pub || typeof window === "undefined") return;
  const rc = await getRoomCrypto(s.code);
  const t = topics(rc);
  const client = mqtt.connect(BROKER, {
    clientId: `cmo_p_${Math.random().toString(36).slice(2, 10)}`,
    clean: true,
    connectTimeout: 8000,
    reconnectPeriod: 15000,
  });
  let timer: number | undefined;
  let periodic: number | undefined;
  const publish = () => {
    if (!client.connected) return;
    try {
      const summary = buildOwnerSummary(getState());
      client.publish(t.data, JSON.stringify(sealMessage(rc, summary)), { qos: 1, retain: true });
      saveSettings({ ...getOwnerRemoteSettings(), lastPublishedAt: Date.now() });
    } catch (e) {
      console.warn("[DUEÑO] No se pudo publicar el resumen", e);
    }
  };
  const schedule = (ms = 20000) => {
    window.clearTimeout(timer);
    timer = window.setTimeout(publish, ms);
  };
  client.on("connect", () => {
    client.subscribe(t.req, { qos: 0 });
    publish();
  });
  client.on("message", (topic, payload) => {
    if (topic !== t.req) return;
    // a request from the owner: only valid if sealed with the same code
    let msg: any = null;
    try {
      msg = openMessage(rc, JSON.parse(payload.toString()));
    } catch {
      msg = null;
    }
    if (msg && msg.type === "owner:request") schedule(500);
  });
  const unsub = subscribeStore(() => schedule());
  periodic = window.setInterval(publish, 5 * 60 * 1000);
  const onVisible = () => document.visibilityState === "visible" && schedule(1500);
  document.addEventListener("visibilitychange", onVisible);
  pub = {
    client,
    stop: () => {
      window.clearTimeout(timer);
      window.clearInterval(periodic);
      unsub();
      document.removeEventListener("visibilitychange", onVisible);
      client.end(true);
    },
  };
}

// ---------------------------------------------------------------------------
// Owner side (viewer)
// ---------------------------------------------------------------------------
export type ViewerStatus = "connecting" | "waiting" | "ok" | "error";

export function getSavedViewCode(): string {
  try {
    return localStorage.getItem(VIEW_KEY) || "";
  } catch {
    return "";
  }
}

export function saveViewCode(code: string) {
  try {
    if (code) localStorage.setItem(VIEW_KEY, normalizeOwnerCode(code));
    else localStorage.removeItem(VIEW_KEY);
  } catch {
    /* ignore */
  }
}

/** Connects to a business with its owner code. Returns a function to disconnect and one to ask for a fresh summary. */
export async function watchBusiness(
  code: string,
  onSummary: (s: OwnerSummary) => void,
  onStatus: (s: ViewerStatus) => void
): Promise<{ stop: () => void; refresh: () => void }> {
  onStatus("connecting");
  const rc = await getRoomCrypto(normalizeOwnerCode(code));
  const t = topics(rc);
  const client = mqtt.connect(BROKER, {
    clientId: `cmo_v_${Math.random().toString(36).slice(2, 10)}`,
    clean: true,
    connectTimeout: 8000,
    reconnectPeriod: 10000,
  });
  const refresh = () => {
    if (client.connected) client.publish(t.req, JSON.stringify(sealMessage(rc, { type: "owner:request", at: Date.now() })), { qos: 0 });
  };
  let got = false;
  client.on("connect", () => {
    client.subscribe(t.data, { qos: 1 }, () => {
      if (!got) onStatus("waiting");
      refresh();
    });
  });
  client.on("message", (topic, payload) => {
    if (topic !== t.data || !payload.length) return;
    try {
      const s = openMessage(rc, JSON.parse(payload.toString()));
      if (s && s.v === 1) {
        got = true;
        onSummary(s as OwnerSummary);
        onStatus("ok");
      }
    } catch {
      /* not ours */
    }
  });
  client.on("error", () => onStatus("error"));
  return { stop: () => client.end(true), refresh };
}
