import { useState } from "react";
import { useStore } from "../store";
import { collectDeviceInfo, deviceInfoText, type DeviceInfoSection } from "../utils/deviceInfo";
import { contactSalesWhatsApp, SALES_EMAIL } from "../config/contact";
import { openExternalUrl } from "../utils/nativeBridge";

/**
 * Ajustes → «Información del equipo»: phone model, Android, WebView, versions, storage…
 * With one tap it is sent to CajaMaster support, so problems that only happen on some phones
 * can be found quickly. It contains no sales, customers or amounts.
 */
export function DeviceInfoCard() {
  const state = useStore();
  const [sections, setSections] = useState<DeviceInfoSection[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    setBusy(true);
    try {
      setSections(await collectDeviceInfo(state));
    } finally {
      setBusy(false);
    }
  };

  const text = sections ? deviceInfoText(sections) : "";
  const warnings = sections ? sections.flatMap((s) => s.rows.filter((r) => r.warn)) : [];

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="card-device-info">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center text-base shrink-0">📱</div>
        <div className="min-w-0">
          <h3 className="font-extrabold text-sm text-slate-900 leading-tight">Información del equipo</h3>
          <p className="text-[11px] text-slate-500 leading-snug">
            Si algo falla solo en este teléfono, envíanos esta ficha. No incluye ventas, clientes ni importes.
          </p>
        </div>
      </div>

      {!sections ? (
        <button
          type="button"
          id="btn-device-info"
          onClick={load}
          disabled={busy}
          className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black disabled:opacity-60 cursor-pointer"
        >
          {busy ? "Revisando el equipo…" : "Ver información del equipo"}
        </button>
      ) : (
        <>
          {warnings.length > 0 && (
            <div className="rounded-2xl bg-amber-100 border border-amber-300 p-2.5 space-y-1" id="device-info-warnings">
              {warnings.map((w) => (
                <p key={w.label} className="text-[11px] text-amber-950 font-bold">
                  ⚠️ {w.label}: {w.warn}
                </p>
              ))}
            </div>
          )}
          <div className="space-y-2.5" id="device-info-list">
            {sections.map((s) => (
              <div key={s.title} className="rounded-2xl bg-white border border-slate-200 p-2.5">
                <div className="text-[10.5px] font-black uppercase text-slate-500 mb-1">{s.title}</div>
                {s.rows.map((r) => (
                  <div key={r.label} className="flex justify-between gap-3 text-[11.5px] py-0.5">
                    <span className="text-slate-600">{r.label}</span>
                    <span className={`text-right font-bold break-all ${r.warn ? "text-amber-700" : "text-slate-900"}`}>{r.value}</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              id="btn-device-info-wa"
              onClick={() => contactSalesWhatsApp(text)}
              className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer"
            >
              WhatsApp
            </button>
            <button
              type="button"
              id="btn-device-info-email"
              onClick={() =>
                openExternalUrl(
                  `mailto:${SALES_EMAIL}?subject=${encodeURIComponent("Información del equipo - CajaMaster POS")}&body=${encodeURIComponent(text.replace(/\*/g, ""))}`
                )
              }
              className="py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black cursor-pointer"
            >
              Correo
            </button>
            <button
              type="button"
              id="btn-device-info-copy"
              onClick={() => {
                navigator.clipboard?.writeText(text.replace(/\*/g, "")).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                });
              }}
              className="py-2 rounded-xl bg-white border border-slate-300 hover:bg-slate-100 text-slate-900 text-xs font-black cursor-pointer"
            >
              {copied ? "¡Copiado!" : "Copiar"}
            </button>
          </div>
          <button type="button" onClick={load} disabled={busy} className="w-full text-[11px] font-bold text-slate-500 underline cursor-pointer">
            {busy ? "Revisando…" : "Volver a revisar"}
          </button>
        </>
      )}
    </div>
  );
}
