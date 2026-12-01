/** Builds the raw MIME text of the automatic reply. */
import { createMimeMessage } from "mimetext";

/** UTF-8 text → base64 in 76-character lines (the text has accents, ñ and emoji). */
export function toBase64Lines(text: string): string {
  const bytes = new TextEncoder().encode(text.replace(/\r?\n/g, "\r\n"));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return (btoa(bin).match(/.{1,76}/g) || []).join("\r\n");
}

export function buildRawReply(opts: { from: string; to: string; subject: string; text: string; inReplyTo?: string | null }): string {
  const msg = createMimeMessage();
  msg.setSender({ name: "CajaMaster", addr: opts.from });
  msg.setRecipient(opts.to);
  msg.setSubject(opts.subject);
  if (opts.inReplyTo) {
    msg.setHeader("In-Reply-To", opts.inReplyTo);
    msg.setHeader("References", opts.inReplyTo);
  }
  msg.setHeader("Auto-Submitted", "auto-replied");
  msg.setHeader("X-Auto-Response-Suppress", "All");
  msg.addMessage({ contentType: "text/plain", charset: "UTF-8", encoding: "base64", data: toBase64Lines(opts.text) });
  return msg.asRaw();
}
