import type { AppState } from "../types";
import { roundCurrency } from "./currency";

export type IPVRow = {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  invInicialCant: number;
  invInicialValor: number;
  entradasCant: number;
  entradasValor: number;
  mermasCant: number;
  mermasValor: number;
  dispVentaCant: number;
  dispVentaValor: number;
  invFinalCant: number;
  invFinalValor: number;
  vendidoCant: number;
  precioVenta: number;
  /** Today's sale price (to value the remaining stock); precioVenta is what was really charged */
  precioActual?: number;
  costoUnitario: number;
  importeVendido: number;
  costoTotal: number;
  costoPorVenta: number;
  gananciaBruta: number;
  margenPct: number;
};

export function generateIPVReport(
  state: AppState,
  fromTs: number,
  toTs: number
): IPVRow[] {
  return state.products.map((p) => {
    const cost = Number(p.cost) || 0;
    const price = Number(p.price) || 0;
    const sku = p.barcode || p.id.slice(0, 8).toUpperCase();

    // 1. Sales of this product strictly within period
    const validSalesInPeriod = state.sales.filter(
      (s) =>
        s.ts >= fromTs &&
        s.ts <= toTs &&
        s.paymentStatus !== "CANCELADO" &&
        s.paymentStatus !== "FALLIDO"
    );
    // Quantity AND the money really charged: each line at the price it was sold at (not today's
    // price), with the ticket's discount spread over its lines, so the IPV adds up to the tickets.
    let vendidoCant = 0;
    let importeReal = 0;
    for (const s of validSalesInPeriod) {
      const lines = s.items.filter((i) => i.productId === p.id);
      if (!lines.length) continue;
      const gross = s.items.reduce((a, i) => a + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
      const total = Number(s.total);
      const factor = gross > 0 && Number.isFinite(total) && total >= 0 ? total / gross : 1;
      for (const i of lines) {
        vendidoCant += Number(i.qty) || 0;
        importeReal += (Number(i.price) || 0) * (Number(i.qty) || 0) * factor;
      }
    }

    // 2. Replay this product's history in time order. Each event changes the stock:
    //    + entries (INITIAL, ENTRY, RETURN), − losses (LOSS), − valid sales, and «Ajuste Físico» /
    //    recount (ADJUST, PHYSICAL_COUNT) SETS the stock to the counted figure. Annulled sales are
    //    treated as never made, so their annulment returns are skipped too.
    //    Before the period this gives INV. INICIAL; inside it, the flows of the report.
    type Ev = { ts: number; kind: "in" | "loss" | "sale" | "set"; qty: number; unitCost?: number };
    const events: Ev[] = [];
    const productMovs = (state.movements || []).filter((m) => m.productId === p.id && m.ts <= toTs);
    for (const m of productMovs) {
      const q = Number(m.qty) || 0;
      if (m.type === "ENTRY" || m.type === "INITIAL" || (m.type === "RETURN" && !isAnnulReturn(m))) {
        events.push({ ts: m.ts, kind: "in", qty: q, unitCost: Number(m.unitCost) || undefined });
      } else if (m.type === "LOSS") {
        events.push({ ts: m.ts, kind: "loss", qty: q });
      } else if (m.type === "ADJUST" || m.type === "PHYSICAL_COUNT") {
        const next = Number(m.resultingStock);
        if (Number.isFinite(next)) events.push({ ts: m.ts, kind: "set", qty: next });
      }
    }
    for (const sale of state.sales) {
      if (sale.ts > toTs || sale.paymentStatus === "CANCELADO" || sale.paymentStatus === "FALLIDO") continue;
      for (const it of sale.items) if (it.productId === p.id) events.push({ ts: sale.ts, kind: "sale", qty: Number(it.qty) || 0 });
    }
    // Same instant: the product is created / stocked before it is counted or sold
    const order = { in: 0, set: 1, loss: 2, sale: 3 } as const;
    events.sort((a, b) => a.ts - b.ts || order[a.kind] - order[b.kind]);

    let stock = 0;
    let invInicialCant = 0;
    let entradasCant = 0;
    let entradasValorAcc = 0;
    let mermasCant = 0;
    let started = false;
    for (const e of events) {
      if (!started && e.ts >= fromTs) {
        invInicialCant = stock;
        started = true;
      }
      if (e.kind === "in") {
        // Sold more than was on record (negative here) but the live stock stopped at 0, and this entry
        // was added to 0. Do the same, or the IPV final stays below the real stock forever: the units
        // sold without stock count as an unrecorded entry. Until an entry arrives the negative stays
        // visible (red warning «vendido sin entrada registrada»).
        if (stock < 0) {
          if (started) {
            entradasCant += -stock;
            entradasValorAcc += -stock * cost;
          }
          stock = 0;
        }
        stock += e.qty;
        if (started) {
          entradasCant += e.qty;
          entradasValorAcc += e.qty * (e.unitCost || cost);
        }
      } else if (e.kind === "loss") {
        stock -= e.qty;
        if (started) mermasCant += e.qty;
      } else if (e.kind === "sale") {
        stock -= e.qty;
      } else {
        // Physical recount: the difference is a surplus (entry) or a shortage (loss) of the period
        const diff = e.qty - stock;
        stock = e.qty;
        if (started && diff > 0) {
          entradasCant += diff;
          entradasValorAcc += diff * cost;
        } else if (started && diff < 0) mermasCant += -diff;
      }
    }
    if (!started) invInicialCant = stock;

    // Products created on another device (no INITIAL row in this Kardex): part of their history
    // (creation, and before 1.6.39 also entries and edits made on the other device) never reached
    // this device, so a replay from 0 cannot rebuild it. Anchor on the live stock instead and work
    // backwards, like the Z inventory flow: final = live stock − what changed after the period.
    const allMovs = (state.movements || []).filter((m) => m.productId === p.id);
    if (allMovs.length > 0 && !allMovs.some((m) => m.type === "INITIAL")) {
      const delta = (m: (typeof allMovs)[number]): number => {
        const q = Number(m.qty) || 0;
        if (m.type === "ENTRY" || (m.type === "RETURN" && !isAnnulReturn(m))) return q;
        if (m.type === "LOSS") return -q;
        if (m.type === "ADJUST" || m.type === "PHYSICAL_COUNT") {
          const a = Number(m.previousStock), b = Number(m.resultingStock);
          return Number.isFinite(a) && Number.isFinite(b) ? b - a : 0;
        }
        return 0; // SALE rows: the sales list is used instead
      };
      let after = 0;
      for (const m of allMovs) if (m.ts > toTs) after += delta(m);
      for (const sale of state.sales) {
        if (sale.ts <= toTs || sale.paymentStatus === "CANCELADO" || sale.paymentStatus === "FALLIDO") continue;
        for (const it of sale.items) if (it.productId === p.id) after -= Number(it.qty) || 0;
      }
      let inQty = 0, inVal = 0, outQty = 0;
      for (const m of allMovs) {
        if (m.ts < fromTs || m.ts > toTs) continue;
        const d = delta(m);
        if (d > 0) {
          inQty += d;
          inVal += d * ((m.type === "ENTRY" ? Number(m.unitCost) : 0) || cost);
        } else if (d < 0) outQty += -d;
      }
      const finalAtEnd = (Number(p.stock) || 0) - after;
      entradasCant = inQty;
      entradasValorAcc = inVal;
      mermasCant = outQty;
      invInicialCant = finalAtEnd - inQty + outQty + vendidoCant;
    }

    // Old products with no recorded history at all: rebuild the initial stock from the live stock
    if (productMovs.length === 0 && !(state.movements || []).some((m) => m.productId === p.id)) {
      invInicialCant = Math.max(0, (Number(p.stock) || 0) + vendidoCant);
      entradasCant = 0;
      entradasValorAcc = 0;
      mermasCant = 0;
    }
    const round2 = (n: number) => Math.round(n * 100) / 100;
    invInicialCant = round2(invInicialCant);
    entradasCant = round2(entradasCant);
    mermasCant = round2(mermasCant);
    const entradasValor = roundCurrency(entradasValorAcc);
    const mermasValor = roundCurrency(mermasCant * cost);

    // 5. Fundamental Balance Equations:
    // [DISP. VENTA] = [INV. INICIAL] + [ENTRADAS]
    const dispVentaCant = invInicialCant + entradasCant;

    // [INV. FINAL] = [DISP. VENTA] - [MERMAS] - [VENDIDO]
    // Not rounded up to 0: a negative final stock means more was sold than was recorded as available
    const invFinalCant = dispVentaCant - mermasCant - vendidoCant;

    // 6. Financial valuations at unit cost and sale price
    const invInicialValor = roundCurrency(invInicialCant * cost);
    const dispVentaValor = roundCurrency(dispVentaCant * cost);
    const invFinalValor = roundCurrency(invFinalCant * cost);

    const importeVendido = vendidoCant > 0 ? roundCurrency(importeReal) : 0;
    // Price column: today's price, or the average price really charged when it differs
    const precioVenta = vendidoCant > 0 ? roundCurrency(importeVendido / vendidoCant) : price;
    const costoTotal = roundCurrency(vendidoCant * cost);
    const gananciaBruta = roundCurrency(importeVendido - costoTotal);
    const margenPct =
      importeVendido > 0 ? (gananciaBruta / importeVendido) * 100 : 0;
    const costoPorVenta =
      importeVendido > 0 ? roundCurrency(costoTotal / importeVendido) : 0;

    return {
      productId: p.id,
      sku,
      name: p.name,
      unit: p.unit || "u",
      invInicialCant,
      invInicialValor,
      entradasCant,
      entradasValor,
      mermasCant,
      mermasValor,
      dispVentaCant,
      dispVentaValor,
      invFinalCant,
      invFinalValor,
      vendidoCant,
      precioVenta,
      precioActual: price,
      costoUnitario: cost,
      importeVendido,
      costoTotal,
      costoPorVenta,
      gananciaBruta,
      margenPct,
    };
  });
}

/**
 * Goods returned to stock when a sale is annulled. The annulled sale no longer counts as sold,
 * so this return must not count as a new entry either (it would be counted twice).
 */
export function isAnnulReturn(m: { type: string; reason?: string }): boolean {
  return m.type === "RETURN" && String(m.reason || "").startsWith("Anulación ticket");
}
