import { useState, type ReactNode } from "react";
import type { OwnerSummary } from "../services/ownerSummary";

/**
 * Charts for «Dueño a distancia»: 12-month bars, two donuts (how customers pay, sales by category)
 * and when the business sells (weekday / hour). Plain SVG, tap or hover a mark to read its value.
 */
const SLOTS = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)"];
const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MONTHS_LONG = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

export const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en-US", { maximumFractionDigits: 0 }).replace(/,/g, " ");
const compact = (n: number) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(1)} M` : Math.abs(n) >= 1e3 ? `${+(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)} k` : `${Math.round(n)}`);
const pct = (v: number, total: number) => (total > 0 ? Math.round((v / total) * 100) : 0);
const ymLabel = (ym: string, long = false) => {
  const [y, m] = ym.split("-").map(Number);
  return long ? `${MONTHS_LONG[m - 1]} ${y}` : MONTHS[m - 1];
};

/** Rounded «nice» top for an axis. */
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

export function OwnerCharts({ s }: { s: OwnerSummary }) {
  if (!s.months) {
    return (
      <div className="rounded-2xl bg-white border border-slate-200 p-3 text-xs text-slate-500">
        📈 Las estadísticas de largo plazo aparecerán cuando el teléfono de la tienda tenga la versión 1.5.7 o posterior.
      </div>
    );
  }
  return (
    <div className="owner-viz space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        <MonthsChart months={s.months} />
        {s.weekday && s.hours && <WhenChart weekday={s.weekday} hours={s.hours} />}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {s.payMonth && (
          <Donut
            id="owner-pay-donut"
            title={`💳 Cómo te pagan · ${s.month.label}`}
            items={[
              { name: "Efectivo", value: s.payMonth.cash },
              { name: "Transfermóvil", value: s.payMonth.transfermovil },
              { name: "EnZona", value: s.payMonth.enzona },
              { name: "Transferencia", value: s.payMonth.transfer },
            ].filter((x) => x.value > 0)}
          />
        )}
        {s.catMonth && (
          <Donut id="owner-cat-donut" title={`🏷️ Ventas por categoría · ${s.month.label}`} items={s.catMonth.map((c) => ({ name: c.name, value: c.sales }))} />
        )}
      </div>
    </div>
  );
}

function Card({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs min-w-0" id={id}>
      <h2 className="text-sm font-extrabold mb-2">{title}</h2>
      {children}
    </section>
  );
}

function Swatch({ color }: { color: string }) {
  return <span className="inline-block w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: color }} />;
}

// ---------------------------------------------------------------------------
// 12 months: sales and expenses side by side (one axis, both in CUP)
// ---------------------------------------------------------------------------
function MonthsChart({ months }: { months: NonNullable<OwnerSummary["months"]> }) {
  const [sel, setSel] = useState(months.length - 1);
  const W = 420, H = 190, padL = 44, padB = 22, padT = 8;
  const top = niceMax(Math.max(1, ...months.map((m) => Math.max(m.sales, m.expenses))));
  const plotH = H - padB - padT;
  const gw = (W - padL) / months.length;
  const bw = Math.min(11, (gw - 6) / 2);
  const y = (v: number) => padT + plotH - (Math.max(0, v) / top) * plotH;
  const m = months[sel];
  const prev = months[sel - 1];
  const change = prev && prev.sales > 0 ? Math.round(((m.sales - prev.sales) / prev.sales) * 100) : null;
  const total12 = months.reduce((a, x) => a + x.sales, 0);
  const profit12 = months.reduce((a, x) => a + x.profit, 0);
  const active = months.filter((x) => x.sales > 0);
  const best = active.length ? active.reduce((a, b) => (b.sales > a.sales ? b : a)) : null;

  return (
    <Card title="📅 Últimos 12 meses" id="owner-months">
      <div className="flex gap-3 text-[11px] text-slate-500 mb-1">
        <span className="flex items-center gap-1"><Swatch color="var(--s1)" /> Ventas</span>
        <span className="flex items-center gap-1"><Swatch color="var(--s2)" /> Gastos</span>
        <span className="ml-auto">CUP</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Ventas y gastos de los últimos 12 meses">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={padL} x2={W} y1={y(top * f)} y2={y(top * f)} stroke="var(--viz-grid)" strokeWidth={1} />
            <text x={padL - 6} y={y(top * f) + 4} textAnchor="end" fontSize={12} fill="currentColor" opacity={0.55}>
              {compact(top * f)}
            </text>
          </g>
        ))}
        {months.map((mo, i) => {
          const x0 = padL + i * gw + (gw - (bw * 2 + 2)) / 2;
          const on = i === sel;
          return (
            <g key={mo.ym} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} style={{ cursor: "pointer" }}>
              <rect x={padL + i * gw} y={padT} width={gw} height={plotH + padB} fill="transparent" />
              {on && <rect x={padL + i * gw + 1} y={padT} width={gw - 2} height={plotH} rx={6} fill="currentColor" opacity={0.06} />}
              <Bar x={x0} w={bw} y0={y(0)} y1={y(mo.sales)} color="var(--s1)" />
              <Bar x={x0 + bw + 2} w={bw} y0={y(0)} y1={y(mo.expenses)} color="var(--s2)" />
              <text x={padL + i * gw + gw / 2} y={H - 6} textAnchor="middle" fontSize={12} fill="currentColor" opacity={on ? 1 : 0.55} fontWeight={on ? 700 : 400}>
                {ymLabel(mo.ym)}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 rounded-xl bg-slate-50 p-2 text-xs grid grid-cols-2 gap-x-3 gap-y-1" id="owner-month-detail">
        <div className="col-span-2 font-extrabold capitalize">{ymLabel(m.ym, true)}</div>
        <div>Ventas: <b>{money(m.sales)}</b>{change !== null && <span className={change >= 0 ? "text-emerald-600" : "text-rose-600"}> ({change >= 0 ? "+" : ""}{change} %)</span>}</div>
        <div>Gastos: <b>{money(m.expenses)}</b></div>
        <div>Resultado: <b className={m.profit >= 0 ? "text-emerald-600" : "text-rose-600"}>{money(m.profit)}</b></div>
        <div>Ticket medio: <b>{money(m.tickets ? m.sales / m.tickets : 0)}</b></div>
      </div>
      <div className="mt-2 text-[11px] text-slate-500 flex flex-wrap gap-x-4 gap-y-1">
        <span>12 meses: <b className="text-slate-800">{money(total12)}</b> vendidos · resultado <b className="text-slate-800">{money(profit12)}</b></span>
        {best && <span>Mejor mes: <b className="text-slate-800 capitalize">{ymLabel(best.ym, true)}</b></span>}
      </div>
    </Card>
  );
}

/** Bar with rounded top anchored to the baseline. */
function Bar({ x, w, y0, y1, color }: { x: number; w: number; y0: number; y1: number; color: string }) {
  const h = Math.max(0, y0 - y1);
  if (h < 0.5) return null;
  const r = Math.min(4, w / 2, h);
  return <path d={`M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`} fill={color} />;
}

// ---------------------------------------------------------------------------
// Donut with legend (name, amount and %): tap a slice or a row to highlight it
// ---------------------------------------------------------------------------
function Donut({ title, items, id }: { title: string; items: { name: string; value: number }[]; id?: string }) {
  const [sel, setSel] = useState<number | null>(null);
  const total = items.reduce((a, x) => a + x.value, 0);
  const R = 70, r = 46, C = 80;
  let acc = 0;
  const arcs = items.map((it, i) => {
    const a0 = (acc / total) * Math.PI * 2;
    acc += it.value;
    const a1 = (acc / total) * Math.PI * 2;
    return { ...it, i, a0, a1 };
  });
  const pt = (rad: number, a: number) => [C + rad * Math.sin(a), C - rad * Math.cos(a)];
  const path = (a0: number, a1: number, grow: number) => {
    if (a1 - a0 >= Math.PI * 2 - 1e-6) a1 = a0 + Math.PI * 2 - 1e-4;
    const big = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(R + grow, a0), [x1, y1] = pt(R + grow, a1), [x2, y2] = pt(r, a1), [x3, y3] = pt(r, a0);
    return `M${x0},${y0} A${R + grow},${R + grow} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${big} 0 ${x3},${y3} Z`;
  };
  const focus = sel !== null ? items[sel] : null;

  return (
    <Card title={title} id={id}>
      {total <= 0 ? (
        <div className="text-xs text-slate-400">Sin ventas este mes.</div>
      ) : (
        <div className="flex items-center gap-3">
          <svg viewBox="0 0 160 160" className="w-32 h-32 shrink-0" role="img" aria-label={title}>
            {arcs.map((a) => (
              <path
                key={a.name}
                d={path(a.a0, a.a1, sel === a.i ? 5 : 0)}
                fill={SLOTS[a.i % SLOTS.length]}
                stroke="var(--viz-surface)"
                strokeWidth={2}
                opacity={sel === null || sel === a.i ? 1 : 0.45}
                onClick={() => setSel(sel === a.i ? null : a.i)}
                onMouseEnter={() => setSel(a.i)}
                onMouseLeave={() => setSel(null)}
                style={{ cursor: "pointer" }}
              />
            ))}
            <text x={C} y={C - 3} textAnchor="middle" fontSize={focus ? 18 : 15} fontWeight={800} fill="currentColor">
              {focus ? `${pct(focus.value, total)} %` : compact(total)}
            </text>
            <text x={C} y={C + 14} textAnchor="middle" fontSize={10} fill="currentColor" opacity={0.6}>
              {focus ? focus.name.slice(0, 14) : "total CUP"}
            </text>
          </svg>
          <ul className="flex-1 min-w-0 space-y-1">
            {items.map((it, i) => (
              <li
                key={it.name}
                onClick={() => setSel(sel === i ? null : i)}
                onMouseEnter={() => setSel(i)}
                onMouseLeave={() => setSel(null)}
                className={`flex items-center gap-1.5 text-xs cursor-pointer rounded-lg px-1 ${sel === i ? "bg-slate-100" : ""}`}
              >
                <Swatch color={SLOTS[i % SLOTS.length]} />
                <span className="flex-1 min-w-0 truncate">{it.name}</span>
                <span className="font-bold shrink-0">{pct(it.value, total)} %</span>
                <span className="text-slate-500 shrink-0 w-11 text-right">{compact(it.value)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// When the business sells: weekday and hour of the day (last 90 days)
// ---------------------------------------------------------------------------
function WhenChart({ weekday, hours }: { weekday: number[]; hours: number[] }) {
  const [mode, setMode] = useState<"dias" | "horas">("dias");
  const [sel, setSel] = useState<number | null>(null);
  const values = mode === "dias" ? weekday : hours;
  const total = values.reduce((a, b) => a + b, 0);
  // hours: only the span with sales (e.g. 8:00–23:00)
  let from = 0, to = values.length - 1;
  if (mode === "horas" && total > 0) {
    while (from < to && values[from] === 0) from++;
    while (to > from && values[to] === 0) to--;
  }
  const shown = values.slice(from, to + 1);
  const max = Math.max(1, ...shown);
  const bestIdx = values.indexOf(Math.max(...values));
  const label = (i: number) => (mode === "dias" ? DAYS[i] : `${i}:00–${i + 1}:00`);
  const short = (i: number) => (mode === "dias" ? DAYS[i].slice(0, 2) : String(i));
  const W = 420, H = 140, padB = 20, padT = 8;
  const plotH = H - padB - padT;
  const gw = W / shown.length;
  const bw = Math.min(mode === "dias" ? 32 : 14, gw - 3);
  const focus = sel !== null ? sel : bestIdx;

  return (
    <Card title="🕒 Cuándo vendes más · últimos 90 días" id="owner-when">
      <div className="flex gap-1 mb-2">
        {(["dias", "horas"] as const).map((m) => (
          <button
            key={m}
            onClick={() => {
              setMode(m);
              setSel(null);
            }}
            className={`text-[11px] font-bold px-3 py-1 rounded-full border ${mode === m ? "bg-slate-900 text-white border-slate-900" : "bg-white border-slate-200"}`}
          >
            {m === "dias" ? "Por día" : "Por hora"}
          </button>
        ))}
      </div>
      {total <= 0 ? (
        <div className="text-xs text-slate-400">Todavía no hay ventas suficientes.</div>
      ) : (
        <>
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Ventas por día de la semana u hora">
            <line x1={0} x2={W} y1={padT + plotH} y2={padT + plotH} stroke="var(--viz-grid)" />
            {shown.map((v, k) => {
              const i = k + from;
              const x = k * gw + (gw - bw) / 2;
              const on = i === focus;
              return (
                <g key={i} onClick={() => setSel(i)} onMouseEnter={() => setSel(i)} onMouseLeave={() => setSel(null)} style={{ cursor: "pointer" }}>
                  <rect x={k * gw} y={0} width={gw} height={H} fill="transparent" />
                  <Bar x={x} w={bw} y0={padT + plotH} y1={padT + plotH - (v / max) * plotH} color={on ? "var(--s1)" : "var(--s3)"} />
                  {(mode === "dias" || i % 2 === 0 || on) && (
                    <text x={k * gw + gw / 2} y={H - 5} textAnchor="middle" fontSize={12} fill="currentColor" opacity={on ? 1 : 0.55} fontWeight={on ? 700 : 400}>
                      {short(i)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          <div className="mt-1 text-xs rounded-xl bg-slate-50 p-2" id="owner-when-detail">
            {sel === null && <span className="text-slate-500">{mode === "dias" ? "Tu mejor día: " : "Tu mejor hora: "}</span>}
            <b>{label(focus)}</b> · {money(values[focus])} CUP · {pct(values[focus], total)} % de las ventas
          </div>
        </>
      )}
    </Card>
  );
}
