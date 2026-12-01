import { classify, buildReply } from "../src/replies";

const cases: [string, string, string, string?][] = [
  // [subject, body, expected kind, expected plan]
  ["Quiero probar CajaMaster gratis 15 días", "Hola, quiero probar CajaMaster gratis durante 15 días.\n\nNombre del negocio: Cafetería Sol\nTipo de negocio (cafetería, restaurante, tienda...): cafetería", "trial"],
  ["Solicitud de licencia de CajaMaster", "Hola, necesito la clave de activación para CajaMaster POS.\n\nID de mi equipo (CM-...): CM-AB12-CD34-EF56\nPlan que quiero (prueba, mensual, 6 meses, anual o para siempre): anual", "plan", "anual"],
  ["Solicitud de licencia de CajaMaster", "Hola, necesito la clave de activación para CajaMaster POS.\n\nID de mi equipo (CM-...): CM-AB12-CD34-EF56\nPlan que quiero (prueba, mensual, 6 meses, anual o para siempre): ", "license"],
  ["", "Hola, necesito la clave de activación para CajaMaster POS.\n\n📱 Mi Device ID es:\n*CM-7K2P-9QXR-4M8T*\n\nQuedo a la espera de la licencia.", "license"],
  ["", "Hola, quiero contratar CajaMaster IA (el analista con inteligencia artificial).\n\n📱 Mi Device ID es:\nCM-7K2P-9QXR-4M8T", "ai"],
  ["Información sobre CajaMaster", "Hola, quiero información sobre CajaMaster.\n\nMi consulta: ¿funciona en tablet?", "info"],
  ["", "Hola, quiero el plan mensual de CajaMaster", "plan", "mensual"],
  ["", "Hola, quiero el plan de 6 meses de CajaMaster", "plan", "semestral"],
  ["", "Hola, quiero el plan anual de CajaMaster", "plan", "anual"],
  ["", "Hola, quiero la licencia para siempre de CajaMaster", "plan", "siempre"],
  ["", "Hola, quiero añadir CajaMaster IA", "ai"],
  ["", "Hola, quiero la prueba gratis de 15 días de CajaMaster", "trial"],
  ["Consulta", "Buenas, cuánto cuesta?", "info"],
];
let fails = 0;
for (const [s, b, kind, plan] of cases) {
  const c = classify(s, b);
  const ok = c.kind === kind && (!plan || c.plan === plan);
  if (!ok) fails++;
  console.log(`${ok ? "✓" : "✗"} ${kind}${plan ? "/" + plan : ""} ← «${(s || b).slice(0, 50).replace(/\n/g, " ")}»  → ${c.kind}${c.plan ? "/" + c.plan : ""}${c.deviceId ? " " + c.deviceId : ""}`);
}
const r = buildReply("license", { deviceId: "CM-7K2P-9QXR-4M8T" });
if (!r.text.includes("CM-7K2P-9QXR-4M8T")) { fails++; console.log("✗ license reply includes the ID"); }
console.log(fails ? `${fails} FALLOS` : "TODO OK");
process.exit(fails ? 1 : 0);
