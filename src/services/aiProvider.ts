/**
 * AI provider choice: Google Gemini or any «OpenAI-compatible» service
 * (Z.ai / GLM, DeepSeek or another one with the same API).
 * Everything is stored only on this device.
 */
import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { getPersistentDeviceId } from "../utils/licenseSecurity";

export type AiProviderId = "gemini" | "cajamaster" | "zai" | "qwen" | "siliconflow" | "openrouter" | "groq" | "deepseek" | "custom";
type CompatId = Exclude<AiProviderId, "gemini" | "cajamaster">;

export interface AiPreset {
  id: CompatId;
  label: string;
  baseUrl: string;
  /** Tried in this order; the first one that exists is kept. */
  models: string[];
  keyHint: string;
  keyUrl: string;
}

/**
 * Model names change often: when one no longer exists the next one is tried,
 * and the user can always type another one in Ajustes.
 */
export const AI_PRESETS: Record<CompatId, AiPreset> = {
  zai: {
    id: "zai",
    label: "Z.ai (GLM)",
    baseUrl: "https://api.z.ai/api/paas/v4",
    models: ["glm-4.7-flash", "glm-4.5-flash", "glm-4-flash-250414"],
    keyHint: "Pega tu API Key de Z.ai",
    keyUrl: "https://z.ai/manage-apikey/apikey-list",
  },
  qwen: {
    id: "qwen",
    label: "Qwen (Alibaba)",
    baseUrl: "https://dashscope-intl.aliyuncs.com/compatible-mode/v1",
    models: ["qwen-flash", "qwen-turbo", "qwen-plus"],
    keyHint: "Pega tu API Key de Alibaba Model Studio (sk-...)",
    keyUrl: "https://modelstudio.console.alibabacloud.com/",
  },
  siliconflow: {
    id: "siliconflow",
    label: "SiliconFlow",
    baseUrl: "https://api.siliconflow.com/v1",
    models: ["Qwen/Qwen2.5-7B-Instruct", "THUDM/GLM-4-9B-0414", "THUDM/glm-4-9b-chat"],
    keyHint: "Pega tu API Key de SiliconFlow (sk-...)",
    keyUrl: "https://cloud.siliconflow.com/account/ak",
  },
  openrouter: {
    id: "openrouter",
    label: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    models: ["z-ai/glm-4.5-air:free", "deepseek/deepseek-chat-v3.1:free", "qwen/qwen3-235b-a22b:free", "openrouter/auto"],
    keyHint: "Pega tu API Key de OpenRouter (sk-or-...)",
    keyUrl: "https://openrouter.ai/keys",
  },
  groq: {
    id: "groq",
    label: "Groq",
    baseUrl: "https://api.groq.com/openai/v1",
    models: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
    keyHint: "Pega tu API Key de Groq (gsk_...)",
    keyUrl: "https://console.groq.com/keys",
  },
  deepseek: {
    id: "deepseek",
    label: "DeepSeek",
    baseUrl: "https://api.deepseek.com",
    models: ["deepseek-chat"],
    keyHint: "Pega tu API Key de DeepSeek (sk-...)",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  custom: {
    id: "custom",
    label: "Otro compatible",
    baseUrl: "",
    models: [],
    keyHint: "Pega la API Key del servicio",
    keyUrl: "",
  },
};

export interface AiSettings {
  provider: AiProviderId;
  keys: Partial<Record<CompatId, string>>;
  /** Model written by the user (empty = automatic). */
  models: Partial<Record<CompatId, string>>;
  customBaseUrl: string;
  /** «CajaMaster IA» subscription code (CMIA-…). */
  subscriptionCode: string;
  /** Address of the CajaMaster IA service (empty = the default one). */
  relayUrl: string;
}

/** Default address of the «CajaMaster IA» service (CajaMaster's Cloudflare server). */
export const DEFAULT_AI_RELAY_URL: string = (import.meta as any).env?.VITE_AI_RELAY_URL || "https://api.cajamasterpos.com";
/** Previous address (Vercel), used only if the main one cannot be reached, until the move is complete. */
export const BACKUP_AI_RELAY_URL = "https://cajamaster-poss-offline-final.vercel.app";

const SETTINGS_KEY = "cajamaster_ai_provider_v1";
const WORKING_MODEL_KEY = "cajamaster_ai_working_model_v1";

const DEFAULTS: AiSettings = { provider: "gemini", keys: {}, models: {}, customBaseUrl: "", subscriptionCode: "", relayUrl: "" };

export function getAiSettings(): AiSettings {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "null");
    if (raw && typeof raw === "object") {
      return { ...DEFAULTS, ...raw, keys: { ...(raw.keys || {}) }, models: { ...(raw.models || {}) } };
    }
  } catch {
    /* ignore */
  }
  return { ...DEFAULTS, keys: {}, models: {} };
}

export function saveAiSettings(s: AiSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
    window.dispatchEvent(new Event("cajamaster-ai-settings"));
  } catch {
    /* ignore */
  }
}

export function getActiveProvider(): AiProviderId {
  return getAiSettings().provider;
}

/** Name shown in the app («Google Gemini», «Z.ai (GLM)»…). */
export function providerLabel(p: AiProviderId = getActiveProvider()): string {
  if (p === "gemini") return "Google Gemini";
  if (p === "cajamaster") return "CajaMaster IA";
  return AI_PRESETS[p].label;
}

export function hasCompatibleKey(s: AiSettings = getAiSettings()): boolean {
  if (s.provider === "gemini") return false;
  if (s.provider === "cajamaster") return /^CMIA/i.test(s.subscriptionCode.replace(/[\s-]/g, "")) && s.subscriptionCode.length > 40;
  const key = (s.keys[s.provider] || "").trim();
  if (key.length < 8) return false;
  if (s.provider === "custom" && !/^https?:\/\//i.test(s.customBaseUrl.trim())) return false;
  return true;
}

function modelCandidates(s: AiSettings): string[] {
  const p = s.provider as CompatId;
  const typed = (s.models[p] || "").trim();
  if (typed) return [typed];
  let working: string | null = null;
  try {
    const w = JSON.parse(localStorage.getItem(WORKING_MODEL_KEY) || "null");
    if (w?.provider === p && w?.model) working = w.model;
  } catch {
    /* ignore */
  }
  const list = AI_PRESETS[p].models;
  return [...new Set([...(working ? [working] : []), ...list])];
}

function rememberWorkingModel(provider: AiProviderId, model: string) {
  try {
    localStorage.setItem(WORKING_MODEL_KEY, JSON.stringify({ provider, model }));
  } catch {
    /* ignore */
  }
}

function baseUrlOf(s: AiSettings): string {
  const url = s.provider === "custom" ? s.customBaseUrl : AI_PRESETS[s.provider as CompatId].baseUrl;
  return url.trim().replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}

class AiHttpError extends Error {
  /** tryNext: this model is busy or limited; another model may still answer. */
  constructor(message: string, public modelMissing = false, public tryNext = false, public short = "", public detail = "") {
    super(message);
  }
}

/** POST with a time limit. In the APK it goes through Android's own HTTP (no browser CORS limits). */
async function postJson(url: string, headers: Record<string, string>, body: any, ms: number, name: string): Promise<{ status: number; data: any }> {
  const timeoutMsg = `${name} no respondió en ${Math.round(ms / 1000)} segundos. Revisa la conexión a internet e inténtalo de nuevo.`;
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await CapacitorHttp.request({
        url,
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        data: body,
        connectTimeout: Math.min(ms, 20000),
        readTimeout: ms,
        responseType: "json",
      });
      let data = res.data;
      if (typeof data === "string") {
        try {
          data = JSON.parse(data);
        } catch {
          /* not JSON */
        }
      }
      return { status: res.status, data };
    } catch (e: any) {
      const m = String(e?.message || e);
      if (/timeout|timed out/i.test(m)) throw new AiHttpError(timeoutMsg);
      throw new AiHttpError(`No hay conexión con ${name}. Revisa la conexión a internet.`);
    }
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } catch (e: any) {
    if (e?.name === "AbortError") throw new AiHttpError(timeoutMsg);
    throw new AiHttpError(
      `No hay conexión con ${name}. Revisa internet. (En el navegador algunos servicios no aceptan conexiones directas: en la app de Android sí funciona.)`
    );
  } finally {
    clearTimeout(timer);
  }
}

function errorText(status: number, data: any, model: string, provider: AiProviderId): AiHttpError {
  const err = data?.error || data || {};
  const code = String(err.code ?? "");
  const msg = String(err.message || err.msg || "");
  const name = providerLabel(provider);
  if (status === 401 || ["1000", "1001", "1002", "1003", "1004"].includes(code) || /invalid.*(api|key|token)|authentication|unauthor/i.test(msg)) {
    return new AiHttpError(`La clave API de ${name} no es válida. Revisa que la copiaste completa en Ajustes.`);
  }
  if (code === "1211" || status === 404 || /model.*(not|no).*(exist|found)|模型不存在|unknown model|does not exist/i.test(msg)) {
    return new AiHttpError(`El modelo «${model}» no existe en ${name}.`, true);
  }
  if (code === "1113" || status === 402 || /insufficient|balance|余额|quota/i.test(msg)) {
    const freeModel = provider === "zai" && /flash/i.test(model);
    return new AiHttpError(
      freeModel
        ? `${name} dice que tu cuenta no tiene saldo ni recursos para «${model}», aunque los modelos «flash» suelen ser gratuitos. Entra en z.ai y revisa tu cuenta (puede que haya que verificarla).`
        : `Tu cuenta de ${name} no tiene saldo para el modelo «${model}».` +
          (provider === "zai" ? " Deja el modelo vacío (automático) para usar los modelos gratuitos glm-4.7-flash o glm-4.5-flash." : ""),
      freeModel
    );
  }
  const detail = code || msg ? ` (respuesta de ${name}: ${[code, msg].filter(Boolean).join(" · ").slice(0, 140)})` : "";
  if (status === 429 || ["1302", "1303", "1304", "1305"].includes(code) || /overload|busy|繁忙|rate limit|too many/i.test(msg)) {
    if (code === "1305" || /overload|busy|繁忙/i.test(msg)) {
      return new AiHttpError(`El modelo «${model}» de ${name} está saturado ahora mismo.${detail}`, false, true, "saturado", detail);
    }
    if (code === "1304" || /daily|per day|当日|每日/i.test(msg)) {
      return new AiHttpError(`Has llegado al límite diario del modelo «${model}» de ${name}.${detail}`, false, true, "límite diario", detail);
    }
    if (code === "1302") {
      return new AiHttpError(`${name} no admite tantas consultas a la vez con «${model}».${detail}`, false, true, "demasiadas a la vez", detail);
    }
    return new AiHttpError(`Has superado el límite de consultas de «${model}» en ${name} por ahora.${detail}`, false, true, "límite por minuto", detail);
  }
  if (status === 451 || /region|location|country|not available in your/i.test(msg)) {
    return new AiHttpError(`${name} no está disponible desde el país o la red desde la que te conectas.`);
  }
  if (code === "1301" || /sensitive|unsafe|content.*(policy|filter)/i.test(msg)) {
    return new AiHttpError(`${name} no quiso responder a esta pregunta. Prueba a formularla de otra manera.`);
  }
  if (status >= 500) return new AiHttpError(`Los servidores de ${name} están saturados en este momento.${detail}`, false, true, "servidor saturado", detail);
  return new AiHttpError(`Error de ${name}${msg ? `: ${msg}` : ` (código ${status})`}${code ? ` [${code}]` : ""}`);
}

/** Pulls a JSON object out of an answer (some models wrap it in ```json … ```). */
export function extractJson(text: string): any | undefined {
  const t = text.replace(/```(?:json)?/gi, "").trim();
  try {
    return JSON.parse(t);
  } catch {
    const m = t.match(/\{[\s\S]*\}/);
    if (m) {
      try {
        return JSON.parse(m[0]);
      } catch {
        /* ignore */
      }
    }
  }
  return undefined;
}

/** Asks the active OpenAI-compatible provider. */
export async function compatibleChat(
  prompt: string,
  systemInstruction?: string,
  wantJson = false,
  timeoutMs = 60000,
  override?: AiSettings
): Promise<{ text: string; data?: any; model: string }> {
  const s = override || getAiSettings();
  if (!hasCompatibleKey(s)) throw new Error(`Falta la clave API de ${providerLabel(s.provider)} en Ajustes.`);
  if (s.provider === "cajamaster") return relayChat(s, prompt, systemInstruction, wantJson, timeoutMs);
  const key = (s.keys[s.provider as CompatId] || "").trim();
  const url = `${baseUrlOf(s)}/chat/completions`;
  const messages: any[] = [];
  const sys = (systemInstruction || "") + (wantJson ? "\nResponde SOLO con un objeto JSON válido, sin texto adicional ni bloques de código." : "");
  if (sys.trim()) messages.push({ role: "system", content: sys.trim() });
  messages.push({ role: "user", content: prompt });

  const candidates = modelCandidates(s);
  if (!candidates.length) throw new Error("Escribe el nombre del modelo en Ajustes → Inteligencia Artificial.");
  let last: AiHttpError | null = null;
  const busy: string[] = [];
  for (const model of candidates) {
    const body: any = { model, messages, temperature: 0.6, stream: false };
    if (s.provider === "openrouter") body.max_tokens = 2000;
    // GLM «flash» models think before answering; for a cash register we prefer fast answers
    if (s.provider === "zai") body.thinking = { type: "disabled" };
    const { status, data } = await postJson(url, { Authorization: `Bearer ${key}` }, body, timeoutMs, providerLabel(s.provider));
    if (status < 200 || status >= 300 || data?.error) {
      last = errorText(status, data, model, s.provider);
      if (last.modelMissing) continue;
      if (last.tryNext) {
        busy.push(`${model}: ${last.short}`);
        continue;
      }
      throw last;
    }
    const msg = data?.choices?.[0]?.message || {};
    const text = String(msg.content || "").trim();
    if (!text) {
      last = new AiHttpError(`${providerLabel(s.provider)} devolvió una respuesta vacía. Inténtalo de nuevo.`);
      continue;
    }
    if (!s.models[s.provider as CompatId]) rememberWorkingModel(s.provider, model);
    return { text, data: wantJson ? extractJson(text) : undefined, model };
  }
  if (busy.length > 1) {
    throw new Error(
      `Ningún modelo de ${providerLabel(s.provider)} pudo responder ahora mismo (${busy.join("; ")}). ` +
        `Espera unos minutos y vuelve a intentarlo. ${(last?.detail || "").trim()}`.trim()
    );
  }
  throw last || new Error("No se pudo usar ningún modelo.");
}

// ---- «CajaMaster IA» (subscription through the owner's server) -------------
export interface AiSubscriptionInfo {
  used: number;
  quota: number;
  remaining: number | null;
  expires: string;
}
const SUB_INFO_KEY = "cajamaster_ai_sub_info_v1";

export function getLastSubscriptionInfo(): AiSubscriptionInfo | null {
  try {
    return JSON.parse(localStorage.getItem(SUB_INFO_KEY) || "null");
  } catch {
    return null;
  }
}

function relayEndpoints(s: AiSettings): string[] {
  const custom = s.relayUrl.trim();
  const bases = custom ? [custom] : [DEFAULT_AI_RELAY_URL, BACKUP_AI_RELAY_URL];
  return [...new Set(bases.map((b) => b.replace(/\/+$/, "")))].map((b) => `${b}/api/ai/chat`);
}

async function relayCall(s: AiSettings, body: any, ms: number): Promise<any> {
  const payload = { ...body, deviceId: getPersistentDeviceId(), code: s.subscriptionCode.trim() };
  const urls = relayEndpoints(s);
  let status = 0;
  let data: any = null;
  for (let i = 0; i < urls.length; i++) {
    const last = i === urls.length - 1;
    try {
      ({ status, data } = await postJson(urls[i], {}, payload, ms, "CajaMaster IA"));
    } catch (e: any) {
      // No connection with this server: try the next one (a timeout is not retried: too slow)
      if (!last && /^No hay conexión/.test(String(e?.message))) continue;
      throw e;
    }
    // Server not there (404) or broken without an explanation: try the next one
    const unanswered = status === 404 || (status >= 500 && !(data && typeof data === "object" && data.error));
    if (!last && unanswered) continue;
    break;
  }
  if (data && typeof data === "object" && "used" in data) {
    try {
      localStorage.setItem(SUB_INFO_KEY, JSON.stringify({ used: data.used, quota: data.quota, remaining: data.remaining, expires: data.expires }));
    } catch {
      /* ignore */
    }
  }
  if (status < 200 || status >= 300) {
    // the server adds what the AI service answered (e.g. «glm-4.5-flash: 429 1113 …») so the cause can be found
    if (data?.error) throw new Error(String(data.error) + (data.detail ? `\n(Detalle técnico: ${String(data.detail).slice(0, 220)})` : ""));
    if (status === 404) throw new Error("No se encontró el servicio CajaMaster IA en esa dirección. Revisa la dirección del servicio en Ajustes.");
    throw new Error(`El servicio CajaMaster IA respondió con un error (código ${status}).`);
  }
  return data;
}

async function relayChat(s: AiSettings, prompt: string, system: string | undefined, wantJson: boolean, ms: number) {
  if (!hasCompatibleKey(s)) throw new Error("Pega tu código de CajaMaster IA (empieza por «CMIA-») en Ajustes.");
  const data = await relayCall(s, { action: "chat", prompt, system: system || "", json: wantJson }, Math.max(ms, 65000));
  const text = String(data?.text || "").trim();
  if (!text) throw new Error("CajaMaster IA devolvió una respuesta vacía. Inténtalo de nuevo.");
  return { text, data: wantJson ? extractJson(text) : undefined, model: String(data?.model || "CajaMaster IA") };
}

/** Subscription status (consultas usadas, caducidad) without spending a question. */
export async function checkSubscription(s: AiSettings = getAiSettings()): Promise<AiSubscriptionInfo> {
  const data = await relayCall(s, { action: "status" }, 20000);
  return { used: data.used, quota: data.quota, remaining: data.remaining, expires: data.expires };
}

export function describeSubscription(i: AiSubscriptionInfo): string {
  const left = i.quota ? `${i.remaining} de ${i.quota} consultas disponibles este mes` : "consultas sin límite";
  return `${left} · válido hasta: ${i.expires}`;
}

/** Real check of the key: a tiny question. */
export async function testCompatibleProvider(s: AiSettings): Promise<{ success: boolean; message: string }> {
  if (s.provider === "cajamaster") {
    try {
      if (!hasCompatibleKey(s)) return { success: false, message: "Pega tu código de CajaMaster IA (empieza por «CMIA-»)." };
      let data: any;
      try {
        // real tiny question (not counted in the monthly quota)
        data = await relayCall(s, { action: "test" }, 65000);
      } catch (e: any) {
        // servers without the «test» action answer «La pregunta está vacía»: check the code only
        if (!/pregunta está vacía/.test(String(e?.message))) throw e;
        const info = await checkSubscription(s);
        return { success: true, message: `¡Suscripción activa! ${describeSubscription(info)}.` };
      }
      const info: AiSubscriptionInfo = { used: data.used, quota: data.quota, remaining: data.remaining, expires: data.expires };
      return { success: true, message: `¡Suscripción activa! ${describeSubscription(info)}. La IA respondió correctamente.` };
    } catch (e: any) {
      return { success: false, message: e?.message || "No se pudo conectar con CajaMaster IA." };
    }
  }
  try {
    const r = await compatibleChat("Responde únicamente: OK", undefined, false, 30000, s);
    return { success: true, message: `¡Clave válida! ${providerLabel(s.provider)} respondió correctamente (modelo ${r.model}).` };
  } catch (e: any) {
    return { success: false, message: e?.message || "No se pudo conectar." };
  }
}
