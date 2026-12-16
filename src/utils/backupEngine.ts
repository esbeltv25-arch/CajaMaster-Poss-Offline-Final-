/**
 * Automated & Manual Daily Backup System for CajaMaster POS
 * Generates an exhaustive snapshot of the entire database:
 * - Products, prices, costs, barcodes, units and categories
 * - Sales, tickets, lines, payments and cashier signatures
 * - Stock movements, entries, transfers and inventory adjustments
 * - Warehouse vs. Store floor physical counts & balances
 * - Daily Closings (Arqueos Z) and financial cash audits
 * - Delivery orders, drivers, agencies and rates
 * - Business settings, taxonomy and licensing status
 * 
 * Capable of:
 * 1. Automatic triggered backup right upon Daily Closing registration
 * 2. On-demand backup anytime by the user
 * 3. Saving to Internal Storage (Capacitor Documents), Downloads, USB, Cloud or LocalStorage history
 */

import { AppState, DailyClosing, Product } from "../types";
import { isCapacitorNative, saveToInternalOrDownload } from "./fileStorage";
import { getExtra, putExtra } from "../services/stateStorage";
import { universalShare } from "./universalShare";
import { getOtaConfig } from "../services/otaUpdateService";

export interface BackupMetadata {
  id: string;
  timestamp: number;
  dateStr: string;
  filename: string;
  triggeredBy: "DAILY_CLOSING_AUTO" | "MANUAL_USER" | "SCHEDULED" | "PRE_RESTORE";
  closingId?: string;
  totalProducts: number;
  totalSales: number;
  totalMovements: number;
  totalClosings: number;
  inventoryUnits: number;
  inventoryTotalCost: number;
  inventoryTotalValue: number;
  /** Since format 2 (app 1.6.25) */
  totalExpenses?: number;
  totalUsers?: number;
  totalAuditEntries?: number;
  totalPhotos?: number;
  appVersion?: string;
}

export interface FullBackupPayload {
  version: string;
  /** 2 = includes `settings` (users, PINs, audit log, printers…). Missing = older copy. */
  format?: number;
  kind?: "full";
  appName: string;
  system: string;
  metadata: BackupMetadata;
  snapshot: AppState;
  /** Device settings that live outside the main state, as raw localStorage strings. */
  settings?: Record<string, string>;
}

/**
 * Settings kept outside the main state that a full copy must carry so the business
 * works the same on another phone. Deliberately NOT included: the license and device id
 * (bound to each phone), the open shift/lock state, the sync room key, payment gateway
 * and AI keys (secrets), drafts and the cart.
 */
export const BACKUP_SETTINGS_KEYS = [
  "cajamaster_users_v1", // users, roles and PIN hashes
  "cajamaster_lock_settings_v1", // screen lock
  "cajamaster_audit_v1", // audit log (hash chain)
  "cajamaster_printer_config_v2", // printers
  "cajamaster_auto_backup_config_v1", // automatic backups
  "cajamaster_ipue_custom_settings_v8", // IPV report settings
  "cajamaster_notif_config", // notifications
  "cajamaster_gateway_config_v1", // Transfermóvil / EnZona collection details
] as const;

const USERS_KEY = "cajamaster_users_v1";
const AUDIT_KEY = "cajamaster_audit_v1";
const SESSION_KEYS = ["cajamaster_session_v1", "cajamaster_locked_v1", "cajamaster_last_activity_v1", "cajamaster_pin_guard_v1"];

/** Reads the device settings to put into a full copy. */
export function collectBackupSettings(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    if (typeof localStorage === "undefined") return out;
    for (const k of BACKUP_SETTINGS_KEYS) {
      const v = localStorage.getItem(k);
      if (v !== null) out[k] = v;
    }
  } catch {}
  return out;
}

const jsonLen = (raw: string | undefined): number => {
  if (!raw) return 0;
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v.length : 0;
  } catch {
    return 0;
  }
};

/**
 * Writes the device settings of a full copy so the phone ends up exactly as the copy:
 * keys in the copy are written, and keys the copy does NOT have are removed (e.g. a copy
 * made when the business had no users leaves the phone without users, instead of keeping
 * the users of whatever was restored before). The open shift is always closed so the app
 * asks who starts it (or opens straight away when there are no users).
 * Copies from versions before 1.6.25 carry no `settings` at all: then nothing is touched.
 */
export function applyBackupSettings(settings: Record<string, string> | undefined): void {
  if (!settings || typeof localStorage === "undefined") return;
  for (const k of BACKUP_SETTINGS_KEYS) {
    const v = settings[k];
    try {
      if (typeof v !== "string") {
        localStorage.removeItem(k);
        continue;
      }
      JSON.parse(v); // never write garbage
      localStorage.setItem(k, v);
    } catch {}
  }
  for (const k of SESSION_KEYS) {
    try {
      localStorage.removeItem(k);
    } catch {}
  }
}

export interface BackupSummary {
  createdAt: number | null;
  appVersion: string;
  businessName: string;
  products: number;
  sales: number;
  closings: number;
  expenses: number;
  movements: number;
  photos: number;
  /** null = the copy is from an older version and does not carry users / audit log */
  users: number | null;
  auditEntries: number | null;
  hasSettings: boolean;
}

export interface ParsedBackup {
  snapshot: AppState;
  settings?: Record<string, string>;
  summary: BackupSummary;
}

const countPhotos = (st: any): number =>
  (Array.isArray(st?.products) ? st.products.filter((p: any) => typeof p?.image === "string" && p.image.startsWith("data:")).length : 0) +
  (Array.isArray(st?.expenses) ? st.expenses.filter((e: any) => typeof e?.receiptImage === "string" && e.receiptImage.startsWith("data:")).length : 0);

const len = (v: any) => (Array.isArray(v) ? v.length : 0);

/**
 * Checks that a file is a FULL CajaMaster copy and reads it. Partial exports (only
 * inventory, only sales, «Productos y Ventas») are refused: restoring them would wipe
 * the data they do not contain.
 */
export function parseBackupFile(raw: string): { ok: true; backup: ParsedBackup } | { ok: false; error: string } {
  let parsed: any;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: "Este archivo no es una copia de seguridad de CajaMaster (no se puede leer como JSON). Elige un archivo «CajaMaster_Respaldo_….json»." };
  }
  const PARTIAL =
    "Este archivo es una exportación parcial, no una copia total: restaurarlo borraría los datos que no contiene (gastos, movimientos, datos del negocio…). Elige un archivo «CajaMaster_Respaldo_….json» creado con «Respaldo Total del Sistema».";
  if (Array.isArray(parsed)) return { ok: false, error: PARTIAL };
  if (!parsed || typeof parsed !== "object") return { ok: false, error: "El archivo está vacío o no tiene el formato de una copia de CajaMaster." };

  let snapshot: any = null;
  let createdAt: number | null = null;
  let appVersion = "";
  if (parsed.snapshot && typeof parsed.snapshot === "object") {
    // Gestor de Respaldos (all versions)
    snapshot = parsed.snapshot;
    createdAt = Number(parsed.metadata?.timestamp) || null;
    appVersion = parsed.metadata?.appVersion || "";
  } else if (parsed._app && !parsed._type && Array.isArray(parsed.products)) {
    // Old «Exportar copia» of Ajustes (whole state at top level)
    snapshot = parsed;
    createdAt = parsed._exportedAt ? Date.parse(parsed._exportedAt) || null : null;
    appVersion = parsed._version || "";
  } else if (parsed.inventoryMovements || parsed.inventorySummary || parsed._type) {
    return { ok: false, error: PARTIAL };
  } else if (Array.isArray(parsed.products) && parsed.business && parsed.rates) {
    // Bare state
    snapshot = parsed;
  }
  if (!snapshot || !Array.isArray(snapshot.products)) {
    return { ok: false, error: "El archivo no tiene el formato de una copia total de CajaMaster." };
  }
  if (snapshot.sales !== undefined && !Array.isArray(snapshot.sales)) {
    return { ok: false, error: "La copia está dañada: la lista de ventas no es válida." };
  }

  const settings: Record<string, string> | undefined =
    parsed.settings && typeof parsed.settings === "object" ? parsed.settings : undefined;
  return {
    ok: true,
    backup: {
      snapshot,
      settings,
      summary: {
        createdAt,
        appVersion,
        businessName: snapshot.business?.name || "",
        products: len(snapshot.products),
        sales: len(snapshot.sales),
        closings: len(snapshot.closings),
        expenses: len(snapshot.expenses),
        movements: len(snapshot.movements),
        photos: countPhotos(snapshot),
        users: settings ? jsonLen(settings[USERS_KEY]) : null,
        auditEntries: settings ? jsonLen(settings[AUDIT_KEY]) : null,
        hasSettings: !!settings,
      },
    },
  };
}

const BACKUP_HISTORY_STORAGE_KEY = "cajamaster_backup_history_v1";
const AUTO_BACKUP_SETTINGS_KEY = "cajamaster_auto_backup_config_v1";

export interface AutoBackupSettings {
  autoBackupOnClosing: boolean; // Automático al hacer Arqueo / Cierre Z
  keepHistoryCount: number; // Cantidad de respaldos a retener (ej. 15)
  notifyOnSuccess: boolean;
  promptStorageDestination: boolean; // Si pregunta destino o guarda silenciosamente
}

export const DEFAULT_AUTO_BACKUP_SETTINGS: AutoBackupSettings = {
  autoBackupOnClosing: true,
  keepHistoryCount: 20,
  notifyOnSuccess: true,
  promptStorageDestination: false,
};

/**
 * Gets the current auto-backup configuration
 */
export function getAutoBackupSettings(): AutoBackupSettings {
  try {
    if (typeof localStorage === "undefined") return DEFAULT_AUTO_BACKUP_SETTINGS;
    const raw = localStorage.getItem(AUTO_BACKUP_SETTINGS_KEY);
    if (!raw) return DEFAULT_AUTO_BACKUP_SETTINGS;
    return { ...DEFAULT_AUTO_BACKUP_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_AUTO_BACKUP_SETTINGS;
  }
}

/**
 * Saves the auto-backup configuration
 */
export function saveAutoBackupSettings(settings: Partial<AutoBackupSettings>): AutoBackupSettings {
  const current = getAutoBackupSettings();
  const updated = { ...current, ...settings };
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(AUTO_BACKUP_SETTINGS_KEY, JSON.stringify(updated));
    }
  } catch (e) {
    console.error("Error saving auto backup settings:", e);
  }
  return updated;
}

/**
 * Calculates current inventory totals for the metadata
 */
function calculateInventorySummary(products: Product[]) {
  let units = 0;
  let totalCost = 0;
  let totalValue = 0;

  for (const p of products) {
    const qty = Math.max(0, p.stock || 0);
    units += qty;
    totalCost += qty * (p.cost || 0);
    totalValue += qty * (p.price || 0);
  }

  return {
    units,
    totalCost: Math.round(totalCost * 100) / 100,
    totalValue: Math.round(totalValue * 100) / 100,
  };
}

/**
 * Builds the exhaustive JSON backup payload from current state
 */
export function buildBackupPayload(
  state: AppState,
  triggeredBy: BackupMetadata["triggeredBy"] = "MANUAL_USER",
  closingId?: string
): FullBackupPayload {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const timeStr = now.toTimeString().slice(0, 8).replace(/:/g, "-");
  const suffix = triggeredBy === "DAILY_CLOSING_AUTO" ? "CierreZ" : triggeredBy === "PRE_RESTORE" ? "AntesDeRestaurar" : "Manual";
  const filename = `CajaMaster_Respaldo_${dateStr}_${timeStr}_${suffix}.json`;
  const inv = calculateInventorySummary(state.products || []);
  const settings = collectBackupSettings();

  const metadata: BackupMetadata = {
    id: `bk_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    timestamp: Date.now(),
    dateStr,
    filename,
    triggeredBy,
    closingId,
    totalProducts: state.products?.length || 0,
    totalSales: state.sales?.length || 0,
    totalMovements: state.movements?.length || 0,
    totalClosings: state.closings?.length || 0,
    inventoryUnits: inv.units,
    inventoryTotalCost: inv.totalCost,
    inventoryTotalValue: inv.totalValue,
    totalExpenses: state.expenses?.length || 0,
    totalUsers: jsonLen(settings[USERS_KEY]),
    totalAuditEntries: jsonLen(settings[AUDIT_KEY]),
    totalPhotos: countPhotos(state),
    appVersion: (() => {
      try {
        return getOtaConfig().installedVersion || "";
      } catch {
        return "";
      }
    })(),
  };

  return {
    version: "2.0",
    format: 2,
    kind: "full",
    appName: "CajaMaster POS",
    system: "Android / PWA Offline POS Engine",
    metadata,
    snapshot: state,
    settings,
  };
}

/**
 * Stores the backup metadata into local history for auditability
 */
export function recordBackupInHistory(meta: BackupMetadata): void {
  try {
    if (typeof localStorage === "undefined") return;
    const raw = localStorage.getItem(BACKUP_HISTORY_STORAGE_KEY);
    const history: BackupMetadata[] = raw ? JSON.parse(raw) : [];
    const settings = getAutoBackupSettings();

    const updated = [meta, ...history.filter((b) => b.id !== meta.id)].slice(0, settings.keepHistoryCount);
    localStorage.setItem(BACKUP_HISTORY_STORAGE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn("Error storing backup history:", err);
  }
}

/**
 * Gets the list of past backups recorded by the system
 */
export function getBackupHistory(): BackupMetadata[] {
  try {
    if (typeof localStorage === "undefined") return [];
    const raw = localStorage.getItem(BACKUP_HISTORY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

/**
 * Triggers an immediate automatic backup when a Daily Closing is registered.
 * Saves the JSON file to device Documents/Downloads and records metadata in history.
 */
export async function performAutomaticClosingBackup(
  state: AppState,
  closing: DailyClosing
): Promise<{ success: boolean; filename: string; message: string }> {
  const settings = getAutoBackupSettings();
  if (!settings.autoBackupOnClosing) {
    return {
      success: false,
      filename: "",
      message: "Respaldo automático desactivado en los ajustes.",
    };
  }

  try {
    const payload = buildBackupPayload(state, "DAILY_CLOSING_AUTO", closing.id);
    const jsonString = JSON.stringify(payload, null, 2);
    const blob = new Blob([jsonString], { type: "application/json" });

    // Guardar en almacenamiento interno / descargas del teléfono o PC
    await saveToInternalOrDownload(blob, payload.metadata.filename, { silent: true });
    recordBackupInHistory(payload.metadata);

    console.info(`[AutoBackup] Respaldo automático de cierre Z generado con éxito: ${payload.metadata.filename}`);

    return {
      success: true,
      filename: payload.metadata.filename,
      message: `Respaldo automático del Cierre Z guardado con éxito (${payload.metadata.totalProducts} productos, ${payload.metadata.totalSales} ventas).`,
    };
  } catch (err: any) {
    console.error("[AutoBackup] Error generando respaldo automático de cierre Z:", err);
    return {
      success: false,
      filename: "",
      message: "No se pudo guardar el respaldo automático: " + (err?.message || "error desconocido"),
    };
  }
}

/**
 * Exports products and sales explicitly as requested
 */
export function buildProductsAndSalesJson(state: AppState): {
  blob: Blob;
  filename: string;
  summary: { productsCount: number; salesCount: number };
} {
  const now = new Date();
  const dateStr = now.toISOString().slice(0, 10);
  const filename = `CajaMaster_Productos_y_Ventas_${dateStr}.json`;

  const payload = {
    appName: "CajaMaster POS",
    exportedAt: now.toISOString(),
    business: {
      name: state.business?.name || "CajaMaster POS",
      owner: state.business?.owner || "",
      taxId: state.business?.taxId || "",
    },
    inventorySummary: calculateInventorySummary(state.products || []),
    categories: state.categories || [],
    products: state.products || [],
    sales: state.sales || [],
    inventoryMovements: state.movements || [],
    closings: state.closings || [],
  };

  const jsonString = JSON.stringify(payload, null, 2);
  const blob = new Blob([jsonString], { type: "application/json" });

  return {
    blob,
    filename,
    summary: {
      productsCount: state.products?.length || 0,
      salesCount: state.sales?.length || 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Copy made automatically just before a restore, so a restore can be undone.
// ---------------------------------------------------------------------------
const PRE_RESTORE_KEY = "pre_restore_backup";

/**
 * Saves the current data before it is replaced: inside the app (for «Deshacer») and, on
 * the phone, also as a file in Documentos. Returns false if it could not be saved anywhere.
 */
export async function savePreRestoreCopy(state: AppState): Promise<{ saved: boolean; filename: string }> {
  const payload = buildBackupPayload(state, "PRE_RESTORE");
  const json = JSON.stringify(payload);
  let saved = false;
  try {
    await putExtra(PRE_RESTORE_KEY, json);
    saved = true;
  } catch (err) {
    console.warn("[Backup] No se pudo guardar la copia previa en la app:", err);
  }
  if (isCapacitorNative()) {
    try {
      await saveToInternalOrDownload(new Blob([json], { type: "application/json" }), payload.metadata.filename, { silent: true });
      saved = true;
    } catch (err) {
      console.warn("[Backup] No se pudo guardar la copia previa en Documentos:", err);
    }
  }
  if (saved) recordBackupInHistory(payload.metadata);
  return { saved, filename: payload.metadata.filename };
}

/** The copy saved before the last restore, if any. */
export async function getPreRestoreCopy(): Promise<ParsedBackup | null> {
  const raw = await getExtra(PRE_RESTORE_KEY);
  if (!raw) return null;
  const res = parseBackupFile(raw);
  return res.ok ? res.backup : null;
}
