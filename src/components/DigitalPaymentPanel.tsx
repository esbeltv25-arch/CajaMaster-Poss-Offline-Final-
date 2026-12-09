import { useEffect, useMemo, useState } from "react";
import type { PaymentStatus } from "../types";
import {
  getGatewayConfig,
  isValidCard,
  isValidCubanMobile,
  buildTransferQrText,
  parseTransfermovilQr,
  formatCard,
  qrTextToDataUrl,
  cleanTransactionId,
} from "../services/paymentGateways";

type Provider = "transfermovil" | "enzona";
type QrMode = "online" | "transfer";

export interface DigitalPaymentState {
  txId: string;
  status: PaymentStatus;
  /** What was shown to the customer (stored on the sale). */
  qrKind?: "pago_en_linea" | "transferencia" | "enzona";
}

/**
 * Checkout panel for Transfermóvil / EnZona: shows the business QR (or the
 * transfer QR + card/phone to dictate), and collects the SMS transaction number.
 */
export function DigitalPaymentPanel({
  provider,
  amountLabel,
  value,
  onChange,
}: {
  provider: Provider;
  amountLabel: string;
  value: DigitalPaymentState;
  onChange: (v: DigitalPaymentState) => void;
}) {
  const [cfgVersion, setCfgVersion] = useState(0);
  useEffect(() => {
    const h = () => setCfgVersion((v) => v + 1);
    window.addEventListener("cajamaster-gateways-changed", h);
    return () => window.removeEventListener("cajamaster-gateways-changed", h);
  }, []);
  const cfg = useMemo(() => getGatewayConfig(), [cfgVersion]);

  const onlineQr = parseTransfermovilQr(cfg.transfermovil.onlineQr)?.kind === "pago_en_linea" ? cfg.transfermovil.onlineQr.trim() : "";
  const hasTransfer = isValidCard(cfg.transfermovil.merchantCard);
  const phoneOk = isValidCubanMobile(cfg.transfermovil.merchantPhone);
  const enzonaQr = cfg.enzona.qr.trim();

  const [mode, setMode] = useState<QrMode>(onlineQr ? "online" : "transfer");
  useEffect(() => {
    if (mode === "online" && !onlineQr && hasTransfer) setMode("transfer");
    if (mode === "transfer" && !hasTransfer && onlineQr) setMode("online");
  }, [mode, onlineQr, hasTransfer]);

  const qrText =
    provider === "enzona"
      ? enzonaQr
      : mode === "online"
      ? onlineQr
      : hasTransfer
      ? buildTransferQrText(cfg.transfermovil.merchantCard, cfg.transfermovil.merchantPhone)
      : "";
  const qrKind: DigitalPaymentState["qrKind"] =
    provider === "enzona" ? "enzona" : mode === "online" ? "pago_en_linea" : "transferencia";

  const [qrImg, setQrImg] = useState<string>("");
  useEffect(() => {
    let alive = true;
    if (!qrText) {
      setQrImg("");
      return;
    }
    qrTextToDataUrl(qrText, 480)
      .then((u) => alive && setQrImg(u))
      .catch(() => alive && setQrImg(""));
    return () => {
      alive = false;
    };
  }, [qrText]);

  // Keep the parent informed of which QR is on screen.
  useEffect(() => {
    if (value.qrKind !== qrKind) onChange({ ...value, qrKind });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qrKind]);

  const [fullscreen, setFullscreen] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = (label: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopied(label);
    setTimeout(() => setCopied(null), 2000);
  };

  const isTM = provider === "transfermovil";
  const accent = isTM ? "bg-blue-700" : "bg-red-600";
  const nothingConfigured = isTM ? !onlineQr && !hasTransfer : !enzonaQr;

  const qrBlock = (big: boolean) =>
    qrImg ? (
      <img
        id={big ? "gw-qr-full" : "gw-qr"}
        src={qrImg}
        alt="QR de cobro"
        className={`${big ? "w-[min(80vw,60vh)]" : "w-44 h-44"} aspect-square rounded-xl bg-white`}
      />
    ) : null;

  const modeLabel =
    qrKind === "pago_en_linea" ? "Pago en Línea" : qrKind === "transferencia" ? "Transferencia" : "EnZona";

  return (
    <div id={`gw-panel-${provider}`} className="bg-white rounded-2xl p-3.5 border border-slate-200 space-y-3 text-slate-900">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2">
        <div className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-lg ${accent} text-white text-[10px] font-black flex items-center justify-center`}>
            {isTM ? "TM" : "EZ"}
          </span>
          <span className="font-extrabold text-xs">{isTM ? "Cobro con Transfermóvil" : "Cobro con EnZona"}</span>
        </div>
        <span className="font-mono text-sm font-black text-slate-900 bg-slate-100 px-2 py-0.5 rounded-md">{amountLabel}</span>
      </div>

      {nothingConfigured ? (
        <div id="gw-not-configured" className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] leading-relaxed">
          <b>Falta configurar el cobro.</b> Ve a <b>Ajustes → Cobros con Transfermóvil y EnZona</b>
          {isTM ? " y sube la foto de tu QR de Pago en Línea o pon tu tarjeta y móvil." : " y sube la foto del QR de tu comercio."}
          <br />
          Mientras tanto, puedes registrar el cobro anotando el número de transacción del SMS.
        </div>
      ) : (
        <>
          {isTM && onlineQr && hasTransfer && (
            <div className="grid grid-cols-2 gap-1.5" role="tablist">
              {(["online", "transfer"] as const).map((m) => (
                <button
                  key={m}
                  id={`gw-mode-${m}`}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                    mode === m ? "bg-blue-700 text-white" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {m === "online" ? "Pago en Línea" : "Transferencia"}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col items-center gap-2">
            {qrBlock(false)}
            <button
              id="btn-gw-fullscreen"
              type="button"
              onClick={() => setFullscreen(true)}
              className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-extrabold cursor-pointer"
            >
              ⛶ Mostrar al cliente
            </button>
            <p className="text-[10.5px] text-slate-500 text-center leading-snug">
              {qrKind === "pago_en_linea"
                ? `El cliente escanea con Transfermóvil → Pago en Línea y escribe ${amountLabel}.`
                : qrKind === "transferencia"
                ? `El cliente escanea con Transfermóvil → Transferencia y envía ${amountLabel}.`
                : `El cliente escanea con EnZona y paga ${amountLabel}.`}
            </p>
          </div>

          {isTM && mode === "transfer" && hasTransfer && (
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1.5 text-xs">
              <div className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Si no puede escanear, díctale:</div>
              <div className="flex items-center justify-between gap-2">
                <span>
                  Tarjeta: <b id="gw-card-text" className="font-mono">{formatCard(cfg.transfermovil.merchantCard)}</b>
                </span>
                <button type="button" onClick={() => copy("card", cfg.transfermovil.merchantCard)} className="text-[10px] font-bold text-blue-700 cursor-pointer">
                  {copied === "card" ? "✓" : "Copiar"}
                </button>
              </div>
              {phoneOk && (
                <div className="flex items-center justify-between gap-2">
                  <span>
                    Móvil a confirmar: <b className="font-mono">{cfg.transfermovil.merchantPhone}</b>
                  </span>
                  <button type="button" onClick={() => copy("phone", cfg.transfermovil.merchantPhone)} className="text-[10px] font-bold text-blue-700 cursor-pointer">
                    {copied === "phone" ? "✓" : "Copiar"}
                  </button>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Confirmation */}
      <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
        <label htmlFor="gw-txid" className="text-[10px] font-extrabold text-slate-600 uppercase tracking-wider block">
          Nº de transacción (del SMS)
        </label>
        <input
          id="gw-txid"
          autoComplete="off"
          value={value.txId}
          onChange={(e) => {
            const txId = cleanTransactionId(e.target.value);
            onChange({ ...value, txId, status: txId ? "COMPLETADO" : value.status });
          }}
          placeholder="Ej. KW2D4F7H9..."
          className="w-full rounded-xl border border-slate-200 bg-white px-3 h-10 text-sm font-mono outline-none focus:border-blue-500"
        />
        {!value.txId && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              id="gw-status-pending"
              type="button"
              onClick={() => onChange({ ...value, status: "PENDIENTE" })}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
                value.status === "PENDIENTE" ? "bg-amber-400 text-slate-950 font-black" : "bg-white border border-slate-200 text-slate-700"
              }`}
            >
              ⏳ Aún no llega el SMS
            </button>
            <button
              id="gw-status-done"
              type="button"
              onClick={() => onChange({ ...value, status: "COMPLETADO" })}
              className={`py-1.5 px-2 rounded-lg text-[11px] font-bold cursor-pointer ${
                value.status === "COMPLETADO" ? "bg-emerald-600 text-white font-black" : "bg-white border border-slate-200 text-slate-700"
              }`}
            >
              ✅ Ya cobrado
            </button>
          </div>
        )}
        <p className="text-[10px] text-slate-500">
          {value.txId
            ? "Se registrará como cobrada con este número (sale en el ticket y en el cierre)."
            : value.status === "PENDIENTE"
            ? "Quedará pendiente. Cuando llegue el SMS, usa «Marcar pagado» en el historial y escribe el número."
            : "Se registrará como cobrada sin número de transacción."}
        </p>
      </div>

      {fullscreen && (
        <div
          id="gw-fullscreen"
          className="fixed inset-0 z-[300] bg-white flex flex-col items-center justify-center gap-4 p-4 text-slate-900"
          onClick={() => setFullscreen(false)}
        >
          <div className="text-sm font-extrabold text-slate-500 uppercase tracking-wider">
            {isTM ? "Transfermóvil" : "EnZona"} · {modeLabel}
          </div>
          <div className="text-4xl font-black font-mono">{amountLabel}</div>
          {qrBlock(true)}
          {qrKind === "transferencia" && (
            <div className="text-center text-lg">
              <div className="font-mono font-black">{formatCard(cfg.transfermovil.merchantCard)}</div>
              {phoneOk && <div className="text-base text-slate-600">Confirmar a: <b className="font-mono">{cfg.transfermovil.merchantPhone}</b></div>}
            </div>
          )}
          <div className="text-xs text-slate-400">Toca la pantalla para volver</div>
        </div>
      )}
    </div>
  );
}

/** History row action: confirm a pending digital sale with the SMS number. */
export function MarkPaidInline({ onConfirm }: { onConfirm: (txId: string | undefined) => void }) {
  const [open, setOpen] = useState(false);
  const [tx, setTx] = useState("");
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mark-paid-btn px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-black text-[10px] transition cursor-pointer shadow-xs"
      >
        ✓ Marcar pagado
      </button>
    );
  }
  return (
    <div className="flex items-center gap-1.5 w-full">
      <input
        autoFocus
        value={tx}
        onChange={(e) => setTx(cleanTransactionId(e.target.value))}
        placeholder="Nº transacción (SMS)"
        className="mark-paid-tx flex-1 min-w-0 rounded-lg border border-amber-300 bg-white px-2 h-8 text-xs font-mono outline-none text-slate-900"
      />
      <button
        type="button"
        onClick={() => onConfirm(tx || undefined)}
        className="mark-paid-ok px-2.5 h-8 rounded-lg bg-emerald-600 text-white font-black text-[10px] cursor-pointer"
      >
        Confirmar
      </button>
      <button type="button" onClick={() => setOpen(false)} className="px-2 h-8 rounded-lg bg-slate-100 text-slate-600 text-[10px] font-bold cursor-pointer">
        ✕
      </button>
    </div>
  );
}
