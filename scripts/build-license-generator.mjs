#!/usr/bin/env node
/**
 * Builds Generador_CajaMaster_POS.html: a single, offline HTML file for the app OWNER
 * to issue licenses. It embeds the app's PUBLIC key (to warn if the private key
 * does not match) but never contains the private key: that is loaded at use time.
 *
 *   npm run license:generator
 *
 * The output stays in the project root (NOT in public/), so it is never shipped
 * inside the APK or the OTA bundles.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pubTs = fs.readFileSync(path.join(root, "src/utils/licensePublicKey.ts"), "utf-8");
const publicKey = (pubTs.match(/LICENSE_PUBLIC_KEY_HEX = "([0-9a-fA-F]*)"/) || [])[1] || "";

const result = await build({
  entryPoints: [path.join(root, "scripts/license-generator/generator.ts")],
  bundle: true,
  format: "iife",
  minify: true,
  write: false,
  target: "es2019",
  define: { __APP_PUBLIC_KEY__: JSON.stringify(publicKey) },
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

const html = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<meta name="referrer" content="no-referrer" />
<!-- The page never talks to any server: the private key cannot be sent anywhere -->
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; manifest-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'" />
<meta name="theme-color" content="#0b1a16" />
<link rel="manifest" href="manifest.webmanifest" />
<link rel="icon" href="icon-192.png" />
<link rel="apple-touch-icon" href="icon-192.png" />
<title>Generador CajaMaster</title>
<style>
  :root { --bg:#0b1a16; --card:#12271f; --ink:#e8f3ee; --muted:#8fb3a5; --accent:#fbbf24; --ok:#34d399; --bad:#fb7185; --line:#24463a; }
  * { box-sizing: border-box; } [hidden] { display:none !important; }
  body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif; }
  main { max-width:720px; margin:0 auto; padding:20px 16px 48px; }
  h1 { font-size:20px; margin:0 0 4px; } h2 { font-size:15px; margin:0 0 10px; color:var(--accent); }
  p.sub { margin:0 0 18px; color:var(--muted); font-size:13px; }
  .card { background:var(--card); border:1px solid var(--line); border-radius:14px; padding:16px; margin-bottom:14px; }
  label { display:block; font-size:12px; font-weight:700; color:var(--muted); margin:10px 0 4px; text-transform:uppercase; letter-spacing:.04em; }
  input, select, textarea { width:100%; padding:10px 12px; border-radius:10px; border:1px solid var(--line); background:#0a1813; color:var(--ink); font:inherit; }
  textarea { min-height:80px; font-family:ui-monospace,Menlo,monospace; font-size:12px; }
  button, a.btn { display:inline-block; padding:10px 14px; border-radius:10px; border:0; font-weight:800; cursor:pointer; text-decoration:none; font-size:14px; }
  .primary { background:var(--accent); color:#111; } .ghost { background:#1d3a30; color:var(--ink); }
  .row { display:flex; gap:8px; flex-wrap:wrap; margin-top:12px; }
  .mono { font-family:ui-monospace,Menlo,monospace; word-break:break-all; }
  #license { font-size:13px; background:#07120e; border:1px dashed var(--accent); padding:12px; border-radius:10px; color:var(--accent); }
  .warn { color:var(--bad); font-size:13px; font-weight:700; } .muted { color:var(--muted); font-size:12px; }
  table { width:100%; border-collapse:collapse; font-size:12px; } td { padding:6px 4px; border-top:1px solid var(--line); vertical-align:top; }
  .plans { display:grid; grid-template-columns:repeat(3,1fr); gap:8px; margin-top:4px; } @media (max-width:520px){ .plans{ grid-template-columns:repeat(2,1fr); } }
  .plan { text-align:left; background:#0a1813; color:var(--ink); border:2px solid var(--line); border-left:6px solid var(--c); padding:10px 12px; border-radius:12px; font-weight:700; }
  .plan b { display:block; font-size:16px; } .plan small { color:var(--muted); font-weight:600; }
  .plan.on { border-color:var(--c); background:color-mix(in srgb, var(--c) 18%, #0a1813); box-shadow:0 0 0 2px var(--c) inset; }
  .tag { display:inline-block; padding:2px 8px; border-radius:999px; font-size:11px; font-weight:800; white-space:nowrap; color:#0b1a16; background:var(--c); }
  .big-tag { display:inline-block; padding:8px 14px; border-radius:12px; font-size:18px; font-weight:900; letter-spacing:.02em; color:#0b1a16; background:var(--c); }
  .big-sub { margin:8px 0 10px; font-size:14px; }
  #plan-chosen { margin-top:8px; font-size:13px; }
  .batch-item { margin-top:10px; } .batch-item .lic { font-size:12px; background:#07120e; border:1px dashed var(--line); padding:8px; border-radius:8px; }
  .grid { display:grid; grid-template-columns:1fr 1fr; gap:0 10px; } @media (max-width:520px){ .grid{ grid-template-columns:1fr; } }
</style>
</head>
<body>
<main>
  <h1>🔑 CajaMaster POS · Generador de Licencias</h1>
  <p class="sub">Solo para el propietario. Funciona sin internet. Cada licencia queda firmada para un único dispositivo.</p>

  <section class="card" id="lock-card" hidden>
    <h2>🔒 Generador bloqueado</h2>
    <p class="muted">Escribe tu contraseña para usar tu clave. Se vuelve a bloquear sola a los 5 minutos sin usarlo.</p>
    <label for="unlock-pass">Contraseña</label>
    <input type="password" id="unlock-pass" autocomplete="current-password" />
    <div class="row"><button class="primary" id="unlock-btn">Desbloquear</button></div>
    <p class="warn" id="unlock-msg"></p>
  </section>

  <section class="card" id="pass-setup" hidden>
    <h2>🔐 Protege tu clave con una contraseña</h2>
    <p class="muted" id="pass-why"></p>
    <p class="muted">Usa una contraseña <b>distinta</b> de la del teléfono o del ordenador, de al menos 8 caracteres. Si la olvidas, solo tienes que volver a cargar tu archivo <span class="mono">private-key.json</span>.</p>
    <label for="pass1">Nueva contraseña</label><input type="password" id="pass1" autocomplete="new-password" />
    <label for="pass2">Repite la contraseña</label><input type="password" id="pass2" autocomplete="new-password" />
    <div class="row"><button class="primary" id="pass-save">Guardar protegida</button><button class="ghost" id="pass-cancel">Cancelar</button></div>
  </section>

  <section class="card" id="key-setup" hidden>
    <h2>¿Primera vez? Crea tus claves</h2>
    <p class="muted">Solo una vez. Se crea tu clave privada (se descarga como <span class="mono">private-key.json</span>) y tu clave pública, que deberás enviar para incluirla en la app.</p>
    <div class="row"><button class="primary" id="key-create">Crear mis claves</button></div>
    <hr style="border:0;border-top:1px solid var(--line);margin:18px 0" />
    <h2>¿Ya tienes tus claves? Cárgalas</h2>
    <p class="muted">Abre el archivo <span class="mono">.license/private-key.json</span> (creado con <span class="mono">npm run license:keygen</span>) o pega su contenido. Se guarda solo en este navegador.</p>
    <label for="key-file">Archivo</label><input type="file" id="key-file" accept=".json,.txt" />
    <label for="key-input">o pega el contenido</label><textarea id="key-input" placeholder='{"privateKeyHex": "..."}'></textarea>
    <div class="row"><button class="primary" id="key-save">Continuar</button></div>
  </section>

  <section class="card" id="key-ok" hidden>
    <h2>Clave cargada ✅</h2>
    <div class="muted">Tu clave pública (se puede compartir sin peligro):</div><div class="mono" id="key-pub"></div>
    <div class="row"><button class="primary" id="pub-copy">Copiar clave pública</button><button class="ghost" id="key-download">Volver a descargar private-key.json</button></div>
    <div class="muted" style="margin-top:6px">Clave pública de la app:</div><div class="mono muted" id="app-pub"></div>
    <p class="warn" id="key-warn"></p>
    <div class="row"><button class="primary" id="lock-btn">🔒 Bloquear ahora</button><button class="ghost" id="key-forget">Olvidar clave en este dispositivo</button></div>
  </section>

  <section class="card" id="gen-card" hidden>
    <h2>2. Generar licencia</h2>
    <label for="kind">¿Qué quieres generar?</label>
    <select id="kind">
      <option value="lic">Licencia de la app</option>
      <option value="ia">Suscripción «CajaMaster IA» (extra de inteligencia artificial)</option>
    </select>
    <label for="device">ID del dispositivo del cliente <small style="font-weight:400;opacity:.75">(puedes pegar el mensaje entero del cliente: se toma solo el ID)</small></label>
    <textarea id="device" rows="2" style="min-height:44px" placeholder="CM-AB12-CD34-EF56" autocapitalize="characters" autocomplete="off" spellcheck="false"></textarea>
    <div class="muted" id="device-hint">¿Plan Negocio (varios equipos)? Pega varios ID, uno por línea: se crean todas las licencias con la misma fecha de caducidad.</div>
    <label>Plan</label>
    <div class="plans">
      <button type="button" class="plan" data-plan="trial" style="--c:#38bdf8">🎁 <b>Prueba gratis</b><small>15 días</small></button>
      <button type="button" class="plan" data-plan="mensual" style="--c:#60a5fa">📅 <b>Mensual</b><small>30 días</small></button>
      <button type="button" class="plan" data-plan="semestral" style="--c:#a78bfa">🗓️ <b>6 meses</b><small>180 días</small></button>
      <button type="button" class="plan" data-plan="anual" style="--c:#fbbf24">⭐ <b>Anual</b><small>365 días</small></button>
      <button type="button" class="plan" data-plan="siempre" style="--c:#34d399">♾️ <b>Para siempre</b><small>Sin caducidad</small></button>
      <button type="button" class="plan" data-plan="fecha" style="--c:#94a3b8">✏️ <b>Otra fecha</b><small>Tú eliges el día</small></button>
    </div>
    <div id="plan-chosen" class="muted">Elige un plan.</div>
    <div class="grid">
      <div id="until-wrap" hidden><label for="until">Fecha de caducidad</label><input type="date" id="until" /></div>
      <div id="quota-wrap" hidden><label for="quota">Consultas de IA al mes (0 = sin límite)</label><input type="number" id="quota" min="0" max="65535" value="300" autocomplete="off" /></div>
    </div>
    <label for="client">Cliente (opcional, solo para tu registro)</label><input id="client" name="cm-registro-nota" placeholder="Nombre del negocio" autocomplete="off" autocorrect="off" spellcheck="false" data-lpignore="true" data-1p-ignore />
    <div class="row"><button class="primary" id="gen">Generar licencia</button></div>
    <div id="result" hidden style="margin-top:14px">
      <div id="lic-plan"></div>
      <div class="muted" id="lic-info" style="margin-bottom:6px"></div>
      <div id="license" class="mono"></div>
      <div id="batch-list" hidden></div>
      <div class="row">
        <button class="primary" id="copy">Copiar licencia</button>
        <a class="btn ghost" id="wa" target="_blank" rel="noopener">Enviar por WhatsApp</a>
        <a class="btn ghost" id="tg" target="_blank" rel="noopener">Enviar por Telegram</a>
      </div>
    </div>
  </section>

  <section class="card" id="reg-card" hidden>
    <h2>Licencias emitidas en este dispositivo (<span id="reg-count">0</span>)</h2>
    <table><tbody id="reg-body"></tbody></table>
    <div class="row">
      <button class="ghost" id="csv">Exportar a Excel (CSV)</button>
      <button class="ghost" id="reg-export">Exportar historial</button>
      <label class="btn ghost" style="margin:0;text-transform:none;letter-spacing:0;font-size:14px;color:var(--ink)">Importar historial<input type="file" id="reg-import" accept=".json" hidden /></label>
    </div>
    <p class="muted">Para juntar lo creado en el móvil y en el ordenador: «Exportar historial» en uno e «Importar historial» en el otro.</p>
  </section>
</main>
<script>${js}</script>
</body>
</html>
`;

const out = path.join(root, "Generador_CajaMaster_POS.html");
fs.writeFileSync(out, html);
console.log(`✅ Generador creado: Generador_CajaMaster_POS.html (${Math.round(html.length / 1024)} KB)`);

// Installable copy on the website: https://cajamasterpos.com/generador/ (no private key in it; noindex)
const webDir = path.join(root, "web", "generador");
fs.mkdirSync(webDir, { recursive: true });
fs.writeFileSync(path.join(webDir, "index.html"), html);
fs.copyFileSync(path.join(root, "public", "android-chrome-192x192.png"), path.join(webDir, "icon-192.png"));
fs.copyFileSync(path.join(root, "public", "android-chrome-512x512.png"), path.join(webDir, "icon-512.png"));
fs.writeFileSync(
  path.join(webDir, "manifest.webmanifest"),
  JSON.stringify(
    {
      name: "Generador CajaMaster",
      short_name: "Generador",
      description: "Generador de licencias de CajaMaster POS (solo para el propietario)",
      start_url: "./",
      scope: "./",
      display: "standalone",
      background_color: "#0b1a16",
      theme_color: "#0b1a16",
      icons: [
        { src: "icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      ],
    },
    null,
    2
  ) + "\n"
);
console.log("✅ Copia instalable en web/generador/ (https://cajamasterpos.com/generador/)");
console.log(publicKey ? `   Clave pública de la app: ${publicKey}` : "   ⚠️ La app aún no tiene clave pública: ejecuta antes npm run license:keygen");
