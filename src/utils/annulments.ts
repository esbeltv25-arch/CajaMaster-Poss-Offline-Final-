/**
 * Annulled sales in the cash closing (Informe Z).
 *
 * An annulled sale never counts as sold. If it was made in the SAME shift it simply drops out of the
 * totals. If it was made in an EARLIER shift (already closed) and the money was given back from the
 * drawer, that refund is subtracted from «Debe haber en la caja».
 */
import type { ClosingAnnulment, DailyClosing, Sale } from "../types";
import { roundCurrency } from "./currency";

/** Part of a sale that was paid in cash (in CUP). */
export function saleCashPart(s: { paymentMethod: string; total: number; cashPaid?: number }): number {
  const total = Number(s.total) || 0;
  if (s.paymentMethod === "mixed") return typeof s.cashPaid === "number" && s.cashPaid > 0 && s.cashPaid < total ? s.cashPaid : total;
  return s.paymentMethod === "cash" ? total : 0;
}

/** How far back the first closing of a device that has never closed may reach. */
export const FIRST_SHIFT_MAX_DAYS = 7;

function midnightOf(ts: number): number {
  const d = new Date(ts);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/**
 * Start of the current shift (what the next Informe Z covers): the moment of the last closing, even if
 * it was yesterday — a shift that crosses midnight, or a closing forgotten until the next morning,
 * keeps its sales. A device that has never closed starts at midnight of the day of its first sale of
 * the last 7 days (or today's midnight).
 */
export function currentShiftStart(
  closings: Pick<DailyClosing, "closedAt">[],
  now = Date.now(),
  sales?: Pick<Sale, "ts">[]
): number {
  const last = (closings || []).reduce((acc, c) => (c.closedAt <= now && c.closedAt > acc ? c.closedAt : acc), 0);
  if (last > 0) return last;
  const today = midnightOf(now);
  const floor = today - FIRST_SHIFT_MAX_DAYS * 86_400_000;
  const first = (sales || []).reduce((acc, s) => (s.ts >= floor && s.ts <= now && s.ts < acc ? s.ts : acc), Infinity);
  return Number.isFinite(first) ? Math.min(today, midnightOf(first)) : today;
}

/** True when a sale time belongs to the shift that starts at `start` (a closing time is exclusive). */
export function inShift(ts: number, start: number, closings: Pick<DailyClosing, "closedAt">[]): boolean {
  return (closings || []).some((c) => c.closedAt === start) ? ts > start : ts >= start;
}

/** True when the sale does not belong to the current shift (its money was counted in an earlier closing). */
export function saleFromEarlierShift(
  sale: Pick<Sale, "ts">,
  closings: Pick<DailyClosing, "closedAt">[],
  now = Date.now(),
  sales?: Pick<Sale, "ts">[]
): boolean {
  return !inShift(sale.ts, currentShiftStart(closings, now, sales), closings);
}

/**
 * The open shift still holds sales of an earlier day: the Z of that day was not made.
 * Returns the first such sale time, or null. From 05:00 on, so a bar open past midnight is not nagged.
 */
export function pendingClosingSince(
  state: { sales?: Pick<Sale, "ts" | "paymentStatus">[]; closings?: Pick<DailyClosing, "closedAt">[] },
  now = Date.now()
): number | null {
  if (new Date(now).getHours() < 5) return null;
  const closings = state.closings || [];
  const start = currentShiftStart(closings, now, state.sales);
  const today = midnightOf(now);
  let first = Infinity;
  for (const s of state.sales || []) {
    if (s.paymentStatus === "CANCELADO" || s.paymentStatus === "FALLIDO") continue;
    if (s.ts < today && s.ts < first && inShift(s.ts, start, closings)) first = s.ts;
  }
  return Number.isFinite(first) ? first : null;
}

/** Sales annulled during the shift that started at `periodStart` (exclusive) and ends at `until`. */
export function shiftAnnulments(sales: Sale[], periodStart: number, until = Date.now()): ClosingAnnulment[] {
  return (sales || [])
    .filter((s) => s.paymentStatus === "CANCELADO" && s.annulledAt && s.annulledAt > periodStart && s.annulledAt <= until)
    .sort((a, b) => (a.annulledAt || 0) - (b.annulledAt || 0))
    .map((s) => ({
      ticketNumber: s.ticketNumber,
      saleTs: s.ts,
      total: roundCurrency(Number(s.total) || 0),
      annulledAt: s.annulledAt as number,
      annulledBy: s.annulledBy,
      reason: s.annulReason,
      ...(s.refundedCash ? { refunded: roundCurrency(s.refundedCash) } : {}),
    }));
}

export function annulmentsRefundTotal(list: ClosingAnnulment[] | undefined): number {
  return roundCurrency((list || []).reduce((a, x) => a + (x.refunded || 0), 0));
}

const dt = (ts: number) => new Date(ts).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });

/** One readable line per annulment (used by the screen, texts, PDF and printer). */
export function annulmentLine(a: ClosingAnnulment, money: (n: number) => string): string {
  return (
    `Ticket #${a.ticketNumber} (venta del ${dt(a.saleTs)}) · ${money(a.total)} · anulada ${dt(a.annulledAt)}` +
    `${a.annulledBy ? " por " + a.annulledBy : ""}${a.reason ? " · " + a.reason : ""}` +
    (a.refunded ? ` · devuelto de la caja: ${money(a.refunded)}` : "")
  );
}

/**
 * Cash that should be in the drawer right now (CUP equivalent), the same rule as the closing:
 * opening fund + cash sales of the shift − cash expenses paid from the drawer − refunds already made.
 * The fund is not known until the closing, so the one of the last closing is used (1000 by default).
 */
export function estimateDrawerCash(
  state: {
    sales?: Sale[];
    closings?: DailyClosing[];
    expenses?: { fromCashDrawer?: boolean; paymentMethod?: string; currency?: string; createdAt: number; amount: number }[];
  },
  now = Date.now()
): number {
  const start = currentShiftStart(state.closings || [], now, state.sales);
  const last = [...(state.closings || [])].sort((a, b) => b.closedAt - a.closedAt)[0];
  const fund = last && typeof last.openingCash === "number" ? last.openingCash : 1000;
  const sales = (state.sales || [])
    .filter((s) => inShift(s.ts, start, state.closings || []) && s.ts <= now && s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO")
    .reduce((a, s) => a + saleCashPart(s), 0);
  const expenses = (state.expenses || [])
    .filter((e) => e.fromCashDrawer && e.paymentMethod === "cash" && (!e.currency || e.currency === "CUP") && inShift(e.createdAt, start, state.closings || []))
    .reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const refunds = annulmentsRefundTotal(shiftAnnulments(state.sales || [], start, now));
  return roundCurrency(fund + sales - expenses - refunds);
}
