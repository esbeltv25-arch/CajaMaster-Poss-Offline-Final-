import { useMemo, useState } from "react";
import { actions } from "../store";
import { currentUserName, useIsSeller } from "../services/userSession";
import type { Movement, Product } from "../types";
import {
  EXPIRY_DAY_OPTIONS,
  describeDaysLeft,
  expiringLots,
  expiryWriteOffReason,
  formatExpiry,
  setExpiryAlertDays,
  type StockLot,
} from "../utils/expiry";

/**
 * «Productos por vencer»: batches expired or expiring within N days, with «Dar de baja como merma».
 */
export function ExpiryModal({
  isOpen,
  onClose,
  products,
  movements,
  days,
  onDaysChange,
  onWrittenOff,
}: {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  movements: Movement[];
  days: number;
  onDaysChange: (d: number) => void;
  onWrittenOff?: (msg: string) => void;
}) {
  const [confirm, setConfirm] = useState<StockLot | null>(null);
  // Writing off stock is for an administrator; a seller only sees the warning
  const isSeller = useIsSeller();
  const lots = useMemo(() => expiringLots(products, movements, days), [products, movements, days]);
  if (!isOpen) return null;

  const writeOff = (l: StockLot) => {
    const p = products.find((x) => x.id === l.productId);
    const qty = Math.min(l.qty, p?.stock ?? 0);
    if (qty > 0) {
      actions.registerStockMovement({
        productId: l.productId,
        type: "LOSS",
        qty,
        reason: expiryWriteOffReason(l),
        user: currentUserName("Administrador"),
        unitCost: l.unitCost,
        lotRef: l.entryId,
      });
      onWrittenOff?.(`Merma registrada: −${qty} ${l.unit} de «${l.productName}» (caducado)`);
    }
    setConfirm(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70" onClick={onClose}>
      <div
        id="expiry-modal"
        className="w-full sm:max-w-lg max-h-[88vh] flex flex-col bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 px-5 pt-4 pb-2">
          <h2 className="font-extrabold text-base text-slate-900 dark:text-white">⏰ Productos por vencer</h2>
          <button id="btn-expiry-close" onClick={onClose} className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">
            Cerrar
          </button>
        </div>
        <div className="px-5 pb-2 flex items-center gap-1.5 flex-wrap text-[11px] font-bold text-slate-500">
          <span>Avisar con</span>
          {EXPIRY_DAY_OPTIONS.map((d) => (
            <button
              key={d}
              id={`btn-expiry-days-${d}`}
              onClick={() => {
                setExpiryAlertDays(d);
                onDaysChange(d);
              }}
              className={`px-2.5 py-1 rounded-full cursor-pointer ${
                d === days ? "bg-amber-400 text-slate-950" : "bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
              }`}
            >
              {d} días
            </button>
          ))}
          <span>de antelación</span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 space-y-2">
          {lots.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-10">
              Ningún lote vence en los próximos {days} días. 👍
            </p>
          ) : (
            lots.map((l) => {
              const expired = l.daysLeft < 0;
              return (
                <div
                  key={l.entryId}
                  data-expiry-row={l.productId}
                  className={`rounded-2xl border p-3 flex items-center gap-3 ${
                    expired ? "border-rose-300 bg-rose-50 dark:bg-rose-950/30" : "border-amber-300 bg-amber-50 dark:bg-amber-950/30"
                  }`}
                >
                  {l.productImage ? (
                    <img src={l.productImage} alt="" className="w-11 h-11 rounded-xl object-cover shrink-0" />
                  ) : (
                    <div className="text-2xl">{l.productEmoji || "📦"}</div>
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-extrabold text-sm text-slate-900 dark:text-white truncate">{l.productName}</div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      {l.lot ? `Lote ${l.lot} · ` : ""}
                      {formatExpiry(l.expiryDate)} ·{" "}
                      <b className={expired ? "text-rose-700 dark:text-rose-300" : "text-amber-800 dark:text-amber-300"}>
                        {describeDaysLeft(l.daysLeft)}
                      </b>
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Quedan ≈ {l.qty} {l.unit}
                    </div>
                  </div>
                  {isSeller ? (
                    <span className="shrink-0 text-[10px] font-bold text-slate-500 max-w-[7rem] text-right" data-expiry-seller-note>
                      Avisa a un administrador
                    </span>
                  ) : (
                  <button
                    data-expiry-writeoff={l.entryId}
                    onClick={() => setConfirm(l)}
                    className="shrink-0 px-2.5 py-2 rounded-xl bg-rose-600 text-white text-[11px] font-bold cursor-pointer"
                  >
                    Dar de baja
                  </button>
                  )}
                </div>
              );
            })
          )}
          <p className="text-[10px] text-slate-400 px-1 pt-1">
            «Quedan ≈» es una estimación: la app supone que se venden primero las unidades que entraron antes. Si
            no coincide, cuenta lo que hay y usa «Ajuste Físico».
          </p>
        </div>
      </div>

      {confirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60" onClick={(e) => { e.stopPropagation(); setConfirm(null); }}>
          <div id="expiry-confirm" className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 p-5 space-y-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">¿Dar de baja como merma?</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Se restarán <b>{Math.min(confirm.qty, products.find((p) => p.id === confirm.productId)?.stock ?? 0)} {confirm.unit}</b> de «
              {confirm.productName}» con el motivo «{expiryWriteOffReason(confirm)}». Saldrá como merma en el Kardex, el cierre y el IPV.
            </p>
            <div className="flex gap-2">
              <button onClick={() => setConfirm(null)} className="flex-1 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-bold cursor-pointer">
                Cancelar
              </button>
              <button id="btn-expiry-confirm" onClick={() => writeOff(confirm)} className="flex-1 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer">
                Dar de baja
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
