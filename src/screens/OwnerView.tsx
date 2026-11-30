import { useEffect, useRef, useState, type FC, type ReactNode } from "react";
import type { OwnerSummary } from "../services/ownerSummary";
import { OwnerCharts } from "../components/OwnerCharts";
import {
  watchBusiness,
  isValidOwnerCode,
  normalizeOwnerCode,
  getSavedViewCode,
  saveViewCode,
  type ViewerStatus,
} from "../services/ownerRemote";

/**
 * «Dueño a distancia»: read-only dashboard of a business, opened with its owner code.
 * Works without a license (in the app or on the web version), from any country.
 */
const money = (n: number) =>
  (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).replace(/,/g, " ");

function ago(ts: number, now: number) {
  const s = Math.max(0, Math.round((now - ts) / 1000));
  if (s < 60) return "hace un momento";
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

const fmtTime = (ts: number) => new Date(ts).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export function OwnerViewScreen({ initialCode, onExit }: { initialCode?: string; onExit?: () => void }) {
  const [code, setCode] = useState(() => normalizeOwnerCode(initialCode || getSavedViewCode()));
  const [input, setInput] = useState("");
  const [summary, setSummary] = useState<OwnerSummary | null>(null);
  const [status, setStatus] = useState<ViewerStatus>("connecting");
  const [now, setNow] = useState(Date.now());
  const ctl = useRef<{ stop: () => void; refresh: () => void } | null>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isValidOwnerCode(code)) return;
    saveViewCode(code);
    setSummary(null);
    let cancelled = false;
    void watchBusiness(code, (s) => !cancelled && setSummary(s), (st) => !cancelled && setStatus(st)).then((c) => {
      if (cancelled) c.stop();
      else ctl.current = c;
    });
    return () => {
      cancelled = true;
      ctl.current?.stop();
      ctl.current = null;
    };
  }, [code]);

  if (!isValidOwnerCode(code)) {
    const ok = isValidOwnerCode(input);
    return (
      <div className="min-h-[100dvh] bg-slate-950 text-white flex flex-col items-center justify-center p-6 cm-safe-top cm-safe-bottom" id="owner-enter">
        <div className="w-full max-w-sm space-y-4">
          <div className="text-center space-y-2">
            <div className="text-5xl">🌎</div>
            <h1 className="text-2xl font-black">Dueño a distancia</h1>
            <p className="text-sm text-slate-400">
              Escribe el código del negocio (empieza por <b>CMD-</b>). Lo encuentras en el teléfono de la tienda: Ajustes → Dueño a distancia.
            </p>
          </div>
          <input
            id="owner-code-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="CMD-XXXX-XXXX-XXXX-XXXX"
            autoCapitalize="characters"
            className="w-full rounded-2xl bg-slate-900 border border-slate-700 px-4 py-3 font-mono text-center tracking-wider text-amber-300 outline-none focus:border-amber-400"
          />
          <button
            id="owner-code-go"
            disabled={!ok}
            onClick={() => setCode(normalizeOwnerCode(input))}
            className="w-full rounded-2xl bg-amber-400 text-slate-950 font-black py-3 disabled:opacity-40"
          >
            Ver mi negocio
          </button>
          {onExit && (
            <button onClick={onExit} className="w-full text-sm text-slate-400 py-2">
              Volver
            </button>
          )}
        </div>
      </div>
    );
  }

  const s = summary;
  const r = s?.rates?.USD || 0;
  const usd = (n: number) => (r > 0 ? ` · ≈ ${(n / r).toFixed(0)} USD` : "");
  const maxDay = s ? Math.max(1, ...s.days.map((d) => Math.max(d.sales, d.expenses))) : 1;
  const stale = s ? now - s.generatedAt > 2 * 3600 * 1000 : false;

  return (
    <div className="min-h-[100dvh] bg-slate-100 text-slate-900" id="owner-view">
      <header className="bg-slate-950 text-white px-4 pb-4 cm-safe-top">
        <div className="max-w-3xl mx-auto flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] uppercase tracking-widest text-amber-300 font-bold">🌎 Dueño a distancia · solo lectura</div>
            <h1 className="text-xl font-black truncate" id="owner-business">{s ? s.business : "Conectando…"}</h1>
            <div className={`text-xs ${stale ? "text-rose-300" : "text-slate-400"}`} id="owner-updated">
              {s ? `Actualizado ${ago(s.generatedAt, now)} (${fmtTime(s.generatedAt)})${status === "relay" ? " · conexión alternativa" : ""}` : status === "waiting" ? "Esperando datos del negocio…" : status === "error" ? "Sin conexión, reintentando…" : "Conectando…"}
            </div>
          </div>
          <div className="flex flex-col gap-1.5 shrink-0">
            <button id="owner-refresh" onClick={() => ctl.current?.refresh()} className="rounded-xl bg-amber-400 text-slate-950 text-xs font-black px-3 py-2">
              ↻ Actualizar
            </button>
            <button
              onClick={() => {
                saveViewCode("");
                setCode("");
                setInput("");
                setSummary(null);
              }}
              className="rounded-xl bg-white/10 text-white text-[11px] font-bold px-3 py-1.5"
            >
              Otro negocio
            </button>
          </div>
        </div>
      </header>

      {!s ? (
        <div className="max-w-3xl mx-auto p-6 text-center text-slate-500 text-sm space-y-2">
          <div className="text-4xl animate-pulse">📡</div>
          <p>
            {status === "waiting"
              ? "Todavía no hay datos. El teléfono de la tienda debe tener activado «Dueño a distancia» y haberse conectado a internet al menos una vez."
              : status === "error"
              ? "No se puede conectar. Revisa la conexión a internet de este equipo; seguimos intentándolo."
              : "Conectando con el negocio… (si tu red bloquea la conexión directa, en unos segundos se usa una alternativa)"}
          </p>
        </div>
      ) : (
        <main className="max-w-3xl mx-auto p-3 space-y-3 cm-safe-bottom">
          {stale && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs p-3">
              Estos datos tienen más de 2 horas. El teléfono de la tienda puede estar sin internet o apagado; se actualizarán en cuanto se conecte.
            </div>
          )}
          <div className="rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-[11px] leading-snug p-2.5" id="owner-currency-note">
            💱 Todas las cifras están en <b>pesos cubanos (CUP)</b>; lo cobrado en otra moneda se pasa a CUP con la tasa del momento de la venta.
            {r > 0 && (
              <>
                {" "}«≈ USD» es solo una equivalencia a la tasa de hoy del negocio: <b>1 USD = {money(r)} CUP</b>.
              </>
            )}
          </div>

          <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Kpi id="owner-today-sales" label="Ventas de hoy" value={money(s.today.sales)} sub={`${s.today.tickets} tickets${usd(s.today.sales)}`} tone="emerald" />
            <Kpi label="Ganancia bruta hoy" value={money(s.today.sales - s.today.cogs)} sub="ventas − costo" />
            <Kpi label="Efectivo hoy" value={money(s.today.cash)} sub={`Transferencia: ${money(s.today.transfer)}`} />
            <Kpi label="Gastos de hoy" value={money(s.today.expenses)} sub="anotados" tone="rose" />
          </section>

          <section className="grid grid-cols-2 gap-2">
            <Kpi label="Últimos 7 días" value={money(s.week.sales)} sub={`${s.week.tickets} tickets${usd(s.week.sales)}`} />
            <Kpi label={`Ventas ${s.month.label}`} value={money(s.month.sales)} sub={`${s.month.tickets} tickets${usd(s.month.sales)}`} />
            <Kpi label={`Gastos ${s.month.label}`} value={money(s.month.expenses)} sub="del mes" tone="rose" />
            <Kpi id="owner-month-profit" label="Resultado del mes" value={money(s.month.profit)} sub={`Impuestos estimados: ${money(s.month.taxes)}`} tone={s.month.profit >= 0 ? "emerald" : "rose"} />
          </section>

          {s.currencies && <CurrencyCard c={s.currencies} monthLabel={s.month.label} />}

          <Card title="📊 Últimos 14 días">
            <div className="flex items-end gap-1 h-28">
              {s.days.map((d) => (
                <div key={d.date} className="flex-1 flex flex-col items-center justify-end h-full gap-0.5" title={`${d.date}: ${money(d.sales)}`}>
                  <div className="w-full flex items-end gap-px h-full">
                    <div className="flex-1 bg-emerald-500 rounded-t" style={{ height: `${(d.sales / maxDay) * 100}%` }} />
                    <div className="flex-1 bg-rose-400 rounded-t" style={{ height: `${(d.expenses / maxDay) * 100}%` }} />
                  </div>
                  <div className="text-[9px] text-slate-500">{d.date.slice(8)}</div>
                </div>
              ))}
            </div>
            <div className="flex gap-3 text-[10px] text-slate-500 mt-1">
              <span>■ <span className="text-emerald-600">ventas</span></span>
              <span>■ <span className="text-rose-500">gastos</span></span>
              <span>Importes en CUP</span>
            </div>
          </Card>

          <OwnerCharts s={s} />

          <div className="grid sm:grid-cols-2 gap-3">
            <Card title="🏆 Lo más vendido del mes">
              {s.topProducts.length === 0 ? <Empty /> : s.topProducts.map((p) => (
                <Row key={p.name} left={`${p.emoji || "•"} ${p.name}`} mid={`${+p.qty.toFixed(2)} ${p.unit}`} right={money(p.revenue)} />
              ))}
            </Card>
            <Card title="👤 Vendedores hoy">
              {s.sellers.length === 0 ? <Empty text="Sin ventas hoy" /> : s.sellers.map((p) => (
                <Row key={p.name} left={p.name} mid={`${p.tickets} tickets`} right={money(p.sales)} />
              ))}
            </Card>
            <Card title="⚠️ Productos por acabarse">
              {s.lowStock.length === 0 ? <Empty text="Todo con existencias" /> : s.lowStock.map((p) => (
                <Row key={p.name} left={`${p.emoji || "•"} ${p.name}`} mid={`mín. ${p.min}`} right={`${+p.stock.toFixed(2)} ${p.unit}`} warn />
              ))}
            </Card>
            <Card title="🔐 Caja e inventario">
              {s.lastClosing ? (
                <>
                  <Row left="Último cierre" right={fmtTime(s.lastClosing.closedAt)} />
                  <Row left="Ventas del cierre" right={money(s.lastClosing.totalSales)} />
                  <Row left="Efectivo contado" right={money(s.lastClosing.countedCash)} />
                  <Row left="Descuadre" right={money(s.lastClosing.discrepancy)} warn={Math.abs(s.lastClosing.discrepancy) > 0.5} />
                  {s.lastClosing.cashier && <Row left="Cajero" right={s.lastClosing.cashier} />}
                </>
              ) : (
                <Row left="Último cierre" right="ninguno" />
              )}
              <Row left="Cuentas abiertas" right={`${s.openTables.count} · ${money(s.openTables.amount)}`} />
              <Row left="Inventario a costo" right={money(s.inventory.cost)} />
              <Row left="Inventario a precio de venta" right={money(s.inventory.value)} />
              {s.lastSaleAt && <Row left="Última venta" right={ago(s.lastSaleAt, now)} />}
            </Card>
          </div>
          <p className="text-[10px] text-slate-400 text-center px-4 pb-4">
            Importes en CUP. Datos cifrados de extremo a extremo: solo quien tiene el código puede verlos. Desde aquí no se puede modificar nada del negocio.
          </p>
        </main>
      )}
    </div>
  );
}

function Kpi({ id, label, value, sub, tone }: { id?: string; label: string; value: string; sub?: string; tone?: "emerald" | "rose" }) {
  const color = tone === "emerald" ? "text-emerald-700" : tone === "rose" ? "text-rose-600" : "text-slate-900";
  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs min-w-0" id={id}>
      <div className="text-[10px] uppercase font-bold text-slate-500 tracking-wide truncate">{label}</div>
      <div className={`text-xl font-black ${color} truncate`}>{value}</div>
      {sub && <div className="text-[10px] text-slate-500 truncate">{sub}</div>}
    </div>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl bg-white border border-slate-200 p-3 shadow-xs">
      <h2 className="text-sm font-extrabold mb-2">{title}</h2>
      <div className="space-y-1">{children}</div>
    </section>
  );
}

const Row: FC<{ left: string; mid?: string; right: string; warn?: boolean }> = ({ left, mid, right, warn }) => {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="flex-1 min-w-0 truncate">{left}</span>
      {mid && <span className="text-slate-400 shrink-0">{mid}</span>}
      <span className={`font-bold shrink-0 ${warn ? "text-rose-600" : ""}`}>{right}</span>
    </div>
  );
}

const Empty = ({ text = "Sin datos todavía" }: { text?: string }) => <div className="text-xs text-slate-400">{text}</div>;

const CUR_NAMES: Record<string, string> = { CUP: "Pesos cubanos", USD: "Dólares", EUR: "Euros", MLC: "MLC" };

/** What actually came in, in each currency (not converted). */
function CurrencyCard({ c, monthLabel }: { c: NonNullable<OwnerSummary["currencies"]>; monthLabel: string }) {
  const codes = [...new Set([...Object.keys(c.month), ...Object.keys(c.today)])].sort((a, b) => (a === "CUP" ? -1 : b === "CUP" ? 1 : a.localeCompare(b)));
  const fmt = (n: number | undefined, code: string) =>
    n ? `${(code === "CUP" ? Math.round(n) : n).toLocaleString("en-US", { maximumFractionDigits: code === "CUP" ? 0 : 2 }).replace(/,/g, " ")} ${code}` : "—";
  return (
    <Card title="💱 Cobrado por moneda">
      {codes.length === 0 ? (
        <Empty text="Sin cobros este mes" />
      ) : (
        <div className="text-xs" id="owner-currencies">
          <div className="grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1">
            <span className="text-[10px] uppercase font-bold text-slate-400">Moneda</span>
            <span className="text-[10px] uppercase font-bold text-slate-400 text-right">Hoy</span>
            <span className="text-[10px] uppercase font-bold text-slate-400 text-right">{monthLabel}</span>
            {codes.map((code) => (
              <div key={code} className="contents">
                <span className="truncate">{CUR_NAMES[code] || code}</span>
                <span className="font-bold text-right">{fmt(c.today[code], code)}</span>
                <span className="font-bold text-right">{fmt(c.month[code], code)}</span>
              </div>
            ))}
          </div>
          <p className="text-[10px] text-slate-500 mt-2">Lo que entró realmente en cada moneda, sin convertir.</p>
        </div>
      )}
    </Card>
  );
}
