/**
 * Kardex rows for sales that reach a terminal from the Caja Central in a «sales:batch».
 *
 * Those sales do not touch the terminal's stock: the stock arrives separately with the Caja
 * Central's catalogue and was recorded as «Existencia actualizada desde otro equipo» (ADJUST).
 * Left like that, the Kardex shows an adjustment instead of the sale, and the Z inventory flow
 * counts the sale twice (sold + negative adjustment), which inflates «Había al empezar».
 *
 * The two halves are joined here, whatever order they arrive in:
 *  - sale first   → a pending SALE row (stock not changed yet), completed when the stock arrives;
 *  - stock first  → the negative sync ADJUST is turned into the SALE row (the rest stays ADJUST).
 */
import type { Movement, Product, Sale } from "../types";

/** Device clocks can differ: a sync adjustment up to this long «before» the sale still matches. */
const CLOCK_SLACK_MS = 15 * 60 * 1000;

export const isSyncAdjust = (m: Movement) => m.type === "ADJUST" && typeof m.id === "string" && m.id.startsWith("msync_");
const decrement = (m: Movement) => (Number(m.previousStock) || 0) - (Number(m.resultingStock) || 0);
const validSale = (s: Sale) => s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO";

function saleRow(sale: Sale, it: Sale["items"][number], p: Partial<Product> | undefined, prev: number, next: number, pending: boolean): Movement {
  const unitCost = Number(p?.cost ?? (it as any).cost) || 0;
  return {
    id: `m_sale_${sale.id}_${it.productId}_${Math.random().toString(36).slice(2, 7)}`,
    ts: sale.ts || Date.now(),
    productId: it.productId,
    productName: p?.name || it.name,
    productEmoji: p?.emoji,
    productCategory: p?.category,
    productUnit: p?.unit || it.unit,
    type: "SALE",
    qty: Number(it.qty) || 0,
    previousStock: prev,
    resultingStock: next,
    unitCost,
    totalCost: unitCost * (Number(it.qty) || 0),
    user: sale.sellerName || "Otro equipo",
    saleId: sale.id,
    ticketNumber: sale.ticketNumber,
    reason: `Venta Ticket #${sale.ticketNumber}`,
    notes: pending
      ? `Venta hecha en otro equipo - Ticket #${sale.ticketNumber} (la existencia llega con la sincronización)`
      : `Venta hecha en otro equipo - Ticket #${sale.ticketNumber}`,
    ...(pending ? { syncPending: true } : {}),
  };
}

/**
 * Adds the Kardex rows of sales merged from the Caja Central. Returns the new movements list.
 * With `allowPending` false (repair of old data) only existing sync adjustments are converted.
 */
export function linkMergedSales(movements: Movement[], sales: Sale[], products: Product[], allowPending = true): Movement[] {
  let movs = movements;
  const inKardex = new Set(movements.map((m) => m.saleId).filter(Boolean));
  // Repair mode: nothing to do without sync adjustments, and only sales after the first one matter
  let firstSync = Infinity;
  for (const m of movements) if (isSyncAdjust(m) && m.ts < firstSync) firstSync = m.ts;
  if (!allowPending && firstSync === Infinity) return movements;
  for (const sale of sales) {
    if (!sale || !validSale(sale) || !Array.isArray(sale.items)) continue;
    if (inKardex.has(sale.id)) continue; // already in the Kardex
    if (!allowPending && (sale.ts || 0) < firstSync - 40 * 86400000) continue;
    inKardex.add(sale.id);
    for (const it of sale.items) {
      const qty = Number(it.qty) || 0;
      if (!it.productId || qty <= 0) continue;
      const p = products.find((x) => x.id === it.productId);
      if (!p && allowPending) continue;
      // Earliest negative sync adjustment after the sale that can hold this quantity
      const candidates = movs
        .filter((m) => m.productId === it.productId && isSyncAdjust(m) && decrement(m) >= qty && m.ts >= (sale.ts || 0) - CLOCK_SLACK_MS)
        .sort((a, b) => a.ts - b.ts);
      const adj = candidates[0];
      if (adj) {
        const prev = Number(adj.previousStock) || 0;
        const row = saleRow(sale, it, p || { name: adj.productName, emoji: adj.productEmoji, category: adj.productCategory, unit: adj.productUnit, cost: adj.unitCost }, prev, prev - qty, false);
        const left = decrement(adj) - qty;
        movs = movs.flatMap((m) => {
          if (m !== adj) return [m];
          if (left <= 0) return [];
          return [{ ...m, previousStock: prev - qty, qty: left, totalCost: (m.unitCost || 0) * left }];
        });
        movs = [row, ...movs];
      } else if (allowPending && p) {
        movs = [saleRow(sale, it, p, p.stock, p.stock, true), ...movs];
      }
    }
  }
  return movs;
}

/**
 * A stock value arrived from another device. Pending sale rows of that product take the
 * decrease first; only what is left becomes a sync adjustment. Returns the updated movements
 * and the stock the remaining adjustment starts from.
 */
export function settlePendingSales(movements: Movement[], productId: string, prevStock: number, nextStock: number): { movements: Movement[]; prev: number } {
  let cur = Number(prevStock) || 0;
  if (!(nextStock < cur)) return { movements, prev: cur };
  const pending = movements.filter((m) => m.productId === productId && m.type === "SALE" && (m as any).syncPending).sort((a, b) => a.ts - b.ts);
  if (!pending.length) return { movements, prev: cur };
  const done = new Map<Movement, Movement>();
  for (const m of pending) {
    const q = Number(m.qty) || 0;
    if (cur - q < nextStock) break;
    const { syncPending: _x, ...rest } = m as any;
    done.set(m, { ...rest, previousStock: cur, resultingStock: cur - q, notes: `Venta hecha en otro equipo - Ticket #${m.ticketNumber}` });
    cur -= q;
  }
  if (!done.size) return { movements, prev: Number(prevStock) || 0 };
  return { movements: movements.map((m) => done.get(m) || m), prev: cur };
}
