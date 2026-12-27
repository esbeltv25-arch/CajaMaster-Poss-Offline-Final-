import { useState } from "react";
import { extractLicenseKeys } from "../utils/licenseFormat";
import { IconKey, IconCheck, IconLock, IconCopy, IconAlert, IconShield, IconWhatsApp, IconTelegram } from "../components/Icons";
import { AppLogo } from "../components/AppLogo";
import { openTelegramShare } from "../utils/telegramSharing";
import { contactSalesWhatsApp, contactSalesTelegram } from "../config/contact";
import {
  saveLicenseActivation,
  getPersistentDeviceId,
  licenseErrorMessage,
} from "../utils/licenseSecurity";

export { getPersistentDeviceId as getDeviceId };

export function ActivationScreen({
  deviceId,
  onActivated,
}: {
  deviceId: string;
  onActivated: () => void;
}) {
  const [licenseKey, setLicenseKey] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [successAnim, setSuccessAnim] = useState(false);

  const cleanDeviceId = (deviceId || getPersistentDeviceId()).trim().toUpperCase();

  const handleActivate = () => {
    setIsValidating(true);
    setError(null);

    // Small timeout for smooth feedback
    setTimeout(() => {
      try {
        // Verifies the digital signature and stores the license only if valid
        const check = saveLicenseActivation(licenseKey);
        if (check.valid) {
          setSuccessAnim(true);
          setTimeout(() => {
            onActivated();
          }, 600);
        } else {
          setError(licenseErrorMessage(check));
        }
      } catch (err) {
        console.error("Error al validar licencia:", err);
        setError("Error al procesar la clave de activación. Intente nuevamente.");
      } finally {
        setIsValidating(false);
      }
    }, 250);
  };

  const handleCopyDeviceId = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(cleanDeviceId).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      });
    }
  };

  const handlePasteLicense = async () => {
    try {
      if (navigator.clipboard?.readText) {
        const text = await navigator.clipboard.readText();
        if (text) {
          // The whole WhatsApp message may come in: keep only the licence when there is exactly one
          const keys = extractLicenseKeys(text);
          setLicenseKey(keys.length === 1 ? keys[0] : text.trim().toUpperCase());
          setError(null);
        }
      }
    } catch {
      // ignore clipboard permission rejection
    }
  };

  const handleSendWhatsApp = () => {
    const message = `Hola, necesito la clave de activación para CajaMaster POS.\n\n📱 Mi Device ID es:\n*${cleanDeviceId}*\n\nQuedo a la espera de la licencia.`;
    contactSalesWhatsApp(message);
  };

  const handleSendTelegram = () => {
    // The bot (@CajaMaster_POSBot) receives the device ID in the link and answers at once
    contactSalesTelegram(`lic_${cleanDeviceId}`);
  };

  return (
    <div
      id="activation-screen"
      className="flex-1 flex flex-col items-center justify-center px-4 py-8 min-h-[calc(100dvh/var(--app-scale,1))] bg-gradient-to-b from-[#081814] via-[#0f2c25] to-[#081814] text-white"
    >
      <div className="w-full max-w-md">
        {/* App Logo & Header */}
        <div className="flex justify-center mb-4">
          <AppLogo size={74} rounded="rounded-3xl" className="shadow-2xl ring-4 ring-amber-400/25" />
        </div>

        <h1 className="text-center font-extrabold text-2xl tracking-tight text-white">
          CajaMaster POS
        </h1>
        <p className="text-center text-emerald-200/80 text-xs mt-1 mb-6 font-medium flex items-center justify-center gap-1.5">
          <IconShield size={14} className="text-amber-400" />
          <span>Activación de Licencia por Hardware ID</span>
        </p>

        {/* Step 1: Device ID */}
        <div
          id="card-device-id"
          className="bg-white/10 backdrop-blur-md rounded-2xl p-4 mb-4 border border-white/15 shadow-xl"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-black tracking-widest text-amber-300 uppercase flex items-center gap-1.5">
              <span>1. Identificador de Dispositivo</span>
            </span>
            <span className="text-[10px] bg-emerald-950/60 text-emerald-300 font-bold px-2 py-0.5 rounded-full border border-emerald-500/30">
              Device ID
            </span>
          </div>

          <p className="text-[11.5px] text-white/75 leading-relaxed mb-3">
            Para activar su terminal, copie y envíe este identificador único a su proveedor de software:
          </p>

          <div className="bg-black/40 border border-white/15 rounded-xl p-3 flex items-center justify-between gap-2 shadow-inner">
            <div
              id="text-device-id"
              className="font-mono text-sm sm:text-base font-black text-amber-400 tracking-wider break-all select-all"
            >
              {cleanDeviceId}
            </div>

            <button
              type="button"
              id="btn-copy-device-id"
              onClick={handleCopyDeviceId}
              className="shrink-0 px-3 py-2 rounded-xl bg-white/20 hover:bg-white/30 active:scale-95 text-white font-extrabold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
              title="Copiar Device ID al portapapeles"
            >
              {copied ? (
                <>
                  <IconCheck size={15} className="text-emerald-400" />
                  <span className="text-emerald-400">¡Copiado!</span>
                </>
              ) : (
                <>
                  <IconCopy size={15} />
                  <span>Copiar ID</span>
                </>
              )}
            </button>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              id="btn-share-whatsapp"
              onClick={handleSendWhatsApp}
              className="py-2.5 px-3 rounded-xl bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-500/40 text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
            >
              <IconWhatsApp size={14} />
              <span>Enviar por WhatsApp</span>
            </button>
            <button
              type="button"
              id="btn-share-telegram"
              onClick={handleSendTelegram}
              className="py-2.5 px-3 rounded-xl bg-sky-600/30 hover:bg-sky-600/40 border border-sky-500/40 text-sky-300 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-98"
            >
              <IconTelegram size={14} />
              <span>Enviar por Telegram</span>
            </button>
          </div>
          <p className="text-[10.5px] text-white/55 leading-snug text-center" id="telegram-start-hint">
            En Telegram se abre nuestro asistente: toca «Iniciar» y te responde al momento.
          </p>
        </div>

        {/* Step 2: License Input */}
        <div
          id="card-license-input"
          className="bg-white/10 backdrop-blur-md rounded-2xl p-4 mb-4 border border-white/15 shadow-xl"
        >
          <div className="flex items-center justify-between mb-2">
            <label
              htmlFor="input-license-key"
              className="text-[11px] font-black tracking-widest text-amber-300 uppercase block"
            >
              2. Clave de Activación
            </label>
            <button
              type="button"
              id="btn-paste-license"
              onClick={handlePasteLicense}
              className="text-[11px] text-amber-300/90 hover:text-amber-200 underline cursor-pointer font-bold transition"
            >
              Pegar clave
            </button>
          </div>

          <p className="text-[11.5px] text-white/75 leading-relaxed mb-3">
            Pegue la licencia completa que le envió su proveedor (empieza por <span className="font-mono font-bold text-amber-300">CM1-</span>). Es larga: use «Pegar clave» en lugar de escribirla. Si copió el mensaje entero, no pasa nada: la app toma solo la clave.
          </p>

          <div className="bg-black/40 border border-white/15 rounded-xl flex items-start gap-2 px-3 py-2.5 mb-3 focus-within:border-amber-400 focus-within:ring-2 focus-within:ring-amber-400/30 transition">
            <IconKey size={20} className="text-amber-400 shrink-0 mt-0.5" />
            <textarea
              id="input-license-key"
              value={licenseKey}
              onChange={(e) => {
                setLicenseKey(e.target.value.toUpperCase());
                if (error) setError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (licenseKey.trim() && !isValidating) handleActivate();
                }
              }}
              rows={4}
              placeholder="CM1-XXXXXX-XXXXXX-..."
              className="flex-1 bg-transparent outline-none font-mono font-bold text-xs leading-relaxed tracking-wide text-white placeholder:text-white/25 uppercase resize-none break-all"
              autoCapitalize="characters"
              autoCorrect="off"
              spellCheck="false"
            />
          </div>

          {/* Validation Error Banner */}
          {error && (
            <div
              id="license-error-banner"
              className="p-3 rounded-xl bg-rose-500/25 border border-rose-500/50 text-rose-200 text-xs font-bold mb-3 flex items-center gap-2.5 animate-shake"
            >
              <IconAlert size={16} className="text-rose-400 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Activation Button */}
          <button
            type="button"
            id="btn-activate-license"
            onClick={handleActivate}
            disabled={isValidating || !licenseKey.trim() || successAnim}
            className={`w-full h-13 rounded-xl font-extrabold text-sm tracking-wide shadow-xl transition flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] ${
              successAnim
                ? "bg-emerald-500 text-white shadow-emerald-500/30"
                : "bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-amber-400/20 disabled:opacity-40 disabled:pointer-events-none"
            }`}
          >
            {isValidating ? (
              <span>Verificando firma criptográfica...</span>
            ) : successAnim ? (
              <>
                <IconCheck size={20} />
                <span>¡TERMINAL ACTIVADA CON ÉXITO!</span>
              </>
            ) : (
              <>
                <IconCheck size={18} />
                <span>ACTIVAR LICENCIA</span>
              </>
            )}
          </button>

        </div>

        {/* The owner abroad does not need a license to see the business */}
        <button
          id="activation-owner-view"
          onClick={() => window.dispatchEvent(new Event("cajamaster-owner-view"))}
          className="w-full rounded-2xl border border-white/20 bg-white/5 text-white text-xs font-bold py-3 hover:bg-white/10"
        >
          🌎 Soy el dueño: ver mi negocio a distancia
        </button>

        {/* Security & Offline Policy */}
        <div className="text-center space-y-2 text-white/70 text-xs px-2">
          <div className="flex items-center justify-center gap-1.5 text-amber-300/80 text-[11px] font-bold">
            <IconLock size={13} />
            <span>Firma digital Ed25519 • Validación 100% offline</span>
          </div>
          <p className="text-[10.5px] text-white/45 leading-relaxed">
            Una vez activada, la aplicación funciona en este equipo sin conexión a internet durante todo el periodo de su licencia.
          </p>
        </div>
      </div>
    </div>
  );
}
