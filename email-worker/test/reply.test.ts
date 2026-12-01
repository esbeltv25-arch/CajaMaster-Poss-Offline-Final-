import { autoReplyContent, shouldAutoReply } from "../src/index";
import { buildReply } from "../src/replies";

const checks: [string, boolean][] = [];
const r = autoReplyContent("RE: Quiero probar Caja Master gratis 15 días.", "Hola, quiero probar CajaMaster gratis durante 15 días.");
checks.push(["asunto «Re: …» sin duplicar", r.subject === "Re: Quiero probar Caja Master gratis 15 días."]);
checks.push(["texto de replies.ts sin cambios", r.kind === "trial" && r.text === buildReply("trial").text]);
const empty = autoReplyContent("", "Buenas, cuánto cuesta?");
checks.push(["sin asunto → asunto de replies.ts", empty.subject === buildReply(empty.kind as any).subject]);
const h = (o: Record<string, string> = {}) => new Headers(o);
checks.push(["responde a un cliente normal", shouldAutoReply("cliente@yahoo.es", h())]);
checks.push(["no responde a nuestro dominio", !shouldAutoReply("contacto@cajamasterpos.com", h())]);
checks.push(["no responde a respuestas automáticas", !shouldAutoReply("cliente@yahoo.es", h({ "Auto-Submitted": "auto-replied" }))]);
checks.push(["no responde a no-reply", !shouldAutoReply("no-reply@empresa.com", h())]);

let fails = 0;
for (const [name, ok] of checks) { console.log(`${ok ? "✓" : "✗"} ${name}`); if (!ok) fails++; }
process.exit(fails ? 1 : 0);
