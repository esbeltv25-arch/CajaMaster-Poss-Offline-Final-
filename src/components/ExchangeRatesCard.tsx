import { useEffect, useState } from "react";
import { NumericInput } from "./NumericInput";
import { useStore, actions } from "../store";
import { IconCoins, IconRefreshCw } from "./Icons";
import {
  RATE_CURRENCIES,
  type RateCurrency,
  type RateSyncSettings,
  getRateSyncSettings,
  saveRateSyncSettings,
  computeAppliedRates,
  updateRatesFromElToque,
  getEffectiveToken,
  hasBuiltInToken,
  hasServerToken,
  ELTOQUE_TOKEN_FORM_URL,
  ELTOQUE_PAGE_URL,
  implausibleRatesInUse, isPlausibleRate,
  ELTOQUE_AUTO,
  isElToqueCurrency,
  calcLabel,
} from "../services/eltoqueRates";
import { openExternalUrl } from "../utils/nativeBridge";

const LABELS: Record<RateCurrency, string> = { USD: "Dólar (USD)", EUR: "Euro (EUR)", MLC: "MLC" };

/**
 * Exchange rates: per currency, follow elTOQUE (+/- an adjustment in CUP) or a manual value.
 * elTOQUE rates are referential estimates; the merchant decides the rate actually applied.
 */
export function ExchangeRatesCard() {
  const state = useStore();
  const [sync, setSync] = useState<RateSyncSettings>(() => getRateSyncSettings());
  const [manual, setManual] = useState<Record<RateCurrency, number>>({
    USD: state.rates.USD,
    EUR: state.rates.EUR,
    MLC: state.rates.MLC,
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const [showToken, setShowToken] = useState(false);

  const last = sync.last;
  // Web version: the CajaMaster server may hold the key, so nobody has to type one
  const [serverKey, setServerKey] = useState(false);
  useEffect(() => {
    let alive = true;
    hasServerToken().then((v) => alive && setServerKey(v));
    return () => {
      alive = false;
    };
  }, []);
  const tokenReady = Boolean(getEffectiveToken(sync)) || serverKey;
  // Real connection state: without internet the card says so instead of «doing nothing»
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => {
      setOnline(true);
      hasServerToken().then((v) => setServerKey(v));
    };
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, []);
  // Result of «Actualizar ahora», shown right under the button (not at the bottom of the card)
  const [updMsg, setUpdMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const flashUpdate = (text: string, ok: boolean) => {
    setUpdMsg({ text, ok });
    setTimeout(() => setUpdMsg(null), 8000);
  };

  const preview = (c: RateCurrency): number => {
    if (sync.modes[c] === "eltoque" && last?.values[c]) {
      return Math.max(1, Math.round((last.values[c]! + (Number(sync.offsets[c]) || 0)) * 100) / 100);
    }
    return manual[c];
  };

  const flash = (text: string, ok: boolean) => {
    setMsg({ text, ok });
    setTimeout(() => setMsg(null), 5000);
  };

  const handleSave = () => {
    const saved = saveRateSyncSettings({ modes: sync.modes, offsets: sync.offsets, autoUpdate: sync.autoUpdate, token: sync.token.trim() });
    setSync(saved);
    const base = { CUP: 1, USD: Math.max(1, manual.USD), EUR: Math.max(1, manual.EUR), MLC: Math.max(1, manual.MLC) };
    const applied = computeAppliedRates(base, saved);
    actions.setExchangeRates(applied);
    setManual({ USD: applied.USD, EUR: applied.EUR, MLC: applied.MLC });
    flash("✓ Tasas guardadas y aplicadas", true);
  };

  const handleUpdateNow = async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setOnline(false);
      flashUpdate("📡 Sin conexión a internet: no se puede consultar elTOQUE. Se mantienen las tasas actuales; puedes cambiarlas a mano («Manual») y pulsar «Guardar y aplicar tasas».", false);
      return;
    }
    if (!tokenReady) {
      flashUpdate("Falta la clave de la API de elTOQUE: pulsa «Configurar» abajo, o usa «Manual».", false);
      return;
    }
    setUpdMsg(null);
    setBusy(true);
    // Save the current choices first so the update uses them
    saveRateSyncSettings({ modes: sync.modes, offsets: sync.offsets, autoUpdate: sync.autoUpdate, token: sync.token.trim() });
    // Currencies in manual mode keep the value typed on screen (not the previously saved one)
    const current = { ...state.rates, CUP: 1 };
    for (const c of RATE_CURRENCIES) {
      if (sync.modes[c] === "manual") current[c] = Math.max(1, manual[c]);
    }
    const res = await updateRatesFromElToque(current, (r) => actions.setExchangeRates(r), true);
    const fresh = getRateSyncSettings();
    setSync(fresh);
    if (res.ok) setOnline(true);
    if (res.ok && res.applied) {
      const applied = res.applied;
      setManual((m) => ({
        USD: fresh.modes.USD === "eltoque" ? applied.USD : m.USD,
        EUR: fresh.modes.EUR === "eltoque" ? applied.EUR : m.EUR,
        MLC: fresh.modes.MLC === "eltoque" ? applied.MLC : m.MLC,
      }));
      flashUpdate(res.via === "servidor" ? "✓ Tasas de elTOQUE actualizadas (a través del servidor de CajaMaster)" : "✓ Tasas actualizadas desde elTOQUE", true);
    } else {
      if (res.offline || (typeof navigator !== "undefined" && navigator.onLine === false)) setOnline(false);
      flashUpdate(res.error || "No se pudo actualizar.", false);
    }
    setBusy(false);
  };

  const setMode = (c: RateCurrency, mode: "eltoque" | "manual") =>
    isElToqueCurrency(c) || mode === "manual" ? setSync((s) => ({ ...s, modes: { ...s.modes, [c]: mode } })) : undefined;

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="card-exchange-rates">
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shrink-0">
          <IconCoins size={18} />
        </div>
        <div className="min-w-0">
          <h3 className="font-extrabold text-sm text-slate-900">Moneda & Tipos de Cambio</h3>
          <p className="text-[11px] text-slate-500 leading-snug">
            Base: Pesos Cubanos (CUP). Cada divisa puede seguir la tasa de elTOQUE (con tu ajuste) o un valor manual.
          </p>
        </div>
      </div>

      {/* elTOQUE status */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-slate-600 leading-snug min-w-0">
            <span className="font-extrabold text-slate-900">Tasas de elTOQUE</span>
            {last ? (
              <>
                {" "}· actualizadas {new Date(last.fetchedAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}
                {last.via === "servidor" && <span id="eltoque-via-server"> · vía servidor CajaMaster</span>}
                {ELTOQUE_AUTO.filter((c) => last.values[c]).length > 0 && (
                  <div className="font-mono font-bold text-slate-800 pt-0.5" id="eltoque-last-values">
                    {ELTOQUE_AUTO.filter((c) => last.values[c])
                      .map((c) => `${c} ${last.values[c]!.toLocaleString("es-ES")}`)
                      .join(" · ")}
                  </div>
                )}
                {last.extras && last.extras.length > 0 && (
                  <div className="text-[10.5px] text-slate-500 pt-0.5" id="eltoque-extras">
                    <span className="font-bold">Otras (solo referencia):</span>{" "}
                    {last.extras
                      .filter((x) => !["BTC", "TRX", "USDT"].includes(x.code))
                      .map((x) => `${x.code === "ZELLE" ? "Zelle" : x.code === "CLA" ? "Clásica" : x.code} ${x.value.toLocaleString("es-ES")}`)
                      .join(" · ")}
                  </div>
                )}
              </>
            ) : (
              <> · aún no consultadas</>
            )}
          </div>
          <button
            type="button"
            id="btn-eltoque-update"
            onClick={handleUpdateNow}
            disabled={busy}
            className={`px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-40 ${!online || !tokenReady ? "opacity-50" : ""} text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shrink-0`}
          >
            <IconRefreshCw size={13} className={busy ? "animate-spin" : ""} />
            {busy ? "Consultando..." : !online ? "Sin internet" : "Actualizar ahora"}
          </button>
        </div>
        {!online && (
          <div id="eltoque-offline" className="rounded-xl border border-slate-300 bg-slate-100 p-2.5 text-[11px] text-slate-700 leading-snug">
            📡 <b>Sin conexión a internet.</b> No se pueden consultar las tasas de elTOQUE: la app sigue cobrando con las tasas
            actuales. Si necesitas cambiar una, pásala a «Manual», escribe la tasa y pulsa «Guardar y aplicar tasas» (eso funciona sin
            internet).
          </div>
        )}
        {updMsg && (
          <p id="eltoque-update-message" role="status" className={`text-[11px] font-bold leading-snug ${updMsg.ok ? "text-emerald-700" : "text-rose-700"}`}>
            {updMsg.text}
          </p>
        )}
        {(() => {
          const rejected = last?.rejected || [];
          const badInUse = implausibleRatesInUse(state.rates as any, sync).filter((c) => !rejected.some((x) => x.currency === c));
          if (!rejected.length && !badInUse.length) return null;
          const fmt = (n: number) => n.toLocaleString("es-ES", { maximumFractionDigits: 2 });
          return (
            <div id="eltoque-rate-warning" className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-[11px] text-amber-900 leading-snug space-y-1">
              {rejected.map((x) => (
                <div key={x.currency}>
                  ⚠️ elTOQUE dio <b>1 {x.currency} = {fmt(x.value)} CUP</b>, una cifra que no es creíble. No se ha aplicado
                  {x.kept ? (
                    <>: se mantiene <b>{fmt(x.kept)} CUP</b>.</>
                  ) : isPlausibleRate((state.rates as any)[x.currency]) ? (
                    // No elTOQUE value to fall back on (e.g. after restoring a backup), but the rate in use is fine
                    <>: se mantiene la que tienes ahora, <b>{fmt((state.rates as any)[x.currency])} CUP</b>.</>
                  ) : (state.rates as any)[x.currency] ? (
                    <>
                      . <b>Ojo:</b> la tasa que tienes ahora (<b>{fmt((state.rates as any)[x.currency])} CUP</b>) tampoco es buena: no se puede
                      cobrar en {x.currency} hasta que la corrijas.
                    </>
                  ) : (
                    "."
                  )}
                </div>
              ))}
              {badInUse.map((c) => (
                <div key={c}>
                  ⚠️ La tasa de <b>{c}</b> en uso ({fmt((state.rates as any)[c] || 0)} CUP) no es creíble.
                </div>
              ))}
              <div>Si cobras en esa moneda, pásala a «Manual» y escribe la tasa real.</div>
            </div>
          );
        })()}
        <label className="flex items-center gap-2 text-[11px] font-bold text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={sync.autoUpdate}
            onChange={(e) => setSync((s) => ({ ...s, autoUpdate: e.target.checked }))}
          />
          Actualizar automáticamente al abrir la app y cada 3 horas (si hay internet)
        </label>
        <p className="text-[10px] text-slate-500 leading-snug">
          Fuente:{" "}
          <button type="button" className="underline font-bold cursor-pointer" onClick={() => openExternalUrl(ELTOQUE_PAGE_URL)}>
            elTOQUE
          </button>{" "}
          — tasa representativa del mercado informal. Es una referencia: ajusta cada divisa por encima o por debajo según tu negocio.
        </p>
      </div>

      {/* Per-currency rows */}
      <div className="space-y-2">
        {RATE_CURRENCIES.map((c) => {
          const canAuto = isElToqueCurrency(c);
          const isAuto = canAuto && sync.modes[c] === "eltoque";
          const ref = canAuto ? last?.values[c] : undefined;
          const how = canAuto ? calcLabel(last?.calc?.[c]) : "";
          return (
            <div
              key={c}
              className={`rounded-2xl bg-white border p-3 space-y-2 ${isPlausibleRate(preview(c)) ? "border-slate-200" : "border-red-400 ring-2 ring-red-200"}`}
              id={`rate-row-${c}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold text-xs text-slate-900">
                  1 {c} = <span className="font-mono">{preview(c).toLocaleString("es-ES")}</span> CUP
                  <span className="block text-[10px] font-semibold text-slate-500">{LABELS[c]}</span>
                  {!isPlausibleRate(preview(c)) && (
                    <span id={`rate-bad-${c}`} className="block text-[10px] font-extrabold text-red-700">
                      ⛔ Tasa no creíble: pulsa «Manual», escribe la tasa real y guarda.
                    </span>
                  )}
                </span>
                <div className="flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-extrabold">
                  <button
                    type="button"
                    id={`rate-mode-${c}-eltoque`}
                    onClick={() => setMode(c, "eltoque")}
                    disabled={!canAuto}
                    title={canAuto ? undefined : "elTOQUE ya no publica esta tasa"}
                    className={`px-2.5 py-1 rounded-lg ${canAuto ? "cursor-pointer" : "opacity-40 cursor-not-allowed"} ${isAuto ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  >
                    elTOQUE
                  </button>
                  <button
                    type="button"
                    id={`rate-mode-${c}-manual`}
                    onClick={() => setMode(c, "manual")}
                    className={`px-2.5 py-1 rounded-lg cursor-pointer ${!isAuto ? "bg-slate-900 text-white" : "text-slate-600"}`}
                  >
                    Manual
                  </button>
                </div>
              </div>

              {isAuto ? (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-600">
                  <span>
                    elTOQUE: <b className="font-mono text-slate-900">{ref ? ref.toLocaleString("es-ES") : "—"}</b>
                    {how && <span className="text-[10px] text-slate-400" id={`rate-calc-${c}`}> ({how})</span>}
                  </span>
                  <span>Ajuste (CUP):</span>
                  <NumericInput
                    
                    id={`rate-offset-${c}`}
                    value={sync.offsets[c] || ""}
                    placeholder="0"
                    onValueChange={(n) => setSync((s) => ({ ...s, offsets: { ...s.offsets, [c]: n } }))}
                    className="w-20 neu-inset rounded-lg px-2 h-8 text-xs font-extrabold text-center bg-transparent outline-none"
                  />
                  <span className="text-[10px] text-slate-400">ej. −10 = 10 CUP por debajo</span>
                </div>
              ) : (
                <div className="space-y-1">
                {!canAuto && (
                  <p className="text-[10.5px] text-amber-800 font-semibold leading-snug" id={`rate-note-${c}`}>
                    elTOQUE ya no publica la tasa del {c} (casi no hay ofertas, y la cifra dejó de ser fiable). Escribe aquí la tasa que usas y pulsa «Guardar y aplicar tasas».
                  </p>
                )}
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-600">Tasa manual:</span>
                  <NumericInput
                    
                    id={`rate-manual-${c}`}
                    value={manual[c]}
                    onValueChange={(n) => setManual((m) => ({ ...m, [c]: n }))}
                    className="w-28 neu-inset rounded-lg px-2 h-8 text-xs font-extrabold text-center bg-transparent outline-none"
                  />
                  <span className="text-[11px] text-slate-500">CUP</span>
                </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* API key */}
      <div className="rounded-2xl bg-white border border-slate-200 p-3 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-extrabold text-slate-700">Clave de la API de elTOQUE</span>
          <button type="button" className="text-[11px] font-bold text-amber-700 underline cursor-pointer" onClick={() => setShowToken((v) => !v)}>
            {showToken ? "Ocultar" : sync.token ? "Cambiar" : hasBuiltInToken() || serverKey ? "Usar otra" : "Configurar"}
          </button>
        </div>
        {hasBuiltInToken() && !sync.token && (
          <p className="text-[10.5px] text-emerald-700 font-semibold">✓ Esta versión de la app ya incluye una clave.</p>
        )}
        {serverKey && !sync.token && !hasBuiltInToken() && (
          <p className="text-[10.5px] text-emerald-700 font-semibold" id="eltoque-server-key-note">
            ✓ No hace falta clave: CajaMaster consulta elTOQUE por ti. Si tienes una propia, puedes usarla.
          </p>
        )}
        {!tokenReady && (
          <p className="text-[10.5px] text-slate-500 leading-snug">
            Necesaria para la actualización automática. Se solicita gratis en{" "}
            <button type="button" className="underline font-bold cursor-pointer" onClick={() => openExternalUrl(ELTOQUE_TOKEN_FORM_URL)}>
              el formulario de elTOQUE
            </button>
            .
          </p>
        )}
        {showToken && (
          <input
            type="password"
            id="input-eltoque-token"
            value={sync.token}
            onChange={(e) => setSync((s) => ({ ...s, token: e.target.value }))}
            placeholder="Pega aquí la clave (token)"
            autoComplete="off"
            className="w-full neu-inset rounded-lg px-3 h-9 text-xs font-mono bg-transparent outline-none"
          />
        )}
      </div>

      {msg && (
        <p className={`text-[11px] font-bold ${msg.ok ? "text-emerald-700" : "text-rose-700"}`} id="rates-message">
          {msg.text}
        </p>
      )}

      <button
        type="button"
        id="btn-save-rates"
        onClick={handleSave}
        className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs transition cursor-pointer"
      >
        Guardar y aplicar tasas
      </button>
    </div>
  );
}
