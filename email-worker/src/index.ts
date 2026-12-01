/**
 * contacto@cajamasterpos.com: forwards every message to the owner's inbox (secret FORWARD_TO)
 * and answers once, automatically, with the reply that matches the request (see replies.ts).
 *
 * In Cloudflare: Email Routing → Routing rules → contacto@cajamasterpos.com → «Send to a Worker» → cajamaster-email.
 */
import PostalMime from "postal-mime";
import { createMimeMessage } from "mimetext";
import { EmailMessage } from "cloudflare:email";
import { buildReply, classify } from "./replies";

interface Env {
  FORWARD_TO: string;
}

const FROM_ADDR = "contacto@cajamasterpos.com";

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
    // 1. The owner always gets the message, whatever happens next
    if (env.FORWARD_TO) await message.forward(env.FORWARD_TO);

    // 2. One automatic answer
    if (!shouldAutoReply(message.from, message.headers)) return;
    try {
      const parsed = await PostalMime.parse(message.raw);
      const subject = parsed.subject || message.headers.get("subject") || "";
      const body = parsed.text || (parsed.html || "").replace(/<[^>]+>/g, " ");
      const c = classify(subject, body);
      const reply = buildReply(c.kind, c);

      const msg = createMimeMessage();
      msg.setSender({ name: "CajaMaster", addr: FROM_ADDR });
      msg.setRecipient(message.from);
      msg.setSubject(subject ? `Re: ${subject.replace(/^re:\s*/i, "")}` : reply.subject);
      const original = message.headers.get("Message-ID");
      if (original) {
        msg.setHeader("In-Reply-To", original);
        msg.setHeader("References", original);
      }
      msg.setHeader("Auto-Submitted", "auto-replied");
      msg.setHeader("X-Auto-Response-Suppress", "All");
      msg.addMessage({ contentType: "text/plain", data: reply.text });
      await message.reply(new EmailMessage(FROM_ADDR, message.from, msg.asRaw()));
    } catch (e) {
      // The owner already has the message: a failed auto-reply must not bounce it
      console.error("auto-reply failed", e);
    }
  },
};
