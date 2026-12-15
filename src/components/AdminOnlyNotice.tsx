import { endShift, useUserSession } from "../services/userSession";

/**
 * Shown instead of an owner area (Ajustes, IPVE, product form) while a seller is on shift.
 * The administrator gets in by changing user with their own PIN.
 */
export function AdminOnlyNotice({ onBack }: { onBack: () => void }) {
  const { session } = useUserSession();
  return (
    <div id="admin-only-notice" className="flex-1 flex items-center justify-center p-6">
      <div className="card max-w-sm w-full p-6 rounded-3xl text-center space-y-3 border border-black/5">
        <div className="text-4xl">🔒</div>
        <h2 className="font-extrabold text-lg text-[var(--color-ink)]">Solo para el administrador</h2>
        <p className="text-sm text-slate-500 leading-relaxed">
          {session?.userName ? `${session.userName} está` : "Estás"} en turno como <b>Vendedor</b>. Esta parte (ajustes,
          informes, precios y productos) solo la puede abrir un administrador con su PIN.
        </p>
        <div className="flex flex-col gap-2 pt-1">
          <button
            type="button"
            id="btn-admin-only-back"
            onClick={onBack}
            className="w-full py-3 rounded-2xl bg-slate-900 text-white font-extrabold text-sm cursor-pointer active:scale-95 transition"
          >
            Volver a la Caja
          </button>
          <button
            type="button"
            id="btn-admin-only-switch"
            onClick={() => {
              if (window.confirm(`Turno de ${session?.userName || "este usuario"}. ¿Cambiar de usuario?`)) endShift();
            }}
            className="w-full py-3 rounded-2xl bg-slate-100 text-slate-800 font-extrabold text-sm cursor-pointer active:scale-95 transition"
          >
            Cambiar de usuario
          </button>
        </div>
      </div>
    </div>
  );
}
