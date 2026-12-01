/**
 * contacto@cajamasterpos.com: forwards every message to the owner's inbox (secret FORWARD_TO)
 * and answers once, automatically, with the reply that matches the request (see replies.ts).
 *
 * In Cloudflare: Email Routing → Routing rules → contacto@cajamasterpos.com → «Send to a Worker» → cajamaster-email.
 * Live log: npx wrangler tail cajamaster-email
 */
import PostalMime from "postal-mime";
import { EmailMessage } from "cloudflare:email";
import { buildReply, classify } from "./replies";
import { buildRawReply } from "./mime";

interface Env {
  FORWARD_TO: string;
}

/** Never answer machines, mailing lists, our own domain or other automatic replies (avoids loops). */
export function shouldAutoReply(from: string, headers: Headers): boolean {
  const f = from.toLowerCase();
  if (!f.includes("@") || f.endsWith("@cajamasterpos.com")) return false;
  if (/(no-?reply|mailer-daemon|postmaster|bounce|notifications?@)/.test(f)) return false;
  const auto = (headers.get("auto-submitted") || "no").toLowerCase();
  if (auto !== "no") return false;
  if (/bulk|list|junk/i.test(headers.get("precedence") || "")) return false;
  if (headers.get("list-id") || headers.get("list-unsubscribe")) return false;
  if (headers.get("x-autoreply") || headers.get("x-autorespond")) return false;
  return true;
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    // Read the message first (before forwarding), so the content is available for the reply
    let subject = message.headers.get("subject") || "";
    let body = "";
    try {
      const raw = await new Response(message.raw).arrayBuffer();
      const parsed = await PostalMime.parse(raw);
      subject = parsed.subject || subject;
      body = parsed.text || (parsed.html || "").replace(/<[^>]+>/g, " ");
    } catch (e) {
      console.error("parse failed", String(e));
    }

    // 1. One automatic answer, BEFORE forwarding (Cloudflare does not allow replying to a forwarded message)
    if (!shouldAutoReply(message.from, message.headers)) {
      console.log("no auto-reply for", message.from);
    } else try {
      const c = classify(subject, body);
      const reply = buildReply(c.kind, c);
      const ours = message.to; // must be the address the customer wrote to
      const raw = buildRawReply({
        from: ours,
        to: message.from,
        subject: subject ? `Re: ${subject.replace(/^\s*re:\s*/i, "")}` : reply.subject,
        text: reply.text,
        inReplyTo: message.headers.get("Message-ID"),
      });
      await message.reply(new EmailMessage(ours, message.from, raw));
      console.log("auto-reply sent", c.kind, c.plan || "", "→", message.from);
    } catch (e) {
      // A failed auto-reply must not stop the message from reaching the owner (forwarded below)
      console.error("auto-reply failed", String(e));
    }

    // 2. The owner always gets the message, whatever happened with the reply
    if (env.FORWARD_TO) {
      try {
        await message.forward(env.FORWARD_TO);
        console.log("forwarded", message.from, "→ owner");
      } catch (e) {
        console.error("forward failed", String(e));
      }
    } else {
      console.error("FORWARD_TO is not set");
    }
  },
};
