/**
 * Daily inventory flow for the cash closing (Informe Z): for each product, how much there was at the
 * start of the shift, how much came in, was sold, was lost, was adjusted, and how much is left.
 *
 *   inicial + entradas − vendido − mermas ± ajustes = final
 *
 * «final» is the system stock at the moment of closing (before the physical count, which is shown
 * separately as «contado» when the user counted that product).
 */
import type { AppState, InventoryFlowItem, Movement, Sale } from "../types";
import { isAnnulReturn } from "./ipv";

const valid = (s: Sale) => s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO";
const r3 = (n: number) => Math.round(n * 1000) / 1000;

export function computeInventoryFlow(
  state: Pick<AppState, "products" | "sales" | "movements">,
  sinceTs: number,
  untilTs: number = Date.now(),
  physical?: Record<string, number>
): InventoryFlowItem[] {
  const inPeriod = (ts: number) => ts >= sinceTs && ts <= untilTs;
  const movs = (state.movements || []).filter((m: Movement) => inPeriod(m.ts));
  const sales = (state.sales || []).filter((s) => valid(s) && inPeriod(s.ts));

  const sold = new Map<string, number>();
  for (const s of sales) for (const it of s.items) sold.set(it.productId, (sold.get(it.productId) || 0) + (Number(it.qty) || 0));

  // Annulment returns are skipped (the annulled sale is not counted as sold either), except when
  // the sale was made before this shift: then the goods really came back during the shift.
  const lateAnnul = new Map<string, number>();
  for (const s of state.sales || []) {
    if (s.paymentStatus !== "CANCELADO" || !s.annulledAt || s.ts >= sinceTs || !inPeriod(s.annulledAt)) continue;
    for (const it of s.items) lateAnnul.set(it.productId, (lateAnnul.get(it.productId) || 0) + (Number(it.qty) || 0));
  }

  const rows: InventoryFlowItem[] = [];
  for (const p of state.products || []) {
    let entradas = lateAnnul.get(p.id) || 0;
    let mermas = 0;
    let ajustes = 0;
    for (const m of movs) {
      if (m.productId !== p.id) continue;
      if (m.type === "ENTRY" || m.type === "INITIAL" || (m.type === "RETURN" && !isAnnulReturn(m))) entradas += Number(m.qty) || 0;
      else if (m.type === "LOSS") mermas += Number(m.qty) || 0;
      else if (m.type === "ADJUST" || m.type === "PHYSICAL_COUNT") {
        const prev = Number(m.previousStock);
        const next = Number(m.resultingStock);
        ajustes += Number.isFinite(prev) && Number.isFinite(next) ? next - prev : 0;
      }
    }
    const vendido = sold.get(p.id) || 0;
    const final = Number(p.stock) || 0;
    const inicial = Math.max(0, final - entradas + vendido + mermas - ajustes);
    const contado = physical && physical[p.id] !== undefined ? physical[p.id] : undefined;
    const moved = entradas || vendido || mermas || ajustes || (contado !== undefined && contado !== final);
    rows.push({
      productId: p.id,
      name: p.name,
      unit: p.unit || "u",
      inicial: r3(inicial),
      entradas: r3(entradas),
      vendido: r3(vendido),
      mermas: r3(mermas),
      ajustes: r3(ajustes),
      final: r3(final),
      ...(contado !== undefined ? { contado: r3(contado) } : {}),
      moved: !!moved,
    });
  }
  // Products with movement first, then alphabetical
  return rows.sort((a, b) => Number(b.moved) - Number(a.moved) || a.name.localeCompare(b.name, "es"));
}

export function inventoryFlowTotals(rows: InventoryFlowItem[]) {
  return rows.reduce(
    (t, r) => ({
      inicial: r3(t.inicial + r.inicial),
      entradas: r3(t.entradas + r.entradas),
      vendido: r3(t.vendido + r.vendido),
      mermas: r3(t.mermas + r.mermas),
      ajustes: r3(t.ajustes + r.ajustes),
      final: r3(t.final + r.final),
    }),
    { inicial: 0, entradas: 0, vendido: 0, mermas: 0, ajustes: 0, final: 0 }
  );
}

const q = (n: number) => String(+n.toFixed(3));
const signed = (n: number) => (n > 0 ? "+" : "") + q(n);

/** Lines for the WhatsApp / Telegram text of the Informe Z. */
export function inventoryFlowTextLines(rows: InventoryFlowItem[] | undefined, max = 25): string[] {
  if (!rows || rows.length === 0) return [];
  const moved = rows.filter((r) => r.moved);
  const t = inventoryFlowTotals(rows);
  const out = [
    `📦 *MOVIMIENTO DEL INVENTARIO EN EL TURNO:*`,
    `• Al empezar: ${q(t.inicial)} · Entradas: ${t.entradas ? "+" + q(t.entradas) : "0"} · Vendido: ${t.vendido ? "−" + q(t.vendido) : "0"} · Mermas: ${t.mermas ? "−" + q(t.mermas) : "0"}${t.ajustes ? ` · Ajustes: ${signed(t.ajustes)}` : ""} · Queda: ${q(t.final)}`,
  ];
  if (moved.length === 0) {
    out.push(`• Sin entradas, ventas ni mermas en este turno.`);
    return out;
  }
  for (const r of moved.slice(0, max)) {
    const parts = [`había ${q(r.inicial)}`];
    if (r.entradas) parts.push(`+${q(r.entradas)} entrada`);
    if (r.vendido) parts.push(`−${q(r.vendido)} vendido`);
    if (r.mermas) parts.push(`−${q(r.mermas)} merma`);
    if (r.ajustes) parts.push(`${signed(r.ajustes)} ajuste`);
    parts.push(`queda ${q(r.final)} ${r.unit}`);
    if (r.contado !== undefined && r.contado !== r.final) parts.push(`contado ${q(r.contado)}`);
    out.push(`• ${r.name}: ${parts.join(" · ")}`);
  }
  if (moved.length > max) out.push(`• … y ${moved.length - max} productos más (ver PDF o Excel).`);
  return out;
}
