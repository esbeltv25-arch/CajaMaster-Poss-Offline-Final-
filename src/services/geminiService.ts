import { compatibleChat, getAiSettings, hasCompatibleKey } from "./aiProvider";
export const GEMINI_API_KEY_STORAGE = "cajamaster_gemini_api_key_v1";

export interface ProductAISuggestion {
  category: string;
  emoji: string;
  color: string;
  unit: string;
  suggestedCost: number;
  suggestedPrice: number;
  description?: string;
}

export interface StoredAIConfig {
  apiKey: string;
  enabled: boolean;
  model: string;
  lastTestedAt?: number;
}

export function getStoredApiKey(): string {
  try {
    return localStorage.getItem(GEMINI_API_KEY_STORAGE) || "";
  } catch {
    return "";
  }
}

export function setStoredApiKey(key: string): void {
  try {
    if (!key || !key.trim()) {
      localStorage.removeItem(GEMINI_API_KEY_STORAGE);
    } else {
      localStorage.setItem(GEMINI_API_KEY_STORAGE, key.trim());
    }
  } catch (e) {
    console.error("Error saving Gemini API Key:", e);
  }
}

/** True when Google Gemini has a key. */
export function hasGeminiKeyOnly(): boolean {
  const key = getStoredApiKey();
  return Boolean(key && key.trim().length > 10);
}

/** True when the AI provider chosen in Ajustes (Gemini, Z.ai, DeepSeek…) is configured. */
export function hasGeminiApiKey(): boolean {
  const s = getAiSettings();
  return s.provider === "gemini" ? hasGeminiKeyOnly() : hasCompatibleKey(s);
}
export const hasAiConfigured = hasGeminiApiKey;

const GEMINI_API = "https://generativelanguage.googleapis.com/v1beta";
const MODEL_CACHE_KEY = "cajamaster_gemini_model_v2"; // v2: new ranking (the v1 choice could be a slow model)
const MODEL_CACHE_DAYS = 7;
/** Used only if the model list cannot be read (the first that works is cached). */
const FALLBACK_MODELS = ["gemini-flash-latest", "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"];

/** fetch with a time limit: the analyst must never stay «Analizando…» forever. */
async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } catch (e: any) {
    if (e?.name === "AbortError") {
      throw new Error(`Google Gemini no respondió en ${Math.round(ms / 1000)} segundos. Revisa la conexión a internet e inténtalo de nuevo.`);
    }
    throw new Error("No hay conexión con Google Gemini. Revisa la conexión a internet.");
  } finally {
    clearTimeout(timer);
  }
}

/** Clear Spanish message for the errors Google returns. */
function geminiErrorMessage(status: number, err: any): string {
  const msg: string = err?.error?.message || "";
  const reason: string = JSON.stringify(err?.error?.details || "");
  if (/location is not supported|User location/i.test(msg)) {
    return "Google Gemini no está disponible en el país desde el que te conectas (Google bloquea su API en algunos países, entre ellos Cuba). El resto de la app funciona igual sin IA.";
  }
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(msg + reason)) {
    return "La clave API de Gemini no es válida. Revisa que la copiaste completa (empieza por «AIza») en Ajustes.";
  }
  if (status === 403) {
    return "La clave API no tiene permiso para usar Gemini (o la API «Generative Language» no está activada en tu proyecto de Google).";
  }
  if (status === 429) {
    return "Has superado el límite de consultas gratuitas de Gemini por ahora. Espera un minuto y vuelve a intentarlo.";
  }
  if (status >= 500) {
    return "Los servidores de Google Gemini están saturados en este momento. Inténtalo de nuevo en unos segundos.";
  }
  return `Error de Google Gemini${msg ? `: ${msg}` : ` (código ${status})`}`;
}

function isModelUnavailable(status: number, err: any): boolean {
  const msg: string = err?.error?.message || "";
  if (/location|API key/i.test(msg) || err?.error?.status === "FAILED_PRECONDITION") return false;
  return status === 404 || (status === 400 && /model|not found/i.test(msg));
}

/** Models of this key that can generate text. */
async function listTextModels(key: string): Promise<string[]> {
  const res = await fetchWithTimeout(`${GEMINI_API}/models?pageSize=200&key=${encodeURIComponent(key)}`, { method: "GET" }, 20000);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(geminiErrorMessage(res.status, data));
  return ((data.models || []) as any[])
    .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
    .map((m) => String(m.name || "").replace(/^models\//, ""))
    .filter(Boolean);
}

/**
 * Models of the key ordered from best to worst for quick text answers:
 * newest stable «gemini-X-flash» first. Slow or special models (pro, thinking,
 * deep research, agents, audio/image) go last or are skipped.
 */
export function rankModels(names: string[], exclude: Set<string> = new Set()): string[] {
  const text = names.filter(
    (n) =>
      !exclude.has(n) &&
      /^gemini-/.test(n) &&
      !/(tts|image|audio|live|embedding|vision|robotics|computer-use|native|research|deep|think|agent|search|code)/i.test(n)
  );
  const version = (n: string) => {
    const m = n.match(/gemini-(\d+(?:\.\d+)?)/);
    return m ? parseFloat(m[1]) : 0;
  };
  const score = (n: string) =>
    version(n) * 100 +
    (/flash/.test(n) ? 1000 : 0) -
    (/lite/.test(n) ? 20 : 0) -
    (/pro|ultra/.test(n) ? 800 : 0) -
    (/(preview|exp)/.test(n) ? 500 : 0) -
    (/latest/.test(n) ? 1 : 0) -
    (/-\d{3,}$|-\d{2}-\d{4}$/.test(n) ? 2 : 0);
  return [...new Set(text)].sort((a, b) => score(b) - score(a));
}

export function pickBestModel(names: string[], exclude: Set<string> = new Set()): string | null {
  return rankModels(names, exclude)[0] || null;
}

async function resolveModel(key: string, force = false, exclude: Set<string> = new Set()): Promise<string> {
  if (!force) {
    try {
      const c = JSON.parse(localStorage.getItem(MODEL_CACHE_KEY) || "null");
      if (c?.model && Date.now() - c.at < MODEL_CACHE_DAYS * 86400e3) return c.model;
    } catch {
      /* ignore */
    }
  }
  let model: string | null = null;
  try {
    model = pickBestModel(await listTextModels(key), exclude);
  } catch (e: any) {
    // A clear key/location error must reach the user; other failures use the fallback list
    if (/clave|país|permiso|límite/.test(e?.message || "")) throw e;
  }
  model = model || FALLBACK_MODELS.find((m) => !exclude.has(m)) || FALLBACK_MODELS[0];
  try {
    localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify({ model, at: Date.now() }));
  } catch {
    /* ignore */
  }
  return model;
}

/** Model currently used (for Ajustes). */
export function getCachedGeminiModel(): string | null {
  try {
    return JSON.parse(localStorage.getItem(MODEL_CACHE_KEY) || "null")?.model || null;
  } catch {
    return null;
  }
}

/**
 * Calls Google Gemini directly (the same way on the web, the APK and the computer).
 * The model is chosen automatically among those available for the key, with a time limit.
 */
async function callGemini(
  _endpoint: string,
  clientPrompt: string,
  systemInstruction?: string,
  jsonSchema?: any,
  timeoutMs = 60000
): Promise<{ text: string; data?: any }> {
  if (getAiSettings().provider !== "gemini") {
    const r = await compatibleChat(clientPrompt, systemInstruction, Boolean(jsonSchema), timeoutMs);
    return { text: r.text, data: r.data };
  }
  const userKey = getStoredApiKey();
  if (!userKey) {
    throw new Error("No hay una clave API de Google Gemini configurada en Ajustes.");
  }

  const bodyPayload: any = { contents: [{ role: "user", parts: [{ text: clientPrompt }] }] };
  if (systemInstruction) bodyPayload.systemInstruction = { parts: [{ text: systemInstruction }] };
  if (jsonSchema) bodyPayload.generationConfig = { responseMimeType: "application/json", responseSchema: jsonSchema };

  const tried = new Set<string>();
  let model = await resolveModel(userKey);
  for (let attempt = 0; attempt < 3; attempt++) {
    tried.add(model);
    let response: Response;
    try {
      response = await fetchWithTimeout(
        `${GEMINI_API}/models/${model}:generateContent?key=${encodeURIComponent(userKey)}`,
        { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(bodyPayload) },
        attempt === 0 ? timeoutMs : Math.min(timeoutMs, 45000)
      );
    } catch (e: any) {
      // This model did not answer in time: try another one before giving up
      if (attempt < 2 && /no respondió/.test(e?.message || "")) {
        const next = await resolveModel(userKey, true, tried).catch(() => model);
        if (!tried.has(next)) {
          model = next;
          continue;
        }
      }
      throw new Error(`${e?.message || e} (modelo ${model})`);
    }
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (isModelUnavailable(response.status, data)) {
        // The cached model is gone: look for another one available for this key
        model = await resolveModel(userKey, true, tried);
        if (tried.has(model)) break;
        continue;
      }
      throw new Error(geminiErrorMessage(response.status, data));
    }
    const cand = data.candidates?.[0];
    const rawText = (cand?.content?.parts || []).map((p: any) => p.text || "").join("").trim();
    if (!rawText) {
      if (cand?.finishReason === "SAFETY" || data.promptFeedback?.blockReason) {
        throw new Error("Google Gemini no quiso responder a esta pregunta. Prueba a formularla de otra manera.");
      }
      throw new Error("Google Gemini devolvió una respuesta vacía. Inténtalo de nuevo.");
    }
    if (jsonSchema) {
      try {
        return { text: rawText, data: JSON.parse(rawText) };
      } catch {
        return { text: rawText };
      }
    }
    return { text: rawText };
  }
  throw new Error("Ningún modelo de Google Gemini está disponible para esta clave en este momento.");
}

/**
 * Validates the Gemini API key against Google for real (lists the models and makes a tiny request).
 */
export async function testGeminiApiKey(keyToTest?: string): Promise<{ success: boolean; message: string }> {
  const key = (keyToTest || getStoredApiKey()).trim();
  if (!key || key.length < 10) {
    return { success: false, message: "Por favor introduce una clave API válida de Google Gemini." };
  }
  let names: string[];
  try {
    names = await listTextModels(key);
  } catch (err: any) {
    return { success: false, message: err.message || "Error de conexión al validar la clave API." };
  }
  const candidates = [...rankModels(names).slice(0, 3), ...FALLBACK_MODELS.filter((m) => names.includes(m))];
  const unique = [...new Set(candidates)].slice(0, 4);
  if (!unique.length) unique.push(FALLBACK_MODELS[0]);
  const problems: string[] = [];
  for (const model of unique) {
    try {
      const res = await fetchWithTimeout(
        `${GEMINI_API}/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: "Responde únicamente: OK" }] }] }),
        },
        25000
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        // Key / country / quota problems are the same for every model: stop here
        if (!isModelUnavailable(res.status, data) && res.status !== 500 && res.status !== 503) {
          return { success: false, message: geminiErrorMessage(res.status, data) };
        }
        problems.push(`${model}: ${geminiErrorMessage(res.status, data)}`);
        continue;
      }
      try {
        localStorage.setItem(MODEL_CACHE_KEY, JSON.stringify({ model, at: Date.now() }));
      } catch {
        /* ignore */
      }
      return { success: true, message: `¡Clave válida! Gemini respondió correctamente (modelo ${model}).` };
    } catch (err: any) {
      problems.push(`${model}: ${/no respondió/.test(err?.message || "") ? "no respondió a tiempo" : "sin conexión"}`);
    }
  }
  return {
    success: false,
    message: `La clave es correcta, pero ningún modelo de Gemini respondió a tiempo (probados: ${problems.join("; ")}). Revisa la conexión a internet (si usas VPN, prueba con o sin ella) e inténtalo de nuevo.`,
  };
}

/**
 * AI Assistant for product creation: suggests category, emoji, color, unit, prices and margin
 */
export async function suggestProductDetails(
  productName: string,
  existingCategories: string[] = [],
  businessContext: string = "Comercio / Gastronomía"
): Promise<ProductAISuggestion> {
  const prompt = `Analiza el siguiente nombre de producto para un TPV / Punto de venta (${businessContext}): "${productName}".
Categorías existentes en el negocio: ${existingCategories.join(", ") || "General, Alimentos, Bebidas, Abarrotes, Limpieza, Electrónica, Servicios"}.

Devuelve un JSON estrictamente estructurado con:
- category: la categoría más apropiada (preferiblemente de las existentes si encaja).
- emoji: un emoji representativo y llamativo del producto.
- color: un color hexadecimal armónico (ej. #0E3A2F, #C0392B, #D4A24E, #3498DB, #E67E22, #8E44AD).
- unit: unidad de medida sugerida (ej. "u", "porción", "kg", "g", "lb", "L", "ml", "servicio").
- suggestedCost: estimación numérica orientativa de costo en moneda local CUP/USD (número positivo).
- suggestedPrice: estimación numérica orientativa de precio de venta sugerido (con margen del 25% al 45%).
- description: breve descripción comercial atractiva (máximo 1 frase).`;

  const jsonSchema = {
    type: "OBJECT",
    properties: {
      category: { type: "STRING" },
      emoji: { type: "STRING" },
      color: { type: "STRING" },
      unit: { type: "STRING" },
      suggestedCost: { type: "NUMBER" },
      suggestedPrice: { type: "NUMBER" },
      description: { type: "STRING" },
    },
    required: ["category", "emoji", "color", "unit", "suggestedCost", "suggestedPrice"],
  };

  const response = await callGemini(
    "suggest-product",
    prompt,
    "Eres un asistente experto en gestión de inventarios y puntos de venta TPV.",
    jsonSchema
  );

  if (response.data) {
    return response.data as ProductAISuggestion;
  }

  // Fallback parsing
  try {
    return JSON.parse(response.text) as ProductAISuggestion;
  } catch {
    return {
      category: existingCategories[0] || "General",
      emoji: "📦",
      color: "#0E3A2F",
      unit: "u",
      suggestedCost: 0,
      suggestedPrice: 0,
    };
  }
}

/**
 * AI Natural Language Analyst for stock and sales performance
 */
export interface AnalystProductRow {
  name: string;
  unit: string;
  sold: number;
  revenue: number;
  profit: number;
  marginPct: number;
  stock: number;
  /** IPV final of the period, sent only when it differs from the real stock. */
  ipvFinal?: number;
  price: number;
  /** Cost of one unit (CUP), when known */
  cost?: number;
}

/** Extra context for the analyst: how and when the shop sells, and what it spends. */
export interface AnalystExtras {
  salesCount?: number;
  payments?: Array<{ label: string; total: number }>;
  byWeekday?: Array<{ label: string; total: number; count: number }>;
  byHour?: Array<{ label: string; total: number; count: number }>;
  expenses?: Array<{ label: string; total: number }>;
  totalExpenses?: number;
  /** Same figures for the previous period of the same length, to see the trend */
  previous?: { label: string; totalSales: number; grossProfit: number; salesCount: number };
}

export async function analyzeStockAndSales(
  userQuery: string,
  summaryContext: {
    periodLabel: string;
    totalSales: number;
    totalCost: number;
    grossProfit: number;
    marginPercent: number;
    topProducts?: Array<{ name: string; qty: number; total: number }>;
    lowStockProducts?: Array<{ name: string; stock: number; unit: string }>;
    /** Every product of the period: sales, profit, margin and stock (for profitability / slow sellers). */
    products?: AnalystProductRow[];
    businessName?: string;
    extras?: AnalystExtras;
  }
): Promise<string> {
  const fmt = (n: number) => Math.round(n).toLocaleString("es-ES");
  const rows = (summaryContext.products || []).slice(0, 80);
  const table = rows.length
    ? rows
        .map(
          (r) =>
            `- ${r.name}: vendidos ${r.sold} ${r.unit} · importe CUP ${fmt(r.revenue)} · ganancia CUP ${fmt(r.profit)} · margen ${r.marginPct.toFixed(1)}% · stock actual ${r.stock} ${r.unit}${r.ipvFinal !== undefined ? ` (el IPV del periodo calcula ${r.ipvFinal}: si preguntan por el stock, da el actual)` : ""} · precio CUP ${fmt(r.price)}${r.cost ? ` · costo CUP ${fmt(r.cost)}` : ""}`
        )
        .join("\n")
    : "(sin datos por producto)";
  const unsold = rows.filter((r) => r.sold <= 0 && r.stock > 0).map((r) => `${r.name} (${r.stock} ${r.unit} en stock)`);
  const x = summaryContext.extras || {};
  const list = (items: Array<{ label: string; total: number; count?: number }> | undefined) =>
    items && items.length
      ? items.map((i) => `${i.label}: CUP ${fmt(i.total)}${i.count !== undefined ? ` (${i.count} ventas)` : ""}`).join("; ")
      : "sin datos";
  const net = summaryContext.grossProfit - (x.totalExpenses || 0);
  const avgTicket = x.salesCount ? summaryContext.totalSales / x.salesCount : 0;

  const prompt = `Eres el consultor de negocios del establecimiento "${summaryContext.businessName || "Comercio POS"}" (Cuba, moneda base CUP).

DATOS DEL NEGOCIO — Periodo: ${summaryContext.periodLabel}
- Vendido: CUP ${fmt(summaryContext.totalSales)} en ${x.salesCount ?? "?"} ventas${avgTicket ? ` (ticket medio CUP ${fmt(avgTicket)})` : ""}
- Costo de lo vendido: CUP ${fmt(summaryContext.totalCost)} · Ganancia bruta: CUP ${fmt(summaryContext.grossProfit)} (margen ${summaryContext.marginPercent.toFixed(1)}%)
- Gastos del periodo: CUP ${fmt(x.totalExpenses || 0)}${x.expenses?.length ? ` (${list(x.expenses)})` : ""} · Resultado después de gastos: CUP ${fmt(net)}
${x.previous ? `- Periodo anterior (${x.previous.label}): vendido CUP ${fmt(x.previous.totalSales)} en ${x.previous.salesCount} ventas · ganancia bruta CUP ${fmt(x.previous.grossProfit)}\n` : ""}- Formas de pago: ${list(x.payments)}
- Ventas por día de la semana: ${list(x.byWeekday)}
- Horas con más ventas: ${list(x.byHour)}

Productos (periodo):
${table}

Sin ventas y con stock: ${unsold.length ? unsold.join("; ") : "ninguno"}
Stock bajo: ${summaryContext.lowStockProducts?.map((p) => `${p.name} (${p.stock} ${p.unit})`).join("; ") || "ninguno"}

PREGUNTA DEL DUEÑO:
"${userQuery}"

CÓMO RESPONDER:
- Responde EXACTAMENTE a esa pregunta, empezando por la respuesta directa. No hagas un resumen general del negocio salvo que lo pida.
- Elige el formato según la pregunta (una lista, unos pasos, una comparación, unas ideas…). No repitas siempre la misma estructura.
- Las cifras del negocio salen SOLO de los datos de arriba; no inventes cifras ni ventas.
- Si la pregunta va más allá de los datos (productos nuevos, el mercado, promociones, precios de la competencia), usa tu conocimiento general del comercio en Cuba y dilo así («como idea general…»). Puedes proponer productos o acciones que no están en el inventario.
- Si los datos son pocos para sacar conclusiones fiables (pocas ventas o pocos días), dilo en una frase.
- «Más rentable» = mayor ganancia total en CUP. Un margen negativo significa que se vende por debajo del costo: revisa el precio o el costo registrado.
- Español claro, breve (unas 120–200 palabras), emojis moderados.`;

  const response = await callGemini(
    "analyze-stock",
    prompt,
    "Eres un consultor práctico para pequeños comercios en Cuba. Respondes en español a la pregunta concreta, con los datos del negocio y, cuando hace falta, con ideas generales marcadas como tales."
  );

  return response.text;
}

/**
 * AI WhatsApp Offer and Marketing Copywriter
 */
export async function generateWhatsAppOffer(
  products: Array<{ name: string; price: number; unit: string; category?: string }>,
  businessName: string = "Nuestro Negocio",
  promoGoal: string = "Oferta de la semana"
): Promise<string> {
  const productListStr = products
    .map((p) => `• ${p.name}: CUP ${p.price} / ${p.unit}`)
    .join("\n");

  const prompt = `Redacta un mensaje publicitario llamativo y profesional apto para compartir tanto en WhatsApp como en grupos y canales de Telegram, promocionando los siguientes productos del negocio "${businessName}":

Objetivo de la promoción: ${promoGoal}

Lista de productos:
${productListStr}

Requisitos del mensaje:
- Título con emojis llamativos y gancho de atención.
- Estructura limpia y fácil de leer en pantallas de teléfono móvil (formato compatible con WhatsApp y Telegram usando negrita con asteriscos *texto*).
- Precios claros.
- Llamada a la acción clara para hacer pedidos por WhatsApp o Telegram, o acudir al local.
- Incluir un toque de cercanía y cortesía.
- Hashtags finales relevantes para grupos de compra/venta en Telegram y redes sociales.`;

  const response = await callGemini(
    "generate-offer",
    prompt,
    "Eres un redactor publicitario especializado en mensajes de ventas y ofertas para WhatsApp, canales de Telegram y redes sociales en Cuba."
  );

  return response.text;
}

export const generateTelegramOffer = generateWhatsAppOffer;
export const generateMarketingOffer = generateWhatsAppOffer;
