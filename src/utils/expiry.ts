import type { Movement, Product } from "../types";

/**
 * Expiry dates per batch («lote»). Each entry (ENTRY / INITIAL) may carry an expiry date and a lot
 * number. How much of each batch is still on the shelf is derived from the current stock, assuming
 * the oldest units are sold first (FIFO): the stock is assigned to the newest entries first.
 * A batch written off as expired (LOSS with `lotRef`) no longer counts.
 */

export type StockLot = {
  /** Id of the entry movement. */
  entryId: string;
  productId: string;
  productName: string;
  productEmoji?: string;
  productImage?: string;
  unit: string;
  lot?: string;
  expiryDate: string;
  /** Units of this batch still in stock (estimated). */
  qty: number;
  /** Days until expiry: 0 = expires today, negative = already expired. */
  daysLeft: number;
  unitCost: number;
};

export const EXPIRY_DAYS_KEY = "cajamaster_expiry_days";
export const EXPIRY_DAY_OPTIONS = [3, 7, 15, 30];
export const DEFAULT_EXPIRY_DAYS = 7;

export function getExpiryAlertDays(): number {
  try {
    const n = Number(localStorage.getItem(EXPIRY_DAYS_KEY));
    return EXPIRY_DAY_OPTIONS.includes(n) ? n : DEFAULT_EXPIRY_DAYS;
  } catch {
    return DEFAULT_EXPIRY_DAYS;
  }
}

export function setExpiryAlertDays(n: number) {
  try {
    localStorage.setItem(EXPIRY_DAYS_KEY, String(n));
  } catch {
    /* ignore */
  }
}

/** Local calendar date «YYYY-MM-DD». */
export function localDateKey(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** Whole days from today (local) to the given «YYYY-MM-DD». */
export function daysUntil(expiryDate: string, now: Date = new Date()): number {
  const [y, m, d] = expiryDate.split("-").map(Number);
  if (!y || !m || !d) return Number.POSITIVE_INFINITY;
  const target = Date.UTC(y, m - 1, d);
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86_400_000);
}

/** «12/03/2027» */
export function formatExpiry(expiryDate: string): string {
  const [y, m, d] = expiryDate.split("-");
  return y && m && d ? `${d}/${m}/${y}` : expiryDate;
}

export function isValidExpiryDate(v: string | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(daysUntil(v));
}

/** «vence hoy», «vence en 3 días», «venció hace 2 días» */
export function describeDaysLeft(daysLeft: number): string {
  if (daysLeft === 0) return "vence hoy";
  if (daysLeft === 1) return "vence mañana";
  if (daysLeft > 1) return `vence en ${daysLeft} días`;
  if (daysLeft === -1) return "venció ayer";
  return `venció hace ${-daysLeft} días`;
}

const INCOMING = new Set(["ENTRY", "INITIAL", "RETURN"]);

/** Batches with an expiry date still in stock for one product, soonest first. */
export function productLots(product: Product, movements: Movement[], now: Date = new Date()): StockLot[] {
  const mine = movements.filter((m) => m.productId === product.id);
  const closed = new Set(mine.filter((m) => m.type === "LOSS" && m.lotRef).map((m) => m.lotRef!));
  const entries = mine
    .filter((m) => INCOMING.has(m.type) && m.qty > 0 && !closed.has(m.id))
    .sort((a, b) => b.ts - a.ts);
  let left = Math.max(0, product.stock || 0);
  const lots: StockLot[] = [];
  for (const e of entries) {
    if (left <= 0) break;
    const take = Math.min(e.qty, left);
    left -= take;
    if (take > 0 && isValidExpiryDate(e.expiryDate)) {
      lots.push({
        entryId: e.id,
        productId: product.id,
        productName: product.name,
        productEmoji: product.emoji,
        productImage: product.image || undefined,
        unit: product.unit,
        lot: e.lot || undefined,
        expiryDate: e.expiryDate,
        qty: take,
        daysLeft: daysUntil(e.expiryDate, now),
        unitCost: e.unitCost ?? product.cost,
      });
    }
  }
  return lots.sort((a, b) => a.daysLeft - b.daysLeft);
}

/** Batches that are expired or expire within `days`, soonest first. */
export function expiringLots(
  products: Product[],
  movements: Movement[],
  days: number,
  now: Date = new Date()
): StockLot[] {
  const withExpiry = new Set(movements.filter((m) => m.expiryDate).map((m) => m.productId));
  const out: StockLot[] = [];
  for (const p of products) {
    if (!withExpiry.has(p.id) || p.stock <= 0) continue;
    for (const l of productLots(p, movements, now)) if (l.daysLeft <= days) out.push(l);
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft || a.productName.localeCompare(b.productName));
}

/** Reason written on the LOSS movement when an expired batch is written off. */
export function expiryWriteOffReason(l: StockLot): string {
  return `Caducado${l.lot ? ` (lote ${l.lot})` : ""}, vence ${formatExpiry(l.expiryDate)}`;
}
