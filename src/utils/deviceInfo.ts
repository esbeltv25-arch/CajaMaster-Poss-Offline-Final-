/**
 * «Información del equipo» (Ajustes): a summary of the phone and of the app, to send to support
 * when something works on one phone and not on another. It never includes business data
 * (sales, customers, amounts): only counts and technical details.
 *
 * Everything is read without extra native plugins: the WebView user agent gives the model,
 * the Android version and the WebView version.
 */
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { getRunningVersion } from "../services/otaUpdateService";
import { getStorageBackend, storageUsage, readStorageLog, listAsideCopies } from "../services/stateStorage";
import { httpGet, ELTOQUE_API_URL, CAJAMASTER_API_ELTOQUE } from "../services/eltoqueRates";

const CAJAMASTER_API_HEALTH = CAJAMASTER_API_ELTOQUE.replace(/\/eltoque$/, "/health");
import { getLicenseStatus, formatLicenseExpiry } from "./licenseSecurity";

export type DeviceInfoRow = { label: string; value: string; warn?: string };
export type DeviceInfoSection = { title: string; rows: DeviceInfoRow[] };

/** WebView versions older than this tend to draw the app badly or slowly. */
export const MIN_GOOD_WEBVIEW = 100;

/** Native parts of the installer (APK) and what each one is for. OTA updates cannot add them. */
export const NATIVE_FEATURES: Array<{ plugin: string; label: string }> = [
  { plugin: "TextToSpeech", label: "lectura en voz alta" },
  { plugin: "BluetoothLe", label: "impresora Bluetooth" },
  { plugin: "Camera", label: "cámara" },
  { plugin: "Filesystem", label: "guardar archivos" },
  { plugin: "Share", label: "compartir" },
  { plugin: "App", label: "datos del instalador" },
];

export function missingNativeFeatures(isAvailable: (p: string) => boolean = (p) => Capacitor.isPluginAvailable(p)): string[] {
  return NATIVE_FEATURES.filter((f) => !isAvailable(f.plugin)).map((f) => f.label);
}

export function parseUserAgent(ua: string) {
  const android = /Android\s+([\d.]+)/i.exec(ua)?.[1] || "";
  // "Android 14; SM-S928B Build/UP1A..." → "SM-S928B"
  let model = /Android\s+[\d.]+;\s*(?:[a-z]{2}[-_][a-z]{2};\s*)?([^;)]+?)(?:\s+Build\/[^;)]*)?[;)]/i.exec(ua)?.[1]?.trim() || "";
  if (model === "K" || /^wv$/i.test(model)) model = ""; // reduced user agent: no model
  const chrome = /(?:Chrome|CriOS)\/([\d.]+)/.exec(ua)?.[1] || "";
  const isWebView = /;\s*wv\)/.test(ua) || /Version\/[\d.]+\s+Chrome\//.test(ua);
  return { android, model, chrome, chromeMajor: parseInt(chrome, 10) || 0, isWebView };
}

function kb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** Size of the app's saved data (localStorage stores text as UTF-16: 2 bytes per character). */
export function savedDataBytes(): { total: number; state: number } {
  let total = 0;
  let state = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) || "";
      const size = (k.length + (localStorage.getItem(k) || "").length) * 2;
      total += size;
      if (k === "cajamaster_state_v3") state = size;
    }
  } catch {
    /* ignore */
  }
  return { total, state };
}

/** Can the app write to the Documents folder? (closing backups, PDF and Excel go there) */
async function canWriteDocuments(): Promise<boolean | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const path = `CajaMaster/.cajamaster-prueba-${Date.now()}.txt`;
  try {
    await Filesystem.writeFile({ path, data: "ok", directory: Directory.Documents, recursive: true, encoding: Encoding.UTF8 });
    await Filesystem.deleteFile({ path, directory: Directory.Documents }).catch(() => {});
    return true;
  } catch {
    return false;
  }
}

/** Does elTOQUE answer from this phone? Any HTTP answer (even «no key») means it is reachable. */
async function canReachElToque(native: boolean): Promise<boolean | null> {
  if (!native) return null; // browsers cannot call it (CORS) whatever the network
  try {
    await httpGet(ELTOQUE_API_URL, { Accept: "application/json" }, 8000);
    return true;
  } catch {
    return false;
  }
}

async function canReachCajaMaster(): Promise<boolean> {
  try {
    const r = await httpGet(CAJAMASTER_API_HEALTH, { Accept: "application/json" }, 8000);
    return r.status === 200;
  } catch {
    return false;
  }
}

export async function collectDeviceInfo(state: {
  products?: Array<{ image?: string }>;
  sales?: unknown[];
  closings?: unknown[];
}): Promise<DeviceInfoSection[]> {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  const p = parseUserAgent(ua);
  const native = Capacitor.isNativePlatform();

  let apk = "";
  if (native) {
    try {
      const info = await App.getInfo();
      apk = `${info.version} (${info.build})`;
    } catch {
      /* ignore */
    }
  }
  const running = await getRunningVersion().catch(() => null);
  const missing = native ? missingNativeFeatures() : [];
  const lic = getLicenseStatus();
  const docs = await canWriteDocuments();
  const [eltoqueOk, serverOk] = await Promise.all([canReachElToque(native), canReachCajaMaster()]);
  const saved = savedDataBytes();
  const backend = getStorageBackend();
  const startLog = readStorageLog();
  const asideCopies = await listAsideCopies().catch(() => []);
  const usage = await storageUsage();
  // Size of the business data itself (photos included); the browser's own figure is not reliable
  let dataBytes = 0;
  try {
    dataBytes = JSON.stringify(state).length;
  } catch {
    /* ignore */
  }
  const products = state.products || [];
  const withPhoto = products.filter((x) => typeof x.image === "string" && x.image.startsWith("data:")).length;
  const photoBytes = products.reduce((a, x) => a + (typeof x.image === "string" && x.image.startsWith("data:") ? x.image.length * 2 : 0), 0);
  const mem = (navigator as any).deviceMemory as number | undefined;

  const webviewWarn =
    p.chromeMajor && p.chromeMajor < MIN_GOOD_WEBVIEW
      ? "es antigua; actualiza «Android System WebView» (o «Chrome») para que la app vaya bien."
      : undefined;
  // localStorage holds about 5 MB in Android WebView: warn from 3.5 MB
  // Old storage (localStorage, ~5 MB) only when the phone's database could not be opened
  const storageWarn =
    backend === "localStorage"
      ? saved.total > 3.5 * 1024 * 1024
        ? "casi lleno; haz una copia de seguridad y quita fotos que no uses."
        : "se usa el almacén pequeño (unos 5 MB) porque la base de datos del teléfono no respondió."
      : usage.quota && usage.usage && usage.quota - usage.usage < 50 * 1024 * 1024
        ? "queda poco espacio libre en el teléfono."
        : undefined;

  return [
    {
      title: "Aplicación",
      rows: [
        { label: "Versión de CajaMaster", value: running ? `${running.version} (${running.versionCode})` : "—" },
        ...(native
          ? [
              { label: "Instalador (APK)", value: apk || "—" },
              {
                label: "Funciones del instalador",
                value: missing.length ? `Faltan: ${missing.join(", ")}` : "Completas",
                warn: missing.length ? "el instalador es antiguo; instala la APK nueva (tus datos se mantienen)." : undefined,
              },
            ]
          : [{ label: "Funcionando en", value: "Navegador (no es la APK)" }]),
        { label: "ID del equipo", value: lic.deviceId || "—" },
        {
          label: "Licencia",
          value: lic.isActivated ? `Activa · ${lic.expiresAt ? "hasta el " + formatLicenseExpiry(lic.expiresAt) : "permanente"}` : "No activada",
        },
      ],
    },
    {
      title: "Teléfono",
      rows: [
        { label: "Modelo", value: p.model || "—" },
        { label: "Android", value: p.android || "—" },
        { label: "WebView", value: p.chrome ? `${p.chrome}${p.isWebView ? "" : " (navegador)"}` : "—", warn: webviewWarn },
        { label: "Memoria RAM (aprox.)", value: mem ? `unos ${mem} GB` : "—" },
        { label: "Procesador", value: navigator.hardwareConcurrency ? `${navigator.hardwareConcurrency} núcleos` : "—" },
        {
          label: "Pantalla",
          value: `${Math.round(screen.width)} × ${Math.round(screen.height)} · densidad ${window.devicePixelRatio || 1}`,
        },
        { label: "Idioma / hora", value: `${navigator.language} · ${Intl.DateTimeFormat().resolvedOptions().timeZone || "—"}` },
        { label: "Internet ahora", value: navigator.onLine ? "Sí" : "No" },
      ],
    },
    {
      title: "Conexiones",
      rows: [
        {
          label: "elTOQUE (tasas)",
          value: eltoqueOk === null ? "No aplica (navegador)" : eltoqueOk ? "Sí" : "NO",
          warn:
            eltoqueOk === false
              ? serverOk
                ? "no responde desde este teléfono (¿bloqueado?); las tasas llegan a través del servidor de CajaMaster."
                : "no responde desde este teléfono (¿bloqueado?)."
              : undefined,
        },
        {
          label: "Servidor CajaMaster",
          value: serverOk ? "Sí" : "NO",
          warn: serverOk ? undefined : "no responde: revisa internet. Sin él, las tasas solo llegan si elTOQUE responde.",
        },
      ],
    },
    {
      title: "Datos y almacenamiento",
      rows: [
        {
          label: "Almacén de datos",
          value:
            backend === "indexeddb"
              ? `Base de datos interna · ${kb(dataBytes)} · sin límite práctico`
              : `Almacén pequeño · ${kb(saved.total)} de unos 5 MB`,
          warn: storageWarn,
        },
        { label: "Fotos de productos", value: `${withPhoto} de ${products.length} productos · ${kb(photoBytes)}` },
        { label: "Ventas / cierres guardados", value: `${(state.sales || []).length} / ${(state.closings || []).length}` },
        ...startLog.slice(0, 5).map((e, i) => ({
          label: i === 0 ? "Arranques recientes" : "·",
          value: `${new Date(e.at).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })} · ${e.event} · ${e.sales ?? "?"} ventas / ${e.closings ?? "?"} cierres`,
          warn: e.event === "Normal" ? undefined : "revisa Copia de seguridad → Restaurar → «Copias apartadas automáticamente».",
        })),
        ...(asideCopies.length
          ? [{ label: "Copias apartadas automáticamente", value: asideCopies.map((c) => `${new Date(c.at).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })} (${c.sales} ventas, ${c.closings} cierres)`).join(" · ") }]
          : []),
        {
          label: "Guardar en Documentos",
          value: docs === null ? "No aplica (navegador)" : docs ? "Sí" : "NO",
          warn: docs === false ? "el teléfono no deja guardar ahí; los PDF y Excel se abrirán con «compartir»." : undefined,
        },
      ],
    },
  ];
}

export function deviceInfoText(sections: DeviceInfoSection[]): string {
  const lines = ["📱 *Información del equipo · CajaMaster POS*"];
  for (const s of sections) {
    lines.push("", `*${s.title}*`);
    for (const r of s.rows) lines.push(`• ${r.label}: ${r.value}${r.warn ? `  ⚠️ ${r.warn}` : ""}`);
  }
  lines.push("", `Enviado el ${new Date().toLocaleString("es-ES")}`);
  return lines.join("\n");
}
