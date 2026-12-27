import { useState } from "react";
import { IconSparkles } from "./Icons";
import { extractAiCodes } from "../utils/licenseFormat";
import { getStoredApiKey, setStoredApiKey, testGeminiApiKey, hasGeminiApiKey } from "../services/geminiService";
import {
  AI_PRESETS,
  getAiSettings,
  saveAiSettings,
  providerLabel,
  testCompatibleProvider,
  getLastSubscriptionInfo,
  describeSubscription,
  DEFAULT_AI_RELAY_URL,
  type AiProviderId,
  type AiSettings,
} from "../services/aiProvider";
import { openExternalUrl } from "../utils/nativeBridge";
import { getPersistentDeviceId } from "../utils/licenseSecurity";
import { contactSalesWhatsApp, contactSalesTelegram } from "../config/contact";

const PROVIDERS: { id: AiProviderId; label: string; note: string }[] = [
  { id: "cajamaster", label: "✨ CajaMaster IA", note: "Suscripción: sin cuentas ni claves" },
  { id: "gemini", label: "Google Gemini", note: "Gratis con cuenta de Google" },
  { id: "zai", label: "Z.ai (GLM)", note: "Modelos «flash» gratuitos" },
  { id: "qwen", label: "Qwen (Alibaba)", note: "Cuota gratis al registrarte" },
  { id: "siliconflow", label: "SiliconFlow", note: "Modelos chinos gratuitos" },
  { id: "openrouter", label: "OpenRouter", note: "Modelos «:free» gratuitos" },
  { id: "groq", label: "Groq", note: "Plan gratuito, muy rápido" },
  { id: "deepseek", label: "DeepSeek", note: "De pago, muy barato" },
  { id: "custom", label: "Otro compatible", note: "Cualquier API tipo OpenAI" },
];

/** Step-by-step help to get a key for each provider. */
const HELP: Partial<Record<AiProviderId, string[]>> = {
  gemini: [
    "Entra en aistudio.google.com con tu cuenta de Google.",
    "Pulsa «Get API key» → «Crear clave de API».",
    "Copia la clave (empieza por «AIza») y pégala arriba.",
    "Pulsa «Probar Conexión». Google no permite usar Gemini desde algunos países (entre ellos Cuba).",
  ],
  zai: [
    "Entra en z.ai y crea una cuenta (con correo o con Google).",
    "Abre la página de claves API («API Keys») y pulsa «Create API Key».",
    "Copia la clave y pégala arriba. Deja el modelo vacío: la app usa los modelos gratuitos «glm-4.7-flash» o «glm-4.5-flash».",
    "Pulsa «Probar Conexión». Si dice «sin saldo», revisa tu cuenta en z.ai.",
  ],
  qwen: [
    "Entra en Alibaba Cloud Model Studio (versión internacional) y crea una cuenta.",
    "Activa Model Studio: las cuentas nuevas reciben una cuota gratuita de consultas.",
    "En «API Key» crea una clave (empieza por «sk-») y pégala arriba.",
  ],
  siliconflow: [
    "Entra en cloud.siliconflow.com y crea una cuenta.",
    "En «API Keys» crea una clave y pégala arriba.",
    "Deja el modelo vacío: la app prueba modelos gratuitos (Qwen 7B, GLM 9B).",
  ],
  openrouter: [
    "Entra en openrouter.ai y crea una cuenta.",
    "En «Keys» crea una clave (empieza por «sk-or-») y pégala arriba.",
    "Deja el modelo vacío: la app usa modelos terminados en «:free» (gratuitos, con límite diario).",
  ],
  groq: [
    "Entra en console.groq.com y crea una cuenta.",
    "En «API Keys» crea una clave (empieza por «gsk_») y pégala arriba.",
    "El plan gratuito tiene límites por minuto y por día.",
  ],
  deepseek: [
    "Entra en platform.deepseek.com y crea una cuenta.",
    "Recarga un saldo pequeño (es de pago, pero muy barato).",
    "En «API keys» crea una clave (empieza por «sk-») y pégala arriba.",
  ],
};

const cmiaRequest = (id: string) =>
  `Hola, quiero activar CajaMaster IA (el analista con inteligencia artificial, beta gratuita incluida en la licencia).\n\n📱 Mi Device ID es:\n${id}\n\nQuedo a la espera del código CMIA.`;

/** Message to renew an expired / used-up CajaMaster IA code (sent from the analyst's error box). */
export const cmiaRenewRequest = (id: string) =>
  `Hola, quiero renovar CajaMaster IA (el analista con inteligencia artificial).\n\n📱 Mi Device ID es:\n${id}\n\nQuedo a la espera del código CMIA nuevo.`;

/** AI settings card in Ajustes: provider, key, model and connection test. */
export function AiSettingsCard({ isPhone }: { isPhone: boolean }) {
  const [settings, setSettings] = useState<AiSettings>(() => getAiSettings());
  const [geminiKey, setGeminiKey] = useState(() => getStoredApiKey());
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [feedback, setFeedback] = useState<{ success: boolean; message: string } | null>(null);
  const [savedToast, setSavedToast] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [, force] = useState(0);

  const p = settings.provider;
  const compat = p === "gemini" || p === "cajamaster" ? null : AI_PRESETS[p];
  const keyValue = p === "gemini" ? geminiKey : p === "cajamaster" ? settings.subscriptionCode : settings.keys[p] || "";
  const [subInfo, setSubInfo] = useState(() => getLastSubscriptionInfo());
  const deviceId = getPersistentDeviceId();
  const [idCopied, setIdCopied] = useState(false);
  const active = hasGeminiApiKey();

  const flashSaved = () => {
    setSavedToast(true);
    setTimeout(() => setSavedToast(false), 2200);
  };

  const persist = (next: AiSettings, gKey = geminiKey) => {
    saveAiSettings(next);
    setStoredApiKey(gKey);
    force((n) => n + 1);
  };

  const pickProvider = (id: AiProviderId) => {
    const next = { ...settings, provider: id };
    setSettings(next);
    setFeedback(null);
    setShowHelp(false);
    persist(next);
  };

  const setKey = (v: string) => {
    if (p === "gemini") setGeminiKey(v);
    else if (p === "cajamaster") {
      // Pasting the whole WhatsApp message keeps only the CMIA code
      const codes = extractAiCodes(v);
      setSettings({ ...settings, subscriptionCode: codes.length === 1 ? codes[0] : v });
    }
    else setSettings({ ...settings, keys: { ...settings.keys, [p]: v } });
  };

  const handleSave = () => {
    persist(settings);
    setFeedback(null);
    flashSaved();
  };

  const handleClear = () => {
    if (p === "gemini") {
      setGeminiKey("");
      persist(settings, "");
    } else if (p === "cajamaster") {
      const next = { ...settings, subscriptionCode: "" };
      setSettings(next);
      persist(next);
    } else {
      const next = { ...settings, keys: { ...settings.keys, [p]: "" } };
      setSettings(next);
      persist(next);
    }
    setFeedback(null);
    flashSaved();
  };

  const handleTest = async () => {
    if (!keyValue.trim()) {
      setFeedback({ success: false, message: "Introduce una clave API para probar." });
      return;
    }
    setTesting(true);
    setFeedback(null);
    try {
      const result = p === "gemini" ? await testGeminiApiKey(geminiKey) : await testCompatibleProvider(settings);
      setFeedback(result);
      if (result.success) persist(settings);
      if (p === "cajamaster") setSubInfo(getLastSubscriptionInfo());
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="card p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 shadow-xs" id="ai-settings-card">
      <div className={`flex justify-between gap-2.5 ${isPhone ? "flex-col items-stretch" : "flex-col sm:flex-row sm:items-center"}`}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold shrink-0">
            <IconSparkles size={18} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-extrabold text-sm text-slate-900 leading-tight">Inteligencia Artificial</h3>
              <span
                className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                  active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                }`}
              >
                {active ? `✅ Activa · ${providerLabel(p)}` : "⚪ Opcional"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 leading-snug break-words">
              Autocompletado de productos, analista de stock y redactor de ofertas
            </p>
          </div>
        </div>
        {savedToast && (
          <span className="text-[11px] font-extrabold text-emerald-700 bg-emerald-100 px-2.5 py-1 rounded-xl animate-pop shrink-0">
            ✓ Guardado
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="text-[10.5px] font-extrabold text-slate-600 uppercase tracking-wider">Proveedor de IA</div>
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Proveedor de IA">
          {PROVIDERS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={p === opt.id}
              id={`ai-provider-${opt.id}`}
              onClick={() => pickProvider(opt.id)}
              className={`text-left px-3 py-2 rounded-xl border-2 cursor-pointer transition ${
                p === opt.id ? "border-purple-600 bg-purple-50" : "border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <div className={`text-xs font-extrabold ${p === opt.id ? "text-purple-950" : "text-slate-800"}`}>
                {p === opt.id ? "● " : ""}
                {opt.label}
              </div>
              <div className="text-[10.5px] text-slate-500 leading-tight">{opt.note}</div>
            </button>
          ))}
        </div>
      </div>

      <div className="p-3 bg-white rounded-2xl border border-slate-200 space-y-2">
        {p === "custom" && (
          <div className="space-y-1">
            <label className="text-[10.5px] font-extrabold text-slate-600 uppercase tracking-wider block" htmlFor="ai-custom-url">
              Dirección de la API (base URL)
            </label>
            <input
              id="ai-custom-url"
              value={settings.customBaseUrl}
              onChange={(e) => setSettings({ ...settings, customBaseUrl: e.target.value })}
              placeholder="https://api.ejemplo.com/v1"
              className="neu-inset w-full rounded-xl px-3 h-10 bg-slate-50 outline-none text-xs font-mono text-slate-900"
            />
          </div>
        )}

        {p === "cajamaster" && (
          <div className="space-y-2" id="cmia-info">
            <p className="text-[11.5px] text-slate-700 leading-snug">
              🎁 En fase beta la IA va incluida gratis con tu licencia (hasta 30 consultas al mes): no necesitas cuentas de Google ni claves. Pide el código a tu proveedor de CajaMaster
              enviándole el ID de este dispositivo:
            </p>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-extrabold text-slate-900 bg-slate-100 px-2.5 py-1.5 rounded-lg select-all" id="cmia-device-id">
                {deviceId}
              </span>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(deviceId);
                    setIdCopied(true);
                    setTimeout(() => setIdCopied(false), 1500);
                  } catch {
                    /* ignore */
                  }
                }}
                className="text-[11px] font-extrabold text-purple-900 bg-purple-50 border border-purple-200 px-2.5 py-1.5 rounded-lg cursor-pointer"
              >
                {idCopied ? "¡Copiado!" : "Copiar ID"}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                id="cmia-request-wa"
                onClick={() => contactSalesWhatsApp(cmiaRequest(deviceId))}
                className="text-[11px] font-extrabold text-white bg-[#25D366] px-2.5 py-2 rounded-xl cursor-pointer"
              >
                Pedir por WhatsApp
              </button>
              <button
                type="button"
                id="cmia-request-tg"
                onClick={() => contactSalesTelegram(`ia_${deviceId}`)}
                className="text-[11px] font-extrabold text-white bg-[#2AABEE] px-2.5 py-2 rounded-xl cursor-pointer"
              >
                Pedir por Telegram
              </button>
            </div>
            {subInfo && (
              <div className="text-[11.5px] font-bold text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-2.5 py-1.5" id="cmia-usage">
                📊 {describeSubscription(subInfo)}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between">
          <label className="text-[10.5px] font-extrabold text-slate-600 uppercase tracking-wider block" htmlFor="ai-key-input">
            {p === "cajamaster" ? "Código de CajaMaster IA" : `Clave API de ${providerLabel(p)}`}
          </label>
          <button
            type="button"
            onClick={() => setShowKey(!showKey)}
            className="text-[11px] font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
          >
            {showKey ? "Ocultar" : "Mostrar"}
          </button>
        </div>
        <div className="neu-inset rounded-xl px-3 h-10 flex items-center gap-2 bg-slate-50">
          <span className="text-slate-400 font-bold text-xs">🔑</span>
          <input
            id="ai-key-input"
            type={showKey ? "text" : "password"}
            value={keyValue}
            onChange={(e) => setKey(e.target.value)}
            placeholder={p === "gemini" ? "Pega tu AI Studio API Key (AIzaSy...)" : p === "cajamaster" ? "Pega tu código CMIA-..." : compat!.keyHint}
            autoComplete="off"
            className="flex-1 min-w-0 bg-transparent outline-none text-xs font-mono text-slate-900"
          />
          {keyValue && (
            <button type="button" onClick={handleClear} className="text-xs text-slate-400 hover:text-slate-700 font-bold cursor-pointer" title="Borrar clave">
              ✕
            </button>
          )}
        </div>

        {p === "cajamaster" && (
          <details className="text-[11px] text-slate-500">
            <summary className="cursor-pointer font-bold">Opciones avanzadas</summary>
            <label className="block mt-1.5 font-extrabold text-slate-600" htmlFor="ai-relay-url">
              Dirección del servicio
            </label>
            <input
              id="ai-relay-url"
              value={settings.relayUrl}
              onChange={(e) => setSettings({ ...settings, relayUrl: e.target.value })}
              placeholder={DEFAULT_AI_RELAY_URL}
              autoComplete="off"
              className="neu-inset w-full rounded-xl px-3 h-9 bg-slate-50 outline-none text-[11px] font-mono text-slate-900 mt-1"
            />
          </details>
        )}

        {p !== "gemini" && p !== "cajamaster" && (
          <div className="space-y-1">
            <label className="text-[10.5px] font-extrabold text-slate-600 uppercase tracking-wider block" htmlFor="ai-model-input">
              Modelo {p !== "custom" && <span className="normal-case font-bold text-slate-400">(vacío = automático)</span>}
            </label>
            <input
              id="ai-model-input"
              value={settings.models[p] || ""}
              onChange={(e) => setSettings({ ...settings, models: { ...settings.models, [p]: e.target.value } })}
              placeholder={compat && compat.models.length ? `Automático: ${compat.models.join(", luego ")}` : "nombre-del-modelo"}
              autoComplete="off"
              className="neu-inset w-full rounded-xl px-3 h-10 bg-slate-50 outline-none text-xs font-mono text-slate-900"
            />
          </div>
        )}

        <div className={`flex justify-between gap-2 pt-1 ${isPhone ? "flex-col items-stretch" : "flex-col sm:flex-row sm:items-center"}`}>
          <span className="text-[10.5px] text-slate-500">Almacenada exclusivamente de forma local en tu dispositivo.</span>
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              id="btn-ai-test"
              onClick={handleTest}
              disabled={testing || !keyValue.trim()}
              className="px-3 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 disabled:opacity-50 text-purple-900 font-extrabold text-xs flex items-center gap-1 cursor-pointer transition border border-purple-200 active:scale-95"
            >
              {testing ? (
                <>
                  <div className="w-3 h-3 border-2 border-purple-900 border-t-transparent rounded-full animate-spin" />
                  <span>Probando...</span>
                </>
              ) : (
                <>
                  <IconSparkles size={12} />
                  <span>Probar Conexión</span>
                </>
              )}
            </button>
            <button
              type="button"
              id="btn-ai-save"
              onClick={handleSave}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs cursor-pointer transition shadow-xs active:scale-95"
            >
              Guardar
            </button>
          </div>
        </div>

        {feedback && (
          <div
            id="ai-test-feedback"
            className={`p-2.5 rounded-xl text-xs font-bold flex items-center gap-2 animate-pop ${
              feedback.success ? "bg-emerald-50 text-emerald-900 border border-emerald-200" : "bg-rose-50 text-rose-900 border border-rose-200"
            }`}
          >
            <span className="text-sm">{feedback.success ? "✅" : "⚠️"}</span>
            <span className="flex-1 break-words whitespace-pre-line">{feedback.message}</span>
          </div>
        )}

        {HELP[p] && (
          <button
            type="button"
            onClick={() => setShowHelp(!showHelp)}
            className="text-[11.5px] font-extrabold text-purple-800 hover:text-purple-950 cursor-pointer"
            id="btn-ai-help"
          >
            {showHelp ? "▾" : "▸"} ¿Cómo consigo la clave de {providerLabel(p)}?
          </button>
        )}
        {showHelp && HELP[p] && (
          <ol className="text-[11.5px] text-slate-700 list-decimal pl-5 space-y-1" id={`ai-help-${p}`}>
            {HELP[p]!.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        )}
        {showHelp && (compat?.keyUrl || p === "gemini") && (
          <button
            type="button"
            onClick={() => openExternalUrl(p === "gemini" ? "https://aistudio.google.com/app/apikey" : compat!.keyUrl)}
            className="text-[11.5px] font-extrabold text-white bg-purple-600 hover:bg-purple-700 px-3 py-1.5 rounded-xl cursor-pointer"
          >
            Abrir la página de claves de {providerLabel(p)} ↗
          </button>
        )}
      </div>
    </div>
  );
}
