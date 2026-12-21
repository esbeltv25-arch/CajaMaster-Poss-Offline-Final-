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
import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { DEFAULT_AI_RELAY_URL, BACKUP_AI_RELAY_URL } from "./aiProvider";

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

// ---------------------------------------------------------------------------
// HTTPS fallback (/api/owner on our own site, port 443) for networks that block the MQTT port
// ---------------------------------------------------------------------------
/** CajaMaster's server first; then the old one (this same web site, or Vercel from the phone). */
function relayBases(): string[] {
  const web = typeof window !== "undefined" && /^https?:$/.test(window.location.protocol) && !Capacitor.isNativePlatform();
  const old = web ? window.location.origin : BACKUP_AI_RELAY_URL;
  return [...new Set([DEFAULT_AI_RELAY_URL, old])];
}

async function http(method: "GET" | "POST", query: string, body?: unknown): Promise<any> {
  let err: unknown;
  for (const base of relayBases()) {
    try {
      return await httpOnce(`${base}/api/owner${query}`, method, body);
    } catch (e) {
      err = e;
    }
  }
  throw err;
}

async function httpOnce(url: string, method: "GET" | "POST", body?: unknown): Promise<any> {
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.request({ method, url, headers: { "Content-Type": "application/json" }, data: body, connectTimeout: 12000, readTimeout: 15000 });
    if (r.status >= 300) throw new Error(`HTTP ${r.status}`);
    return typeof r.data === "string" ? JSON.parse(r.data || "null") : r.data;
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const r = await fetch(url, { method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined, signal: ctl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

const httpGetBox = (tag: string) => http("GET", `?tag=${tag}`).then((r) => (r && r.box) || null);
const httpPost = (tag: string, kind: "summary" | "request" | "clear", box?: unknown) => http("POST", "", { tag, kind, box });

/** How long to wait for the direct (MQTT) connection before also using HTTPS. */
const DIRECT_WAIT_MS = 8000;
const HTTP_MIN_GAP_MS = 30000;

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
  void clearRetained(cur.code, "disabled");
  saveSettings({ ...cur, enabled: false });
  stopOwnerPublisher();
}

/** New code: the previous one stops working (useful if someone else got it). */
export function regenerateOwnerCode(): OwnerRemoteSettings {
  const cur = getOwnerRemoteSettings();
  void clearRetained(cur.code, "rotated");
  stopOwnerPublisher();
  const next = { ...cur, code: generateOwnerCode() };
  saveSettings(next);
  if (next.enabled) void startOwnerPublisher();
  return next;
}

/**
 * Replaces the retained summary of the old code with a sealed notice («this code was replaced» or
 * «turned off»), so whoever still opens the old link sees why no data arrive instead of waiting
 * forever. Only someone with the old code can read it; it carries no business data. v:2 so that
 * older viewers (which only accept v:1 summaries) simply ignore it.
 */
async function clearRetained(code: string, reason: OwnerClosedReason) {
  if (!code) return;
  try {
    const rc = await getRoomCrypto(code);
    const notice = JSON.stringify(sealMessage(rc, { v: 2, closed: reason, at: Date.now() }));
    void httpPost(rc.tag, "summary", JSON.parse(notice)).catch(() => undefined);
    const c = mqtt.connect(BROKER, { clientId: `cmo_c_${Math.random().toString(36).slice(2, 10)}`, clean: true, connectTimeout: 7000 });
    c.on("connect", () => c.publish(topics(rc).data, notice, { qos: 1, retain: true }, () => c.end(true)));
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
  let lastHttp = 0;
  const startedAt = Date.now();
  const publish = () => {
    try {
      const box = sealMessage(rc, buildOwnerSummary(getState()));
      const ok = () => saveSettings({ ...getOwnerRemoteSettings(), lastPublishedAt: Date.now() });
      if (client.connected) {
        client.publish(t.data, JSON.stringify(box), { qos: 1, retain: true }, (err) => !err && ok());
        return;
      }
      // Direct connection blocked or down: send it over HTTPS instead (at most every 30 s;
      // a change that comes sooner is sent when that time is up, not dropped)
      if (Date.now() - startedAt < DIRECT_WAIT_MS || !navigator.onLine) return;
      const wait = HTTP_MIN_GAP_MS - (Date.now() - lastHttp);
      if (wait > 0) return schedule(wait + 200);
      lastHttp = Date.now();
      httpPost(rc.tag, "summary", box).then(ok, (e) => console.warn("[DUEÑO] Envío por HTTPS falló", e));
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
  const firstFallback = window.setTimeout(() => !client.connected && publish(), DIRECT_WAIT_MS + 500);
  periodic = window.setInterval(publish, 5 * 60 * 1000);
  const onVisible = () => document.visibilityState === "visible" && schedule(1500);
  document.addEventListener("visibilitychange", onVisible);
  pub = {
    client,
    stop: () => {
      window.clearTimeout(timer);
      window.clearTimeout(firstFallback);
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
/** connecting · waiting (connected, no data yet) · ok · relay (using the HTTPS route) · error (nothing works) */
export type ViewerStatus = "connecting" | "waiting" | "ok" | "relay" | "error" | "rotated" | "disabled";
export type OwnerClosedReason = "rotated" | "disabled";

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
): Promise<{ stop: () => void; refresh: () => Promise<boolean> }> {
  onStatus("connecting");
  const rc = await getRoomCrypto(normalizeOwnerCode(code));
  const t = topics(rc);
  let stopped = false;
  let newest = 0;
  let got = false;
  let closed = false;
  let viaHttp = false;
  let httpFails = 0;
  const accept = (box: unknown) => {
    const s = openMessage(rc, box);
    // notice from the shop: this code was replaced or the feature was turned off
    if (s && s.v === 2 && (s.closed === "rotated" || s.closed === "disabled") && typeof s.at === "number") {
      if (s.at < newest) return false;
      newest = s.at;
      closed = true;
      onStatus(s.closed);
      return true;
    }
    if (!s || s.v !== 1 || s.generatedAt < newest) return false;
    newest = s.generatedAt;
    got = true;
    closed = false;
    onSummary(s as OwnerSummary);
    onStatus(viaHttp && !client.connected ? "relay" : "ok");
    return true;
  };

  const client = mqtt.connect(BROKER, {
    clientId: `cmo_v_${Math.random().toString(36).slice(2, 10)}`,
    clean: true,
    connectTimeout: 8000,
    reconnectPeriod: 10000,
  });
  client.on("connect", () => {
    client.subscribe(t.data, { qos: 1 }, () => {
      if (!got && !closed) onStatus("waiting");
      client.publish(t.req, JSON.stringify(sealMessage(rc, { type: "owner:request", at: Date.now() })), { qos: 0 });
    });
  });
  client.on("message", (topic, payload) => {
    if (topic !== t.data || !payload.length) return;
    try {
      accept(JSON.parse(payload.toString()));
    } catch {
      /* not ours */
    }
  });

  // HTTPS route: used when the direct connection does not work (e.g. a company firewall)
  const poll = async () => {
    if (stopped || client.connected) return;
    try {
      const box = await httpGetBox(rc.tag);
      httpFails = 0;
      if (stopped) return;
      if (!box || !accept(box)) {
        if (!got && !closed) onStatus("waiting");
      }
    } catch {
      httpFails++;
      if (!got && !closed && httpFails >= 2) onStatus("error");
    }
  };
  const startHttp = () => {
    if (stopped || client.connected || viaHttp) return;
    viaHttp = true;
    if (!closed) onStatus(got ? "relay" : "connecting");
    void poll();
  };
  const fallbackTimer = setTimeout(startHttp, DIRECT_WAIT_MS);
  const pollTimer = setInterval(() => viaHttp && void poll(), 30000);

  /**
   * Asks the shop for a fresh summary and waits for it. Resolves true when a newer summary arrived,
   * false after ~25 s without one (shop phone offline or app closed: the last summary stays shown).
   * Over HTTPS the shop needs a few seconds to answer, so the route is checked several times.
   */
  const refresh = (): Promise<boolean> => {
    const before = newest;
    if (client.connected) {
      client.publish(t.req, JSON.stringify(sealMessage(rc, { type: "owner:request", at: Date.now() })), { qos: 0 });
    } else {
      startHttp();
      void httpPost(rc.tag, "request", sealMessage(rc, { type: "owner:request", at: Date.now() })).catch(() => undefined);
    }
    return new Promise((resolve) => {
      const started = Date.now();
      const check = () => {
        if (stopped) return resolve(false);
        if (newest > before) return resolve(true);
        if (Date.now() - started >= 25000) return resolve(false);
        if (!client.connected) void poll();
        setTimeout(check, 3000);
      };
      setTimeout(check, 2500);
    });
  };

  return {
    stop: () => {
      stopped = true;
      clearTimeout(fallbackTimer);
      clearInterval(pollTimer);
      client.end(true);
    },
    refresh,
  };
}
