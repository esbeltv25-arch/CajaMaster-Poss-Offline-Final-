// Browser entry of Generador_CajaMaster_POS.html (bundled by scripts/build-license-generator.mjs).
import {
  generateKeyPair,
  createLicense,
  verifyLicenseWithKey,
  publicKeyFromPrivate,
  normalizeDeviceId,
  formatLicenseExpiry,
  createAiCode,
  verifyAiCodeWithKey,
} from "../../src/utils/licenseFormat";

declare const __APP_PUBLIC_KEY__: string;

const PK_STORAGE = "cm_vendor_private_key";
const REG_STORAGE = "cm_vendor_registry";
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

type PlanId = "trial" | "mensual" | "semestral" | "anual" | "siempre" | "fecha";
type Entry = { date: string; deviceId: string; expires: string; client: string; license: string; plan?: PlanId; kind?: "lic" | "ia" };

/** Plans shown as big coloured cards (same names as on the website). */
const PLANS: Record<PlanId, { icon: string; name: string; days: number | null; color: string; note: string }> = {
  trial: { icon: "🎁", name: "Prueba gratis", days: 15, color: "#38bdf8", note: "15 días" },
  mensual: { icon: "📅", name: "Mensual", days: 30, color: "#60a5fa", note: "30 días" },
  semestral: { icon: "🗓️", name: "6 meses", days: 180, color: "#a78bfa", note: "180 días" },
  anual: { icon: "⭐", name: "Anual", days: 365, color: "#fbbf24", note: "365 días" },
  siempre: { icon: "♾️", name: "Para siempre", days: null, color: "#34d399", note: "Sin caducidad" },
  fecha: { icon: "✏️", name: "Otra fecha", days: null, color: "#94a3b8", note: "Tú eliges el día" },
};
let selectedPlan: PlanId | "" = "";

function planTag(plan: PlanId | undefined, kind?: string): string {
  if (!plan || !PLANS[plan]) return kind === "ia" ? '<span class="tag" style="--c:#f472b6">✨ IA</span>' : "";
  const p = PLANS[plan];
  return `<span class="tag" style="--c:${p.color}">${p.icon} ${p.name}</span>${kind === "ia" ? ' <span class="tag" style="--c:#f472b6">✨ IA</span>' : ""}`;
}

function selectPlan(plan: PlanId) {
  selectedPlan = plan;
  document.querySelectorAll<HTMLButtonElement>(".plan").forEach((b) => b.classList.toggle("on", b.dataset.plan === plan));
  $("until-wrap").hidden = plan !== "fecha";
  const p = PLANS[plan];
  $("plan-chosen").innerHTML = `Has elegido: ${planTag(plan)} <span class="muted">${p.days ? `caduca el ${new Date(Date.now() + p.days * 86400000).toLocaleDateString("es-ES")}` : plan === "siempre" ? "no caduca nunca" : "elige la fecha abajo"}</span>`;
}

/*
 * The private key is kept ENCRYPTED in this browser (AES-256-GCM, key derived from the owner's
 * password with PBKDF2-SHA256). It is only decrypted in memory after typing the password, and the
 * generator locks itself after a few minutes without use.
 */
const VAULT_STORAGE = "cm_vendor_vault_v1";
const LOCK_AFTER_MS = 5 * 60 * 1000;
const PBKDF2_ITERATIONS = 310_000;
let unlockedKey = ""; // decrypted private key, in memory only
let lockTimer: number | undefined;

type Vault = { v: 1; salt: string; iv: string; ct: string };

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function sealKey(privateKeyHex: string, password: string): Promise<Vault> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const k = await deriveKey(password, salt);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(privateKeyHex)));
  return { v: 1, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
}

async function openVault(v: Vault, password: string): Promise<string | null> {
  try {
    const k = await deriveKey(password, unb64(v.salt));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(v.iv) }, k, unb64(v.ct));
    const hex = new TextDecoder().decode(pt);
    return /^[0-9a-f]{64}$/i.test(hex) ? hex : null;
  } catch {
    return null; // wrong password
  }
}

function getVault(): Vault | null {
  try {
    const v = JSON.parse(localStorage.getItem(VAULT_STORAGE) || "null");
    return v && v.v === 1 && v.ct ? v : null;
  } catch {
    return null;
  }
}

/** Key saved WITHOUT encryption by older versions of this generator (migrated to the vault). */
function getLegacyKey(): string {
  try {
    return localStorage.getItem(PK_STORAGE) || "";
  } catch {
    return "";
  }
}

function getKey(): string {
  return unlockedKey;
}

function lockNow() {
  unlockedKey = "";
  window.clearTimeout(lockTimer);
  $("license").textContent = "";
  $("result").hidden = true;
  render();
}

function touch() {
  if (!unlockedKey) return;
  window.clearTimeout(lockTimer);
  lockTimer = window.setTimeout(lockNow, LOCK_AFTER_MS);
}

function parsePrivateKey(text: string): string | null {
  const t = text.trim();
  try {
    const j = JSON.parse(t);
    if (j && /^[0-9a-f]{64}$/i.test(j.privateKeyHex)) return j.privateKeyHex;
  } catch {}
  return /^[0-9a-f]{64}$/i.test(t) ? t : null;
}

function registry(): Entry[] {
  try {
    return JSON.parse(localStorage.getItem(REG_STORAGE) || "[]");
  } catch {
    return [];
  }
}

let pendingKey = ""; // key just created/loaded, waiting for a password

function show(id: string, on: boolean) {
  $(id).hidden = !on;
}

/** Shows the right screen: set password, unlock, load/create key, or the generator. */
function render() {
  const vault = getVault();
  const needsPassword = !!pendingKey || (!vault && !!getLegacyKey());
  const locked = !!vault && !unlockedKey && !needsPassword;
  const empty = !vault && !getLegacyKey() && !pendingKey;
  show("pass-setup", needsPassword);
  $("pass-why").textContent = pendingKey
    ? "Elige una contraseña para proteger tu clave en este dispositivo."
    : "Tu clave estaba guardada sin protección en este navegador. Ponle una contraseña: se guardará cifrada y se borrará la copia sin cifrar.";
  show("lock-card", locked);
  show("key-setup", empty);
  const open = !!unlockedKey;
  show("key-ok", open);
  show("gen-card", open);
  show("reg-card", open);
  if (!open) return;
  const pub = publicKeyFromPrivate(unlockedKey);
  const match = !__APP_PUBLIC_KEY__ || __APP_PUBLIC_KEY__.toLowerCase() === pub.toLowerCase();
  $("key-pub").textContent = pub;
  $("key-warn").textContent = !__APP_PUBLIC_KEY__
    ? "👉 Paso siguiente: copia tu CLAVE PÚBLICA (botón de abajo) y envíasela a quien compila la app para que la incluya. Hasta entonces la app no acepta licencias."
    : match
      ? ""
      : "❌ Esta clave privada NO corresponde a la clave pública de la app: las licencias no funcionarán.";
  renderRegistry();
}

const renderKeyState = render;

async function savePassword() {
  const p1 = ($("pass1") as HTMLInputElement).value;
  const p2 = ($("pass2") as HTMLInputElement).value;
  if (p1.length < 8) return alert("La contraseña debe tener al menos 8 caracteres.");
  if (p1 !== p2) return alert("Las dos contraseñas no coinciden.");
  const key = pendingKey || getLegacyKey();
  if (!/^[0-9a-f]{64}$/i.test(key)) return alert("No hay ninguna clave para proteger.");
  ($("pass-save") as HTMLButtonElement).disabled = true;
  try {
    localStorage.setItem(VAULT_STORAGE, JSON.stringify(await sealKey(key, p1)));
    localStorage.removeItem(PK_STORAGE); // never keep an unencrypted copy
    unlockedKey = key;
    pendingKey = "";
    ($("pass1") as HTMLInputElement).value = "";
    ($("pass2") as HTMLInputElement).value = "";
    touch();
    render();
  } finally {
    ($("pass-save") as HTMLButtonElement).disabled = false;
  }
}

async function unlock() {
  const vault = getVault();
  const input = $("unlock-pass") as HTMLInputElement;
  if (!vault) return render();
  ($("unlock-btn") as HTMLButtonElement).disabled = true;
  $("unlock-msg").textContent = "Comprobando…";
  const key = await openVault(vault, input.value);
  ($("unlock-btn") as HTMLButtonElement).disabled = false;
  if (!key) {
    $("unlock-msg").textContent = "❌ Contraseña incorrecta.";
    input.select();
    return;
  }
  input.value = "";
  $("unlock-msg").textContent = "";
  unlockedKey = key;
  touch();
  render();
}

function renderRegistry() {
  const rows = registry();
  $("reg-count").textContent = String(rows.length);
  $("reg-body").innerHTML = rows
    .slice(0, 50)
    .map(
      (r) =>
        `<tr><td>${r.date.slice(0, 10)}</td><td>${planTag(r.plan, r.kind)}</td><td class="mono">${r.deviceId}</td><td>${r.expires}</td><td>${r.client.replace(/</g, "&lt;")}</td></tr>`
    )
    .join("");
}

function expiryFromForm(): Date | null {
  if (!selectedPlan || selectedPlan === "siempre") return null;
  if (selectedPlan === "fecha") {
    const d = ($("until") as HTMLInputElement).value;
    return d ? new Date(d + "T12:00:00Z") : null;
  }
  return new Date(Date.now() + (PLANS[selectedPlan].days as number) * 86400000);
}

function generate() {
  const deviceId = normalizeDeviceId(($("device") as HTMLInputElement).value);
  const out = $("result");
  if (!/^[A-Z0-9][A-Z0-9-]{5,}$/.test(deviceId)) {
    out.hidden = false;
    $("license").textContent = "Escribe el ID del dispositivo que te envió el cliente (ej. CM-AB12-CD34-EF56).";
    return;
  }
  const key = getKey();
  if (!selectedPlan) {
    alert("Elige primero el plan (Prueba gratis, Mensual, 6 meses, Anual o Para siempre).");
    return;
  }
  const expires = expiryFromForm();
  if (selectedPlan === "fecha" && !expires) {
    alert("Elige la fecha de caducidad.");
    return;
  }
  const plan = PLANS[selectedPlan];
  const isAi = ($("kind") as HTMLSelectElement).value === "ia";
  const quota = Math.max(0, Math.min(65535, Math.round(Number(($("quota") as HTMLInputElement).value) || 0)));
  const pub = __APP_PUBLIC_KEY__ || publicKeyFromPrivate(key);
  const license = isAi ? createAiCode(key, deviceId, expires, quota) : createLicense(key, deviceId, expires);
  const check = isAi ? verifyAiCodeWithKey(pub, deviceId, license) : verifyLicenseWithKey(pub, deviceId, license);
  if (!check.valid) {
    alert("La licencia generada no verifica (" + check.reason + ").");
    return;
  }
  const client = ($("client") as HTMLInputElement).value.trim();
  const entry: Entry = {
    date: new Date().toISOString(),
    deviceId,
    expires: formatLicenseExpiry(check.expiresAt),
    client: isAi ? `IA ${quota ? quota + "/mes" : "sin límite"} ${client}`.trim() : client,
    license,
    plan: selectedPlan,
    kind: isAi ? "ia" : "lic",
  };
  try {
    localStorage.setItem(REG_STORAGE, JSON.stringify([entry, ...registry()]));
  } catch {}
  out.hidden = false;
  $("license").textContent = license;
  ($("license") as HTMLElement).style.borderColor = plan.color;
  ($("license") as HTMLElement).style.color = plan.color;
  $("lic-plan").innerHTML =
    `<div class="big-tag" style="--c:${plan.color}">${plan.icon} ${isAi ? "CajaMaster IA · " : "Licencia "}${plan.name.toUpperCase()}</div>` +
    `<div class="big-sub">${check.expiresAt ? "Válida hasta el <b>" + formatLicenseExpiry(check.expiresAt) + "</b> (inclusive)" : "<b>Permanente</b>: no caduca nunca"}</div>`;
  $("lic-info").textContent =
    (isAi ? `${quota ? quota + " consultas al mes" : "Consultas sin límite"} · ` : "") + `Dispositivo ${deviceId}${client ? " · " + client : ""}`;
  const msg = isAi
    ? `Código de «CajaMaster IA» (${plan.name}) para el dispositivo ${deviceId}` +
      (check.expiresAt ? ` (válido hasta el ${formatLicenseExpiry(check.expiresAt)} inclusive)` : "") +
      `:\n\n${license}\n\nEn la app: Ajustes → Inteligencia Artificial → «CajaMaster IA» → pega el código y pulsa «Probar Conexión».`
    : `Licencia de CajaMaster POS · ${plan.name} · para el dispositivo ${deviceId}` +
      (check.expiresAt ? ` (válida hasta el ${formatLicenseExpiry(check.expiresAt)} inclusive)` : "") +
      `:\n\n${license}\n\nCópiala completa y pégala en la app con el botón «Pegar clave».`;
  ($("wa") as HTMLAnchorElement).href = "https://wa.me/?text=" + encodeURIComponent(msg);
  ($("tg") as HTMLAnchorElement).href = "https://t.me/share/url?url=%20&text=" + encodeURIComponent(msg);
  renderRegistry();
}

function exportCsv() {
  const rows = registry();
  const csv =
    "fecha,plan,tipo,dispositivo,caduca,cliente,licencia\n" +
    rows
      .map((r) => `${r.date},${r.plan ? PLANS[r.plan]?.name || r.plan : ""},${r.kind === "ia" ? "IA" : "Licencia"},${r.deviceId},${r.expires},"${r.client.replace(/"/g, "'")}",${r.license}`)
      .join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = "licencias-emitidas.csv";
  a.click();
}

function exportRegistry() {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: "CajaMaster POS", kind: "license-registry", entries: registry() }, null, 1)], { type: "application/json" }));
  a.download = `historial-licencias-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
}

async function importRegistry(file: File) {
  let data: any;
  try {
    data = JSON.parse(await file.text());
  } catch {
    return alert("El archivo no es un historial válido.");
  }
  const incoming: Entry[] = Array.isArray(data?.entries) ? data.entries : Array.isArray(data) ? data : [];
  const ok = incoming.filter((e) => e && typeof e.license === "string" && typeof e.deviceId === "string" && typeof e.date === "string");
  const byLicense = new Map(registry().map((e) => [e.license, e]));
  let added = 0;
  for (const e of ok) {
    if (!byLicense.has(e.license)) {
      byLicense.set(e.license, { date: e.date, deviceId: e.deviceId, expires: String(e.expires || ""), client: String(e.client || ""), license: e.license, plan: e.plan, kind: e.kind });
      added++;
    }
  }
  const merged = [...byLicense.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  localStorage.setItem(REG_STORAGE, JSON.stringify(merged));
  renderRegistry();
  alert(`✅ Historial importado: ${added} licencias nuevas (${ok.length - added} ya estaban).`);
}

function downloadPrivateKey(privateKeyHex: string, publicKeyHex: string) {
  const json = JSON.stringify(
    { app: "CajaMaster POS", privateKeyHex, publicKeyHex, createdAt: new Date().toISOString() },
    null,
    2
  );
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
  a.download = "private-key.json";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function init() {
  $("kind").addEventListener("change", () => {
    const ia = ($("kind") as HTMLSelectElement).value === "ia";
    $("quota-wrap").hidden = !ia;
    ($("gen") as HTMLButtonElement).textContent = ia ? "Generar código de IA" : "Generar licencia";
    document.querySelector<HTMLButtonElement>('.plan[data-plan="trial"]')!.hidden = ia;
    if (ia && (selectedPlan === "siempre" || selectedPlan === "trial")) selectPlan("mensual");
  });
  $("key-create").addEventListener("click", () => {
    if (
      !confirm(
        "Vas a crear tus claves de licencias.\n\n" +
          "Hazlo UNA SOLA VEZ: si más adelante creas otras, las licencias ya vendidas dejarán de servir.\n\n¿Continuar?"
      )
    )
      return;
    const { privateKeyHex, publicKeyHex } = generateKeyPair();
    pendingKey = privateKeyHex;
    downloadPrivateKey(privateKeyHex, publicKeyHex);
    alert(
      "✅ Claves creadas.\n\n" +
        "Se ha descargado el archivo «private-key.json»: es tu CLAVE PRIVADA. Guárdalo en un lugar seguro " +
        "(por ejemplo un USB) y no se lo envíes a nadie.\n\n" +
        "Ahora elige una contraseña para protegerla en este dispositivo, y después copia tu CLAVE PÚBLICA."
    );
    renderKeyState();
  });
  $("key-download").addEventListener("click", () => {
    const k = getKey();
    if (k) downloadPrivateKey(k, publicKeyFromPrivate(k));
  });
  $("pub-copy").addEventListener("click", () => {
    navigator.clipboard.writeText($("key-pub").textContent || "");
    $("pub-copy").textContent = "¡Copiada!";
    setTimeout(() => ($("pub-copy").textContent = "Copiar clave pública"), 1500);
  });
  $("key-save").addEventListener("click", () => {
    const k = parsePrivateKey(($("key-input") as HTMLTextAreaElement).value);
    if (k && __APP_PUBLIC_KEY__ && k.toLowerCase() === __APP_PUBLIC_KEY__.toLowerCase()) {
      alert(
        "⚠️ Has pegado la clave PÚBLICA de la app (empieza por " + __APP_PUBLIC_KEY__.slice(0, 8) + ").\n\n" +
          "Pega la clave PRIVADA: el OTRO texto largo de tu archivo (el de «privateKeyHex»), el que NO empieza por " + __APP_PUBLIC_KEY__.slice(0, 8) + "."
      );
      return;
    }
    if (k && __APP_PUBLIC_KEY__ && publicKeyFromPrivate(k).toLowerCase() !== __APP_PUBLIC_KEY__.toLowerCase()) {
      if (
        !confirm(
          "⚠️ Esta clave privada NO corresponde a la app (su clave pública empezaría por " + publicKeyFromPrivate(k).slice(0, 8) +
            ", y la de la app empieza por " + __APP_PUBLIC_KEY__.slice(0, 8) + ").\n\nLas licencias que generes con ella NO funcionarán. ¿Seguro que es la clave correcta?\n\nPulsa «Cancelar» para pegar otra."
        )
      )
        return;
    }
    if (!k) {
      alert("No es una clave privada válida. Pega el contenido completo de .license/private-key.json");
      return;
    }
    pendingKey = k;
    ($("key-input") as HTMLTextAreaElement).value = "";
    ($("key-file") as HTMLInputElement).value = "";
    renderKeyState();
  });
  $("key-file").addEventListener("change", async (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) ($("key-input") as HTMLTextAreaElement).value = await f.text();
  });
  $("key-forget").addEventListener("click", () => {
    if (confirm("¿Borrar la clave privada de ESTE dispositivo? (tu archivo private-key.json no se toca)")) {
      localStorage.removeItem(PK_STORAGE);
      localStorage.removeItem(VAULT_STORAGE);
      unlockedKey = "";
      renderKeyState();
    }
  });
  document.querySelectorAll<HTMLButtonElement>(".plan").forEach((b) => b.addEventListener("click", () => selectPlan(b.dataset.plan as PlanId)));
  $("until").addEventListener("change", () => selectedPlan === "fecha" && selectPlan("fecha"));
  $("gen").addEventListener("click", generate);
  $("copy").addEventListener("click", () => {
    navigator.clipboard.writeText($("license").textContent || "");
    $("copy").textContent = "¡Copiada!";
    setTimeout(() => ($("copy").textContent = "Copiar licencia"), 1500);
  });
  $("csv").addEventListener("click", exportCsv);
  $("reg-export").addEventListener("click", exportRegistry);
  $("reg-import").addEventListener("change", (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) void importRegistry(f);
    (e.target as HTMLInputElement).value = "";
  });
  $("pass-save").addEventListener("click", () => void savePassword());
  $("pass-cancel").addEventListener("click", () => {
    pendingKey = "";
    render();
  });
  $("unlock-btn").addEventListener("click", () => void unlock());
  $("unlock-pass").addEventListener("keydown", (e) => (e as KeyboardEvent).key === "Enter" && void unlock());
  $("lock-btn").addEventListener("click", lockNow);
  for (const ev of ["click", "keydown", "touchstart"]) document.addEventListener(ev, touch, { passive: true });
  $("app-pub").textContent = __APP_PUBLIC_KEY__ || "(sin configurar)";
  renderKeyState();
  renderRegistry();
}

init();
