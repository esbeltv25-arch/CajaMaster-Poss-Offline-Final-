/**
 * @CajaMasterBot (Cloudflare Worker). Telegram sends each update to https://bot.cajamasterpos.com/telegram.
 *
 * One-time setup after deploying (the owner opens this address once in the browser):
 *   https://bot.cajamasterpos.com/setup?key=<WEBHOOK_SECRET>
 * It registers the webhook, the bot's commands and its description.
 */
import { answerFor, fromStartParam, fromText, keyboard, ownerNotice, type Topic, type PlanId } from "./bot";

interface Env {
  TELEGRAM_BOT_TOKEN: string;
  WEBHOOK_SECRET: string;
  OWNER_CHAT_ID?: string;
}

const API = (env: Env, method: string) => `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`;

async function tg(env: Env, method: string, body: unknown): Promise<any> {
  const res = await fetch(API(env, method), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data: any = await res.json().catch(() => ({}));
  if (!data.ok) console.error(method, "failed", res.status, data.description || "");
  return data;
}

function sendAnswer(env: Env, chatId: number, topic: Topic, opts: { plan?: PlanId; deviceId?: string; firstName?: string }) {
  const a = answerFor(topic, opts);
  return tg(env, "sendMessage", {
    chat_id: chatId,
    text: a.text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    reply_markup: keyboard(),
  });
}

async function notifyOwner(env: Env, from: any, r: { topic: Topic; plan?: PlanId; deviceId?: string }, text?: string) {
  if (!env.OWNER_CHAT_ID || String(from?.id) === String(env.OWNER_CHAT_ID)) return;
  await tg(env, "sendMessage", {
    chat_id: env.OWNER_CHAT_ID,
    text: ownerNotice({
      firstName: from?.first_name,
      lastName: from?.last_name,
      username: from?.username,
      userId: from?.id,
      topic: r.topic,
      plan: r.plan,
      deviceId: r.deviceId,
      text,
    }),
    parse_mode: "HTML",
    disable_web_page_preview: true,
  });
}

async function handleUpdate(env: Env, update: any): Promise<void> {
  // Buttons under the answers
  if (update.callback_query) {
    const q = update.callback_query;
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id });
    const chatId = q.message?.chat?.id;
    if (!chatId) return;
    const r = fromStartParam(String(q.data || ""));
    await sendAnswer(env, chatId, r.topic, { ...r, firstName: q.from?.first_name });
    await notifyOwner(env, q.from, r);
    return;
  }

  const msg = update.message;
  if (!msg || msg.chat?.type !== "private" || msg.from?.is_bot) return; // only private chats with people
  const chatId = msg.chat.id;
  const text: string = msg.text || msg.caption || "";

  // Helper for the owner's setup: tells anyone their own chat id
  if (/^\/id\b/.test(text)) {
    await tg(env, "sendMessage", { chat_id: chatId, text: `Tu chat id es: <code>${chatId}</code>`, parse_mode: "HTML" });
    return;
  }

  const r = /^\/start\b/.test(text)
    ? fromStartParam(text.replace(/^\/start\s*/, ""))
    : /^\/(planes|prueba|pago|ia)\b/.test(text)
      ? fromStartParam(text.slice(1).split(/\s/)[0])
      : fromText(text);

  await sendAnswer(env, chatId, r.topic, { ...r, firstName: msg.from?.first_name });
  await notifyOwner(env, msg.from, r, /^\/start\b/.test(text) ? undefined : text);
}

async function setup(env: Env, origin: string): Promise<Response> {
  const results = {
    webhook: await tg(env, "setWebhook", {
      url: `${origin}/telegram`,
      secret_token: env.WEBHOOK_SECRET,
      allowed_updates: ["message", "callback_query"],
      drop_pending_updates: true,
    }),
    commands: await tg(env, "setMyCommands", {
      commands: [
        { command: "start", description: "Empezar" },
        { command: "prueba", description: "Prueba gratis 15 días" },
        { command: "planes", description: "Planes y precios" },
        { command: "pago", description: "Cómo pagar" },
        { command: "ia", description: "CajaMaster IA" },
      ],
    }),
    description: await tg(env, "setMyDescription", {
      description:
        "¡Hola! 👋 Soy el asistente de CajaMaster, el punto de venta para negocios en Cuba que funciona sin internet.\n\nTe explico al momento la prueba gratis de 15 días, los precios y cómo empezar. No tienes que instalar nada más.\n\n👇 Pulsa «Iniciar» aquí abajo para empezar.",
    }),
    shortDescription: await tg(env, "setMyShortDescription", {
      short_description: "Punto de venta para negocios en Cuba · Prueba gratis 15 días · cajamasterpos.com",
    }),
  };
  const ok = Object.values(results).every((r: any) => r && r.ok);
  return new Response(
    ok
      ? "✅ Bot configurado. Ya puedes escribirle en Telegram."
      : "⚠️ Algo falló:\n" + JSON.stringify(Object.fromEntries(Object.entries(results).map(([k, v]: any) => [k, v?.description || "ok"])), null, 2),
    { status: ok ? 200 : 500, headers: { "Content-Type": "text/plain; charset=utf-8" } }
  );
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (!env.TELEGRAM_BOT_TOKEN || !env.WEBHOOK_SECRET) return new Response("Falta configurar el bot", { status: 503 });

    if (url.pathname === "/telegram" && request.method === "POST") {
      if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) return new Response("forbidden", { status: 403 });
      const update = await request.json().catch(() => null);
      // Answer Telegram at once; the work continues in the background
      if (update) ctx.waitUntil(handleUpdate(env, update).catch((e) => console.error("update failed", String(e))));
      return new Response("ok");
    }

    if (url.pathname === "/setup" && url.searchParams.get("key") === env.WEBHOOK_SECRET) {
      return setup(env, url.origin);
    }

    return Response.redirect("https://cajamasterpos.com/", 302);
  },
};
