/**
 * One single source for the money lines of the Informe Z, so the screen, WhatsApp, Telegram,
 * e-mail and PDF all show exactly the same figures in the same order:
 *
 *   Fondo inicial + Ventas en efectivo − Gastos pagados de la caja − Devoluciones pagadas de la caja
 *   = Debe haber en la caja
 */
import type { DailyClosing, ExchangeRates } from "../types";
import { cashByCurrencyLines, formatCurrency, roundCurrency } from "./currency";
import { inventoryFlowTextLines } from "./inventoryFlow";
import { annulmentLine } from "./annulments";

export function zExpectedCash(c: DailyClosing): number {
  return c.expectedCash ?? roundCurrency(c.openingCash + c.cashSales + (c.lateCashCollections || 0) - (c.cashExpenses || 0) - (c.cashRefunds || 0));
}

/**
 * «Turno: desde las 09:55 hasta las 16:04» (or «desde el inicio del día»), so each Z says what it covers.
 * A shift that spans two days shows the dates: «Turno: desde el 09/12 18:00 hasta el 10/12 02:05».
 */
export function zShiftText(c: Pick<DailyClosing, "periodStart" | "closedAt">): string {
  if (!c.periodStart) return "";
  const hm = (ts: number) => new Date(ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
  const dm = (ts: number) => {
    const d = new Date(ts);
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  const start = new Date(c.periodStart);
  if (start.toDateString() !== new Date(c.closedAt).toDateString()) {
    return `Turno: desde el ${dm(c.periodStart)} ${hm(c.periodStart)} hasta el ${dm(c.closedAt)} ${hm(c.closedAt)}`;
  }
  const fromMidnight = start.getHours() === 0 && start.getMinutes() === 0 && start.getSeconds() === 0;
  return `Turno: ${fromMidnight ? "desde el inicio del día (00:00)" : `desde las ${hm(c.periodStart)}`} hasta las ${hm(c.closedAt)}`;
}

/** «2026-12-10» → «10/12/2026» (anything else is returned as it is). */
export function zDate(iso: string | undefined): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : iso || "";
}

const localKey = (ts: number) => {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

/** True when the Z was closed on a later day than the date it is filed under (forgotten closing). */
export function zClosedLater(c: Pick<DailyClosing, "date" | "closedAt">): boolean {
  return !!c.date && !!c.closedAt && localKey(c.closedAt) !== c.date;
}

/**
 * Date line of the Z. Normal day: «Fecha: 14/12/2026 • Hora: 14:52».
 * Shift that was closed days later: «Fecha del turno: 10/12/2026 • Cerrado el 14/12/2026 a las 14:39»,
 * so nobody reads it as «the 10th at 14:39».
 */
export function zDateText(c: Pick<DailyClosing, "date" | "closedAt">, withSeconds = false, sep = " • "): string {
  const time = new Date(c.closedAt).toLocaleTimeString("es-ES", withSeconds ? undefined : { hour: "2-digit", minute: "2-digit" });
  if (zClosedLater(c)) return `Fecha del turno: ${zDate(c.date)}${sep}Cerrado el ${zDate(localKey(c.closedAt))} a las ${time}`;
  return `Fecha: ${zDate(c.date)}${sep}Hora: ${time}`;
}

/** «Cerrado: 14/12/2026 14:39» value for the printer / Excel when the closing came later. */
export function zClosedAtText(c: Pick<DailyClosing, "date" | "closedAt">): string {
  const time = new Date(c.closedAt).toLocaleTimeString("es-ES");
  return zClosedLater(c) ? `${zDate(localKey(c.closedAt))} ${time}` : time;
}

export type ZRow = { label: string; value: string; strong?: boolean };

/** Sales of the shift (all payment methods). */
export function zSalesRows(c: DailyClosing, rates?: ExchangeRates): ZRow[] {
  const f = (n: number) => formatCurrency(n, "CUP", rates);
  return [
    { label: "Ventas en efectivo", value: f(c.cashSales) },
    { label: "Ventas por transferencia", value: f(c.transferSales) },
    ...(c.pendingCashSales ? [{ label: "Efectivo por cobrar (pedidos a domicilio)", value: f(c.pendingCashSales) }] : []),
    { label: "TOTAL VENDIDO", value: f(c.totalSales), strong: true },
    { label: "Tickets emitidos", value: String(c.totalTickets) },
  ];
}

/** The cash drawer, step by step. */
export function zCashRows(c: DailyClosing, rates?: ExchangeRates): ZRow[] {
  const f = (n: number) => formatCurrency(n, "CUP", rates);
  const rows: ZRow[] = [
    { label: "Fondo inicial (había al abrir)", value: f(c.openingCash) },
    { label: "+ Ventas en efectivo", value: f(c.cashSales) },
  ];
  if (c.lateCashCollections) rows.push({ label: "+ Cobros de pedidos a domicilio de turnos anteriores", value: f(c.lateCashCollections) });
  if (c.cashExpenses) rows.push({ label: "- Gastos pagados de la caja", value: f(c.cashExpenses) });
  if (c.cashRefunds) rows.push({ label: "- Devoluciones pagadas de la caja", value: f(c.cashRefunds) });
  rows.push({ label: "= Debe haber en la caja", value: f(zExpectedCash(c)), strong: true });
  rows.push({ label: `Contado${c.cashByCurrency?.length ? " (equiv. CUP)" : ""}`, value: f(c.countedCash) });
  rows.push({ label: "Diferencia", value: zDiscrepancyText(c, rates), strong: true });
  return rows;
}

export function zDiscrepancyText(c: DailyClosing, rates?: ExchangeRates): string {
  const d = roundCurrency(c.cashDiscrepancy);
  if (Math.abs(d) < 0.01) return `${formatCurrency(0, "CUP", rates)} (cuadra)`;
  return `${d > 0 ? "+" : "-"}${formatCurrency(Math.abs(d), "CUP", rates)} (${d > 0 ? "sobra" : "falta"})`;
}

/** Body lines shared by the WhatsApp/e-mail and Telegram texts (Markdown-style bold with *). */
export function zReportBodyLines(c: DailyClosing, rates?: ExchangeRates, sep = "--------------------------------"): string[] {
  const row = (r: ZRow) => (r.strong ? `• *${r.label}:* ${r.value}` : `• ${r.label}: ${r.value}`);
  const lines: string[] = [`💰 *VENTAS DEL TURNO:*`, ...zSalesRows(c, rates).map(row), sep, `💵 *CAJA (EFECTIVO):*`, ...zCashRows(c, rates).map(row)];
  cashByCurrencyLines(c.cashByCurrency).forEach((l) => lines.push(`   ◦ ${l}`));

  if (c.billCounts && Object.keys(c.billCounts).length > 0) {
    const bills = Object.entries(c.billCounts)
      .map(([v, n]) => ({ value: Number(v), count: Number(n) }))
      .filter((b) => b.count > 0)
      .sort((a, b) => b.value - a.value);
    if (bills.length) {
      lines.push(sep, `💵 *BILLETES CONTADOS (CUP):*`);
      bills.forEach((b) => lines.push(`• ${b.count} × ${b.value.toLocaleString("es-ES")} = ${formatCurrency(b.count * b.value, "CUP", rates)}`));
    }
  }

  if (c.annulments?.length) {
    lines.push(sep, `🚫 *VENTAS ANULADAS EN EL TURNO (${c.annulments.length}):*`);
    c.annulments.forEach((a) => lines.push(`• ${annulmentLine(a, (n) => formatCurrency(n, "CUP", rates))}`));
  }

  const flow = inventoryFlowTextLines(c.inventoryFlow);
  if (flow.length) lines.push(sep, ...flow);

  if (c.counts && c.counts.length > 0) {
    lines.push(sep, `📦 *CONTEO FÍSICO DEL INVENTARIO:*`);
    lines.push(`• Unidades contadas: ${c.inventoryUnitsCounted}`);
    lines.push(`• Valor al costo: ${formatCurrency(c.inventoryTotalCost, "CUP", rates)}`);
    lines.push(`• Valor a la venta: ${formatCurrency(c.inventoryTotalValue, "CUP", rates)}`);
  }

  if (c.notes) lines.push(sep, `📝 *Observaciones:* ${c.notes}`);
  return lines;
}
