import { Capacitor } from "@capacitor/core";
import { paymentMethodLabel } from "../utils/paymentMethod";
import { receiptTotalLabel, receiptPaymentLines, receiptFooterText } from "../utils/receiptPayment";
import { fiscalIdLines, receiptHeaderLines } from "../utils/receiptHeader";
import { BleClient, type BleDevice } from "@capacitor-community/bluetooth-le";
import type {
  PrinterDevice,
  PrinterSettings,
  PrinterConnectionType,
  PrinterPaperWidth,
  Sale,
  DailyClosing,
  BusinessInfo,
  ExchangeRates,
} from "../types";
import { formatCurrency, roundCurrency, cashByCurrencyLines } from "../utils/currency";
import { sanitizeClosingData } from "../utils/auditEngine";
import { zDate, zClosedLater, zClosedAtText } from "../utils/zReport";
import {
  isUnimplementedError,
  nativeBtListPaired,
  nativeBtSend,
  nativePrintHtml,
  nativeTcpSend,
} from "../utils/nativeBridge";

const PRINTER_STORAGE_KEY = "cajamaster_printer_config_v2";

export const DEFAULT_PRINTER_SETTINGS: PrinterSettings = {
  defaultPrinterId: "system-default",
  printers: [
    {
      id: "system-default",
      name: "Impresora del Sistema / Diálogo Predeterminado",
      connectionType: "system",
      paperWidth: "58mm",
      autoCut: true,
      openCashDrawer: false,
      isDefault: true,
      createdAt: Date.now(),
    },
  ],
  autoOpenSelectorIfNoDefault: true,
  autoPrintOnFinishSale: false,
  headerGraphicOrEmoji: true,
  lineFeedCount: 4,
};

// ==========================================
// ENVIRONMENT DETECTION
// ==========================================

export function isCapacitorNative(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function getPlatformType(): "android" | "ios" | "web" {
  try {
    const p = Capacitor.getPlatform();
    if (p === "android" || p === "ios") return p;
    return "web";
  } catch {
    return "web";
  }
}

export function getEnvironmentLabel(): string {
  const plat = getPlatformType();
  if (plat === "android") return "Capacitor Nativo Android (APK)";
  if (plat === "ios") return "Capacitor Nativo iOS (App)";
  return "Navegador Web / PWA";
}

// ==========================================
// PERSISTENCE & CRUD
// ==========================================

export function getPrinterSettings(): PrinterSettings {
  try {
    const raw = localStorage.getItem(PRINTER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.printers)) {
        return {
          ...DEFAULT_PRINTER_SETTINGS,
          ...parsed,
        };
      }
    }
  } catch (err) {
    console.warn("Error loading printer settings:", err);
  }
  return DEFAULT_PRINTER_SETTINGS;
}

export function savePrinterSettings(settings: PrinterSettings): void {
  try {
    localStorage.setItem(PRINTER_STORAGE_KEY, JSON.stringify(settings));
  } catch (err) {
    console.error("Error saving printer settings:", err);
  }
}

export function getDefaultPrinter(): PrinterDevice | null {
  const settings = getPrinterSettings();
  if (settings.defaultPrinterId) {
    const found = settings.printers.find((p) => p.id === settings.defaultPrinterId);
    if (found) return found;
  }
  return settings.printers.length > 0 ? settings.printers[0] : null;
}

export function savePrinterDevice(printer: PrinterDevice): PrinterSettings {
  const settings = getPrinterSettings();
  const existingIndex = settings.printers.findIndex((p) => p.id === printer.id);

  let updatedPrinters = [...settings.printers];
  if (existingIndex >= 0) {
    updatedPrinters[existingIndex] = printer;
  } else {
    updatedPrinters.push(printer);
  }

  let defaultId = settings.defaultPrinterId;
  if (printer.isDefault || updatedPrinters.length === 1) {
    defaultId = printer.id;
    updatedPrinters = updatedPrinters.map((p) => ({
      ...p,
      isDefault: p.id === printer.id,
    }));
  }

  const newSettings: PrinterSettings = {
    ...settings,
    defaultPrinterId: defaultId,
    printers: updatedPrinters,
  };

  savePrinterSettings(newSettings);
  return newSettings;
}

export function deletePrinterDevice(id: string): PrinterSettings {
  const settings = getPrinterSettings();
  const updatedPrinters = settings.printers.filter((p) => p.id !== id);

  let defaultId = settings.defaultPrinterId;
  if (defaultId === id) {
    defaultId = updatedPrinters.length > 0 ? updatedPrinters[0].id : null;
    if (defaultId) {
      const idx = updatedPrinters.findIndex((p) => p.id === defaultId);
      if (idx >= 0) updatedPrinters[idx].isDefault = true;
    }
  }

  const newSettings: PrinterSettings = {
    ...settings,
    defaultPrinterId: defaultId,
    printers: updatedPrinters,
  };

  savePrinterSettings(newSettings);
  return newSettings;
}

export function setDefaultPrinterId(id: string): PrinterSettings {
  const settings = getPrinterSettings();
  const updatedPrinters = settings.printers.map((p) => ({
    ...p,
    isDefault: p.id === id,
  }));

  const newSettings: PrinterSettings = {
    ...settings,
    defaultPrinterId: id,
    printers: updatedPrinters,
  };

  savePrinterSettings(newSettings);
  return newSettings;
}

// ==========================================
// TEXT & RECEIPT FORMATTING HELPERS
// ==========================================

export function getLineWidth(width: PrinterPaperWidth): number {
  return width === "80mm" ? 48 : 32;
}

/** Marks a line to be printed in bold (and slightly taller) on ESC/POS printers. Stripped elsewhere. */
export const BOLD_MARK = "\u0001";

/** Word-wraps a text to the paper width. Words longer than a line are split. */
export function wrapText(text: string, totalWidth: number): string[] {
  const out: string[] = [];
  for (const para of String(text ?? "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let cur = "";
    for (let w of words) {
      while (w.length > totalWidth) {
        if (cur) {
          out.push(cur);
          cur = "";
        }
        out.push(w.slice(0, totalWidth));
        w = w.slice(totalWidth);
      }
      if (!w) continue;
      if (!cur) cur = w;
      else if (cur.length + 1 + w.length <= totalWidth) cur += " " + w;
      else {
        out.push(cur);
        cur = w;
      }
    }
    if (cur) out.push(cur);
  }
  return out;
}

/**
 * Left text + right-aligned value on one line. When it does not fit, the left
 * text wraps onto several lines (nothing is cut off) and the value goes at the
 * end of the last line, or on its own right-aligned line.
 */
export function padLine(left: string, right: string, totalWidth: number): string {
  left = String(left ?? "");
  right = String(right ?? "");
  if (left.length + right.length + 1 <= totalWidth) {
    return left + " ".repeat(Math.max(1, totalWidth - left.length - right.length)) + right;
  }
  if (right.length >= totalWidth) {
    return [...wrapText(left, totalWidth), ...wrapText(right, totalWidth)].join("\n");
  }
  const wrapped = wrapText(left, totalWidth);
  const last = wrapped.pop() || "";
  if (last.length + right.length + 1 <= totalWidth) {
    wrapped.push(last + " ".repeat(totalWidth - last.length - right.length) + right);
  } else {
    wrapped.push(last, " ".repeat(totalWidth - right.length) + right);
  }
  return wrapped.join("\n");
}

/** Centers a text; long texts are word-wrapped into several centered lines. */
export function centerText(text: string, totalWidth: number): string {
  return wrapText(text, totalWidth)
    .map((l) => " ".repeat(Math.max(0, Math.floor((totalWidth - l.length) / 2))) + l)
    .join("\n");
}

/** Marks every line of a (possibly wrapped) text as bold. */
export function boldLines(text: string): string {
  return text.split("\n").map((l) => BOLD_MARK + l).join("\n");
}

export function divider(char = "-", totalWidth: number): string {
  return char.repeat(totalWidth);
}

// ==========================================
// CHARACTER ENCODING (CP850 / plain ASCII)
// ==========================================

// CP850 bytes for Unicode U+00A0..U+00FF (Latin-1 block): á é í ó ú ñ Ñ ¿ ¡ Á É Í Ó Ú ü º ª ° ...
const CP850_LATIN1 =
  "ffadbd9ccfbeddf5f9b8a6aeaaf0a9eef8f1fdfcefe6f4faf7fba7afacabf3a8b7b5b6c78e8f9280d490d2d3ded6d7d8d1a5e3e0e2e5999e9debe9ea9aede8e185a083c6848691878a8288898da18c8bd0a495a293e494f69b97a39681ece798";

// Characters outside Latin-1 that apps often produce, mapped to safe ASCII.
const ASCII_SUBST: Record<string, string> = {
  "–": "-", "—": "-", "−": "-", "‐": "-", "‑": "-",
  "‘": "'", "’": "'", "‚": "'", "“": '"', "”": '"', "„": '"',
  "…": "...", "•": "*", "·": ".", "€": "EUR", "™": "TM",
  "→": "->", "←": "<-", "✓": "v", "✔": "v", "✖": "x", "✕": "x",
  " ": " ", " ": " ", " ": " ", " ": " ", "​": "",
  "¿": "", "¡": "", "º": "o", "ª": "a", "°": "o", "×": "x",
  "«": '"', "»": '"', "ñ": "n", "Ñ": "N",
};

/** Plain-ASCII version of a text: removes accents and symbols a printer may not have. */
export function toPrinterAscii(str: string): string {
  let out = "";
  for (const ch of String(str ?? "").normalize("NFC")) {
    if (ch.charCodeAt(0) < 128) {
      out += ch;
      continue;
    }
    if (ch in ASCII_SUBST) {
      out += ASCII_SUBST[ch];
      continue;
    }
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += /^[\x20-\x7e]+$/.test(base) ? base : (ch.codePointAt(0)! > 0xffff ? "" : "?");
  }
  return out;
}

/** Encodes a text for an ESC/POS printer using code page 850 (or plain ASCII). */
export function encodePrinterText(str: string, charset: "cp850" | "ascii" = "cp850"): number[] {
  const bytes: number[] = [];
  for (const ch of String(str ?? "").normalize("NFC")) {
    const code = ch.codePointAt(0)!;
    if (code < 128) {
      bytes.push(code);
    } else if (charset === "cp850" && code >= 0xa0 && code <= 0xff && code !== 0xa0) {
      bytes.push(parseInt(CP850_LATIN1.substr((code - 0xa0) * 2, 2), 16));
    } else {
      for (const c of toPrinterAscii(ch)) bytes.push(c.charCodeAt(0));
    }
  }
  return bytes;
}

// ==========================================
// ESC/POS COMMAND GENERATOR (BINARY)
// ==========================================

export class EscPosEncoder {
  private buffer: number[] = [];

  constructor(private charset: "cp850" | "ascii" = "cp850") {
    this.init();
  }

  init(): this {
    this.buffer.push(0x1b, 0x40); // ESC @ (Initialize)
    if (this.charset === "cp850") {
      // FS . cancels the Chinese double-byte mode that many generic printers start in,
      // ESC t 2 selects code page PC850 (Latin-1: accents, ñ, ¿, ¡).
      this.buffer.push(0x1c, 0x2e, 0x1b, 0x74, 0x02);
    }
    return this;
  }

  alignCenter(): this {
    this.buffer.push(0x1b, 0x61, 0x01); // ESC a 1
    return this;
  }

  alignLeft(): this {
    this.buffer.push(0x1b, 0x61, 0x00); // ESC a 0
    return this;
  }

  alignRight(): this {
    this.buffer.push(0x1b, 0x61, 0x02); // ESC a 2
    return this;
  }

  bold(enable = true): this {
    this.buffer.push(0x1b, 0x45, enable ? 0x01 : 0x00); // ESC E n
    return this;
  }

  doubleHeight(enable = true): this {
    this.buffer.push(0x1b, 0x21, enable ? 0x10 : 0x00); // ESC ! n (double height keeps the width)
    return this;
  }

  doubleSize(enable = true): this {
    this.buffer.push(0x1b, 0x21, enable ? 0x30 : 0x00); // ESC ! n
    return this;
  }

  text(str: string): this {
    this.buffer.push(...encodePrinterText(str, this.charset));
    return this;
  }

  line(str = ""): this {
    this.text(str);
    this.buffer.push(0x0a); // LF
    return this;
  }

  /** Prints a whole ticket; lines marked with BOLD_MARK are printed in bold. */
  document(text: string): this {
    for (const raw of text.split("\n")) {
      if (raw.startsWith(BOLD_MARK)) {
        this.bold(true).line(raw.slice(BOLD_MARK.length)).bold(false);
      } else {
        this.line(raw);
      }
    }
    return this;
  }

  feed(count = 3): this {
    for (let i = 0; i < count; i++) {
      this.buffer.push(0x0a);
    }
    return this;
  }

  cut(): this {
    this.buffer.push(0x1d, 0x56, 0x42, 0x00); // GS V 66 0 (feed to cutter + partial cut)
    return this;
  }

  openDrawer(): this {
    this.buffer.push(0x1b, 0x70, 0x00, 0x19, 0xfa); // ESC p 0 25 250
    return this;
  }

  encode(): Uint8Array {
    return new Uint8Array(this.buffer);
  }
}

/** Builds the full ESC/POS byte stream for a ticket text and a printer's options. */
export function buildEscPosPayload(text: string, printer: Pick<PrinterDevice, "paperWidth" | "autoCut" | "openCashDrawer" | "charset">): Uint8Array {
  const encoder = new EscPosEncoder(printer.charset === "ascii" ? "ascii" : "cp850");
  if (printer.openCashDrawer) encoder.openDrawer();
  encoder.document(text.replace(/\n+$/, ""));
  encoder.feed(printer.paperWidth === "80mm" ? 4 : 3);
  if (printer.autoCut) encoder.cut();
  return encoder.encode();
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(bin);
}

// Known Thermal Printer BLE GATT Service UUIDs
const PRINTER_SERVICES = [
  "000018f0-0000-1000-8000-00805f9b34fb",
  "e7810a06-7326-427f-a013-eab4231b0250",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
];
// Generic BLE services that also expose writable characteristics but never print.
const NON_PRINTER_SERVICES = ["00001800-", "00001801-", "0000180a-", "0000180f-"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ==========================================
// CAPACITOR NATIVE & WEB BLUETOOTH ENGINES
// ==========================================

let bleInitialized = false;

async function ensureBleInitialized(): Promise<void> {
  if (bleInitialized) return;
  try {
    await BleClient.initialize({ androidNeverForLocation: true });
    bleInitialized = true;
  } catch (err) {
    console.warn("BleClient initialization error:", err);
    throw err;
  }
}

export interface FoundBluetoothPrinter {
  name: string;
  address: string;
  mode: "classic" | "ble";
  /** Looks like a printer (device class or name). */
  likelyPrinter?: boolean;
}

const PRINTER_NAME_RE = /print|pos|mtp|rpp|mpt|xp-|xprinter|goojprt|pt-?2|inner|thermal|zj|58|80|bt-?p|munbyn|netum|epson|tm-|star|bixolon|sunmi|hprt|rongta|issyzone|peripage|paperang/i;

/**
 * Classic Bluetooth printers already paired in Android settings (APK only).
 * Most portable 58/80 mm thermal printers are classic Bluetooth (SPP).
 * Returns null when the installed APK is too old to support it.
 */
export async function listPairedBluetoothPrinters(): Promise<FoundBluetoothPrinter[] | null> {
  if (!isCapacitorNative()) return null;
  try {
    const devices = await nativeBtListPaired();
    return devices
      .map((d) => ({
        name: d.name || d.address,
        address: d.address,
        mode: "classic" as const,
        likelyPrinter: d.majorClass === 0x0600 || PRINTER_NAME_RE.test(d.name || ""),
      }))
      .sort((a, b) => Number(!!b.likelyPrinter) - Number(!!a.likelyPrinter) || a.name.localeCompare(b.name));
  } catch (err: any) {
    if (isUnimplementedError(err)) return null;
    const msg = String(err?.message || err);
    if (/BLUETOOTH_OFF|apagado/i.test(msg) || err?.code === "BLUETOOTH_OFF") {
      throw new Error("El Bluetooth del teléfono está apagado. Actívalo y vuelve a intentarlo.");
    }
    if (err?.code === "PERMISSION_DENIED" || /permiso/i.test(msg)) {
      throw new Error("Falta el permiso de «Dispositivos cercanos» (Bluetooth). Concédelo en Ajustes de Android → Aplicaciones → CajaMaster → Permisos.");
    }
    throw new Error(`No se pudo leer la lista de Bluetooth emparejados: ${msg}`);
  }
}

/**
 * Scans for Bluetooth Low Energy printers using Capacitor Native BLE on Android/iOS
 * or Web Bluetooth API on desktop/Chrome.
 */
export async function scanBluetoothPrinter(): Promise<{
  device: any;
  name: string;
  id: string;
  macAddress?: string;
} | null> {
  const isNative = isCapacitorNative();

  // 1. NATIVE CAPACITOR BLE PATH (Android APK & iOS)
  if (isNative) {
    try {
      await ensureBleInitialized();

      // No service filter: many printers do not advertise their service UUID,
      // so filtering by service would hide them from the list.
      const device: BleDevice = await BleClient.requestDevice({
        optionalServices: PRINTER_SERVICES,
      });

      if (!device || !device.deviceId) {
        return null;
      }

      return {
        device,
        name: device.name || "Impresora Térmica Bluetooth",
        id: `bt_${device.deviceId}`,
        macAddress: device.deviceId,
      };
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (/cancel/i.test(msg) || err?.name === "NotFoundError") {
        return null;
      }
      if (/disabled|not enabled|apagado/i.test(msg)) {
        throw new Error("El Bluetooth del teléfono está apagado. Actívalo y vuelve a intentarlo.");
      }
      throw new Error(`Error en escáner Bluetooth: ${msg}`);
    }
  }

  // 2. WEB BROWSER FALLBACK PATH (Web Bluetooth)
  if (typeof navigator === "undefined" || !("bluetooth" in navigator)) {
    throw new Error(
      "Bluetooth no está soportado en este navegador. Para imprimir por Bluetooth usa la app de Android (APK) o Google Chrome en ordenador."
    );
  }

  try {
    const navBt = (navigator as any).bluetooth;
    const device = await navBt.requestDevice({
      acceptAllDevices: true,
      optionalServices: PRINTER_SERVICES,
    });

    return {
      device,
      name: device.name || "Impresora Bluetooth POS",
      id: `bt_${device.id || Date.now()}`,
      macAddress: device.id,
    };
  } catch (err: any) {
    if (err.name === "NotFoundError" || err.message?.includes("User cancelled")) {
      return null;
    }
    throw err;
  }
}

/**
 * Scans for USB Thermal Printers via WebUSB API (desktop Chrome / Edge only).
 */
export async function scanUsbPrinter(): Promise<{
  device: any;
  name: string;
  id: string;
} | null> {
  if (isCapacitorNative()) {
    throw new Error(
      "En el teléfono la impresora USB se usa con la opción «Sistema / PDF» (necesita el servicio de impresión del fabricante instalado en Android). Si tu impresora tiene Bluetooth o Wi-Fi, vincúlala por ahí: es más directo."
    );
  }
  if (typeof navigator === "undefined" || !("usb" in navigator)) {
    throw new Error(
      "WebUSB no está soportado en este navegador. Asegúrate de usar Chrome / Edge y permitir el acceso a dispositivos USB."
    );
  }

  try {
    const navUsb = (navigator as any).usb;
    const device = await navUsb.requestDevice({
      filters: [{ classCode: 0x07 }], // USB Printer Class
    });

    return {
      device,
      name: device.productName || device.manufacturerName || "Impresora USB POS",
      id: `usb_${device.vendorId}_${device.productId}_${Date.now()}`,
    };
  } catch (err: any) {
    if (err.name === "NotFoundError" || err.message?.includes("User cancelled")) {
      return null;
    }
    throw err;
  }
}

/** Bluetooth address of a saved printer (new field, or the legacy "bt_<id>" id). */
export function getPrinterBtAddress(printer: PrinterDevice): string {
  if (printer.bluetoothAddress) return printer.bluetoothAddress;
  return printer.id.startsWith("bt_") ? printer.id.slice(3) : "";
}

function pickBleWriteTarget(services: { uuid: string; characteristics: { uuid: string; properties: any }[] }[]) {
  const writable = (c: { properties: any }) => c.properties?.write || c.properties?.writeWithoutResponse;
  const lower = (u: string) => u.toLowerCase();
  const ordered = [
    ...services.filter((s) => PRINTER_SERVICES.includes(lower(s.uuid))),
    ...services.filter((s) => !PRINTER_SERVICES.includes(lower(s.uuid)) && !NON_PRINTER_SERVICES.some((p) => lower(s.uuid).startsWith(p))),
  ];
  for (const s of ordered) {
    const c = s.characteristics.find(writable);
    if (c) return { service: s.uuid, characteristic: c.uuid, withoutResponse: !!c.properties?.writeWithoutResponse };
  }
  return null;
}

let bleQueue: Promise<unknown> = Promise.resolve();

/**
 * Sends raw ESC/POS bytes to a Bluetooth printer.
 * APK: classic Bluetooth (SPP) through the native plugin, or BLE through BleClient.
 * Browser: Web Bluetooth (BLE).
 */
export async function sendEscPosToBluetooth(printer: PrinterDevice, data: Uint8Array): Promise<boolean> {
  const isNative = isCapacitorNative();
  const deviceId = getPrinterBtAddress(printer);

  if (isNative && !deviceId) {
    throw new Error("La impresora no tiene un dispositivo Bluetooth asociado. Elimínala y vuelve a vincularla eligiéndola de la lista.");
  }

  // 1a. CLASSIC BLUETOOTH (SPP) — most portable thermal printers
  if (isNative && printer.bluetoothMode !== "ble") {
    try {
      await nativeBtSend(deviceId, bytesToBase64(data));
      return true;
    } catch (err: any) {
      if (!isUnimplementedError(err) && printer.bluetoothMode === "classic") {
        throw new Error(`${err?.message || err}. Comprueba que la impresora está encendida, con papel y emparejada en los ajustes de Bluetooth del teléfono.`);
      }
      // Older APK or unknown mode: try BLE below.
    }
  }

  // 1b. CAPACITOR NATIVE BLE TRANSMISSION
  if (isNative) {
    const run = async () => {
      await ensureBleInitialized();
      try {
        try {
          await BleClient.disconnect(deviceId);
        } catch {}
        await BleClient.connect(deviceId, (dId) => {
          console.log(`Dispositivo Bluetooth desconectado: ${dId}`);
        }, { timeout: 10000 });

        const target = pickBleWriteTarget(await BleClient.getServices(deviceId)) || {
          service: "0000ffe0-0000-1000-8000-00805f9b34fb",
          characteristic: "0000ffe1-0000-1000-8000-00805f9b34fb",
          withoutResponse: true,
        };

        // Chunk to the negotiated MTU (payload = MTU - 3); 20 bytes is always safe.
        let chunkSize = 20;
        try {
          const mtu = await BleClient.getMtu(deviceId);
          if (mtu > 23) chunkSize = Math.min(180, mtu - 3);
        } catch {}

        for (let i = 0; i < data.length; i += chunkSize) {
          const chunk = data.slice(i, i + chunkSize);
          const dataView = new DataView(chunk.buffer, chunk.byteOffset, chunk.byteLength);
          if (target.withoutResponse) {
            await BleClient.writeWithoutResponse(deviceId, target.service, target.characteristic, dataView);
            // Give the printer time to empty its small buffer
            await sleep(chunkSize > 20 ? 30 : 10);
          } else {
            await BleClient.write(deviceId, target.service, target.characteristic, dataView);
          }
        }
        // Let the last bytes reach the printer before closing the link
        await sleep(800);
        return true;
      } catch (err: any) {
        console.error("Native BLE transmission error:", err);
        throw new Error(`Fallo de conexión Bluetooth: ${err?.message || err}. Comprueba que la impresora está encendida y cerca.`);
      } finally {
        try {
          await BleClient.disconnect(deviceId);
        } catch {}
      }
    };
    // One print at a time over BLE (two tickets in a row must not share the link)
    const job = bleQueue.then(run, run);
    bleQueue = job.catch(() => undefined);
    return job;
  }

  // 2. WEB BLUETOOTH TRANSMISSION (Browser / Desktop)
  if (typeof navigator === "undefined" || !("bluetooth" in navigator)) {
    throw new Error("Bluetooth no disponible en este navegador.");
  }

  const navBt = (navigator as any).bluetooth;
  const device = await navBt.requestDevice({
    acceptAllDevices: true,
    optionalServices: PRINTER_SERVICES,
  });

  const server = await device.gatt.connect();
  try {
    const services = await server.getPrimaryServices();
    const described = await Promise.all(
      services.map(async (svc: any) => ({
        uuid: svc.uuid,
        svc,
        characteristics: (await svc.getCharacteristics()).map((c: any) => ({ uuid: c.uuid, properties: c.properties, c })),
      }))
    );
    const target = pickBleWriteTarget(described);
    if (!target) {
      throw new Error("No se encontró canal de escritura ESC/POS en el dispositivo Bluetooth seleccionado.");
    }
    const targetChar = described.find((s) => s.uuid === target.service)!.characteristics.find((c: any) => c.uuid === target.characteristic)!.c;

    const chunkSize = 100;
    for (let i = 0; i < data.length; i += chunkSize) {
      const chunk = data.slice(i, i + chunkSize);
      if (target.withoutResponse) {
        await targetChar.writeValueWithoutResponse(chunk);
        await sleep(25);
      } else {
        await targetChar.writeValue(chunk);
      }
    }
    await sleep(500);
  } finally {
    try {
      server.disconnect();
    } catch {}
  }

  return true;
}

/**
 * Sends raw ESC/POS bytes to a network printer (raw TCP, port 9100) — APK only.
 * Browsers cannot open raw TCP connections.
 */
export async function sendToNetworkPrinter(printer: PrinterDevice, data: Uint8Array): Promise<boolean> {
  const host = (printer.ipAddress || "").trim();
  if (!host) {
    throw new Error("La impresora de red no tiene una dirección IP configurada.");
  }
  if (!isCapacitorNative()) {
    throw new Error("La impresión directa por Wi-Fi/red solo funciona en la app de Android (APK).");
  }
  try {
    await nativeTcpSend(host, Number(printer.port) || 9100, bytesToBase64(data));
    return true;
  } catch (err: any) {
    if (isUnimplementedError(err)) {
      throw new Error("Esta versión instalada de la app no tiene todavía la impresión por Wi-Fi. Instala la última APK.");
    }
    throw new Error(
      `No se pudo conectar con ${host}:${printer.port || 9100} (${err?.message || err}). Comprueba que el teléfono y la impresora están en la misma red Wi-Fi y que la IP es correcta.`
    );
  }
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Receipt as an HTML page (monospace, paper width) for the system print dialog / PDF. */
export function buildPrintHtml(text: string, width: PrinterPaperWidth = "58mm"): string {
  const paperWidthMm = width === "80mm" ? "80mm" : "58mm";
  const cols = getLineWidth(width);
  const body = text
    .split("\n")
    .map((l) => (l.startsWith(BOLD_MARK) ? `<b>${escapeHtml(l.slice(BOLD_MARK.length))}</b>` : escapeHtml(l)))
    .join("\n");
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Ticket</title>
<style>
  @page { size: ${paperWidthMm} auto; margin: 2mm; }
  html, body { margin: 0; padding: 0; background: #fff; color: #000; }
  body { width: calc(${paperWidthMm} - 4mm); margin: 0 auto; }
  pre {
    margin: 0;
    font-family: 'Courier New', Courier, monospace;
    /* ${cols} columns fill the printable width */
    font-size: calc((${paperWidthMm} - 4mm) / ${cols} / 0.6);
    line-height: 1.2;
    white-space: pre-wrap;
    word-break: break-all;
  }
</style>
</head>
<body><pre>${body}</pre></body>
</html>`;
}

/**
 * System print dialog with the ticket (Android print service, or the browser's dialog).
 * On Android the WebView cannot run window.print(), so the APK opens Android's print screen.
 */
export async function triggerSystemPrint(contentText: string, width: PrinterPaperWidth = "58mm"): Promise<boolean> {
  const html = buildPrintHtml(contentText, width);

  if (isCapacitorNative()) {
    try {
      await nativePrintHtml(html, "Ticket CajaMaster");
      return true;
    } catch (err: any) {
      if (!isUnimplementedError(err)) throw err;
      throw new Error("Esta versión instalada de la app no puede abrir el diálogo de impresión de Android. Instala la última APK o usa «Compartir PDF».");
    }
  }

  return new Promise((resolve) => {
    try {
      let iframe = document.getElementById("thermal-print-frame") as HTMLIFrameElement | null;
      if (!iframe) {
        iframe = document.createElement("iframe");
        iframe.id = "thermal-print-frame";
        iframe.style.position = "fixed";
        iframe.style.right = "0";
        iframe.style.bottom = "0";
        iframe.style.width = "0";
        iframe.style.height = "0";
        iframe.style.border = "0";
        document.body.appendChild(iframe);
      }

      const doc = iframe.contentWindow?.document;
      if (doc) {
        doc.open();
        doc.write(html);
        doc.close();

        setTimeout(() => {
          try {
            iframe?.contentWindow?.focus();
            iframe?.contentWindow?.print();
          } catch {
            window.print();
          }
          resolve(true);
        }, 250);
      } else {
        window.print();
        resolve(true);
      }
    } catch (e) {
      console.warn("Print error, using window.print fallback:", e);
      window.print();
      resolve(true);
    }
  });
}

// ==========================================
// TICKET BUILDERS
// ==========================================

export function buildSaleReceiptText(
  sale: Sale,
  biz: BusinessInfo,
  rates: ExchangeRates,
  width: PrinterPaperWidth = "58mm"
): string {
  // Receipt in the currency the sale was charged in, with the rate of that moment
  const saleCur = (sale as any).currency || "CUP";
  const saleRates =
    saleCur !== "CUP" && (sale as any).exchangeRate ? { ...rates, [saleCur]: (sale as any).exchangeRate } : rates;
  const cols = getLineWidth(width);
  const lines: string[] = [];
  const taxo = biz.taxonomy || {};
  const docLabel = (taxo.ticketDocumentLabel || "TICKET").toUpperCase();

  lines.push(boldLines(centerText(biz.name || "CAJAMASTER POS", cols)));
  if (biz.headerSubtitle) {
    lines.push(centerText(biz.headerSubtitle, cols));
  }
  receiptHeaderLines(biz).forEach((l) => {
    const txt = l.key === "address" || l.key === "web" ? l.value : `${l.label}: ${l.value}`;
    // Long lines (address, account) are wrapped instead of cut off
    lines.push(centerText(txt, cols));
  });

  lines.push(divider("=", cols));
  const ticketNum = sale.ticketNumber || String(sale.id).slice(-4);
  lines.push(padLine(`${docLabel} #${ticketNum}`, new Date(sale.ts).toLocaleDateString("es-ES"), cols));
  lines.push(padLine("HORA:", new Date(sale.ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }), cols));
  const attendedBy = (sale as any).sellerName || biz.owner;
  if (attendedBy) {
    const role = (taxo.cashierRoleLabel || "Atendido por").toUpperCase();
    lines.push(padLine(`${role}:`, attendedBy, cols));
  }
  if (sale.paymentStatus === "CANCELADO" && (sale as any).annulledAt) {
    lines.push(divider("*", cols));
    lines.push(centerText("*** VENTA ANULADA ***", cols));
    lines.push(centerText(`${new Date((sale as any).annulledAt).toLocaleString("es-ES")} · ${(sale as any).annulledBy || ""}`, cols));
    if ((sale as any).annulReason) lines.push(centerText(`Motivo: ${(sale as any).annulReason}`, cols));
  }
  lines.push(divider("-", cols));

  lines.push(padLine("CANT DESCRIPCIÓN", "IMPORTE", cols));
  lines.push(divider("-", cols));

  sale.items.forEach((item) => {
    const qtyStr = `${item.qty}${item.unit ? " " + item.unit : ""}`;
    const nameStr = `${qtyStr} x ${item.name}`;
    const priceStr = formatCurrency(item.qty * item.price, saleCur, saleRates);
    lines.push(padLine(nameStr, priceStr, cols));
  });

  lines.push(divider("-", cols));

  if (sale.discount > 0) {
    lines.push(padLine("SUBTOTAL:", formatCurrency(sale.subtotal || sale.total + sale.discount, saleCur, saleRates), cols));
    lines.push(padLine("DESCUENTO:", `-${formatCurrency(sale.discount, saleCur, saleRates)}`, cols));
  }

  if (biz.defaultTaxRate && biz.defaultTaxRate > 0) {
    const taxLabel = (biz.taxLabel || "IVA / Impuesto").toUpperCase();
    const calculatedTax = (sale.total * biz.defaultTaxRate) / (100 + biz.defaultTaxRate);
    lines.push(padLine(`${taxLabel} (${biz.defaultTaxRate}% inc.):`, formatCurrency(calculatedTax, saleCur, saleRates), cols));
  }

  lines.push(boldLines(padLine(`${receiptTotalLabel(sale)}:`, formatCurrency(sale.total, saleCur, saleRates), cols)));

  lines.push(divider(".", cols));
  const methodLabel = paymentMethodLabel(sale.paymentMethod, true);
  lines.push(padLine("MÉTODO DE PAGO:", methodLabel, cols));

  for (const l of receiptPaymentLines(sale)) {
    const label = l.label === "Efectivo entregado" ? "ENTREGADO" : l.label === "Cambio devuelto" ? "CAMBIO / VUELTO" : l.label.toUpperCase();
    lines.push(padLine(`${label}${l.note ? ` (${l.note.toUpperCase()})` : ""}:`, formatCurrency(l.amount, saleCur, saleRates), cols));
  }

  if (sale.gatewayReference) {
    lines.push(padLine("TRANSACCIÓN / REF:", sale.gatewayReference, cols));
  }

  lines.push(divider("=", cols));

  if (biz.wifiInfo) {
    lines.push(centerText(`WiFi: ${biz.wifiInfo}`, cols));
    lines.push(divider("-", cols));
  }

  if (biz.returnPolicy) {
    lines.push(centerText(biz.returnPolicy, cols));
    lines.push(divider("-", cols));
  }

  lines.push(centerText(receiptFooterText(sale, biz.footerMessage), cols));
  lines.push(centerText(biz.name || "CajaMaster Pro POS", cols));
  lines.push("");

  return lines.join("\n");
}

export function buildZReportText(
  rawClosing: DailyClosing,
  biz: BusinessInfo,
  rates: ExchangeRates,
  width: PrinterPaperWidth = "58mm"
): string {
  const closing = sanitizeClosingData(rawClosing);
  const cols = getLineWidth(width);
  const lines: string[] = [];

  lines.push(boldLines(centerText(biz.name || "CAJAMASTER POS", cols)));
  lines.push(centerText(cols >= 40 ? "*** CIERRE DE CAJA (INFORME Z) ***" : "CIERRE DE CAJA - INFORME Z", cols));
  lines.push(centerText("[AUDITORÍA MATEMÁTICA OK]", cols));
  lines.push(divider("=", cols));
  lines.push(padLine(zClosedLater(closing) ? "FECHA TURNO:" : "FECHA:", zDate(closing.date), cols));
  lines.push(padLine(zClosedLater(closing) ? "CERRADO:" : "HORA CIERRE:", zClosedAtText(closing), cols));
  if (closing.periodStart) {
    const hm = (ts: number) => new Date(ts).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const twoDays = new Date(closing.periodStart).toDateString() !== new Date(closing.closedAt).toDateString();
    const dm = (ts: number) => {
      const d = new Date(ts);
      return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
    };
    lines.push(
      padLine(
        "TURNO:",
        twoDays
          ? `${dm(closing.periodStart)} ${hm(closing.periodStart)} - ${dm(closing.closedAt)} ${hm(closing.closedAt)}`
          : `${hm(closing.periodStart)} - ${hm(closing.closedAt)}`,
        cols
      )
    );
  }
  for (const l of fiscalIdLines(biz)) lines.push(padLine(`${l.label.toUpperCase()}:`, l.value, cols));
  if (closing.cashier || biz.owner) {
    lines.push(padLine("RESPONSABLE:", closing.cashier || biz.owner || "", cols));
  }
  lines.push(divider("-", cols));

  const expectedCash = closing.expectedCash ?? roundCurrency(closing.openingCash + closing.cashSales + (closing.lateCashCollections || 0) - (closing.cashExpenses || 0) - (closing.cashRefunds || 0));

  lines.push(padLine("FONDO APERTURA:", formatCurrency(closing.openingCash, "CUP", rates), cols));
  lines.push(padLine("VENTAS EFECTIVO:", formatCurrency(closing.cashSales, "CUP", rates), cols));
  lines.push(padLine("VENTAS TRANSFER.:", formatCurrency(closing.transferSales, "CUP", rates), cols));
  if (closing.pendingCashSales) lines.push(padLine("POR COBRAR ENVIOS:", formatCurrency(closing.pendingCashSales, "CUP", rates), cols));
  lines.push(divider("-", cols));
  lines.push(padLine("TOTAL VENTAS DÍA:", formatCurrency(closing.totalSales, "CUP", rates), cols));
  lines.push(padLine("TOTAL TICKETS:", String(closing.totalTickets), cols));
  lines.push(divider("-", cols));

  lines.push("CAJA (EFECTIVO):");
  lines.push(padLine("FONDO INICIAL:", formatCurrency(closing.openingCash, "CUP", rates), cols));
  lines.push(padLine("+ VENTAS EFECTIVO:", formatCurrency(closing.cashSales, "CUP", rates), cols));
  if (closing.lateCashCollections) lines.push(padLine("+ COBROS ENVIOS ANT.:", formatCurrency(closing.lateCashCollections, "CUP", rates), cols));
  if (closing.cashExpenses) lines.push(padLine("- GASTOS DE CAJA:", formatCurrency(closing.cashExpenses, "CUP", rates), cols));
  if (closing.cashRefunds) lines.push(padLine("- DEVOLUCIONES:", formatCurrency(closing.cashRefunds, "CUP", rates), cols));
  lines.push(padLine("= DEBE HABER:", formatCurrency(expectedCash, "CUP", rates), cols));
  lines.push(padLine("EFECTIVO CONTADO:", formatCurrency(closing.countedCash, "CUP", rates), cols));
  const diff = closing.cashDiscrepancy;
  const diffLabel = diff === 0 ? "CUADRADO (0.00)" : diff > 0 ? `SOBRANTE (+${diff.toFixed(2)})` : `FALTANTE (${diff.toFixed(2)})`;
  lines.push(padLine("DESCUADRE/DIF.:", diffLabel, cols));
  const byCurrency = cashByCurrencyLines(closing.cashByCurrency);
  if (byCurrency.length) {
    lines.push("ARQUEO POR MONEDA:");
    byCurrency.forEach((l) => wrapText(l, cols - 2).forEach((w, i) => lines.push(i ? `  ${w}` : w)));
  }

  if (closing.billCounts && Object.keys(closing.billCounts).length > 0) {
    const activeBills = Object.entries(closing.billCounts)
      .map(([val, cnt]) => ({ value: Number(val), count: Number(cnt) }))
      .filter((b) => b.count > 0)
      .sort((a, b) => b.value - a.value);

    if (activeBills.length > 0) {
      lines.push(divider(".", cols));
      lines.push(centerText("DESGLOSE DE BILLETES (CUP):", cols));
      activeBills.forEach((b) => {
        lines.push(
          padLine(
            `${b.count} x ${b.value} CUP:`,
            formatCurrency(b.count * b.value, "CUP", rates),
            cols
          )
        );
      });
    }
  }

  lines.push(divider("-", cols));
  if (closing.annulments?.length) {
    lines.push(centerText(`VENTAS ANULADAS (${closing.annulments.length})`, cols));
    closing.annulments.forEach((a) => {
      lines.push(padLine(`Ticket #${a.ticketNumber}`, formatCurrency(a.total, "CUP", rates), cols));
      const who = `${new Date(a.annulledAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })}${a.annulledBy ? " " + a.annulledBy : ""}`;
      wrapText(who, cols - 2).forEach((l) => lines.push(`  ${l}`));
      if (a.reason) wrapText(a.reason, cols - 2).forEach((l) => lines.push(`  ${l}`));
      if (a.refunded) lines.push(padLine("  DEVUELTO CAJA:", formatCurrency(a.refunded, "CUP", rates), cols));
    });
    lines.push(divider("-", cols));
  }
  const flowMoved = (closing.inventoryFlow || []).filter((r) => r.moved);
  if (flowMoved.length) {
    const q = (n: number) => String(+n.toFixed(3));
    lines.push(centerText("INVENTARIO DEL TURNO", cols));
    lines.push(cols >= 40 ? "HABÍA +ENTRÓ -VENDIDO -MERMA = QUEDA" : "HABÍA +ENTRÓ -VEND -MERMA =QUEDA");
    flowMoved.slice(0, 40).forEach((r) => {
      lines.push(...wrapText(r.name, cols));
      const adj = r.ajustes ? ` ${r.ajustes > 0 ? "+" : ""}${q(r.ajustes)}aj` : "";
      lines.push(padLine(`  ${q(r.inicial)} +${q(r.entradas)} -${q(r.vendido)} -${q(r.mermas)}${adj}`, `= ${q(r.final)}`, cols));
    });
    if (flowMoved.length > 40) lines.push(`... y ${flowMoved.length - 40} más`);
    lines.push(divider("-", cols));
  }
  lines.push(padLine("ITEMS INVENTARIO:", String(closing.inventoryUnitsCounted), cols));
  lines.push(padLine("VALOR STOCK TIENDA:", formatCurrency(closing.inventoryTotalValue, "CUP", rates), cols));

  if (closing.notes) {
    lines.push(divider(".", cols));
    lines.push("OBSERVACIONES:", ...wrapText(closing.notes, cols));
  }

  lines.push(divider("-", cols));
  lines.push("");
  lines.push(centerText("____________________________", cols));
  lines.push(centerText("FIRMA CONFORME / RESPONSABLE", cols));
  lines.push("");

  return lines.join("\n");
}

export function buildIPVEText(
  rows: any[],
  totals: any,
  periodLabel: string,
  biz: BusinessInfo,
  rates: ExchangeRates,
  width: PrinterPaperWidth = "80mm"
): string {
  const cols = getLineWidth(width);
  const lines: string[] = [];

  lines.push(boldLines(centerText(biz.name || "ESTABLECIMIENTO COMERCIAL", cols)));
  lines.push(centerText("CONTROL DE MERCANCÍA - IPVE", cols));
  lines.push(centerText(`Período: ${periodLabel}`, cols));
  lines.push(divider("=", cols));

  lines.push(padLine("PROD / U.M", "VEND / IMPORTE", cols));
  lines.push(divider("-", cols));

  rows.forEach((r) => {
    const pName = `${r.name} (${r.unit})`;
    const stats = `${r.vendidoCant} vend. = ${formatCurrency(r.importeVendido, "CUP", rates)}`;
    lines.push(padLine(pName, stats, cols));
  });

  lines.push(divider("=", cols));
  lines.push(padLine("TOTAL UNIDADES:", String(totals.vendidoCant), cols));
  lines.push(padLine("IMPORTE VENTAS:", formatCurrency(totals.importeVendido, "CUP", rates), cols));
  lines.push(padLine("COSTO TOTAL:", formatCurrency(totals.costoTotal, "CUP", rates), cols));
  const profit = totals.importeVendido - totals.costoTotal;
  lines.push(padLine("UTILIDAD BRUTA:", formatCurrency(profit, "CUP", rates), cols));
  lines.push(divider("-", cols));
  lines.push(padLine("VALOR STOCK FINAL:", formatCurrency(totals.invFinalValor, "CUP", rates), cols));
  lines.push("");
  lines.push(centerText("CONTROL OFICIAL DE EXISTENCIAS", cols));
  lines.push("");

  return lines.join("\n");
}

// ==========================================
// HIGH-LEVEL PRINT ACTIONS
// ==========================================

export async function executePrint(
  text: string,
  printer?: PrinterDevice | null
): Promise<{ success: boolean; message: string; methodUsed: string }> {
  const targetPrinter = printer || getDefaultPrinter() || DEFAULT_PRINTER_SETTINGS.printers[0];
  const width = targetPrinter?.paperWidth || "58mm";
  const type = targetPrinter.connectionType;
  const native = isCapacitorNative();

  if (type === "bluetooth" || type === "wifi" || type === "ethernet") {
    try {
      const payload = buildEscPosPayload(text, targetPrinter);
      if (type === "bluetooth") {
        await sendEscPosToBluetooth(targetPrinter, payload);
        return {
          success: true,
          message: `Ticket enviado a "${targetPrinter.name}" por Bluetooth.`,
          methodUsed: "bluetooth",
        };
      }
      await sendToNetworkPrinter(targetPrinter, payload);
      return {
        success: true,
        message: `Ticket enviado a la IP ${targetPrinter.ipAddress}:${targetPrinter.port || 9100}.`,
        methodUsed: type,
      };
    } catch (err: any) {
      console.warn("Direct print failed:", err);
      const reason = err?.message || "Error desconocido";
      if (!native) {
        // Browser: offer the normal print dialog instead
        await triggerSystemPrint(text, width).catch(() => false);
        return {
          success: true,
          message: `No se pudo imprimir directo (${reason}). Se abrió el diálogo de impresión del navegador.`,
          methodUsed: "system_fallback",
        };
      }
      return { success: false, message: `No se pudo imprimir en "${targetPrinter.name}": ${reason}`, methodUsed: type };
    }
  }

  // USB / System Default: print dialog (Android print service or browser) / Save as PDF
  try {
    await triggerSystemPrint(text, width);
    return {
      success: true,
      message: native
        ? "Se abrió la pantalla de impresión de Android: elige la impresora o «Guardar como PDF»."
        : `Diálogo de impresión activado para "${targetPrinter.name}".`,
      methodUsed: "system",
    };
  } catch (err: any) {
    return { success: false, message: err?.message || "No se pudo abrir el diálogo de impresión.", methodUsed: "system" };
  }
}

export async function printSaleTicket(
  sale: Sale,
  biz: BusinessInfo,
  rates: ExchangeRates,
  printer?: PrinterDevice | null
): Promise<{ success: boolean; message: string; methodUsed: string }> {
  const targetPrinter = printer || getDefaultPrinter() || DEFAULT_PRINTER_SETTINGS.printers[0];
  const text = buildSaleReceiptText(sale, biz, rates, targetPrinter.paperWidth);
  return executePrint(text, targetPrinter);
}

export async function printZReportTicket(
  closing: DailyClosing,
  biz: BusinessInfo,
  rates: ExchangeRates,
  printer?: PrinterDevice | null
): Promise<{ success: boolean; message: string; methodUsed: string }> {
  const targetPrinter = printer || getDefaultPrinter() || DEFAULT_PRINTER_SETTINGS.printers[0];
  const text = buildZReportText(closing, biz, rates, targetPrinter.paperWidth);
  return executePrint(text, targetPrinter);
}

export async function printIPVEReportTicket(
  rows: any[],
  totals: any,
  periodLabel: string,
  biz: BusinessInfo,
  rates: ExchangeRates,
  printer?: PrinterDevice | null
): Promise<{ success: boolean; message: string; methodUsed: string }> {
  const targetPrinter = printer || getDefaultPrinter() || DEFAULT_PRINTER_SETTINGS.printers[0];
  const text = buildIPVEText(rows, totals, periodLabel, biz, rates, targetPrinter.paperWidth);
  return executePrint(text, targetPrinter);
}

export async function printTestTicket(
  printer?: PrinterDevice | null,
  biz?: BusinessInfo,
  rates?: ExchangeRates
): Promise<{ success: boolean; message: string }> {
  const targetPrinter = printer || getDefaultPrinter() || DEFAULT_PRINTER_SETTINGS.printers[0];
  const res = await executePrint(buildTestTicketText(targetPrinter, biz, rates), targetPrinter);
  return { success: res.success, message: res.message };
}

/** Test ticket: connection data, accents and a column ruler to check the paper width. */
export function buildTestTicketText(printer: PrinterDevice, biz?: BusinessInfo, rates?: ExchangeRates): string {
  const targetRates: ExchangeRates = rates || { CUP: 1, USD: 320, EUR: 350, MLC: 280 };
  const cols = getLineWidth(printer.paperWidth);
  const lines: string[] = [];
  const kind =
    printer.connectionType === "bluetooth"
      ? `BLUETOOTH ${printer.bluetoothMode === "ble" ? "BLE" : printer.bluetoothMode === "classic" ? "CLASICO" : ""}`.trim()
      : printer.connectionType.toUpperCase();

  lines.push(divider("=", cols));
  lines.push(boldLines(centerText(biz?.name || "CAJAMASTER POS", cols)));
  lines.push(centerText("*** PRUEBA DE IMPRESIÓN ***", cols));
  lines.push(divider("=", cols));
  lines.push(padLine("ENTORNO:", getEnvironmentLabel(), cols));
  lines.push(padLine("CONEXIÓN:", kind, cols));
  lines.push(padLine("PAPEL:", `${printer.paperWidth} (${cols} col.)`, cols));
  lines.push(padLine("DISPOSITIVO:", printer.name, cols));
  const addr = getPrinterBtAddress(printer);
  if (printer.connectionType === "bluetooth" && addr) lines.push(padLine("DIRECCIÓN:", addr, cols));
  if (printer.ipAddress) {
    lines.push(padLine("IP:", `${printer.ipAddress}:${printer.port || 9100}`, cols));
  }
  lines.push(padLine("ACENTOS:", printer.charset === "ascii" ? "DESACTIVADOS" : "ACTIVADOS (CP850)", cols));
  lines.push(padLine("FECHA:", new Date().toLocaleDateString("es-ES"), cols));
  lines.push(padLine("HORA:", new Date().toLocaleTimeString("es-ES"), cols));
  lines.push(divider("-", cols));
  lines.push("Regla de ancho (1 línea exacta):");
  let ruler = "";
  for (let i = 1; i <= cols; i++) ruler += i % 10 === 0 ? String((i / 10) % 10) : i % 5 === 0 ? "+" : "-";
  lines.push(ruler);
  lines.push(divider("-", cols));
  lines.push("Acentos y símbolos:");
  lines.push("áéíóú ÁÉÍÓÚ ñÑ üÜ ¿? ¡! º ª");
  lines.push("0123456789 $ # % & * / ( ) - +");
  lines.push(divider("-", cols));
  lines.push(boldLines(padLine("TOTAL DE PRUEBA:", formatCurrency(1250, "CUP", targetRates), cols)));
  lines.push(divider("=", cols));
  lines.push(centerText("¡Impresora configurada con éxito!", cols));
  lines.push(centerText("Si ves signos raros en vez de acentos, desactiva «Acentos» en la impresora.", cols));
  lines.push("");
  return lines.join("\n");
}
