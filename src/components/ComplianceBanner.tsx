import { useState } from "react";
import { useStore } from "../store";

/**
 * Reminder to renew the commercial licence / TCP or MIPYME authorization (date set in
 * Ajustes → Datos del negocio). Shown from 30 days before; can be hidden for the day.
 */
const DISMISS_KEY = "cajamaster_license_expiry_dismissed";

export function daysUntil(dateYmd: string, now = new Date()): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateYmd || "");
  if (!m) return null;
  const end = new Date(+m[1], +m[2] - 1, +m[3]);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((end.getTime() - start.getTime()) / 86400000);
}

export function ComplianceBanner({ onOpenSettings }: { onOpenSettings: () => void }) {
  const state = useStore();
  const today = new Date().toDateString();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === today;
    } catch {
      return false;
    }
  });
  const days = daysUntil(state.business?.licenseExpiry || "");
  if (dismissed || days === null || days > 30) return null;
  const expired = days < 0;
  const text = expired
    ? `La licencia / autorización venció hace ${-days} ${-days === 1 ? "día" : "días"}.`
    : days === 0
    ? "La licencia / autorización vence HOY."
    : `La licencia / autorización vence en ${days} ${days === 1 ? "día" : "días"}.`;
  return (
    <div
      id="license-expiry-banner"
      className={`absolute left-3 right-3 bottom-20 z-30 rounded-2xl shadow-xl p-3 flex items-start gap-2 ${
        expired ? "bg-rose-600 text-white" : "bg-amber-300 text-slate-950"
      }`}
    >
      <span className="text-lg">🪪</span>
      <button type="button" onClick={onOpenSettings} className="flex-1 min-w-0 text-left">
        <p className="text-xs font-black">{text}</p>
        <p className="text-[11px] opacity-80">Renuévala a tiempo para evitar multas o el cierre. Toca para revisar la fecha.</p>
      </button>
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
        className="text-xs font-bold px-1 opacity-70"
      >
        ✕
      </button>
    </div>
  );
}
