/**
 * Registro de Ingresos y Gastos (RIG) for TCP / small businesses.
 * Monthly summary built from the app's sales, the expenses entered by the user
 * and (optionally) the stock purchases registered in Stock. Amounts in CUP.
 * The tax lines are an ESTIMATE with percentages the user can edit.
 */
import type { AppState, Expense, ExpenseCategoryId, RigSettings } from "../types";
import { roundCurrency } from "./currency";

export const EXPENSE_CATEGORIES: { id: ExpenseCategoryId; label: string; emoji: string }[] = [
  { id: "mercancia", label: "Mercancías para vender", emoji: "📦" },
  { id: "materias_primas", label: "Materias primas e insumos", emoji: "🧂" },
  { id: "combustible", label: "Combustible", emoji: "⛽" },
  { id: "electricidad_agua_gas", label: "Electricidad, agua y gas", emoji: "💡" },
  { id: "arrendamiento", label: "Alquiler del local o equipos", emoji: "🏠" },
  { id: "salarios", label: "Salarios y trabajadores contratados", emoji: "👥" },
  { id: "transporte", label: "Transporte y fletes", emoji: "🚚" },
  { id: "reparaciones", label: "Reparaciones y mantenimiento", emoji: "🔧" },
  { id: "comunicaciones", label: "Teléfono e internet", emoji: "📶" },
  { id: "tributos", label: "Impuestos y tasas pagados", emoji: "🏛️" },
  { id: "seguridad_social", label: "Seguridad social", emoji: "🛡️" },
  { id: "otros", label: "Otros gastos", emoji: "🧾" },
];

export function expenseCategory(id: ExpenseCategoryId) {
  return EXPENSE_CATEGORIES.find((c) => c.id === id) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => dayKey(new Date());

export interface RigDay {
  date: string; // YYYY-MM-DD
  day: number;
  ingresos: number;
  ingresosEfectivo: number;
  ingresosTransferencia: number;
  tickets: number;
  gastos: number; // expenses entered + stock purchases (if included)
  compras: number; // stock purchases part
  resultado: number;
}

export interface RigTaxResult {
  label: string;
  percent: number;
  base: "ingresos" | "utilidad" | "salarios";
  baseAmount: number;
  exempt: number;
  amount: number;
}

export const baseLabel = (b: RigTaxResult["base"]) =>
  b === "ingresos" ? "los ingresos" : b === "utilidad" ? "la utilidad" : "los salarios";

export interface RigMonth {
  year: number;
  month: number; // 0-11
  label: string; // "noviembre de 2026"
  days: RigDay[];
  totalIngresos: number;
  totalEfectivo: number;
  totalTransferencia: number;
  totalTickets: number;
  totalGastos: number;
  totalCompras: number;
  utilidad: number;
  byCategory: { id: ExpenseCategoryId; label: string; emoji: string; amount: number; count: number }[];
  expenses: Expense[];
  withoutReceipt: number; // amount of expenses without receipt
  /** % of the entered expenses backed by a receipt (null when there are none) */
  documentedPct: number | null;
  totalSalarios: number;
  taxes: RigTaxResult[];
  totalTaxes: number;
}

function cashPart(s: { paymentMethod: string; total: number; cashPaid?: number }): number {
  const total = Number(s.total) || 0;
  if (s.paymentMethod === "cash") return total;
  if (s.paymentMethod === "mixed") {
    return typeof s.cashPaid === "number" && s.cashPaid > 0 && s.cashPaid < total ? s.cashPaid : total;
  }
  return 0;
}

export function buildRigMonth(state: AppState, year: number, month: number, settings: RigSettings): RigMonth {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const days: RigDay[] = [];
  const index = new Map<string, RigDay>();
  for (let d = 1; d <= daysInMonth; d++) {
    const date = dayKey(new Date(year, month, d));
    const row: RigDay = { date, day: d, ingresos: 0, ingresosEfectivo: 0, ingresosTransferencia: 0, tickets: 0, gastos: 0, compras: 0, resultado: 0 };
    days.push(row);
    index.set(date, row);
  }

  for (const s of state.sales || []) {
    if (s.paymentStatus === "CANCELADO" || s.paymentStatus === "FALLIDO") continue;
    const row = index.get(dayKey(new Date(s.ts)));
    if (!row) continue;
    const total = Number(s.total) || 0;
    const cash = cashPart(s);
    row.ingresos += total;
    row.ingresosEfectivo += cash;
    row.ingresosTransferencia += total - cash;
    row.tickets += 1;
  }

  const expenses = (state.expenses || []).filter((e) => index.has(e.date));
  const catMap = new Map<ExpenseCategoryId, { amount: number; count: number }>();
  let withoutReceipt = 0;
  for (const e of expenses) {
    const row = index.get(e.date)!;
    row.gastos += e.amount;
    const c = catMap.get(e.category) || { amount: 0, count: 0 };
    c.amount += e.amount;
    c.count += 1;
    catMap.set(e.category, c);
    if (!e.hasReceipt) withoutReceipt += e.amount;
  }

  if (settings.includeStockPurchases) {
    for (const m of state.movements || []) {
      if (m.type !== "ENTRY") continue;
      const row = index.get(dayKey(new Date(m.ts)));
      if (!row) continue;
      const cost = Number(m.totalCost ?? (Number(m.qty) || 0) * (Number(m.unitCost) || 0)) || 0;
      if (cost <= 0) continue;
      row.compras += cost;
      row.gastos += cost;
      const c = catMap.get("mercancia") || { amount: 0, count: 0 };
      c.amount += cost;
      c.count += 1;
      catMap.set("mercancia", c);
    }
  }

  for (const r of days) {
    r.ingresos = roundCurrency(r.ingresos);
    r.ingresosEfectivo = roundCurrency(r.ingresosEfectivo);
    r.ingresosTransferencia = roundCurrency(r.ingresosTransferencia);
    r.gastos = roundCurrency(r.gastos);
    r.compras = roundCurrency(r.compras);
    r.resultado = roundCurrency(r.ingresos - r.gastos);
  }

  const sum = (f: (r: RigDay) => number) => roundCurrency(days.reduce((a, r) => a + f(r), 0));
  const totalIngresos = sum((r) => r.ingresos);
  const totalGastos = sum((r) => r.gastos);
  const utilidad = roundCurrency(totalIngresos - totalGastos);

  const totalSalarios = roundCurrency(catMap.get("salarios")?.amount || 0);
  const taxes: RigTaxResult[] = settings.taxes
    .filter((t) => t.enabled && t.percent > 0)
    .map((t) => {
      const raw = t.base === "ingresos" ? totalIngresos : t.base === "salarios" ? totalSalarios : Math.max(0, utilidad);
      const exempt = Math.max(0, Number(t.exemptMonthly) || 0);
      const baseAmount = roundCurrency(Math.max(0, raw - exempt));
      return { label: t.label, percent: t.percent, base: t.base, baseAmount, exempt, amount: roundCurrency((baseAmount * t.percent) / 100) };
    })
    .filter((t) => t.base !== "salarios" || totalSalarios > 0);
  const enteredTotal = expenses.reduce((a, e) => a + e.amount, 0);

  return {
    year,
    month,
    label: `${MONTHS_ES[month]} de ${year}`,
    days,
    totalIngresos,
    totalEfectivo: sum((r) => r.ingresosEfectivo),
    totalTransferencia: sum((r) => r.ingresosTransferencia),
    totalTickets: days.reduce((a, r) => a + r.tickets, 0),
    totalGastos,
    totalCompras: sum((r) => r.compras),
    utilidad,
    byCategory: EXPENSE_CATEGORIES.filter((c) => catMap.has(c.id)).map((c) => ({
      ...c,
      amount: roundCurrency(catMap.get(c.id)!.amount),
      count: catMap.get(c.id)!.count,
    })),
    expenses: [...expenses].sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt)),
    withoutReceipt: roundCurrency(withoutReceipt),
    documentedPct: enteredTotal > 0 ? Math.round(((enteredTotal - withoutReceipt) / enteredTotal) * 100) : null,
    totalSalarios,
    taxes,
    totalTaxes: roundCurrency(taxes.reduce((a, t) => a + t.amount, 0)),
  };
}

/** CSV (semicolon separated, opens well in Excel in Spanish) with the daily register and the expense list. */
export function rigToCsv(rig: RigMonth, businessName: string): string {
  const n = (v: number) => v.toFixed(2).replace(".", ",");
  const q = (s: string) => `"${String(s).replace(/"/g, '""')}"`;
  const lines: string[] = [];
  lines.push(q(`Registro de Ingresos y Gastos — ${businessName} — ${rig.label}`));
  lines.push("");
  lines.push(["Día", "Ingresos (CUP)", "Efectivo", "Transferencia", "Tickets", "Gastos (CUP)", "De ellos compras de mercancía", "Resultado"].map(q).join(";"));
  for (const r of rig.days) {
    lines.push([r.date, n(r.ingresos), n(r.ingresosEfectivo), n(r.ingresosTransferencia), String(r.tickets), n(r.gastos), n(r.compras), n(r.resultado)].join(";"));
  }
  lines.push(["TOTAL", n(rig.totalIngresos), n(rig.totalEfectivo), n(rig.totalTransferencia), String(rig.totalTickets), n(rig.totalGastos), n(rig.totalCompras), n(rig.utilidad)].join(";"));
  lines.push("");
  lines.push(q("Gastos por concepto"));
  for (const c of rig.byCategory) lines.push([q(c.label), n(c.amount)].join(";"));
  lines.push("");
  lines.push(["Fecha", "Concepto", "Descripción", "Proveedor", "Forma de pago", "Comprobante", "Importe (CUP)"].map(q).join(";"));
  for (const e of rig.expenses) {
    lines.push(
      [e.date, q(expenseCategory(e.category).label), q(e.description), q(e.supplier || ""), e.paymentMethod === "cash" ? "Efectivo" : "Transferencia", e.hasReceipt ? "Sí" : "No", n(e.amount)].join(";")
    );
  }
  if (rig.taxes.length) {
    lines.push("");
    lines.push(q("Tributos estimados (revisar con la ONAT o un contador)"));
    for (const t of rig.taxes)
      lines.push([q(`${t.label} (${t.percent}% de ${baseLabel(t.base)}${t.exempt ? `, menos ${t.exempt} CUP exentos` : ""})`), n(t.amount)].join(";"));
  }
  return "﻿" + lines.join("\r\n");
}
