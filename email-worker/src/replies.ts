/**
 * Automatic replies of CajaMaster (also the texts for WhatsApp/Telegram quick replies).
 * Edit the texts here; prices must match the website (web/index.html, section «Precios»).
 */
export type ReplyKind = "trial" | "plan" | "license" | "ai" | "info";
export type PlanId = "mensual" | "semestral" | "anual" | "siempre";

export const PLANS: Record<PlanId, { name: string; price: string }> = {
  mensual: { name: "Mensual", price: "5 000 CUP al mes" },
  semestral: { name: "6 meses", price: "25 000 CUP (≈ 4 170 CUP al mes)" },
  anual: { name: "Anual", price: "30 000 CUP (2 500 CUP al mes)" },
  siempre: { name: "Para siempre", price: "40 000 CUP, pago único" },
};

const PRICE_LIST = [
  "• Mensual: 5 000 CUP",
  "• 6 meses: 25 000 CUP",
  "• Anual: 30 000 CUP (el más elegido)",
  "• Para siempre: 40 000 CUP, pago único",
].join("\n");

const SIGNATURE = [
  "Un saludo,",
  "Equipo CajaMaster",
  "",
  "🌐 cajamasterpos.com",
  "WhatsApp: +32 488 24 90 02 · Telegram: @CajaMaster",
  "",
  "Esta es una respuesta automática para que tengas la información al momento. Hemos recibido tu mensaje y te responderemos en persona lo antes posible.",
].join("\n");

export interface Reply {
  subject: string;
  text: string;
}

export function buildReply(kind: ReplyKind, opts: { plan?: PlanId; deviceId?: string } = {}): Reply {
  switch (kind) {
    case "trial":
      return {
        subject: "Tu prueba gratis de CajaMaster (15 días)",
        text: [
          "¡Hola! Gracias por interesarte en CajaMaster.",
          "",
          "La prueba gratis dura 15 días, con todas las funciones y sin pagar nada. Así se activa:",
          "",
          "1. Instala la app. En nuestra respuesta personal te enviamos el enlace de descarga para Android (también se puede usar en el navegador).",
          "2. Al abrirla verás el ID de tu equipo (empieza por CM-). Envíanoslo respondiendo a este correo, o con el botón «Enviar por WhatsApp» o «Enviar por Telegram» de la propia app.",
          "3. Te mandamos tu clave de prueba. La pegas en «Pegar clave», tocas «ACTIVAR LICENCIA» y ya puedes vender.",
          "",
          "Durante la prueba te ayudamos a cargar tus productos y a dejarla lista para tu negocio. Si te gusta, al terminar eliges un plan y conservas todos tus datos:",
          "",
          PRICE_LIST,
          "",
          SIGNATURE,
        ].join("\n"),
      };
    case "plan": {
      const plan = PLANS[opts.plan || "anual"];
      return {
        subject: `Plan ${plan.name} de CajaMaster: cómo contratarlo`,
        text: [
          `¡Hola! Gracias por elegir el plan ${plan.name} de CajaMaster: ${plan.price}.`,
          "",
          "Incluye todas las funciones, las actualizaciones y nuestro soporte. Para contratarlo:",
          "",
          "1. Envíanos el ID de tu equipo (aparece al abrir la app y empieza por CM-). Si aún no tienes la app, te enviamos el enlace de descarga.",
          "2. Te mandamos en privado los datos para pagar por Transfermóvil, EnZona o transferencia bancaria a una cuenta en Cuba.",
          "3. En cuanto recibimos el pago, te enviamos tu clave de activación.",
          "",
          "Por tu seguridad, los datos de pago nunca se publican: solo te los damos nosotros directamente.",
          "",
          SIGNATURE,
        ].join("\n"),
      };
    }
    case "license":
      return {
        subject: "Hemos recibido tu solicitud de licencia de CajaMaster",
        text: [
          "¡Hola! Hemos recibido tu solicitud de licencia" + (opts.deviceId ? ` para el equipo ${opts.deviceId}.` : "."),
          "",
          "Dinos qué prefieres:",
          "",
          "• Prueba gratis de 15 días, con todas las funciones.",
          PRICE_LIST,
          "",
          "Para la prueba gratis te enviamos la clave directamente. Para un plan, te mandamos en privado los datos de pago (Transfermóvil, EnZona o transferencia bancaria a una cuenta en Cuba) y, cuando lo recibimos, tu clave.",
          "",
          "Recuerda: cada clave funciona solo en el equipo de ese ID.",
          "",
          SIGNATURE,
        ].join("\n"),
      };
    case "ai":
      return {
        subject: "CajaMaster IA: cómo activarla",
        text: [
          "¡Hola! Gracias por tu interés en CajaMaster IA.",
          "",
          "El analista con inteligencia artificial te explica tus números, te sugiere ofertas y te lee los informes en voz alta, sin crear cuentas ni claves. Dos opciones:",
          "",
          "• 100 consultas al mes: 1 500 CUP",
          "• 300 consultas al mes: 3 000 CUP",
          "",
          "Para activarla:",
          "1. Envíanos el ID de tu equipo (en la app: Ajustes → Inteligencia Artificial → «CajaMaster IA»; el botón «Pedir por WhatsApp» lo envía ya escrito).",
          "2. Te mandamos en privado los datos de pago.",
          "3. Te enviamos tu código CMIA-…, que pegas en ese mismo apartado.",
          "",
          "Si tienes el plan anual, el primer mes de IA es gratis.",
          "",
          SIGNATURE,
        ].join("\n"),
      };
    default:
      return {
        subject: "Gracias por escribir a CajaMaster",
        text: [
          "¡Hola! Gracias por escribirnos.",
          "",
          "CajaMaster es el punto de venta para negocios en Cuba: ventas, inventario, cierre de caja, IPV y Registro de Ingresos y Gastos, en CUP, USD, EUR y MLC, y funciona sin internet. Tus datos se guardan en tu equipo y viajan cifrados.",
          "",
          "Puedes empezar con la prueba gratis de 15 días: respóndenos «quiero la prueba gratis». Estos son los planes:",
          "",
          PRICE_LIST,
          "",
          "Toda la información está en https://cajamasterpos.com",
          "",
          SIGNATURE,
        ].join("\n"),
      };
  }
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");

/** Works out what the customer is asking for from the subject and the text of the message. */
export function classify(subject: string, body: string): { kind: ReplyKind; plan?: PlanId; deviceId?: string } {
  // Hints of the website's e-mail templates are not a choice of the customer
  const raw = `${subject}\n${body}`.replace(/\(prueba, mensual, 6 meses, anual o para siempre\)/gi, "");
  const t = norm(raw);
  const id = raw.match(/\bCM-[A-Z0-9]{4}-[A-Z0-9]{4}(?:-[A-Z0-9]{4}){0,2}\b/i)?.[0]?.toUpperCase();
  if (/cajamaster ia|inteligencia artificial|codigo cmia|\bcmia\b|analista con ia/.test(t)) return { kind: "ai", deviceId: id };
  if (/para siempre|licencia permanente|pago unico/.test(t)) return { kind: "plan", plan: "siempre", deviceId: id };
  if (/plan anual|\banual\b/.test(t)) return { kind: "plan", plan: "anual", deviceId: id };
  if (/6 meses|seis meses|semestral/.test(t)) return { kind: "plan", plan: "semestral", deviceId: id };
  if (/plan mensual|\bmensual\b/.test(t)) return { kind: "plan", plan: "mensual", deviceId: id };
  if (/prueba gratis|probar cajamaster|gratis 15|15 dias|periodo de prueba|quiero la prueba/.test(t)) return { kind: "trial", deviceId: id };
  if (id || /clave de activacion|device id|solicitud de licencia/.test(t)) return { kind: "license", deviceId: id };
  return { kind: "info" };
}
