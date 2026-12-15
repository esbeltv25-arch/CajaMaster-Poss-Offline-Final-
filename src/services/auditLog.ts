/**
 * Registro de auditoría (who did what and when) for sensitive operations: annulled sales,
 * price changes, deleted products, stock adjustments and losses, cash closings, edited or deleted
 * expenses, changes to the business data, backups restored and data resets.
 *
 * Append-only and chained: every entry stores the SHA-256 of the previous one, so editing or
 * removing an entry in the middle is detected by verifyAuditChain(). It lives in its own storage
 * key (not in the business state), so restoring a backup or resetting the data does not erase it.
 */
import { sha256 } from "@noble/hashes/sha256";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

const KEY = "cajamaster_audit_v1";
const MAX = 20000; // the oldest entries are dropped beyond this (the chain keeps its anchor)

export type AuditAction =
  | "venta_anulada"
  | "precio_cambiado"
  | "producto_creado"
  | "producto_eliminado"
  | "stock_ajustado"
  | "merma"
  | "cierre_caja"
  | "gasto_editado"
  | "gasto_eliminado"
  | "datos_negocio"
  | "copia_restaurada"
  | "datos_reiniciados"
  | "perfil_fiscal"
  | "usuario_creado"
  | "usuario_eliminado"
  | "pin_cambiado"
  | "pin_bloqueado";

export const AUDIT_LABELS: Record<AuditAction, string> = {
  venta_anulada: "Venta anulada",
  precio_cambiado: "Cambio de precio/costo",
  producto_creado: "Producto creado",
  producto_eliminado: "Producto eliminado",
  stock_ajustado: "Ajuste de existencias",
  merma: "Merma / pérdida",
  cierre_caja: "Cierre de caja",
  gasto_editado: "Gasto modificado",
  gasto_eliminado: "Gasto eliminado",
  datos_negocio: "Datos del negocio cambiados",
  copia_restaurada: "Copia de seguridad restaurada",
  datos_reiniciados: "Datos reiniciados",
  perfil_fiscal: "Perfil fiscal cambiado",
  usuario_creado: "Usuario creado",
  usuario_eliminado: "Usuario eliminado",
  pin_cambiado: "PIN cambiado",
  pin_bloqueado: "PIN: demasiados intentos",
};

/** "2026-12-15" → "15/12/2026" (dates inside the audit details, as in the rest of the app). */
export function auditDay(isoDay: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDay || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(isoDay || "");
}

export interface AuditEntry {
  seq: number;
  ts: number;
  user: string;
  device: string;
  action: AuditAction;
  detail: string;
  prev: string; // hash of the previous entry ("" for the first one ever)
  hash: string;
}

function read(): AuditEntry[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const hashOf = (e: Omit<AuditEntry, "hash">) =>
  bytesToHex(sha256(utf8ToBytes(JSON.stringify([e.seq, e.ts, e.user, e.device, e.action, e.detail, e.prev]))));

export function logAudit(action: AuditAction, detail: string, user = "—"): void {
  try {
    const list = read();
    const last = list[list.length - 1];
    let device = "";
    try {
      device = localStorage.getItem("cajamaster_device_id") || "";
    } catch {
      /* ignore */
    }
    const base = { seq: last ? last.seq + 1 : 1, ts: Date.now(), user: user || "—", device, action, detail: String(detail).slice(0, 500), prev: last ? last.hash : "" };
    list.push({ ...base, hash: hashOf(base) });
    localStorage.setItem(KEY, JSON.stringify(list.length > MAX ? list.slice(list.length - MAX) : list));
  } catch (e) {
    console.warn("[AUDITORÍA] No se pudo registrar", e);
  }
}

export function getAuditLog(): AuditEntry[] {
  return read();
}

/** ok = nothing edited or removed. brokenAt = sequence number of the first entry that does not match. */
export function verifyAuditChain(list = read()): { ok: boolean; brokenAt?: number; count: number } {
  for (let i = 0; i < list.length; i++) {
    const e = list[i];
    const { hash, ...rest } = e;
    if (hashOf(rest) !== hash) return { ok: false, brokenAt: e.seq, count: list.length };
    if (i > 0 && (e.prev !== list[i - 1].hash || e.seq !== list[i - 1].seq + 1)) return { ok: false, brokenAt: e.seq, count: list.length };
  }
  return { ok: true, count: list.length };
}

const q = (v: string) => `"${String(v).replace(/"/g, '""')}"`;

export function auditToCsv(list = read()): string {
  const rows = [["N.º", "Fecha", "Hora", "Usuario", "Equipo", "Operación", "Detalle", "Huella (SHA-256)"].map(q).join(",")];
  for (const e of list) {
    const d = new Date(e.ts);
    rows.push(
      [
        String(e.seq),
        d.toLocaleDateString("es-ES"),
        d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        e.user,
        e.device,
        AUDIT_LABELS[e.action] || e.action,
        e.detail,
        e.hash.slice(0, 16),
      ]
        .map(q)
        .join(",")
    );
  }
  return rows.join("\n");
}
