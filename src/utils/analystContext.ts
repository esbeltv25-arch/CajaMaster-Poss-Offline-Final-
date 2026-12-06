/**
 * Extra context for the «Analista con IA»: how and when the shop sells, what it spends and how
 * the previous period went. With only the product table, every answer looked the same.
 */
import type { AppState, Sale } from "../types";
import type { AnalystExtras } from "../services/geminiService";
import { generateIPVReport } from "./ipv";
import { EXPENSE_CATEGORIES } from "./rig";

const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const PAY_LABEL: Record<string, string> = {
  cash: "efectivo",
  transfermovil: "Transfermóvil",
  enzona: "EnZona",
  transfer: "transferencia",
  mixed: "mixto",
};
const valid = (s: Sale) => s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO";
const r2 = (n: number) => Math.round(n * 100) / 100;

function localDayTs(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, (m || 1) - 1, d || 1).getTime();
}

function grouped(entries: Array<[string, number]>, order?: string[]) {
  const map = new Map<string, { total: number; count: number }>();
  for (const [k, v] of entries) {
    const cur = map.get(k) || { total: 0, count: 0 };
    cur.total += v;
    cur.count++;
    map.set(k, cur);
  }
  const rows = [...map.entries()].map(([label, v]) => ({ label, total: r2(v.total), count: v.count }));
  return order ? rows.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label)) : rows.sort((a, b) => b.total - a.total);
}

export function buildAnalystExtras(state: AppState, fromTs: number, toTs: number): AnalystExtras {
  const sales = (state.sales || []).filter((s) => valid(s) && s.ts >= fromTs && s.ts <= toTs);

  const payments = grouped(sales.map((s) => [PAY_LABEL[s.paymentMethod] || String(s.paymentMethod), Number(s.total) || 0])).map(
    ({ label, total }) => ({ label, total })
  );
  const byWeekday = grouped(
    sales.map((s) => [WEEKDAYS[new Date(s.ts).getDay()], Number(s.total) || 0]),
    WEEKDAYS
  );
  const byHour = grouped(
    sales.map((s) => {
      const h = new Date(s.ts).getHours();
      return [`${String(h).padStart(2, "0")}:00–${String(h + 1).padStart(2, "0")}:00`, Number(s.total) || 0];
    })
  ).slice(0, 4);

  const expenses = (state.expenses || []).filter((e) => {
    const t = localDayTs(e.date);
    return t + 86400000 > fromTs && t <= toTs; // the expense's day overlaps the period
  });
  const byCat = grouped(
    expenses.map((e) => [EXPENSE_CATEGORIES.find((c) => c.id === e.category)?.label || String(e.category), Number(e.amount) || 0])
  ).map(({ label, total }) => ({ label, total }));
  const totalExpenses = r2(expenses.reduce((a, e) => a + (Number(e.amount) || 0), 0));

  let previous: AnalystExtras["previous"];
  if (fromTs > 0 && toTs > fromTs) {
    const len = Math.min(toTs, Date.now()) - fromTs;
    const pFrom = fromTs - len;
    const pTo = fromTs - 1;
    const pSales = (state.sales || []).filter((s) => valid(s) && s.ts >= pFrom && s.ts <= pTo);
    if (pSales.length) {
      const rows = generateIPVReport(state, pFrom, pTo);
      previous = {
        label: `del ${new Date(pFrom).toLocaleDateString("es-ES")} al ${new Date(pTo).toLocaleDateString("es-ES")}`,
        totalSales: r2(rows.reduce((a, r) => a + r.importeVendido, 0)),
        grossProfit: r2(rows.reduce((a, r) => a + r.gananciaBruta, 0)),
        salesCount: pSales.length,
      };
    }
  }

  return { salesCount: sales.length, payments, byWeekday, byHour, expenses: byCat, totalExpenses, previous };
}
