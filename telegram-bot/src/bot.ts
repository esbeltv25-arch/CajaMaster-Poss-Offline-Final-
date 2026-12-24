/**
 * What @CajaMasterBot answers. Pure functions (no network), so they can be tested.
 * Texts = the WhatsApp Business texts approved by the owner. Prices must match the website.
 *
 * Deep links (from the website and the app):
 *   t.me/CajaMasterBot?start=prueba | info | mensual | semestral | anual | siempre | ia | pago
 *   t.me/CajaMasterBot?start=lic_CM-XXXX-XXXX-XXXX   (license request from the app, with the device ID)
 *   t.me/CajaMasterBot?start=ia_CM-XXXX-XXXX-XXXX    (CajaMaster IA request from the app)
 */
import { classify } from "../../email-worker/src/replies";

export const HUMAN_USERNAME = "CajaMaster"; // personal account for «Hablar con una persona»
export const WEBSITE = "https://cajamasterpos.com";

export type Topic = "welcome" | "prueba" | "planes" | "plan" | "licencia" | "ia" | "pago" | "info";
export type PlanId = "mensual" | "semestral" | "anual" | "siempre";

const PLAN_NAMES: Record<PlanId, string> = {
  mensual: "Mensual · 5 000 CUP al mes",
  semestral: "6 meses · 25 000 CUP (≈ 4 170 CUP al mes)",
  anual: "Anual · 30 000 CUP (2 500 CUP al mes) ⭐",
  siempre: "Para siempre · 40 000 CUP, pago único",
};

const PLAN_LIST = [
  "• Mensual: 5 000 CUP",
  "• 6 meses: 25 000 CUP",
  "• Anual: 30 000 CUP ⭐ el más elegido (2 500 al mes)",
  "• Para siempre: 40 000 CUP, pago único",
].join("\n");

export interface Answer {
  topic: Topic;
  plan?: PlanId;
  deviceId?: string;
  text: string; // HTML (Telegram parse_mode=HTML)
}

export const esc = (s: string) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const ID_RE = /(?<![A-Z0-9])CM-[A-Z0-9]{4}-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){0,2}(?![A-Z0-9])/i;

export function answerFor(topic: Topic, opts: { plan?: PlanId; deviceId?: string; firstName?: string } = {}): Answer {
  const hi = opts.firstName ? `¡Hola, ${esc(opts.firstName)}! 👋` : "¡Hola! 👋";
  const id = opts.deviceId ? `<code>${esc(opts.deviceId)}</code>` : "";
  let text: string;
  switch (topic) {
    case "prueba":
      text = [
        `${hi} ¡Genial! La <b>prueba gratis</b> dura 15 días, con todas las funciones:`,
        "",
        "1️⃣ Instala la app desde tu teléfono Android: https://cajamasterpos.com/descargar",
        "2️⃣ Al abrirla verás el <b>ID de tu equipo</b> (empieza por CM-). Envíanoslo con el botón «Enviar por Telegram» de la app, o escríbelo aquí.",
        "3️⃣ Te mandamos tu clave, la pegas en «Pegar clave» y a vender.",
        "",
        "Te ayudamos a cargar tus productos para dejarla lista. 😊",
      ].join("\n");
      break;
    case "planes":
      text = [
        `${hi} Estos son nuestros planes (todas las funciones incluidas, precio por equipo):`,
        "",
        PLAN_LIST,
        "",
        "Pago por Transfermóvil, EnZona o transferencia bancaria a cuenta en Cuba. ¿Cuál te interesa?",
      ].join("\n");
      break;
    case "plan": {
      const p = PLAN_NAMES[opts.plan || "anual"];
      text = [
        `${hi} Gracias por elegir el plan <b>${p}</b>.`,
        "",
        "Incluye todas las funciones, las actualizaciones y nuestro soporte. Para contratarlo:",
        "1️⃣ Envíanos el <b>ID de tu equipo</b> (aparece al abrir la app y empieza por CM-). Si aún no tienes la app, descárgala en https://cajamasterpos.com/descargar",
        "2️⃣ Te pasamos en privado los datos para pagar por Transfermóvil, EnZona o transferencia bancaria.",
        "3️⃣ En cuanto recibimos el pago, te enviamos tu clave.",
      ].join("\n");
      break;
    }
    case "licencia":
      text = [
        `${hi} ¡Recibido tu ID${id ? ` ${id}` : ""}! 👍`,
        "",
        "¿Quieres la <b>prueba gratis</b> de 15 días o alguno de los planes?",
        "",
        PLAN_LIST,
        "",
        "Para la prueba te mandamos la clave enseguida. Para un plan, te pasamos los datos de pago y, en cuanto lo recibimos, tu clave.",
        "Recuerda: cada clave funciona solo en el equipo de ese ID.",
      ].join("\n");
      break;
    case "ia":
      text = [
        `${hi} <b>CajaMaster IA</b>: el analista con inteligencia artificial que te explica tus números y te sugiere ofertas, sin crear cuentas.`,
        "",
        "🎁 En fase beta va <b>incluida gratis</b> con tu licencia: hasta 30 consultas al mes. A veces tarda o hay que repetir la pregunta.",
        "",
        id
          ? `Ya tenemos tu ID ${id}. Enseguida te mandamos tu código CMIA-…`
          : "Envíanos tu ID con el botón «Pedir por Telegram» (Ajustes → Inteligencia Artificial → CajaMaster IA) y te mandamos tu código CMIA-… gratis.",
      ].join("\n");
      break;
    case "pago":
      text = [
        `${hi} Aceptamos <b>Transfermóvil</b>, <b>EnZona</b> y <b>transferencia bancaria</b> a una cuenta en Cuba.`,
        "",
        "Por tu seguridad, los datos de pago no se publican: te los enviamos en privado. Pulsa «👤 Hablar con una persona» o espera, que te escribimos enseguida.",
        "Cuando pagues, mándanos la captura del comprobante y te enviamos tu clave. ✅",
      ].join("\n");
      break;
    case "info":
      text = [
        `${hi} CajaMaster es el punto de venta para negocios en Cuba: ventas, inventario, cierre de caja, IPV y Registro de Ingresos y Gastos, en CUP, USD, EUR y MLC, y funciona <b>sin internet</b>.`,
        "",
        "✅ Prueba gratis 15 días",
        "💰 Planes desde 5 000 CUP/mes (anual: 30 000 CUP)",
        `🌐 ${WEBSITE}`,
        "",
        "Elige una opción abajo o escríbenos tu pregunta.",
      ].join("\n");
      break;
    default:
      text = [
        `${hi} Gracias por escribir a <b>CajaMaster</b>, el punto de venta para negocios en Cuba que funciona sin internet.`,
        "",
        "✅ Prueba gratis 15 días, con todas las funciones",
        "💰 Planes desde 5 000 CUP/mes (anual: 30 000 CUP)",
        `🌐 ${WEBSITE}`,
        "",
        "Elige una opción abajo. Una persona del equipo te responderá también por aquí.",
      ].join("\n");
  }
  return { topic, plan: opts.plan, deviceId: opts.deviceId, text };
}

/** Buttons under every answer. */
export function keyboard() {
  return {
    inline_keyboard: [
      [
        { text: "🎁 Prueba gratis", callback_data: "prueba" },
        { text: "💰 Planes", callback_data: "planes" },
      ],
      [
        { text: "💳 Cómo pagar", callback_data: "pago" },
        { text: "✨ CajaMaster IA", callback_data: "ia" },
      ],
      [{ text: "👤 Hablar con una persona", url: `https://t.me/${HUMAN_USERNAME}` }],
      [{ text: "🌐 Ver la web", url: WEBSITE }],
    ],
  };
}

/** /start parameter (deep link) → topic. */
export function fromStartParam(param: string): { topic: Topic; plan?: PlanId; deviceId?: string } {
  const p = (param || "").trim();
  const id = p.match(ID_RE)?.[0]?.toUpperCase();
  if (/^lic_/i.test(p)) return { topic: "licencia", deviceId: id };
  if (/^ia(_|$)/i.test(p)) return { topic: "ia", deviceId: id };
  if (p === "prueba") return { topic: "prueba" };
  if (p === "planes") return { topic: "planes" };
  if (p === "pago") return { topic: "pago" };
  if (p === "info") return { topic: "info" };
  if (p === "mensual" || p === "semestral" || p === "anual" || p === "siempre") return { topic: "plan", plan: p };
  return { topic: "welcome" };
}

/** Free text written by the customer → topic (same rules as the e-mail auto-reply). */
export function fromText(text: string): { topic: Topic; plan?: PlanId; deviceId?: string } {
  const c = classify("", text);
  const t = text.toLowerCase();
  if (c.kind === "ai") return { topic: "ia", deviceId: c.deviceId };
  if (c.kind === "plan") return { topic: "plan", plan: c.plan, deviceId: c.deviceId };
  if (c.kind === "trial") return { topic: "prueba", deviceId: c.deviceId };
  if (c.kind === "license") return { topic: "licencia", deviceId: c.deviceId };
  if (/(precio|cuanto cuesta|cuánto cuesta|planes|tarifa)/.test(t)) return { topic: "planes" };
  if (/(pagar|pago|transferm|enzona|tarjeta|cuenta bancaria)/.test(t)) return { topic: "pago" };
  return { topic: "info" };
}

/** Short notice for the owner about each customer message. */
export function ownerNotice(opts: {
  firstName?: string;
  lastName?: string;
  username?: string;
  userId: number;
  topic: Topic;
  plan?: PlanId;
  deviceId?: string;
  text?: string;
}): string {
  const who = [opts.firstName, opts.lastName].filter(Boolean).join(" ") || "Cliente";
  const user = opts.username ? `@${esc(opts.username)}` : `<a href="tg://user?id=${opts.userId}">abrir chat</a>`;
  const what =
    opts.topic === "plan" && opts.plan
      ? `plan ${PLAN_NAMES[opts.plan]}`
      : { welcome: "abrió el bot", prueba: "prueba gratis", planes: "ver planes", licencia: "licencia", ia: "CajaMaster IA", pago: "cómo pagar", info: "información", plan: "un plan" }[opts.topic];
  return [
    `🔔 <b>${esc(who)}</b> (${user})`,
    `Pide: <b>${esc(what)}</b>`,
    opts.deviceId ? `ID: <code>${esc(opts.deviceId)}</code>` : "",
    opts.text ? `Mensaje: «${esc(opts.text.slice(0, 500))}»` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
