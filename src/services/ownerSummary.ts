/**
 * Summary of the business for the owner abroad («modo dueño a distancia»).
 * Small (a few KB), computed from the local data; it travels encrypted.
 */
import type { AppState, Sale } from "../types";
import { roundCurrency } from "../utils/currency";
import { buildRigMonth, dayKey } from "../utils/rig";
import { getRigSettings } from "../store";

export interface OwnerSummary {
  v: 1;
  generatedAt: number;
  business: string;
  rates: Record<string, number>;
  today: PeriodBlock & { date: string; cash: number; transfer: number; expenses: number };
  week: PeriodBlock;
  month: PeriodBlock & { label: string; expenses: number; profit: number; taxes: number };
  days: { date: string; sales: number; expenses: number }[];
  topProducts: { name: string; emoji?: string; qty: number; unit: string; revenue: number }[];
  lowStock: { name: string; emoji?: string; stock: number; unit: string; min: number }[];
  sellers: { name: string; sales: number; tickets: number }[];
  lastClosing: { date: string; closedAt: number; totalSales: number; countedCash: number; discrepancy: number; cashier?: string } | null;
  inventory: { units: number; cost: number; value: number };
  openTables: { count: number; amount: number };
  lastSaleAt: number | null;
  // --- long-term statistics (optional: older shop versions don't send them) ---
  /** Last 12 months, oldest first. ym = "YYYY-MM". */
  months?: { ym: string; sales: number; expenses: number; profit: number; tickets: number }[];
  /** This month, by how customers paid (CUP). */
  payMonth?: { cash: number; transfermovil: number; enzona: number; transfer: number };
  /** This month, sales by product category (top 5 + «Otras»). */
  catMonth?: { name: string; sales: number }[];
  /** Last 90 days: sales by weekday (0 = Monday) and by hour of the day. */
  weekday?: number[];
  hours?: number[];
  /** What was actually collected in each currency (amounts in that currency, not converted). */
  currencies?: { today: Record<string, number>; month: Record<string, number> };
}

interface PeriodBlock {
  sales: number;
  tickets: number;
  cogs: number; // cost of the goods sold
}

const valid = (s: Sale) => s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO";
const cashPart = (s: Sale) => {
  const t = Number(s.total) || 0;
  if (s.paymentMethod === "cash") return t;
  if (s.paymentMethod === "mixed") return typeof s.cashPaid === "number" && s.cashPaid > 0 && s.cashPaid < t ? s.cashPaid : t;
  return 0;
};

function block(sales: Sale[]): PeriodBlock {
  return {
    sales: roundCurrency(sales.reduce((a, s) => a + (Number(s.total) || 0), 0)),
    tickets: sales.length,
    cogs: roundCurrency(sales.reduce((a, s) => a + s.items.reduce((b, it) => b + (Number(it.cost) || 0) * (Number(it.qty) || 0), 0), 0)),
  };
}

export function buildOwnerSummary(state: AppState, now = new Date()): OwnerSummary {
  const sales = (state.sales || []).filter(valid);
  const today = dayKey(now);
  const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
  const startWeek = new Date(startOfDay); startWeek.setDate(startWeek.getDate() - 6);
  const startMonth = new Date(now.getFullYear(), now.getMonth(), 1);

  const todays = sales.filter((s) => s.ts >= startOfDay.getTime());
  const weeks = sales.filter((s) => s.ts >= startWeek.getTime());
  const monthSales = sales.filter((s) => s.ts >= startMonth.getTime());

  const rig = buildRigMonth(state, now.getFullYear(), now.getMonth(), getRigSettings());
  const todayRig = rig.days.find((d) => d.date === today);

  // last 14 days (may cross into the previous month)
  const days: OwnerSummary["days"] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(startOfDay); d.setDate(d.getDate() - i);
    const k = dayKey(d);
    const next = new Date(d); next.setDate(next.getDate() + 1);
    const daySales = sales.filter((s) => s.ts >= d.getTime() && s.ts < next.getTime());
    const exp = (state.expenses || []).filter((e) => e.date === k).reduce((a, e) => a + e.amount, 0);
    days.push({ date: k, sales: roundCurrency(daySales.reduce((a, s) => a + (Number(s.total) || 0), 0)), expenses: roundCurrency(exp) });
  }

  const prodMap = new Map<string, { name: string; emoji?: string; qty: number; unit: string; revenue: number }>();
  for (const s of monthSales) for (const it of s.items) {
    const cur = prodMap.get(it.productId) || { name: it.name, emoji: it.emoji, qty: 0, unit: it.unit, revenue: 0 };
    cur.qty += Number(it.qty) || 0;
    cur.revenue += (Number(it.price) || 0) * (Number(it.qty) || 0);
    prodMap.set(it.productId, cur);
  }
  const emojiOf = new Map((state.products || []).map((p) => [p.id, (p as any).emoji as string | undefined]));
  const topProducts = [...prodMap.entries()]
    .map(([id, p]) => ({ ...p, emoji: p.emoji || emojiOf.get(id), revenue: roundCurrency(p.revenue) }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const lowStock = (state.products || [])
    .filter((p) => (p as any).active !== false && p.stock <= p.lowStockAlert)
    .sort((a, b) => a.stock - b.stock)
    .slice(0, 10)
    .map((p) => ({ name: p.name, emoji: (p as any).emoji, stock: p.stock, unit: p.unit, min: p.lowStockAlert }));

  const sellerMap = new Map<string, { name: string; sales: number; tickets: number }>();
  for (const s of todays) {
    const n = s.sellerName || "Sin usuario";
    const cur = sellerMap.get(n) || { name: n, sales: 0, tickets: 0 };
    cur.sales += Number(s.total) || 0; cur.tickets += 1;
    sellerMap.set(n, cur);
  }

  const lc = [...(state.closings || [])].sort((a, b) => b.closedAt - a.closedAt)[0];
  const inv = (state.products || []).reduce(
    (a, p) => ({ units: a.units + Math.max(0, p.stock), cost: a.cost + Math.max(0, p.stock) * (p.cost || 0), value: a.value + Math.max(0, p.stock) * (p.price || 0) }),
    { units: 0, cost: 0, value: 0 }
  );
  const open = (state.openAccounts || []).filter((a) => (a.items || []).length > 0);
  const openAmount = open.reduce((a, acc) => a + (acc.items || []).reduce((b: number, it: any) => b + (Number(it.price) || 0) * (Number(it.qty) || 0), 0), 0);
  // ---- long-term statistics ----
  const settings = getRigSettings();
  const months: NonNullable<OwnerSummary["months"]> = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const r = i === 0 ? rig : buildRigMonth(state, d.getFullYear(), d.getMonth(), settings);
    months.push({
      ym: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      sales: roundCurrency(r.totalIngresos),
      expenses: roundCurrency(r.totalGastos),
      profit: roundCurrency(r.utilidad),
      tickets: r.totalTickets,
    });
  }
  const payMonth = { cash: 0, transfermovil: 0, enzona: 0, transfer: 0 };
  for (const s of monthSales) {
    const t = Number(s.total) || 0;
    const c = cashPart(s);
    payMonth.cash += c;
    const rest = t - c;
    if (s.paymentMethod === "enzona") payMonth.enzona += rest;
    else if (s.paymentMethod === "transfer") payMonth.transfer += rest;
    else payMonth.transfermovil += rest; // transfermovil and the non-cash part of mixed payments
  }
  (Object.keys(payMonth) as (keyof typeof payMonth)[]).forEach((k) => (payMonth[k] = roundCurrency(payMonth[k])));

  const catOf = new Map((state.products || []).map((p) => [p.id, p.category || "Sin categoría"]));
  const catMap = new Map<string, number>();
  for (const s of monthSales) for (const it of s.items) {
    const c = catOf.get(it.productId) || "Sin categoría";
    catMap.set(c, (catMap.get(c) || 0) + (Number(it.price) || 0) * (Number(it.qty) || 0));
  }
  const cats = [...catMap.entries()].sort((a, b) => b[1] - a[1]);
  const catMonth = cats.slice(0, 5).map(([name, v]) => ({ name, sales: roundCurrency(v) }));
  const otherCats = cats.slice(5).reduce((a, [, v]) => a + v, 0);
  if (otherCats > 0) catMonth.push({ name: "Otras", sales: roundCurrency(otherCats) });

  const since90 = new Date(startOfDay); since90.setDate(since90.getDate() - 89);
  const weekday = [0, 0, 0, 0, 0, 0, 0];
  const hours = new Array(24).fill(0);
  for (const s of sales) {
    if (s.ts < since90.getTime()) continue;
    const d = new Date(s.ts);
    const t = Number(s.total) || 0;
    weekday[(d.getDay() + 6) % 7] += t;
    hours[d.getHours()] += t;
  }

  // Amount collected in each currency as charged (a USD sale counts as its USD amount)
  const byCurrency = (list: Sale[]) => {
    const out: Record<string, number> = {};
    for (const s of list) {
      const cur = s.currency || "CUP";
      const rate = cur === "CUP" ? 1 : Number(s.exchangeRate) || Number((state.rates as any)?.[cur]) || 0;
      const amount = cur === "CUP" ? Number(s.total) || 0 : rate > 0 ? (Number(s.total) || 0) / rate : 0;
      out[cur] = (out[cur] || 0) + amount;
    }
    for (const k of Object.keys(out)) out[k] = Math.round(out[k] * 100) / 100;
    return out;
  };

  const tb = block(todays);
  const mb = block(monthSales);

  return {
    v: 1,
    generatedAt: now.getTime(),
    business: state.business?.name || "Mi negocio",
    rates: { ...(state.rates as any) },
    today: {
      ...tb,
      date: today,
      cash: roundCurrency(todays.reduce((a, s) => a + cashPart(s), 0)),
      transfer: roundCurrency(todays.reduce((a, s) => a + (Number(s.total) || 0) - cashPart(s), 0)),
      expenses: roundCurrency(todayRig ? todayRig.gastos : 0),
    },
    week: block(weeks),
    month: { ...mb, label: rig.label, expenses: rig.totalGastos, profit: rig.utilidad, taxes: rig.totalTaxes },
    days,
    topProducts,
    lowStock,
    sellers: [...sellerMap.values()].map((x) => ({ ...x, sales: roundCurrency(x.sales) })).sort((a, b) => b.sales - a.sales),
    lastClosing: lc
      ? { date: lc.date, closedAt: lc.closedAt, totalSales: lc.totalSales, countedCash: lc.countedCash, discrepancy: lc.cashDiscrepancy, cashier: lc.cashier }
      : null,
    inventory: { units: inv.units, cost: roundCurrency(inv.cost), value: roundCurrency(inv.value) },
    openTables: { count: open.length, amount: roundCurrency(openAmount) },
    lastSaleAt: sales.length ? sales.reduce((m, s) => Math.max(m, s.ts), 0) : null,
    months,
    payMonth,
    catMonth,
    weekday: weekday.map(roundCurrency),
    hours: hours.map(roundCurrency),
    currencies: { today: byCurrency(todays), month: byCurrency(monthSales) },
  };
}
