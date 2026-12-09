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

/**
 * Start of the current shift, the same rule as the cash closing: the last closing made today, or
 * midnight if there was none today.
 */
export function currentShiftStart(closings: Pick<DailyClosing, "closedAt">[], now = Date.now()): number {
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  const startOfDay = midnight.getTime();
  return (closings || []).reduce((acc, c) => (c.closedAt >= startOfDay && c.closedAt > acc ? c.closedAt : acc), startOfDay);
}

/** True when the sale does not belong to the current shift (so its money is not in today's totals). */
export function saleFromEarlierShift(sale: Pick<Sale, "ts">, closings: Pick<DailyClosing, "closedAt">[], now = Date.now()): boolean {
  return sale.ts <= currentShiftStart(closings, now);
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
  const start = currentShiftStart(state.closings || [], now);
  const last = [...(state.closings || [])].sort((a, b) => b.closedAt - a.closedAt)[0];
  const fund = last && typeof last.openingCash === "number" ? last.openingCash : 1000;
  const sales = (state.sales || [])
    .filter((s) => s.ts > start && s.ts <= now && s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO")
    .reduce((a, s) => a + saleCashPart(s), 0);
  const expenses = (state.expenses || [])
    .filter((e) => e.fromCashDrawer && e.paymentMethod === "cash" && (!e.currency || e.currency === "CUP") && e.createdAt > start)
    .reduce((a, e) => a + (Number(e.amount) || 0), 0);
  const refunds = annulmentsRefundTotal(shiftAnnulments(state.sales || [], start, now));
  return roundCurrency(fund + sales - expenses - refunds);
}
