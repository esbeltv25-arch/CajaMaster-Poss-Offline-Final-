import { useMemo, useRef, useState, type ChangeEvent } from "react";
import { createPortal } from "react-dom";
import { useStore, actions, getRigSettings, RIG_PROFILES } from "../store";
import { useIsSeller } from "../services/userSession";
import { NumericInput } from "./NumericInput";
import { formatCurrency, roundCurrency } from "../utils/currency";
import { EXPENSE_CATEGORIES, buildRigMonth, expenseCategory, rigToCsv, todayKey, MONTHS_ES, baseLabel } from "../utils/rig";
import { generateRigPdf } from "../utils/rigPdf";
import { triggerCsvDownloadOrShare } from "../utils/csvExport";
import { saveToInternalOrDownload } from "../utils/fileStorage";
import { compressReceipt, dataUrlKb, pickReceiptNative } from "../utils/receiptPhoto";
import type { CurrencyCode, Expense, ExpenseCategoryId, RigSettings, RigProfile } from "../types";

type Draft = {
  id?: string;
  date: string;
  category: ExpenseCategoryId;
  description: string;
  originalAmount: number;
  currency: CurrencyCode;
  paymentMethod: "cash" | "transfer";
  fromCashDrawer: boolean;
  hasReceipt: boolean;
  supplier: string;
  /** Photo of the receipt (only on this device) */
  receiptImage?: string;
};

const emptyDraft = (): Draft => ({
  date: todayKey(),
  category: "mercancia",
  description: "",
  originalAmount: 0,
  currency: "CUP",
  paymentMethod: "cash",
  fromCashDrawer: false,
  hasReceipt: true,
  supplier: "",
});

/** Gastos del negocio + Registro de Ingresos y Gastos (RIG) del mes. */
/** Annual income reference for self-employed (TCP); above it the activity may have to change regime or become a MIPYME. */
const TCP_ANNUAL_THRESHOLD = 500000;

export function ExpensesRigModal({ onClose, initialTab = "gastos" }: { onClose: () => void; initialTab?: "gastos" | "rig" }) {
  const state = useStore();
  const now = new Date();
  const [ym, setYm] = useState({ y: now.getFullYear(), m: now.getMonth() });
  const [tab, setTab] = useState<"gastos" | "rig">(initialTab);
  const [draft, setDraft] = useState<Draft | null>(null);
  // A seller can note new expenses but not change or delete one already saved
  const isSeller = useIsSeller();
  const lockedDraft = isSeller && !!draft?.id;
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAllDays, setShowAllDays] = useState(false);
  const [showTaxSettings, setShowTaxSettings] = useState(false);
  const [viewer, setViewer] = useState<(Expense & { fromForm?: boolean }) | null>(null);
  const [includeReceipts, setIncludeReceipts] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const settings = getRigSettings();
  const rig = useMemo(() => buildRigMonth(state, ym.y, ym.m, settings), [state, ym, settings]);
  // Income accumulated in the year up to the month shown (for the TCP annual threshold)
  const yearIncome = useMemo(() => {
    const from = new Date(ym.y, 0, 1).getTime();
    const to = new Date(ym.y, ym.m + 1, 1).getTime();
    return (state.sales || [])
      .filter((s) => s.ts >= from && s.ts < to && s.paymentStatus !== "CANCELADO" && s.paymentStatus !== "FALLIDO")
      .reduce((a, s) => a + (Number(s.total) || 0), 0);
  }, [state.sales, ym]);
  const businessName = state.business?.name || "Mi negocio";
  const fmt = (v: number) => formatCurrency(v, "CUP", state.rates);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast((c) => (c === m ? null : c)), 3000);
  };

  const moveMonth = (d: number) => {
    const t = new Date(ym.y, ym.m + d, 1);
    setYm({ y: t.getFullYear(), m: t.getMonth() });
  };

  const rate = (c: CurrencyCode) => (c === "CUP" ? 1 : Number(state.rates?.[c]) || 0);

  const saveDraft = () => {
    if (!draft || lockedDraft) return;
    if (!draft.description.trim()) return setError("Escribe qué compraste o pagaste.");
    if (!(draft.originalAmount > 0)) return setError("Escribe el importe del gasto.");
    if (draft.currency !== "CUP" && !rate(draft.currency)) return setError(`No hay tasa para ${draft.currency}. Configúrala en Ajustes → Tasas.`);
    const amountCUP = roundCurrency(draft.originalAmount * rate(draft.currency));
    const data = {
      date: draft.date || todayKey(),
      category: draft.category,
      description: draft.description.trim(),
      amount: amountCUP,
      currency: draft.currency,
      originalAmount: draft.currency === "CUP" ? undefined : draft.originalAmount,
      paymentMethod: draft.paymentMethod,
      fromCashDrawer: draft.paymentMethod === "cash" ? draft.fromCashDrawer : false,
      hasReceipt: draft.hasReceipt,
      supplier: draft.supplier.trim() || undefined,
      receiptImage: draft.receiptImage || undefined,
    };
    if (draft.id) actions.updateExpense(draft.id, data);
    else actions.addExpense(data);
    const d = new Date(data.date + "T12:00:00");
    setYm({ y: d.getFullYear(), m: d.getMonth() });
    setDraft(null);
    setError(null);
    flash(draft.id ? "Gasto actualizado." : "Gasto registrado.");
  };

  const editExpense = (e: Expense) => {
    setError(null);
    setDraft({
      id: e.id,
      date: e.date,
      category: e.category,
      description: e.description,
      originalAmount: e.originalAmount ?? e.amount,
      currency: e.currency || "CUP",
      paymentMethod: e.paymentMethod,
      fromCashDrawer: !!e.fromCashDrawer,
      hasReceipt: !!e.hasReceipt,
      supplier: e.supplier || "",
      receiptImage: e.receiptImage,
    });
  };

  // --- Receipt photo ---
  const setPhoto = (img: string) => setDraft((d) => (d ? { ...d, receiptImage: img, hasReceipt: true } : d));
  const pickPhoto = async (from: "camera" | "gallery") => {
    setPhotoBusy(true);
    try {
      const img = await pickReceiptNative(from);
      if (img === undefined) {
        // Browser: the file input opens the camera or the file picker
        (from === "camera" ? cameraInputRef : galleryInputRef).current?.click();
        return;
      }
      if (img) setPhoto(img);
    } finally {
      setPhotoBusy(false);
    }
  };
  const onPhotoFile = async (ev: ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    setPhotoBusy(true);
    try {
      setPhoto(await compressReceipt(file));
    } catch {
      setError("No se pudo leer la foto. Prueba con otra.");
    } finally {
      setPhotoBusy(false);
    }
  };
  const shareReceipt = async (e: Expense) => {
    if (!e.receiptImage) return;
    try {
      const blob = await (await fetch(e.receiptImage)).blob();
      const who = (e.supplier || e.description || "gasto").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").slice(0, 30);
      await saveToInternalOrDownload(blob, `Comprobante_${e.date}_${who}.jpg`, { mimeType: "image/jpeg" });
    } catch {
      flash("No se pudo compartir la foto.");
    }
  };

  const exportPdf = async (share: boolean) => {
    setBusy(true);
    try {
      const ok = await generateRigPdf(rig, {
        businessName,
        // Name/NIT typed in «Ajustar»; if empty, the ones of Ajustes → Datos del Establecimiento
        taxpayerName: settings.taxpayerName?.trim() || state.business?.owner?.trim() || undefined,
        taxpayerId: settings.taxpayerId?.trim() || state.business?.taxId?.trim() || undefined,
        licenseNumber: state.business?.licenseNumber?.trim() || undefined,
        preferShare: share,
        includeReceipts: includeReceipts && receiptPhotos.count > 0,
      });
      flash(ok ? (share ? "PDF listo para compartir." : "PDF del Registro guardado.") : "No se pudo crear el PDF.");
    } finally {
      setBusy(false);
    }
  };

  const exportCsv = async () => {
    const name = `RIG_${rig.year}-${String(rig.month + 1).padStart(2, "0")}.xlsx`;
    const r = await triggerCsvDownloadOrShare(name, rigToCsv(rig, businessName), "Registro de Ingresos y Gastos", rig.label, false);
    flash(r.success ? "Excel guardado." : "No se pudo guardar el archivo.");
  };

  const updateSettings = (next: Partial<RigSettings>) => actions.setRigSettings({ ...settings, ...next });

  const monthExpenses = [...rig.expenses].reverse();
  const receiptPhotos = rig.expenses.reduce(
    (acc, e) => (e.receiptImage ? { count: acc.count + 1, kb: acc.kb + dataUrlKb(e.receiptImage) } : acc),
    { count: 0, kb: 0 }
  );
  const groups = monthExpenses.reduce<Record<string, Expense[]>>((acc, e) => {
    (acc[e.date] ||= []).push(e);
    return acc;
  }, {});
  const daysToShow = showAllDays ? rig.days : rig.days.filter((d) => d.ingresos || d.gastos);

  return createPortal(
    <div className="fixed inset-0 z-[900] bg-black/60 flex items-stretch sm:items-center justify-center sm:p-4" id="expenses-rig-modal">
      <div
        className="bg-[var(--color-card-bg,#fff)] w-full h-full sm:h-auto sm:max-w-2xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        style={{ maxHeight: "calc(100dvh / var(--app-scale, 1))" }}
      >
        {/* Header */}
        <div className="bg-emerald-950 text-white px-4 cm-safe-top pb-3 space-y-3 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-extrabold text-base leading-tight">💸 Gastos y Registro de Ingresos</h2>
              <p className="text-[11px] text-emerald-100/90">Lo que gastas, lo que ingresas y lo que te queda, mes a mes</p>
            </div>
            <button type="button" onClick={onClose} className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 font-black cursor-pointer shrink-0" aria-label="Cerrar">
              ✕
            </button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => moveMonth(-1)} className="w-9 h-9 rounded-xl bg-white/10 font-black cursor-pointer" aria-label="Mes anterior">
              ‹
            </button>
            <div className="font-extrabold text-sm" id="rig-month-label">
              {rig.label.charAt(0).toUpperCase() + rig.label.slice(1)}
            </div>
            <button type="button" onClick={() => moveMonth(1)} className="w-9 h-9 rounded-xl bg-white/10 font-black cursor-pointer" aria-label="Mes siguiente">
              ›
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-white/10 px-1 py-2 min-w-0">
              <div className="text-[10px] uppercase font-bold text-emerald-200">Ingresos</div>
              <div className="font-extrabold text-[12px] min-[380px]:text-[13px] leading-tight tabular-nums" id="rig-total-ingresos">{fmt(rig.totalIngresos)}</div>
            </div>
            <div className="rounded-xl bg-white/10 px-1 py-2 min-w-0">
              <div className="text-[10px] uppercase font-bold text-rose-200">Gastos</div>
              <div className="font-extrabold text-[12px] min-[380px]:text-[13px] leading-tight tabular-nums" id="rig-total-gastos">{fmt(rig.totalGastos)}</div>
            </div>
            <div className={`rounded-xl px-1 py-2 min-w-0 ${rig.utilidad >= 0 ? "bg-emerald-500/30" : "bg-rose-500/30"}`}>
              <div className="text-[10px] uppercase font-bold text-white/80">{rig.utilidad >= 0 ? "Ganancia" : "Pérdida"}</div>
              <div className="font-extrabold text-[12px] min-[380px]:text-[13px] leading-tight tabular-nums" id="rig-utilidad">{fmt(rig.utilidad)}</div>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-white/10 rounded-2xl p-1">
            {(["gastos", "rig"] as const).map((t) => (
              <button
                key={t}
                type="button"
                id={`tab-${t}`}
                onClick={() => setTab(t)}
                className={`py-2 rounded-xl text-xs font-extrabold cursor-pointer ${tab === t ? "bg-white text-emerald-950" : "text-white"}`}
              >
                {t === "gastos" ? "🧾 Gastos" : "📒 Registro (RIG)"}
              </button>
            ))}
          </div>
        </div>

        {toast && (
          <div className="mx-4 mt-3 text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-2 py-2" role="status" id="rig-toast">
            {toast}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 pt-4 cm-safe-bottom space-y-4 text-slate-900">
          {tab === "gastos" && (
            <>
              <button
                type="button"
                id="btn-add-expense"
                onClick={() => {
                  setError(null);
                  setDraft(emptyDraft());
                }}
                className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer shadow-sm"
              >
                ＋ Registrar un gasto
              </button>

              {rig.byCategory.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {rig.byCategory.map((c) => (
                    <span key={c.id} className="text-[11px] font-bold bg-slate-100 text-slate-700 rounded-full px-2.5 py-1">
                      {c.emoji} {c.label}: {fmt(c.amount)}
                    </span>
                  ))}
                </div>
              )}

              {Object.keys(groups).length === 0 ? (
                <div className="text-center text-sm text-slate-600 py-8 px-4" id="no-expenses">
                  <div className="text-4xl mb-2">🧾</div>
                  No hay gastos registrados en {MONTHS_ES[ym.m]}.
                  <div className="text-xs mt-1 text-slate-500">
                    Anota aquí lo que pagas: mercancía, electricidad, alquiler, salarios… Así sabrás tu ganancia real.
                  </div>
                </div>
              ) : (
                Object.entries(groups).map(([date, items]) => (
                  <div key={date} className="space-y-1.5">
                    <div className="text-[11px] font-extrabold text-slate-500 uppercase">
                      {new Date(date + "T12:00:00").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long" })}
                    </div>
                    {items.map((e) => {
                      const cat = expenseCategory(e.category);
                      return (
                        <button
                          type="button"
                          key={e.id}
                          onClick={() => editExpense(e)}
                          className="w-full text-left flex items-center gap-3 p-3 rounded-2xl border border-slate-200 bg-white hover:bg-slate-50 cursor-pointer"
                        >
                          <span className="text-2xl shrink-0">{cat.emoji}</span>
                          <span className="flex-1 min-w-0">
                            <span className="block font-extrabold text-[13px] truncate">{e.description}</span>
                            <span className="block text-[11px] text-slate-500 truncate">
                              {cat.label} · {e.paymentMethod === "cash" ? "Efectivo" : "Transferencia"}
                              {e.fromCashDrawer ? " · de la caja" : ""}
                              {e.supplier ? ` · ${e.supplier}` : ""}
                              {e.hasReceipt ? "" : " · sin comprobante"}
                            </span>
                            {e.receiptImage && (
                              <span
                                role="button"
                                tabIndex={0}
                                className="exp-photo-badge inline-block mt-1 text-[10.5px] font-extrabold text-sky-800 bg-sky-50 border border-sky-200 rounded-full px-2 py-0.5"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setViewer(e);
                                }}
                                onKeyDown={(ev) => {
                                  if (ev.key === "Enter" || ev.key === " ") {
                                    ev.preventDefault();
                                    ev.stopPropagation();
                                    setViewer(e);
                                  }
                                }}
                              >
                                📎 foto
                              </span>
                            )}
                          </span>
                          <span className="font-extrabold text-[13px] text-rose-700 shrink-0">
                            {fmt(e.amount)}
                            {e.currency && e.currency !== "CUP" && e.originalAmount ? (
                              <span className="block text-[10px] text-slate-500 text-right font-bold">
                                {e.currency} {e.originalAmount}
                              </span>
                            ) : null}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
              {settings.includeStockPurchases && rig.totalCompras > 0 && (
                <p className="text-[11px] text-slate-600 bg-slate-50 rounded-xl p-2.5">
                  📦 Además, este mes hay <b>{fmt(rig.totalCompras)}</b> en compras de mercancía registradas en Stock (entradas con costo). Se cuentan como gasto en el Registro.
                </p>
              )}
            </>
          )}

          {tab === "rig" && (
            <>
              <div className="grid grid-cols-3 gap-1.5">
                <button type="button" id="btn-rig-pdf" disabled={busy} onClick={() => exportPdf(false)} className="py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60">
                  📄 PDF
                </button>
                <button type="button" id="btn-rig-share" disabled={busy} onClick={() => exportPdf(true)} className="py-2.5 rounded-xl bg-emerald-50 border-2 border-emerald-200 text-emerald-900 text-xs font-extrabold cursor-pointer disabled:opacity-60">
                  📤 Compartir
                </button>
                <button type="button" id="btn-rig-csv" onClick={exportCsv} className="py-2.5 rounded-xl bg-white border-2 border-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer">
                  📊 Excel
                </button>
              </div>
              {receiptPhotos.count > 0 && (
                <label className="flex items-start gap-2 text-[11.5px] font-bold text-slate-700 bg-slate-50 rounded-xl p-2.5 -mt-2" id="rig-include-receipts-label">
                  <input
                    type="checkbox"
                    id="rig-include-receipts"
                    checked={includeReceipts}
                    onChange={(e) => setIncludeReceipts(e.target.checked)}
                    className="w-4 h-4 mt-0.5 accent-emerald-600 shrink-0"
                  />
                  <span>
                    Adjuntar al PDF las fotos de los comprobantes ({receiptPhotos.count})
                    <span className="block text-[10.5px] font-normal text-slate-500">
                      Se añaden al final como anexo. El PDF ocupará unos {receiptPhotos.kb < 1024 ? `${Math.max(1, Math.round(receiptPhotos.kb))} KB` : `${(Math.round((receiptPhotos.kb / 1024) * 10) / 10).toLocaleString("es-ES")} MB`} más.
                    </span>
                  </span>
                </label>
              )}

              <div className="rounded-2xl border border-slate-200 overflow-hidden">
                <div className="flex items-center justify-between px-2 py-2 bg-slate-50">
                  <span className="text-xs font-extrabold">Ingresos y gastos por día</span>
                  <button type="button" onClick={() => setShowAllDays(!showAllDays)} className="text-[11px] font-bold text-emerald-800 cursor-pointer">
                    {showAllDays ? "Solo días con movimiento" : "Ver todos los días"}
                  </button>
                </div>
                <div className="overflow-x-auto">
                <table className="w-full text-[11.5px] tabular-nums" id="rig-table">
                  <thead>
                    <tr className="text-slate-500 text-[10.5px] uppercase">
                      <th className="text-left px-2 py-1.5">Día</th>
                      <th className="text-right px-2 py-1.5">Ingresos</th>
                      <th className="text-right px-2 py-1.5">Gastos</th>
                      <th className="text-right px-2 py-1.5">Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {daysToShow.length === 0 && (
                      <tr>
                        <td colSpan={4} className="text-center text-slate-500 py-4">
                          Sin ventas ni gastos este mes.
                        </td>
                      </tr>
                    )}
                    {daysToShow.map((d) => (
                      <tr key={d.date} className="border-t border-slate-100">
                        <td className="px-2 py-1.5 font-bold">{String(d.day).padStart(2, "0")}/{String(rig.month + 1).padStart(2, "0")}</td>
                        <td className="px-2 py-1.5 text-right">{formatCurrency(d.ingresos, "CUP", state.rates).replace("CUP ", "")}</td>
                        <td className="px-2 py-1.5 text-right text-rose-700">{formatCurrency(d.gastos, "CUP", state.rates).replace("CUP ", "")}</td>
                        <td className={`px-2 py-1.5 text-right font-extrabold ${d.resultado >= 0 ? "text-emerald-800" : "text-rose-700"}`}>
                          {formatCurrency(d.resultado, "CUP", state.rates).replace("CUP ", "")}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-300 bg-slate-50 font-extrabold">
                      <td className="px-2 py-2">Total</td>
                      <td className="px-2 py-2 text-right">{formatCurrency(rig.totalIngresos, "CUP", state.rates).replace("CUP ", "")}</td>
                      <td className="px-2 py-2 text-right text-rose-700">{formatCurrency(rig.totalGastos, "CUP", state.rates).replace("CUP ", "")}</td>
                      <td className="px-2 py-2 text-right">{formatCurrency(rig.utilidad, "CUP", state.rates).replace("CUP ", "")}</td>
                    </tr>
                  </tbody>
                </table>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[11.5px]">
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-slate-500 font-bold">Cobrado en efectivo</div>
                  <div className="font-extrabold">{fmt(rig.totalEfectivo)}</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-2.5">
                  <div className="text-slate-500 font-bold">Por transferencia</div>
                  <div className="font-extrabold">{fmt(rig.totalTransferencia)}</div>
                </div>
              </div>

              {rig.documentedPct !== null && (
                <p
                  className={`text-[11.5px] font-bold rounded-xl p-2.5 border ${
                    rig.documentedPct >= 80 ? "text-emerald-900 bg-emerald-50 border-emerald-200" : "text-amber-900 bg-amber-50 border-amber-200"
                  }`}
                  id="rig-no-receipt"
                >
                  {rig.documentedPct >= 80 ? "✅" : "⚠️"} Gastos con comprobante: {rig.documentedPct} %.{" "}
                  {rig.documentedPct >= 80
                    ? "Cumples el mínimo del 80 % que pide la ONAT para deducirlos."
                    : `La ONAT pide respaldar al menos el 80 % de los gastos. Te faltan comprobantes de ${fmt(rig.withoutReceipt)}.`}
                </p>
              )}

              {settings.profile && settings.profile.startsWith("tcp") && (() => {
                const pct = Math.min(100, Math.round((yearIncome / TCP_ANNUAL_THRESHOLD) * 100));
                const warn = pct >= 80;
                return (
                  <div
                    id="rig-annual-threshold"
                    className={`rounded-xl p-2.5 border text-[11.5px] space-y-1.5 ${warn ? "bg-amber-50 border-amber-200 text-amber-900" : "bg-slate-50 border-slate-200 text-slate-700"}`}
                  >
                    <div className="font-bold">
                      {warn ? "⚠️" : "📈"} Ingresos de {ym.y} hasta este mes: {fmt(yearIncome)} ({pct} % de {fmt(TCP_ANNUAL_THRESHOLD)})
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                      <div className={`h-full ${warn ? "bg-amber-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} />
                    </div>
                    <div className="text-[10.5px] leading-snug opacity-90">
                      {pct >= 100
                        ? "Superas el límite anual de referencia para trabajadores por cuenta propia. Consulta con la ONAT si debes cambiar de régimen o constituir una MIPYME."
                        : warn
                        ? "Te acercas al límite anual de referencia del trabajo por cuenta propia. Prepárate para un posible cambio de régimen (consulta con la ONAT)."
                        : "Referencia del límite anual de ingresos para el trabajo por cuenta propia. Verifica la cifra vigente con la ONAT."}
                    </div>
                  </div>
                );
              })()}

              {/* Taxes */}
              <div className="rounded-2xl border border-slate-200 p-3 space-y-2" id="rig-taxes">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold">🏛️ Tributos estimados del mes</span>
                  <button type="button" onClick={() => setShowTaxSettings(!showTaxSettings)} className="text-[11px] font-bold text-emerald-800 cursor-pointer" id="btn-rig-tax-settings">
                    {showTaxSettings ? "Listo" : "Ajustar"}
                  </button>
                </div>
                {!showTaxSettings &&
                  (rig.taxes.length ? (
                    <>
                      {rig.taxes.map((t) => (
                        <div key={t.label} className="flex justify-between gap-2 text-[11.5px]">
                          <span className="text-slate-700">
                            {t.label}{" "}
                            <span className="text-slate-500">
                              ({t.percent} % de {baseLabel(t.base)}
                              {t.exempt ? `, menos ${fmt(t.exempt)} exentos` : ""})
                            </span>
                          </span>
                          <span className="font-extrabold shrink-0">{fmt(t.amount)}</span>
                        </div>
                      ))}
                      <div className="flex justify-between border-t border-slate-200 pt-1.5 text-xs font-extrabold">
                        <span>Total estimado</span>
                        <span id="rig-total-taxes">{fmt(rig.totalTaxes)}</span>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11.5px] text-slate-500">No hay tributos activados. Pulsa «Ajustar».</p>
                  ))}
                {showTaxSettings && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-extrabold text-slate-600 uppercase">Tu tipo de negocio</div>
                    <div className="grid grid-cols-1 gap-1.5" id="rig-profiles">
                      {(Object.keys(RIG_PROFILES) as Exclude<RigProfile, "personalizado">[]).map((k) => {
                        const p = RIG_PROFILES[k];
                        const active = (settings.profile || "tcp_general") === k;
                        return (
                          <button
                            type="button"
                            key={k}
                            id={`rig-profile-${k}`}
                            onClick={() => updateSettings({ profile: k, taxes: p.taxes.map((t) => ({ ...t })) })}
                            className={`text-left p-2.5 rounded-xl border-2 cursor-pointer ${active ? "border-emerald-600 bg-emerald-50" : "border-slate-200 bg-white"}`}
                          >
                            <div className="text-xs font-extrabold text-slate-900">
                              {active ? "● " : ""}
                              {p.label}
                            </div>
                            <div className="text-[10.5px] text-slate-600 leading-snug">{p.note}</div>
                          </button>
                        );
                      })}
                      {settings.profile === "personalizado" && (
                        <div className="text-[11px] font-bold text-slate-600">● Personalizado (has cambiado los porcentajes)</div>
                      )}
                    </div>
                    <div className="text-[11px] font-extrabold text-slate-600 uppercase pt-1">Tributos</div>
                    {settings.taxes.map((t, i) => (
                      <div key={t.id} className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={t.enabled}
                          onChange={(e) => {
                            const taxes = settings.taxes.map((x, j) => (j === i ? { ...x, enabled: e.target.checked } : x));
                            updateSettings({ taxes, profile: "personalizado" });
                          }}
                          className="w-4 h-4 accent-emerald-600 shrink-0"
                          aria-label={t.label}
                        />
                        <span className="flex-1 text-[11.5px] leading-tight">
                          {t.label}
                          <span className="block text-[10.5px] text-slate-500">
                            sobre {baseLabel(t.base)}
                            {t.exemptMonthly ? `, menos ${t.exemptMonthly} CUP exentos al mes` : ""}
                          </span>
                        </span>
                        <NumericInput
                          value={t.percent}
                          onValueChange={(v) => {
                            const taxes = settings.taxes.map((x, j) => (j === i ? { ...x, percent: Math.max(0, Math.min(100, v)) } : x));
                            updateSettings({ taxes, profile: "personalizado" });
                          }}
                          className="w-16 h-8 rounded-lg border border-slate-300 px-2 text-right text-xs font-bold"
                          aria-label={`Porcentaje de ${t.label}`}
                        />
                        <span className="text-xs font-bold">%</span>
                      </div>
                    ))}
                    <label className="flex items-center gap-2 text-[11.5px] pt-1">
                      <input
                        type="checkbox"
                        checked={settings.includeStockPurchases}
                        onChange={(e) => updateSettings({ includeStockPurchases: e.target.checked })}
                        className="w-4 h-4 accent-emerald-600"
                      />
                      Contar las compras de mercancía registradas en Stock como gasto
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={settings.taxpayerName || ""}
                        onChange={(e) => updateSettings({ taxpayerName: e.target.value })}
                        placeholder={state.business?.owner ? `${state.business.owner} (de Ajustes)` : "Nombre del titular"}
                        className="h-9 rounded-lg border border-slate-300 px-2 text-xs"
                      />
                      <input
                        value={settings.taxpayerId || ""}
                        onChange={(e) => updateSettings({ taxpayerId: e.target.value })}
                        placeholder={state.business?.taxId ? `${state.business.taxId} (de Ajustes)` : "NIT"}
                        className="h-9 rounded-lg border border-slate-300 px-2 text-xs"
                      />
                    </div>
                  </div>
                )}
                <p className="text-[10.5px] text-slate-500 leading-snug">
                  Es una estimación con los porcentajes que configures. Compruébalos con la ONAT o con tu contador antes de declarar.
                </p>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Expense form */}
      {draft && (
        <div className="fixed inset-0 z-[910] bg-black/60 flex items-end sm:items-center justify-center" id="expense-form">
          <div
            className="bg-[var(--color-card-bg,#fff)] w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl px-4 pt-4 cm-safe-bottom space-y-3 overflow-y-auto text-slate-900"
            style={{ maxHeight: "calc(92dvh / var(--app-scale, 1))" }}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-base">{draft.id ? "Editar gasto" : "Nuevo gasto"}</h3>
              <button type="button" onClick={() => setDraft(null)} className="w-8 h-8 rounded-lg bg-slate-100 font-black cursor-pointer" aria-label="Cancelar">
                ✕
              </button>
            </div>

            <div>
              <div className="text-[11px] font-extrabold text-slate-600 uppercase mb-1.5">Concepto</div>
              <div className="grid grid-cols-3 gap-1.5">
                {EXPENSE_CATEGORIES.map((c) => (
                  <button
                    type="button"
                    key={c.id}
                    id={`exp-cat-${c.id}`}
                    onClick={() => setDraft({ ...draft, category: c.id })}
                    className={`p-2 rounded-xl border-2 text-[10.5px] font-bold leading-tight cursor-pointer ${
                      draft.category === c.id ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <span className="block text-lg">{c.emoji}</span>
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-extrabold text-slate-600 uppercase">¿Qué compraste o pagaste?</span>
              <input
                id="exp-description"
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                placeholder="Ej.: 2 cajas de cerveza, corriente de noviembre…"
                className="mt-1 w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </label>

            <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
              <label className="block">
                <span className="text-[11px] font-extrabold text-slate-600 uppercase">Importe</span>
                <NumericInput
                  id="exp-amount"
                  value={draft.originalAmount || ""}
                  onValueChange={(v) => setDraft({ ...draft, originalAmount: v })}
                  inputMode="decimal"
                  className="mt-1 w-full h-11 rounded-xl border border-slate-300 px-3 text-base font-extrabold"
                />
              </label>
              <div className="flex gap-1">
                {(["CUP", "USD", "EUR", "MLC"] as CurrencyCode[]).map((c) => (
                  <button
                    type="button"
                    key={c}
                    onClick={() => setDraft({ ...draft, currency: c })}
                    className={`h-11 px-2 rounded-xl text-[11px] font-extrabold border-2 cursor-pointer ${
                      draft.currency === c ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 text-slate-600"
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
            {draft.currency !== "CUP" && draft.originalAmount > 0 && rate(draft.currency) > 0 && (
              <p className="text-[11px] text-slate-600 -mt-1">
                = {fmt(roundCurrency(draft.originalAmount * rate(draft.currency)))} a la tasa de {rate(draft.currency)} CUP
              </p>
            )}

            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="text-[11px] font-extrabold text-slate-600 uppercase">Fecha</span>
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                  className="mt-1 w-full h-11 rounded-xl border border-slate-300 px-2 text-sm"
                />
              </label>
              <div>
                <span className="text-[11px] font-extrabold text-slate-600 uppercase">Pagado con</span>
                <div className="mt-1 grid grid-cols-2 gap-1">
                  {(["cash", "transfer"] as const).map((pm) => (
                    <button
                      type="button"
                      key={pm}
                      onClick={() => setDraft({ ...draft, paymentMethod: pm })}
                      className={`h-11 rounded-xl text-[11px] font-extrabold border-2 cursor-pointer ${
                        draft.paymentMethod === pm ? "border-emerald-600 bg-emerald-50 text-emerald-950" : "border-slate-200 text-slate-600"
                      }`}
                    >
                      {pm === "cash" ? "💵 Efectivo" : "📲 Transf."}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="block">
              <span className="text-[11px] font-extrabold text-slate-600 uppercase">Proveedor (opcional)</span>
              <input
                value={draft.supplier}
                onChange={(e) => setDraft({ ...draft, supplier: e.target.value })}
                placeholder="A quién se lo pagaste"
                className="mt-1 w-full h-11 rounded-xl border border-slate-300 px-3 text-sm"
              />
            </label>

            {draft.paymentMethod === "cash" && (
              <label className="flex items-center gap-2 text-[12px] font-bold">
                <input
                  type="checkbox"
                  checked={draft.fromCashDrawer}
                  onChange={(e) => setDraft({ ...draft, fromCashDrawer: e.target.checked })}
                  className="w-5 h-5 accent-emerald-600"
                />
                Salió del dinero de la caja
              </label>
            )}
            <label className="flex items-center gap-2 text-[12px] font-bold">
              <input
                type="checkbox"
                checked={draft.hasReceipt}
                onChange={(e) => setDraft({ ...draft, hasReceipt: e.target.checked })}
                className="w-5 h-5 accent-emerald-600"
              />
              Tengo factura o comprobante
            </label>

            <div className="rounded-2xl border-2 border-dashed border-slate-300 p-3 space-y-2" id="exp-photo-box">
              <div className="text-[11px] font-extrabold text-slate-600 uppercase">📷 Foto del comprobante (opcional)</div>
              {draft.receiptImage ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setViewer({
                        id: draft.id || "",
                        date: draft.date,
                        createdAt: 0,
                        category: draft.category,
                        description: draft.description,
                        amount: roundCurrency(draft.originalAmount * (rate(draft.currency) || 1)),
                        paymentMethod: draft.paymentMethod,
                        supplier: draft.supplier,
                        receiptImage: draft.receiptImage,
                        fromForm: true,
                      })
                    }
                    className="shrink-0 cursor-pointer"
                    aria-label="Ver la foto"
                  >
                    <img src={draft.receiptImage} alt="Comprobante" id="exp-photo-thumb" className="w-16 h-20 object-cover rounded-lg border border-slate-200" />
                  </button>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="text-[11px] text-slate-600">✓ Foto adjunta ({dataUrlKb(draft.receiptImage)} KB). Solo se guarda en este dispositivo y en sus copias de seguridad.</div>
                    <div className="flex gap-1.5">
                      <button type="button" disabled={photoBusy} onClick={() => pickPhoto("camera")} className="px-2.5 h-8 rounded-lg bg-slate-100 text-[11px] font-extrabold cursor-pointer disabled:opacity-60">
                        Cambiar
                      </button>
                      <button
                        type="button"
                        id="btn-exp-photo-remove"
                        onClick={() => setDraft({ ...draft, receiptImage: undefined })}
                        className="px-2.5 h-8 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-extrabold cursor-pointer"
                      >
                        Quitar foto
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5">
                  <button type="button" id="btn-exp-photo-camera" disabled={photoBusy} onClick={() => pickPhoto("camera")} className="h-10 rounded-xl bg-emerald-50 border-2 border-emerald-200 text-emerald-900 text-xs font-extrabold cursor-pointer disabled:opacity-60">
                    📷 Hacer foto
                  </button>
                  <button type="button" id="btn-exp-photo-gallery" disabled={photoBusy} onClick={() => pickPhoto("gallery")} className="h-10 rounded-xl bg-white border-2 border-slate-200 text-slate-800 text-xs font-extrabold cursor-pointer disabled:opacity-60">
                    🖼️ De la galería
                  </button>
                </div>
              )}
              {photoBusy && <div className="text-[11px] text-slate-500">Preparando la foto…</div>}
              <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={onPhotoFile} id="exp-photo-camera-input" />
              <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={onPhotoFile} id="exp-photo-gallery-input" />
            </div>

            {error && (
              <div className="text-xs font-bold text-rose-900 bg-rose-50 border border-rose-200 rounded-xl px-2 py-2" id="exp-error">
                {error}
              </div>
            )}

            {lockedDraft && (
              <div id="expense-seller-locked" className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                🔒 Solo un administrador puede cambiar o borrar un gasto ya anotado.
              </div>
            )}
            <div className="flex gap-2 pt-1">
              {draft.id && !lockedDraft && (
                <button
                  type="button"
                  id="btn-delete-expense"
                  onClick={() => {
                    if (window.confirm("¿Eliminar este gasto?")) {
                      actions.deleteExpense(draft.id!);
                      setDraft(null);
                      flash("Gasto eliminado.");
                    }
                  }}
                  className="px-4 h-12 rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-800 font-extrabold text-sm cursor-pointer"
                >
                  Eliminar
                </button>
              )}
              <button type="button" id="btn-save-expense" onClick={saveDraft} disabled={lockedDraft} className="disabled:opacity-40 flex-1 h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer">
                Guardar gasto
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Receipt photo viewer */}
      {viewer?.receiptImage && (
        <div className="fixed inset-0 z-[920] bg-black/90 flex flex-col" id="receipt-viewer" onClick={() => setViewer(null)}>
          <div className="px-4 cm-safe-top pb-2 text-white text-xs font-bold flex items-center justify-between gap-2" onClick={(ev) => ev.stopPropagation()}>
            <span className="min-w-0 truncate">
              {new Date(viewer.date + "T12:00:00").toLocaleDateString("es-ES")} · {viewer.supplier || viewer.description} · {fmt(viewer.amount)}
            </span>
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center px-2">
            <img src={viewer.receiptImage} alt="Comprobante" className="max-w-full max-h-full object-contain rounded-lg" onClick={(ev) => ev.stopPropagation()} />
          </div>
          <div className={`grid ${viewer.fromForm ? "grid-cols-2" : "grid-cols-3"} gap-2 px-4 pt-2 cm-safe-bottom pb-3`} onClick={(ev) => ev.stopPropagation()}>
            <button type="button" id="btn-viewer-share" onClick={() => shareReceipt(viewer)} className="h-11 rounded-xl bg-emerald-600 text-white text-xs font-extrabold cursor-pointer">
              📤 Compartir
            </button>
            {!viewer.fromForm && (
            <button
              type="button"
              id="btn-viewer-change"
              onClick={() => {
                const cur = (state.expenses || []).find((x) => x.id === viewer.id);
                setViewer(null);
                if (cur) editExpense(cur);
              }}
              className="h-11 rounded-xl bg-white/15 text-white text-xs font-extrabold cursor-pointer"
            >
              ✏️ Cambiar
            </button>
            )}
            <button type="button" id="btn-viewer-close" onClick={() => setViewer(null)} className="h-11 rounded-xl bg-white/15 text-white text-xs font-extrabold cursor-pointer">
              Cerrar
            </button>
          </div>
        </div>
      )}
    </div>,
    document.getElementById("root") || document.body
  );
}
