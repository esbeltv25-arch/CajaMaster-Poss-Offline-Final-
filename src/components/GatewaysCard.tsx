import { useEffect, useRef, useState } from "react";
import {
  getGatewayConfig,
  saveGatewayConfig,
  isValidCard,
  isValidCubanMobile,
  normalizeMobile,
  onlyDigits,
  formatCard,
  parseTransfermovilQr,
  decodeQrFromImageFile,
  type PaymentGatewayConfig,
} from "../services/paymentGateways";

/**
 * Ajustes → «Cobros con Transfermóvil y EnZona».
 * Card + confirmation phone (Transferencia QR is generated from them) and the
 * business QRs (Pago en Línea / EnZona) read from a photo or screenshot.
 */
export function GatewaysCard() {
  const [cfg, setCfg] = useState<PaymentGatewayConfig>(() => getGatewayConfig());
  const [card, setCard] = useState(() => formatCard(cfg.transfermovil.merchantCard));
  const [phone, setPhone] = useState(() => cfg.transfermovil.merchantPhone);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<"tm" | "ez" | null>(null);
  const tmFile = useRef<HTMLInputElement>(null);
  const ezFile = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 6000);
    return () => clearTimeout(t);
  }, [msg]);

  const persist = (next: PaymentGatewayConfig, text: string) => {
    saveGatewayConfig(next);
    setCfg(next);
    setMsg({ ok: true, text });
  };

  const saveCardPhone = () => {
    const c = onlyDigits(card);
    const p = normalizeMobile(phone);
    if (c && !isValidCard(c)) return setMsg({ ok: false, text: "La tarjeta debe tener 16 dígitos." });
    if (p && !isValidCubanMobile(p)) return setMsg({ ok: false, text: "El móvil debe tener 8 dígitos y empezar por 5 o 6." });
    persist(
      { ...cfg, transfermovil: { ...cfg.transfermovil, merchantCard: c, merchantPhone: p } },
      c ? "Tarjeta y móvil guardados." : "Datos de transferencia borrados."
    );
    setCard(formatCard(c));
    setPhone(p);
  };

  const readQr = async (file: File | undefined, which: "tm" | "ez") => {
    if (!file) return;
    setBusy(which);
    try {
      const text = await decodeQrFromImageFile(file);
      if (!text) {
        setMsg({ ok: false, text: "No se encontró ningún QR en la imagen. Prueba con una captura más nítida o recortada." });
        return;
      }
      if (which === "tm") {
        const info = parseTransfermovilQr(text);
        if (!info) {
          setMsg({ ok: false, text: "Ese QR no es de Transfermóvil." });
        } else if (info.kind === "transferencia") {
          // A transfer QR: take card + phone from it.
          setCard(formatCard(info.card));
          setPhone(info.phone);
          persist(
            { ...cfg, transfermovil: { ...cfg.transfermovil, merchantCard: info.card, merchantPhone: info.phone } },
            "Era un QR de Transferencia: se han cargado la tarjeta y el móvil."
          );
        } else {
          persist(
            { ...cfg, transfermovil: { ...cfg.transfermovil, onlineQr: text.trim() } },
            `QR de Pago en Línea guardado${info.title ? ` («${info.title}»)` : ""}.`
          );
        }
      } else {
        if (parseTransfermovilQr(text)) {
          setMsg({ ok: false, text: "Ese QR es de Transfermóvil; súbelo en el apartado de Transfermóvil." });
        } else {
          persist({ ...cfg, enzona: { ...cfg.enzona, qr: text.trim() } }, "QR de EnZona guardado.");
        }
      }
    } catch (e: any) {
      setMsg({ ok: false, text: e?.message || "No se pudo leer la imagen." });
    } finally {
      setBusy(null);
      if (tmFile.current) tmFile.current.value = "";
      if (ezFile.current) ezFile.current.value = "";
    }
  };

  const online = parseTransfermovilQr(cfg.transfermovil.onlineQr);
  const onlineInfo = online && online.kind === "pago_en_linea" ? online : null;
  const hasTransfer = isValidCard(cfg.transfermovil.merchantCard);

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="gateways-card">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-blue-700 text-white flex items-center justify-center text-sm font-black shrink-0">TM</div>
        <div className="min-w-0 flex-1">
          <h3 className="font-extrabold text-sm text-slate-900 leading-tight">Cobros con Transfermóvil y EnZona</h3>
          <p className="text-[11px] text-slate-500 leading-snug">
            Al cobrar, la app enseña tu QR al cliente. Él paga desde su teléfono y tú anotas el número de transacción del SMS. Funciona sin internet en la caja.
          </p>
        </div>
      </div>

      {/* Pago en Línea */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
        <div className="text-xs font-extrabold text-slate-900">1 · QR de «Pago en Línea» (recomendado)</div>
        <p className="text-[11px] text-slate-500 leading-snug">
          El QR de pago que te da el banco para tu negocio (lleva el logo de Transfermóvil en el centro). Es el que exige la normativa, y el cliente recibe bonificación. Haz una captura o foto nítida del QR y súbela.
        </p>
        {onlineInfo ? (
          <div id="gw-online-ok" className="text-[11px] rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 px-2.5 py-1.5">
            ✓ Guardado{onlineInfo.title ? `: «${onlineInfo.title}»` : ""}
            {onlineInfo.providerNumber ? ` · proveedor ${onlineInfo.providerNumber}` : ""} · {onlineInfo.currency}
          </div>
        ) : (
          <div className="text-[11px] text-slate-500">Sin QR de Pago en Línea.</div>
        )}
        <div className="flex gap-2 flex-wrap">
          <button
            id="btn-gw-online-upload"
            type="button"
            disabled={busy !== null}
            onClick={() => tmFile.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busy === "tm" ? "Leyendo…" : onlineInfo ? "Cambiar QR" : "📷 Subir foto del QR"}
          </button>
          {cfg.transfermovil.onlineQr && (
            <button
              type="button"
              onClick={() => persist({ ...cfg, transfermovil: { ...cfg.transfermovil, onlineQr: "" } }, "QR de Pago en Línea quitado.")}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Quitar
            </button>
          )}
        </div>
        <input
          ref={tmFile}
          id="gw-online-file"
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => readQr(e.target.files?.[0], "tm")}
        />
      </div>

      {/* Transferencia */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
        <div className="text-xs font-extrabold text-slate-900">2 · Transferencia a tarjeta</div>
        <p className="text-[11px] text-slate-500 leading-snug">
          Con tu tarjeta y el móvil a confirmar, la app genera el QR de transferencia, y los tienes a mano para dictarlos si el cliente no puede escanear.
        </p>
        <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Número de tarjeta</label>
        <input
          id="gw-card"
          inputMode="numeric"
          autoComplete="off"
          value={card}
          onChange={(e) => setCard(formatCard(onlyDigits(e.target.value).slice(0, 16)))}
          placeholder="9200 0000 0000 0000"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 h-10 text-sm font-mono tracking-wide outline-none focus:border-blue-500"
        />
        <label className="block text-[10px] font-extrabold text-slate-500 uppercase tracking-wider">Móvil a confirmar</label>
        <input
          id="gw-phone"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          onChange={(e) => setPhone(onlyDigits(e.target.value).slice(0, 10))}
          placeholder="5XXXXXXX"
          className="w-full rounded-xl border border-slate-200 bg-white px-3 h-10 text-sm font-mono outline-none focus:border-blue-500"
        />
        <div className="flex items-center gap-2">
          <button
            id="btn-gw-save"
            type="button"
            onClick={saveCardPhone}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold cursor-pointer"
          >
            Guardar
          </button>
          {hasTransfer && <span className="text-[11px] text-emerald-700 font-bold">✓ Transferencia lista</span>}
        </div>
      </div>

      {/* EnZona */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
        <div className="text-xs font-extrabold text-slate-900">3 · QR de EnZona (opcional)</div>
        <p className="text-[11px] text-slate-500 leading-snug">Si cobras también con EnZona, sube una foto o captura del QR de cobro de tu comercio.</p>
        <div className="text-[11px] text-slate-500">{cfg.enzona.qr ? <span className="text-emerald-700 font-bold">✓ QR de EnZona guardado</span> : "Sin QR de EnZona."}</div>
        <div className="flex gap-2 flex-wrap">
          <button
            id="btn-gw-enzona-upload"
            type="button"
            disabled={busy !== null}
            onClick={() => ezFile.current?.click()}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            {busy === "ez" ? "Leyendo…" : cfg.enzona.qr ? "Cambiar QR" : "📷 Subir foto del QR"}
          </button>
          {cfg.enzona.qr && (
            <button
              type="button"
              onClick={() => persist({ ...cfg, enzona: { ...cfg.enzona, qr: "" } }, "QR de EnZona quitado.")}
              className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
            >
              Quitar
            </button>
          )}
        </div>
        <input
          ref={ezFile}
          id="gw-enzona-file"
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => readQr(e.target.files?.[0], "ez")}
        />
      </div>

      {msg && (
        <div
          id="gw-msg"
          className={`text-[11px] rounded-xl px-2.5 py-1.5 border ${
            msg.ok ? "bg-emerald-50 border-emerald-200 text-emerald-900" : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.text}
        </div>
      )}
    </div>
  );
}
