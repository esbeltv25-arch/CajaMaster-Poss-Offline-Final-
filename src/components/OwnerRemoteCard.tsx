import { useEffect, useState } from "react";
import {
  getOwnerRemoteSettings,
  enableOwnerRemote,
  disableOwnerRemote,
  regenerateOwnerCode,
  ownerLink,
} from "../services/ownerRemote";
import { nativeShare, safeConfirm } from "../utils/nativeBridge";

/** Ajustes card: «Dueño a distancia» (see the business from abroad with a private code). */
export function OwnerRemoteCard({ isPhone, onOpenViewer }: { isPhone: boolean; onOpenViewer: () => void }) {
  const [s, setS] = useState(() => getOwnerRemoteSettings());
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const on = () => setS(getOwnerRemoteSettings());
    window.addEventListener("cajamaster-owner-remote", on);
    const t = setInterval(() => setNow(Date.now()), 20000);
    return () => {
      window.removeEventListener("cajamaster-owner-remote", on);
      clearInterval(t);
    };
  }, []);

  const link = s.code ? ownerLink(s.code) : "";
  const shareText = `Para ver el negocio desde cualquier lugar abre este enlace:\n${link}\n\nO en la app CajaMaster: «Ver negocio como dueño» y escribe el código:\n${s.code}\n\nNo compartas este código con nadie más.`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(s.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }

  const last = s.lastPublishedAt ? Math.round((now - s.lastPublishedAt) / 60000) : null;

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="owner-remote-card">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-sky-500 text-white flex items-center justify-center text-lg shrink-0">🌎</div>
        <div className="min-w-0">
          <h3 className="font-extrabold text-sm text-slate-900 leading-tight">Dueño a distancia</h3>
          <p className="text-[11px] text-slate-500 leading-snug">
            Mira las ventas, gastos y existencias desde otro país, en tu teléfono o en el navegador. Solo lectura.
          </p>
        </div>
      </div>

      {!s.enabled ? (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-600 leading-snug">
            Este teléfono enviará un resumen <b>cifrado</b> del negocio cada vez que tenga internet. Solo quien tenga el código podrá verlo.
          </p>
          <div className={`grid gap-2 ${isPhone ? "grid-cols-1" : "grid-cols-2"}`}>
            <button id="owner-enable" onClick={() => setS(enableOwnerRemote())} className="rounded-2xl bg-sky-600 text-white font-extrabold text-xs py-2.5">
              Activar en este negocio
            </button>
            <button id="owner-open-viewer" onClick={onOpenViewer} className="rounded-2xl bg-white border border-slate-200 text-slate-800 font-extrabold text-xs py-2.5">
              Ver un negocio como dueño
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-1">
            <div className="text-[10px] uppercase font-bold text-slate-500">Código del dueño</div>
            <div className="font-mono font-black text-sky-700 tracking-wider text-sm break-all" id="owner-code">{s.code}</div>
            <div className="text-[10px] text-slate-500">
              {last === null ? "Esperando internet para enviar el primer resumen…" : `Último envío: ${last < 1 ? "hace un momento" : `hace ${last} min`}`}
            </div>
          </div>
          <div className={`grid gap-2 ${isPhone ? "grid-cols-2" : "grid-cols-4"}`}>
            <button onClick={copy} className="rounded-xl bg-white border border-slate-200 text-xs font-bold py-2">
              {copied ? "✓ Copiado" : "Copiar código"}
            </button>
            <button
              id="owner-share"
              onClick={() => void nativeShare({ title: "Dueño a distancia · CajaMaster", text: shareText, dialogTitle: "Enviar al dueño" })}
              className="rounded-xl bg-sky-600 text-white text-xs font-bold py-2"
            >
              Enviar al dueño
            </button>
            <button
              onClick={() => safeConfirm("¿Crear un código nuevo? El código anterior dejará de funcionar.") && setS(regenerateOwnerCode())}
              className="rounded-xl bg-white border border-slate-200 text-xs font-bold py-2"
            >
              Código nuevo
            </button>
            <button
              onClick={() => {
                if (!safeConfirm("¿Desactivar «Dueño a distancia»? Se borrará el resumen de la nube.")) return;
                disableOwnerRemote();
                setS(getOwnerRemoteSettings());
              }}
              className="rounded-xl bg-white border border-rose-200 text-rose-600 text-xs font-bold py-2"
            >
              Desactivar
            </button>
          </div>
          <button onClick={onOpenViewer} className="w-full text-[11px] text-sky-700 font-bold py-1">
            Ver un negocio como dueño →
          </button>
          <p className="text-[10px] text-slate-500 leading-snug">
            Se envía: ventas y gastos (hoy, semana, mes), lo más vendido, productos por acabarse, último cierre y valor del inventario. No se envían clientes, PIN ni la licencia. Si alguien más consigue el código, pulsa «Código nuevo».
          </p>
        </div>
      )}
    </div>
  );
}
