/**
 * contacto@cajamasterpos.com: forwards every message to the owner's inbox (secret FORWARD_TO)
 * and answers once, automatically, with the reply that matches the request (see replies.ts).
 *
 * In Cloudflare: Email Routing → Routing rules → contacto@cajamasterpos.com → «Send to a Worker» → cajamaster-email.
 * Live log: npx wrangler tail cajamaster-email
 *
 * How the automatic answer is sent:
 *  1. message.reply() with the builder form (Cloudflare sets In-Reply-To/References itself).
 *     Cloudflare only allows it when the incoming email passes DMARC, and only once per message.
 *  2. If that is refused, a new email through Cloudflare Email Service (binding EMAIL, see wrangler.jsonc).
 *     Needs the domain onboarded in Email Service → Email Sending (and Workers Paid to reach any address).
 */
import PostalMime from "postal-mime";
import { buildReply, classify } from "./replies";

interface SendEmailBinding {
  send(msg: {
    to: string;
    from: string | { email: string; name: string };
    subject: string;
    text: string;
    headers?: Record<string, string>;
  }): Promise<{ messageId: string }>;
}

interface Env {
  FORWARD_TO: string;
  EMAIL?: SendEmailBinding;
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

/** Subject and text of the automatic answer (texts come from replies.ts). */
export function autoReplyContent(subject: string, body: string) {
  const c = classify(subject, body);
  const reply = buildReply(c.kind, c);
  return {
    kind: c.kind,
    plan: c.plan || "",
    subject: subject.trim() ? `Re: ${subject.replace(/^\s*re:\s*/i, "")}` : reply.subject,
    text: reply.text,
  };
}

function errText(e: unknown): string {
  const code = (e as { code?: string })?.code;
  return code ? `${code} ${String(e)}` : String(e);
}

export default {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    // message.raw can only be read once: parse it here and reuse the result
    let subject = message.headers.get("subject") || "";
    let body = "";
    try {
      const parsed = await PostalMime.parse(await new Response(message.raw).arrayBuffer());
      subject = parsed.subject || subject;
      body = parsed.text || (parsed.html || "").replace(/<[^>]+>/g, " ");
    } catch (e) {
      console.error("parse failed", errText(e));
    }

    // 1. One automatic answer, before forwarding (as in Cloudflare's own example)
    if (!shouldAutoReply(message.from, message.headers)) {
      console.log("no auto-reply for", message.from);
    } else {
      const r = autoReplyContent(subject, body);
      const ours = message.to; // the reply must come from the domain that received the email
      let sent = false;
      try {
        await message.reply({ from: ours, subject: r.subject, text: r.text });
        sent = true;
        console.log("auto-reply sent (reply)", r.kind, r.plan, "→", message.from);
      } catch (e) {
        console.error("auto-reply failed (reply)", errText(e));
      }
      if (!sent) {
        if (!env.EMAIL) {
          console.error("auto-reply failed: no EMAIL binding for Email Service");
        } else {
          try {
            const headers: Record<string, string> = { "Auto-Submitted": "auto-replied" };
            const id = message.headers.get("Message-ID");
            if (id) {
              headers["In-Reply-To"] = id;
              headers["References"] = id;
            }
            const res = await env.EMAIL.send({
              to: message.from,
              from: { email: ours, name: "CajaMaster" },
              subject: r.subject,
              text: r.text,
              headers,
            });
            console.log("auto-reply sent (email service)", r.kind, r.plan, "→", message.from, res?.messageId || "");
          } catch (e) {
            console.error("auto-reply failed (email service)", errText(e));
          }
        }
      }
    }

    // 2. The owner always gets the message, whatever happened with the reply
    if (env.FORWARD_TO) {
      try {
        await message.forward(env.FORWARD_TO);
        console.log("forwarded", message.from, "→ owner");
      } catch (e) {
        console.error("forward failed", errText(e));
      }
    } else {
      console.error("FORWARD_TO is not set");
    }
  },
};
