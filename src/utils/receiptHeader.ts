/**
 * Company and fiscal data printed at the top of every receipt, the same on the screen, PDF,
 * WhatsApp, Telegram and the thermal printer.
 */
import type { BusinessInfo } from "../types";
import { getFiscalRegimeLabel } from "../store";

export type ReceiptHeaderLine = { key: string; label: string; value: string };

export function receiptHeaderLines(biz: BusinessInfo, regime: string = safeRegime()): ReceiptHeaderLine[] {
  const t = (v?: string) => (v || "").trim();
  const out: ReceiptHeaderLine[] = [];
  if (t(biz.owner)) out.push({ key: "owner", label: "Titular", value: t(biz.owner) });
  if (t(biz.taxId)) out.push({ key: "nit", label: "NIT", value: t(biz.taxId) });
  if (t(biz.licenseNumber)) out.push({ key: "license", label: "Licencia", value: t(biz.licenseNumber) });
  if (t(biz.bankAccount)) out.push({ key: "account", label: "Cta. fiscal", value: t(biz.bankAccount) });
  if (regime) out.push({ key: "regime", label: "Régimen", value: regime });
  if (t(biz.address)) out.push({ key: "address", label: "Dirección", value: t(biz.address) });
  if (t(biz.phone)) out.push({ key: "phone", label: "Tel", value: t(biz.phone) });
  if (t(biz.email)) out.push({ key: "email", label: "Correo", value: t(biz.email) });
  if (t(biz.website)) out.push({ key: "web", label: "Web", value: t(biz.website) });
  return out;
}

function safeRegime(): string {
  try {
    return getFiscalRegimeLabel();
  } catch {
    return "";
  }
}

/** «Label: value» strings. */
export function receiptHeaderText(biz: BusinessInfo): string[] {
  return receiptHeaderLines(biz).map((l) => `${l.label}: ${l.value}`);
}

/** Only the fiscal identification (Titular, NIT, Licencia, Cta. fiscal), for reports (Z, IPV, RIG). */
export function fiscalIdLines(biz: BusinessInfo | undefined | null): ReceiptHeaderLine[] {
  if (!biz) return [];
  const keys = new Set(["owner", "nit", "license", "account"]);
  return receiptHeaderLines(biz, "").filter((l) => keys.has(l.key));
}

/** «Titular: X · NIT: Y · Licencia: Z · Cta. fiscal: W» (empty string when nothing is filled in). */
export function fiscalIdText(biz: BusinessInfo | undefined | null, sep = " · "): string {
  return fiscalIdLines(biz).map((l) => `${l.label}: ${l.value}`).join(sep);
}
