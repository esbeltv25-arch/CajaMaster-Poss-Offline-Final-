import { buildRawReply } from "../src/mime";
import { buildReply } from "../src/replies";
import PostalMime from "postal-mime";

const r = buildReply("trial");
const raw = buildRawReply({ from: "contacto@cajamasterpos.com", to: "cliente@yahoo.com", subject: "Re: Quiero probar Caja Master gratis 15 días.", text: r.text, inReplyTo: "<abc@yahoo.com>" });
const p = await PostalMime.parse(raw);
const ok = p.text?.trim() === r.text.trim() && p.subject === "Re: Quiero probar Caja Master gratis 15 días." && /Content-Transfer-Encoding: base64/.test(raw) && /In-Reply-To: <abc@yahoo.com>/.test(raw) && raw.split("\r\n").every((l) => l.length <= 998);
console.log(ok ? "✓ respuesta MIME válida (base64, tildes y emoji intactos, encabezados correctos)" : "✗ respuesta MIME incorrecta");
process.exit(ok ? 0 : 1);
