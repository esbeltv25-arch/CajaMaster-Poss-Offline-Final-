import { useMemo, useState } from "react";
import { getLicenseStatus } from "../utils/licenseSecurity";
import { contactSalesTelegram, contactSalesWhatsApp } from "../config/contact";

/**
 * Reminder that the CajaMaster licence itself is about to expire (from 7 days before), with
 * buttons to renew it. When it expires the app asks for a new licence, but the business data
 * (sales, products, closings…) is never deleted.
 */
const DISMISS_KEY = "cajamaster_app_license_banner_dismissed";
export const APP_LICENSE_WARN_DAYS = 7;

/** Days until the LAST valid day of the licence (0 = today is the last day). `expiresAt` is the
 * moment it stops working: 00:00 UTC of the day after the last valid day. */
export function appLicenseDaysLeft(expiresAt: Date | null, now = new Date()): number | null {
  if (!expiresAt) return null;
  const last = new Date(expiresAt.getTime() - 86400000);
  const end = new Date(last.getUTCFullYear(), last.getUTCMonth(), last.getUTCDate());
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

export function AppLicenseBanner() {
  const today = new Date().toDateString();
  const status = useMemo(() => getLicenseStatus(), []);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === today;
    } catch {
      return false;
    }
  });
  const days = status.isActivated ? appLicenseDaysLeft(status.expiresAt) : null;
  if (dismissed || days === null || days > APP_LICENSE_WARN_DAYS || days < 0) return null;

  const when = days === 0 ? "HOY" : days === 1 ? "MAÑANA" : `en ${days} días`;
  const id = status.deviceId.trim().toUpperCase();
  const renewText = `Hola, quiero renovar mi licencia de CajaMaster POS.\nID del equipo: ${id}`;

  return (
    <div
      id="app-license-banner"
      className="absolute left-3 right-3 top-16 z-30 rounded-2xl shadow-xl p-3 bg-indigo-600 text-white space-y-2"
    >
      <div className="flex items-start gap-2">
        <span className="text-lg">🔑</span>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-black">Tu licencia de CajaMaster vence {when}.</p>
          <p className="text-[11px] opacity-90">
            Renuévala para seguir vendiendo sin cortes. Tranquilo: tus ventas, productos y cierres no se borran nunca.
          </p>
        </div>
        <button
          type="button"
          aria-label="Ocultar por hoy"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS_KEY, today);
            } catch {
              /* ignore */
            }
            setDismissed(true);
          }}
          className="text-xs font-bold px-1 opacity-80"
        >
          ✕
        </button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          id="app-license-renew-wa"
          onClick={() => contactSalesWhatsApp(renewText)}
          className="py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-black"
        >
          Renovar por WhatsApp
        </button>
        <button
          type="button"
          id="app-license-renew-tg"
          onClick={() => contactSalesTelegram(`lic_${id}`)}
          className="py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black"
        >
          Renovar por Telegram
        </button>
      </div>
    </div>
  );
}
