import { useMemo, useState } from "react";
import { getAuditLog, verifyAuditChain, auditToCsv, AUDIT_LABELS } from "../services/auditLog";
import { triggerCsvDownloadOrShare } from "../utils/csvExport";
import { useStore } from "../store";

/** Ajustes card: audit log of sensitive operations (read-only, tamper-evident). */
export function AuditLogCard() {
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(0);
  const state = useStore(); // re-read after every change to the business data
  const list = useMemo(() => getAuditLog(), [open, tick, state]);
  const check = useMemo(() => verifyAuditChain(list), [list]);
  const recent = list.slice(-60).reverse();

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="audit-card">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-slate-800 text-white flex items-center justify-center text-lg shrink-0">📜</div>
        <div className="min-w-0 flex-1">
          <h3 className="font-extrabold text-sm text-slate-900 leading-tight">Registro de auditoría</h3>
          <p className="text-[11px] text-slate-500 leading-snug">
            Quién hizo qué y cuándo: ventas anuladas, cambios de precio, ajustes y mermas, cierres, gastos borrados… No se puede editar ni borrar.
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <span
          id="audit-status"
          className={`text-[10px] font-black px-2 py-1 rounded-full ${check.ok ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-700"}`}
        >
          {check.ok ? `✓ Íntegro · ${check.count} registros` : `⚠ Alterado desde el n.º ${check.brokenAt}`}
        </span>
        <button
          onClick={() => {
            setOpen((o) => !o);
            setTick((t) => t + 1);
          }}
          className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-white border border-slate-200"
          id="audit-toggle"
        >
          {open ? "Ocultar" : "Ver registro"}
        </button>
        <button
          disabled={!list.length}
          onClick={() => {
            const d = new Date();
            const stamp = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
            void triggerCsvDownloadOrShare(`Registro_auditoria_${stamp}.xlsx`, auditToCsv(), "Auditoría", "Registro de auditoría de CajaMaster", true);
          }}
          className="text-[11px] font-bold px-3 py-1.5 rounded-xl bg-slate-900 text-white disabled:opacity-40"
        >
          Exportar a Excel
        </button>
      </div>
      {open && (
        <div className="max-h-80 overflow-y-auto space-y-1.5" id="audit-list">
          {recent.length === 0 && <div className="text-xs text-slate-400">Todavía no hay operaciones registradas.</div>}
          {recent.map((e) => (
            <div key={e.seq} className="rounded-xl bg-white border border-slate-200 p-2 text-[11px]">
              <div className="flex justify-between gap-2">
                <b className="truncate">{AUDIT_LABELS[e.action] || e.action}</b>
                <span className="text-slate-400 shrink-0">
                  #{e.seq} · {new Date(e.ts).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
                </span>
              </div>
              <div className="text-slate-600 break-words">{e.detail}</div>
              <div className="text-[10px] text-slate-400">👤 {e.user}</div>
            </div>
          ))}
          {list.length > recent.length && <div className="text-[10px] text-slate-400 text-center">Se muestran las últimas 60. Exporta a Excel para ver todas.</div>}
        </div>
      )}
    </div>
  );
}
