/**
 * Sales reconciliation between the Caja Central and its terminals.
 *
 * A terminal sends a tiny summary of its sales («sales:digest»): one short code per day of the last
 * days. The Caja Central compares it with its own sales and, for every day that differs, sends that
 * day's sales («sales:batch»). This repairs sales or annulments that did not reach the terminal
 * (it was offline, it was paired later…) without sending the whole history every time.
 */
import type { Sale } from "../types";

/** Days covered: the current month's report plus a margin. */
export const RECONCILE_DAYS = 35;
/** Sales per «sales:batch» message (keeps every message small for the public relays). */
export const BATCH_SIZE = 30;

/** Local calendar day of a timestamp, e.g. "2026-12-10". */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function windowStart(now = Date.now()): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (RECONCILE_DAYS - 1));
  return d.getTime();
}

/** What has to match on both devices: the sale and whether it was annulled. */
function saleState(s: Sale): string {
  // X = annulled, P = waiting for a digital payment (Transfermóvil / EnZona SMS), V = valid and paid
  return `${s.id}|${s.paymentStatus === "CANCELADO" ? "X" : s.paymentStatus === "PENDIENTE" ? "P" : "V"}`;
}

/** FNV-1a 32 bits, as 8 hex characters. */
function fnv(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

/** Sales of the window grouped by day. */
export function salesByDay(sales: Sale[], exclude: Set<string> = new Set(), now = Date.now()): Map<string, Sale[]> {
  const from = windowStart(now);
  const out = new Map<string, Sale[]>();
  for (const s of sales || []) {
    if (!s || !s.id || !(s.ts >= from) || exclude.has(s.id)) continue;
    const k = dayKey(s.ts);
    const arr = out.get(k);
    if (arr) arr.push(s);
    else out.set(k, [s]);
  }
  return out;
}

/** One code per day: "<number of sales>:<hash>". Days without sales are left out. */
export function digestByDay(sales: Sale[], exclude: Set<string> = new Set(), now = Date.now()): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, arr] of salesByDay(sales, exclude, now)) {
    const states = arr.map(saleState).sort();
    out[k] = `${arr.length}:${fnv(states.join(","))}`;
  }
  return out;
}

/** Days whose code differs (including days only one side has), oldest first. */
export function differingDays(a: Record<string, string>, b: Record<string, string>): string[] {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  return [...keys].filter((k) => (a || {})[k] !== (b || {})[k]).sort();
}

/** The sale without heavy fields (product photos), for sending. */
export function lightSale(s: Sale): Sale {
  if (!Array.isArray(s.items) || !s.items.some((it: any) => it && it.image)) return s;
  return { ...s, items: s.items.map(({ image: _img, ...it }: any) => it) };
}

export function chunk<T>(arr: T[], size = BATCH_SIZE): T[][] {
  if (!arr.length) return [[]];
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}
