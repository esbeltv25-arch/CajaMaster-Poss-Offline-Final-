/**
 * elTOQUE exchange rates (Cuban informal market) — https://eltoque.com/tasas-de-cambio-cuba
 *
 * Official API v2: GET https://tasas.eltoque.com/v2/tasas  (Authorization: Bearer <token>); the old
 * v1 (/v1/trmi) is used as a fallback with the same key. Since December 2026 elTOQUE no longer
 * publishes a representative MLC rate (almost no offers), so MLC is always a manual rate.
 *  - One token per integrated application, requested for free at https://tasas-token.eltoque.com/
 *  - Limits: 60 requests/minute per token.
 *  - Terms: cite elTOQUE as the source; rates are REFERENTIAL; do not share the token.
 *
 * The API does not send CORS headers, so a browser page cannot call it directly.
 * In the Android APK the request goes through the native HTTP layer (CapacitorHttp),
 * which is not subject to CORS. On the web it is attempted and fails gracefully.
 *
 * Rates are always optional: without token or internet the app keeps the last rates.
 */
import { Capacitor, CapacitorHttp } from "@capacitor/core";
import type { ExchangeRates } from "../types";

export type RateCurrency = "USD" | "EUR" | "MLC";
export const RATE_CURRENCIES: RateCurrency[] = ["USD", "EUR", "MLC"];

export const ELTOQUE_API_URL = "https://tasas.eltoque.com/v2/tasas";
export const ELTOQUE_API_URL_V1 = "https://tasas.eltoque.com/v1/trmi";
/** Currencies whose rate elTOQUE still publishes (MLC is manual: elTOQUE dropped it). */
export const ELTOQUE_AUTO: RateCurrency[] = ["USD", "EUR"];
export const isElToqueCurrency = (c: RateCurrency) => ELTOQUE_AUTO.includes(c);

/** Other rates elTOQUE publishes (Zelle, CAD, MXN, Clásica, crypto…): shown for reference only. */
export interface ExtraRate {
  code: string;
  name?: string;
  value: number;
  /** «mediana» (enough offers) or «ema» (moving average: few offers). */
  calc?: string;
}
/** Same-site server route that calls elTOQUE for the web version (see src/relay/eltoqueRelayCore). */
export const ELTOQUE_WEB_PROXY = "/api/eltoque";
export const ELTOQUE_TOKEN_FORM_URL = "https://tasas-token.eltoque.com/";
export const ELTOQUE_PAGE_URL = "https://eltoque.com/tasas-de-cambio-cuba";
const AUTO_INTERVAL_MS = 3 * 60 * 60 * 1000; // every 3 hours
const STORAGE_KEY = "cajamaster_rates_sync_v1";

export interface RateSyncSettings {
  /** Token entered by the user in Ajustes (optional if the build includes one). */
  token: string;
  /** Update automatically when the app opens (and every 3 h) if there is internet. */
  autoUpdate: boolean;
  /** Per currency: follow elTOQUE (+ offset) or keep the manual value. */
  modes: Record<RateCurrency, "eltoque" | "manual">;
  /** CUP added to the elTOQUE rate (negative = below the estimate). */
  offsets: Record<RateCurrency, number>;
  /** Last values received from elTOQUE. */
  last?: {
    fetchedAt: number;
    values: Partial<Record<RateCurrency, number>>;
    sourceDate?: string;
    via?: "elTOQUE" | "servidor";
    /** How elTOQUE calculated USD / EUR (v2 only). */
    calc?: Partial<Record<RateCurrency, string>>;
    /** Other currencies elTOQUE published, for reference (v2 only). */
    extras?: ExtraRate[];
    /** Values elTOQUE sent that were not believable and were NOT applied (see screenRates). */
    rejected?: RejectedRate[];
  };
}

export type RejectedRate = { currency: RateCurrency; value: number; kept?: number };

/** No foreign currency is worth fewer CUP than this in Cuba: a lower value is a data error. */
export const MIN_PLAUSIBLE_RATE = 50;
/** A real rate does not halve or double between two updates: a bigger jump is a data error. */
const MAX_JUMP = 2;
/** A previous elTOQUE value older than this is not used for the jump check. */
const MAX_REFERENCE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export const isPlausibleRate = (n: number | undefined): n is number =>
  typeof n === "number" && isFinite(n) && n >= MIN_PLAUSIBLE_RATE;
const plausible = (n: number | undefined): n is number => typeof n === "number" && isFinite(n) && n >= MIN_PLAUSIBLE_RATE;

/**
 * Filters out values that cannot be real (e.g. elTOQUE showing 1 MLC = 18 CUP in December 2026):
 * below MIN_PLAUSIBLE_RATE, or less than half / more than double the previous good value. Those are
 * not applied; the previous rate is kept and Ajustes shows a warning.
 */
export function screenRates(
  values: Partial<Record<RateCurrency, number>>,
  previous: Partial<Record<RateCurrency, number>> = {},
  current: Partial<Record<string, number>> = {}
): { accepted: Partial<Record<RateCurrency, number>>; rejected: RejectedRate[] } {
  const accepted: Partial<Record<RateCurrency, number>> = {};
  const rejected: RejectedRate[] = [];
  for (const c of RATE_CURRENCIES) {
    const v = values[c];
    if (v === undefined) continue;
    // Compare only with a previous elTOQUE value. The rate in use may be the factory default or a
    // manual one, far from today's market (a new install started at 350 CUP while elTOQUE said 970).
    const ref = plausible(previous[c]) ? previous[c] : undefined;
    const ok = plausible(v) && (ref === undefined || (v >= ref / MAX_JUMP && v <= ref * MAX_JUMP));
    if (ok) accepted[c] = v;
    else rejected.push({ currency: c, value: v, ...(plausible(current[c]) ? { kept: current[c] } : {}) });
  }
  return { accepted, rejected };
}

export const DEFAULT_RATE_SYNC: RateSyncSettings = {
  token: "",
  autoUpdate: true,
  modes: { USD: "eltoque", EUR: "eltoque", MLC: "manual" },
  offsets: { USD: 0, EUR: 0, MLC: 0 },
};

export function getRateSyncSettings(): RateSyncSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return {
        ...DEFAULT_RATE_SYNC,
        ...p,
        // MLC is always manual now (elTOQUE no longer publishes it); its current value is kept
        modes: { ...DEFAULT_RATE_SYNC.modes, ...(p.modes || {}), MLC: "manual" },
        offsets: { ...DEFAULT_RATE_SYNC.offsets, ...(p.offsets || {}) },
      };
    }
  } catch {}
  return { ...DEFAULT_RATE_SYNC, modes: { ...DEFAULT_RATE_SYNC.modes }, offsets: { ...DEFAULT_RATE_SYNC.offsets } };
}

export function saveRateSyncSettings(update: Partial<RateSyncSettings>): RateSyncSettings {
  const next = { ...getRateSyncSettings(), ...update };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

/** Token from Ajustes, or the one compiled into this build (VITE_ELTOQUE_TOKEN, never committed). */
export function getEffectiveToken(settings = getRateSyncSettings()): string {
  const built = (import.meta as any).env?.VITE_ELTOQUE_TOKEN || "";
  return (settings.token || built || "").trim();
}

/**
 * Does a CajaMaster server hold its own elTOQUE key (secret ELTOQUE_TOKEN)? Then the rates can
 * be updated without typing a key. Asks the same-site server (web) and api.cajamasterpos.com.
 * A «yes» is remembered for the session; a failed check is retried next time.
 */
let serverKeyKnown = false;
export async function hasServerToken(get: HttpGet = httpGet): Promise<boolean> {
  if (serverKeyKnown) return true;
  for (const base of serverBases()) {
    try {
      const r = await get(`${base}?check=1`, { Accept: "application/json" }, 6000);
      if (r.status === 200 && r.data && r.data.serverKey === true) {
        serverKeyKnown = true;
        return true;
      }
    } catch {
      /* try the next one */
    }
  }
  return false;
}

export function hasBuiltInToken(): boolean {
  return Boolean(((import.meta as any).env?.VITE_ELTOQUE_TOKEN || "").trim());
}

export interface ParsedRates {
  values: Partial<Record<RateCurrency, number>>;
  sourceDate?: string;
  calc?: Partial<Record<RateCurrency, string>>;
  extras?: ExtraRate[];
}

const num = (v: any) => {
  const n = typeof v === "string" ? parseFloat(v) : v;
  return typeof n === "number" && isFinite(n) && n > 0 ? n : undefined;
};

/**
 * Extracts USD / EUR (CUP per unit) from the API response, v2 or v1:
 *  - v2: {fecha, hora, tasas: [{moneda, nombre, tipo, valor, calculo}, …]} — the list may change
 *    (only USD and EUR are guaranteed), so each currency is looked up by «moneda».
 *  - v1: {tasas: {USD, ECU, MLC, …}, date, hour, minutes} — the euro is "ECU".
 * MLC is ignored: elTOQUE says its value is no longer representative.
 */
export function parseElToqueResponse(json: any): ParsedRates {
  const values: Partial<Record<RateCurrency, number>> = {};
  if (json && Array.isArray(json.tasas)) {
    const calc: Partial<Record<RateCurrency, string>> = {};
    const extras: ExtraRate[] = [];
    for (const t of json.tasas) {
      if (!t || typeof t !== "object") continue;
      const code = String(t.moneda || "").toUpperCase().trim();
      const value = num(t.valor);
      if (!code || !value) continue;
      const cur: RateCurrency | null = code === "USD" ? "USD" : code === "EUR" || code === "ECU" ? "EUR" : null;
      if (cur) {
        values[cur] = value;
        if (t.calculo) calc[cur] = String(t.calculo);
      } else if (code !== "MLC") {
        extras.push({ code, name: t.nombre ? String(t.nombre) : undefined, value, calc: t.calculo ? String(t.calculo) : undefined });
      }
    }
    const sourceDate = json.fecha ? `${String(json.fecha)}${json.hora ? ` ${String(json.hora).slice(0, 5)}` : ""}` : undefined;
    return { values, sourceDate, ...(Object.keys(calc).length ? { calc } : {}), ...(extras.length ? { extras: extras.slice(0, 20) } : {}) };
  }
  const obj = json && typeof json === "object" ? (json.tasas && typeof json.tasas === "object" ? json.tasas : json) : {};
  const usd = num(obj.USD);
  const eur = num(obj.ECU) ?? num(obj.EUR);
  if (usd) values.USD = usd;
  if (eur) values.EUR = eur;
  let sourceDate: string | undefined;
  if (json?.date) {
    sourceDate = String(json.date) + (json.hour !== undefined ? ` ${String(json.hour).padStart(2, "0")}:${String(json.minutes ?? 0).padStart(2, "0")}` : "");
  }
  return { values, sourceDate };
}

/** «mediana» / «ema» in words for the screen. */
export function calcLabel(calc?: string): string {
  const c = String(calc || "").toLowerCase();
  if (!c) return "";
  if (c.includes("median")) return "mediana";
  if (c.includes("ema") || c.includes("media")) return "media móvil (pocas ofertas)";
  return c;
}

export interface FetchResult {
  ok: boolean;
  values?: Partial<Record<RateCurrency, number>>;
  sourceDate?: string;
  error?: string;
}

// ---------------------------------------------------------------------------
// Getting the rates: elTOQUE directly first; if that fails (blocked in Cuba, no key, bad key,
// elTOQUE down…) through CajaMaster's servers, which call elTOQUE from outside Cuba.
// ---------------------------------------------------------------------------

/** CajaMaster API on Cloudflare (api-worker/). Reachable from Cuba. */
export const CAJAMASTER_API_ELTOQUE = "https://api.cajamasterpos.com/eltoque";

export type HttpGet = (url: string, headers: Record<string, string>, timeoutMs: number) => Promise<{ status: number; data: any }>;

/** GET with native HTTP in the APK (no CORS) and fetch in the browser. Throws on network errors. */
export const httpGet: HttpGet = async (url, headers, timeoutMs) => {
  if (Capacitor.isNativePlatform()) {
    const res = await CapacitorHttp.get({ url, headers, connectTimeout: timeoutMs, readTimeout: timeoutMs });
    let data: any = res.data;
    if (typeof data === "string") {
      try {
        data = JSON.parse(data);
      } catch {
        data = null;
      }
    }
    return { status: res.status, data };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers, signal: controller.signal, cache: "no-store" });
    const isJson = (res.headers.get("content-type") || "").includes("json");
    return { status: isJson ? res.status : res.status === 200 ? 404 : res.status, data: isJson ? await res.json().catch(() => null) : null };
  } finally {
    clearTimeout(timer);
  }
};

/** Our servers, in order: the site's own (web/desktop on Vercel) and Cloudflare. */
function serverBases(): string[] {
  return Capacitor.isNativePlatform() ? [CAJAMASTER_API_ELTOQUE] : [ELTOQUE_WEB_PROXY, CAJAMASTER_API_ELTOQUE];
}

export type RatesVia = "elTOQUE" | "servidor";

export interface FetchResult {
  ok: boolean;
  values?: Partial<Record<RateCurrency, number>>;
  sourceDate?: string;
  error?: string;
  /** Where the rates came from: elTOQUE directly or a CajaMaster server */
  via?: RatesVia;
  calc?: Partial<Record<RateCurrency, string>>;
  extras?: ExtraRate[];
  /** No server could be reached at all: most likely there is no internet (the Android WebView
   *  reports navigator.onLine = true even in airplane mode, so this is the reliable signal) */
  offline?: boolean;
}

type Attempt = ({ kind: "ok" } & ParsedRates) | { kind: "auth" | "nokey" | "limit" | "net" | "bad" };

async function attempt(get: HttpGet, url: string, token: string | null, timeoutMs: number): Promise<Attempt> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;
  let r: { status: number; data: any };
  try {
    r = await get(url, headers, timeoutMs);
  } catch {
    return { kind: "net" };
  }
  if (r.status === 401 || r.status === 403 || r.status === 422) return { kind: "auth" };
  if (r.status === 400) return { kind: "nokey" };
  if (r.status === 429) return { kind: "limit" };
  if (r.status < 200 || r.status >= 300) return { kind: "net" };
  const parsed = parseElToqueResponse(r.data);
  if (!Object.keys(parsed.values).length) return { kind: "bad" };
  return { kind: "ok", ...parsed };
}

/**
 * Gets the rates. Never throws. Order:
 *  1. elTOQUE directly with the key (APK only: browsers are blocked by CORS).
 *  2. CajaMaster servers with THEIR key (no key leaves the phone).
 *  3. CajaMaster servers with the user's key, if the server has none.
 */
export async function fetchElToqueRates(
  token = getEffectiveToken(),
  opts: { get?: HttpGet; native?: boolean } = {}
): Promise<FetchResult> {
  const get = opts.get || httpGet;
  const native = opts.native ?? Capacitor.isNativePlatform();
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return { ok: false, offline: true, error: "Sin conexión a internet. Se mantienen las últimas tasas." };
  }
  const tried: Attempt["kind"][] = [];

  if (native && token) {
    // v2 first; v1 (same key) if v2 does not work
    let a = await attempt(get, ELTOQUE_API_URL, token, 8000);
    if (a.kind !== "ok" && a.kind !== "limit") {
      const b = await attempt(get, ELTOQUE_API_URL_V1, token, 8000);
      if (b.kind === "ok" || a.kind === "net") a = b;
    }
    if (a.kind === "ok") return { ok: true, values: a.values, sourceDate: a.sourceDate, calc: a.calc, extras: a.extras, via: "elTOQUE" };
    tried.push(a.kind);
  }

  const bases = native ? [CAJAMASTER_API_ELTOQUE] : [ELTOQUE_WEB_PROXY, CAJAMASTER_API_ELTOQUE];
  for (const base of bases) {
    // the server tries elTOQUE v2 and then v1, so it may need a little longer
    let a = await attempt(get, base, null, 16000);
    if (a.kind === "nokey" && token) a = await attempt(get, base, token, 16000);
    if (a.kind === "ok") return { ok: true, values: a.values, sourceDate: a.sourceDate, calc: a.calc, extras: a.extras, via: "servidor" };
    tried.push(a.kind);
  }

  if (tried.includes("limit")) return { ok: false, error: "Demasiadas consultas a elTOQUE. Inténtalo en un minuto." };
  if (tried.includes("auth")) return { ok: false, error: "La clave de elTOQUE no es válida o ha caducado, y el servidor de CajaMaster no pudo darte las tasas." };
  if (!token && tried.every((k) => k === "nokey" || k === "net") && tried.includes("nokey")) {
    return { ok: false, error: "Falta la clave de la API de elTOQUE (Ajustes → Moneda y tipos de cambio)." };
  }
  if (tried.length && tried.every((k) => k === "net")) {
    return {
      ok: false,
      offline: true,
      error: "📡 Sin conexión a internet (no responde ni elTOQUE ni el servidor de CajaMaster). Se mantienen las tasas actuales; si necesitas cambiar una, pásala a «Manual» y pulsa «Guardar y aplicar tasas».",
    };
  }
  return {
    ok: false,
    error: "No se pudo conectar ni con elTOQUE ni con el servidor de CajaMaster. Revisa la conexión; se mantienen las últimas tasas.",
  };
}

/** Rates to apply: elTOQUE value + offset for currencies in "eltoque" mode; current value otherwise. */
export function computeAppliedRates(
  current: ExchangeRates,
  settings: RateSyncSettings,
  values = settings.last?.values || {}
): ExchangeRates {
  const next: ExchangeRates = { ...current, CUP: 1 };
  for (const c of ELTOQUE_AUTO) {
    const base = values[c];
    if (settings.modes[c] === "eltoque" && plausible(base)) {
      next[c] = Math.max(1, Math.round((base + (Number(settings.offsets[c]) || 0)) * 100) / 100);
    }
  }
  return next;
}

/**
 * Fetches and applies elTOQUE rates. `force` ignores the 3-hour interval.
 * `apply` receives the new rates (the store action), so this module does not import the store.
 */
export async function updateRatesFromElToque(
  currentRates: ExchangeRates,
  apply: (rates: ExchangeRates) => void,
  force = false
): Promise<FetchResult & { applied?: ExchangeRates; skipped?: boolean; rejected?: RejectedRate[] }> {
  const settings = getRateSyncSettings();
  if (!force) {
    if (!settings.autoUpdate) return { ok: false, skipped: true };
    if (!ELTOQUE_AUTO.some((c) => settings.modes[c] === "eltoque")) return { ok: false, skipped: true };
    if (settings.last && Date.now() - settings.last.fetchedAt < AUTO_INTERVAL_MS) return { ok: false, skipped: true };
    if (!getEffectiveToken(settings) && !(await hasServerToken())) return { ok: false, skipped: true };
  }
  const res = await fetchElToqueRates(getEffectiveToken(settings));
  if (!res.ok || !res.values) return res;
  const prevValues = settings.last?.values || {};
  // An old elTOQUE value (app not opened for a month) is no reference for today's jump check
  const recent = !!settings.last && Date.now() - settings.last.fetchedAt < MAX_REFERENCE_AGE_MS;
  const { accepted, rejected } = screenRates(res.values, recent ? prevValues : {}, currentRates as any);
  // Rejected currencies keep their previous good elTOQUE value (an implausible old one is dropped)
  const kept: Partial<Record<RateCurrency, number>> = {};
  for (const c of ELTOQUE_AUTO) if (plausible(prevValues[c])) kept[c] = prevValues[c];
  const updated = saveRateSyncSettings({
    last: {
      fetchedAt: Date.now(),
      values: { ...kept, ...accepted },
      sourceDate: res.sourceDate,
      via: res.via,
      ...(res.calc ? { calc: res.calc } : {}),
      ...(res.extras ? { extras: res.extras } : {}),
      ...(rejected.length ? { rejected } : {}),
    },
  });
  const applied = computeAppliedRates(currentRates, updated);
  apply(applied);
  return { ...res, applied, rejected };
}

/** Currencies that follow elTOQUE but whose rate in use is not believable (to warn in Ajustes). */
export function implausibleRatesInUse(rates: Partial<Record<string, number>>, settings = getRateSyncSettings()): RateCurrency[] {
  return RATE_CURRENCIES.filter((c) => settings.modes[c] === "eltoque" && rates[c] !== undefined && !plausible(rates[c]));
}
