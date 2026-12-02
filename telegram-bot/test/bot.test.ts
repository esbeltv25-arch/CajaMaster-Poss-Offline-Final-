import { fromStartParam, fromText, answerFor, keyboard, ownerNotice } from "../src/bot";
import worker from "../src/index";

let fails = 0;
const t = (name: string, ok: boolean, d = "") => { console.log(`${ok ? "✓" : "✗"} ${name}${d ? "  · " + d : ""}`); if (!ok) fails++; };

// Deep links from the website and the app
const links: [string, string, string?][] = [
  ["prueba", "prueba"], ["info", "info"], ["mensual", "plan", "mensual"], ["semestral", "plan", "semestral"],
  ["anual", "plan", "anual"], ["siempre", "plan", "siempre"], ["ia", "ia"], ["pago", "pago"], ["", "welcome"],
  ["lic_CM-7K2P-9QXR-4M8T", "licencia"], ["ia_CM-7K2P-9QXR-4M8T", "ia"],
];
for (const [p, topic, plan] of links) {
  const r = fromStartParam(p);
  t(`start=${p || "(vacío)"} → ${topic}${plan ? "/" + plan : ""}`, r.topic === topic && (!plan || r.plan === plan));
}
t("lic_ lleva el ID", fromStartParam("lic_CM-7K2P-9QXR-4M8T").deviceId === "CM-7K2P-9QXR-4M8T");
t("deep link ≤ 64 caracteres", "lic_CM-7K2P-9QXR-4M8T-AB12".length <= 64);

// Free text written by customers
const texts: [string, string, string?][] = [
  ["Quiero prueba gratis", "prueba"],
  ["Hola, quiero probar CajaMaster gratis 15 días", "prueba"],
  ["Hola, quiero el plan anual de CajaMaster", "plan", "anual"],
  ["cuánto cuesta?", "planes"],
  ["como puedo pagar por transfermovil", "pago"],
  ["Hola, necesito la clave de activación para CajaMaster POS. Mi Device ID es: CM-7K2P-9QXR-4M8T", "licencia"],
  ["Hola, quiero contratar CajaMaster IA", "ia"],
  ["¿funciona en tablet?", "info"],
];
for (const [txt, topic, plan] of texts) {
  const r = fromText(txt);
  t(`«${txt.slice(0, 40)}» → ${topic}${plan ? "/" + plan : ""}`, r.topic === topic && (!plan || r.plan === plan), `${r.topic}${r.plan ? "/" + r.plan : ""}`);
}

// Answers and safety
t("respuesta de licencia muestra el ID", answerFor("licencia", { deviceId: "CM-7K2P-9QXR-4M8T" }).text.includes("CM-7K2P-9QXR-4M8T"));
t("el nombre del cliente se escapa", answerFor("prueba", { firstName: "<b>x</b>" }).text.includes("&lt;b&gt;x"));
t("aviso al dueño escapa el texto", ownerNotice({ userId: 1, topic: "info", text: "<script>" }).includes("&lt;script&gt;"));
const cbs = keyboard().inline_keyboard.flat().map((b: any) => b.callback_data).filter(Boolean);
t("botones válidos (≤ 64 bytes)", cbs.every((c: string) => new TextEncoder().encode(c).length <= 64), cbs.join(","));
for (const topic of ["welcome", "prueba", "planes", "plan", "licencia", "ia", "pago", "info"] as const)
  t(`texto «${topic}» < 4096 caracteres`, answerFor(topic, {}).text.length < 4096);

// Full flow with a fake Telegram API
const calls: { method: string; body: any }[] = [];
(globalThis as any).fetch = async (url: string, init: any) => {
  calls.push({ method: String(url).split("/").pop()!, body: JSON.parse(init.body) });
  return new Response(JSON.stringify({ ok: true, result: {} }));
};
const env = { TELEGRAM_BOT_TOKEN: "123:ABC", WEBHOOK_SECRET: "s3cret", OWNER_CHAT_ID: "999" };
const pending: Promise<any>[] = [];
const ctx = { waitUntil: (p: Promise<any>) => pending.push(p) } as any;
const post = (body: any, secret = "s3cret") =>
  worker.fetch(new Request("https://bot.cajamasterpos.com/telegram", { method: "POST", headers: { "X-Telegram-Bot-Api-Secret-Token": secret, "Content-Type": "application/json" }, body: JSON.stringify(body) }), env, ctx);

const bad = await post({}, "wrong");
t("webhook sin el secreto → 403", bad.status === 403);

await post({ update_id: 1, message: { message_id: 1, chat: { id: 42, type: "private" }, from: { id: 42, first_name: "Ana", username: "ana_cuba" }, text: "/start lic_CM-7K2P-9QXR-4M8T" } });
await Promise.all(pending.splice(0));
const toClient = calls.find((c) => c.method === "sendMessage" && c.body.chat_id === 42);
const toOwner = calls.find((c) => c.method === "sendMessage" && c.body.chat_id === "999");
t("responde al cliente con la licencia y su ID", !!toClient && toClient.body.text.includes("CM-7K2P-9QXR-4M8T") && !!toClient.body.reply_markup);
t("avisa al dueño con el ID", !!toOwner && toOwner.body.text.includes("CM-7K2P-9QXR-4M8T") && toOwner.body.text.includes("@ana_cuba"));

calls.length = 0;
await post({ update_id: 2, callback_query: { id: "q1", from: { id: 42, first_name: "Ana" }, message: { chat: { id: 42 } }, data: "planes" } });
await Promise.all(pending.splice(0));
t("botón «Planes» responde con los precios", calls.some((c) => c.method === "sendMessage" && c.body.chat_id === 42 && c.body.text.includes("30 000")));
t("botón: confirma la pulsación", calls.some((c) => c.method === "answerCallbackQuery"));

calls.length = 0;
await post({ update_id: 3, message: { message_id: 2, chat: { id: -100, type: "group" }, from: { id: 7, first_name: "G" }, text: "hola" } });
await Promise.all(pending.splice(0));
t("ignora grupos", calls.length === 0);

calls.length = 0;
const setupRes = await worker.fetch(new Request("https://bot.cajamasterpos.com/setup?key=s3cret"), env, ctx);
t("/setup registra webhook, comandos y descripción", setupRes.status === 200 && ["setWebhook", "setMyCommands", "setMyDescription", "setMyShortDescription"].every((m) => calls.some((c) => c.method === m)));
t("webhook con el secreto", calls.find((c) => c.method === "setWebhook")?.body.secret_token === "s3cret");
const noKey = await worker.fetch(new Request("https://bot.cajamasterpos.com/setup?key=nope"), env, ctx);
t("/setup sin clave no hace nada", noKey.status === 302);

console.log(fails ? `${fails} FALLOS` : "TODO OK");
process.exit(fails ? 1 : 0);
