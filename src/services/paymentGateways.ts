/**
 * Digital payments in Cuba (Transfermóvil / EnZona).
 *
 * There is no public API to start a payment from a third-party app. The real
 * flow at the counter is:
 *   - «Pago en Línea»: the merchant shows its QR (issued by the bank for the
 *     business); the customer scans it with Transfermóvil, types the amount
 *     and pays. The customer gets a bonus and there is no limit.
 *   - «Transferencia»: the QR carries the card and the confirmation phone;
 *     if the customer cannot scan, the cashier dictates both.
 *   - The merchant receives an SMS with the transaction number, and the
 *     cashier writes it down on the sale.
 *
 * QR formats (read from real examples):
 *   Transferencia : TRANSFERMOVIL_ETECSA,TRANSFERENCIA,<card 16>,<phone 8>,
 *   Pago en Línea : {"id_transaccion":"ESTATICO","importe":"0","moneda":"CUP",
 *                    "numero_proveedor":"22559","version":"5","titulo":"..."}
 * The Pago en Línea QR is issued by the bank for the business, so we never
 * build one: the merchant scans/uploads theirs and we show it unchanged.
 */

export interface PaymentGatewayConfig {
  transfermovil: {
    /** Card that receives the transfers (16 digits). */
    merchantCard: string;
    /** Mobile number that receives the confirmation SMS (8 digits). */
    merchantPhone: string;
    /** Raw text of the business «Pago en Línea» QR, if any. */
    onlineQr: string;
    enabled: boolean;
  };
  enzona: {
    /** Raw text of the business EnZona QR, if any. */
    qr: string;
    enabled: boolean;
  };
}

export const DEFAULT_GATEWAY_CONFIG: PaymentGatewayConfig = {
  transfermovil: { merchantCard: "", merchantPhone: "", onlineQr: "", enabled: true },
  enzona: { qr: "", enabled: true },
};

const GATEWAY_STORAGE_KEY = "cajamaster_gateway_config_v1";
/** Placeholder values shipped by older versions: never show them as real data. */
const LEGACY_FAKE = new Set(["52000000", "9200000000000000"]);

export function getGatewayConfig(): PaymentGatewayConfig {
  const cfg: PaymentGatewayConfig = JSON.parse(JSON.stringify(DEFAULT_GATEWAY_CONFIG));
  try {
    const raw = localStorage.getItem(GATEWAY_STORAGE_KEY);
    if (!raw) return cfg;
    const parsed = JSON.parse(raw) || {};
    const tm = parsed.transfermovil || {};
    const ez = parsed.enzona || {};
    cfg.transfermovil.merchantCard = typeof tm.merchantCard === "string" && !LEGACY_FAKE.has(tm.merchantCard) ? tm.merchantCard : "";
    cfg.transfermovil.merchantPhone = typeof tm.merchantPhone === "string" && !LEGACY_FAKE.has(tm.merchantPhone) ? tm.merchantPhone : "";
    cfg.transfermovil.onlineQr = typeof tm.onlineQr === "string" ? tm.onlineQr : "";
    if (typeof tm.enabled === "boolean") cfg.transfermovil.enabled = tm.enabled;
    cfg.enzona.qr = typeof ez.qr === "string" ? ez.qr : "";
    if (typeof ez.enabled === "boolean") cfg.enzona.enabled = ez.enabled;
  } catch (e) {
    console.error("Error reading gateway config:", e);
  }
  return cfg;
}

export function saveGatewayConfig(cfg: PaymentGatewayConfig): void {
  try {
    localStorage.setItem(GATEWAY_STORAGE_KEY, JSON.stringify(cfg));
    window.dispatchEvent(new Event("cajamaster-gateways-changed"));
  } catch (e) {
    console.error("Error saving gateway config:", e);
  }
}

export const onlyDigits = (s: string) => (s || "").replace(/\D/g, "");

export function isValidCard(card: string): boolean {
  return /^\d{16}$/.test(onlyDigits(card));
}

export function normalizeMobile(phone: string): string {
  let d = onlyDigits(phone);
  if (d.length === 10 && d.startsWith("53")) d = d.slice(2);
  return d;
}

export function isValidCubanMobile(phone: string): boolean {
  return /^[56]\d{7}$/.test(normalizeMobile(phone));
}

/** 9204 5678 9012 3456 */
export function formatCard(card: string): string {
  return onlyDigits(card).replace(/(\d{4})(?=\d)/g, "$1 ");
}

/** Text of a Transfermóvil «Transferencia» QR. */
export function buildTransferQrText(card: string, phone: string): string {
  return `TRANSFERMOVIL_ETECSA,TRANSFERENCIA,${onlyDigits(card)},${normalizeMobile(phone)},`;
}

export interface TransferQrInfo {
  kind: "transferencia";
  card: string;
  phone: string;
}

export interface OnlineQrInfo {
  kind: "pago_en_linea";
  providerNumber: string;
  title: string;
  currency: string;
  isStatic: boolean;
}

export type TransfermovilQrInfo = TransferQrInfo | OnlineQrInfo;

/** Recognises the two Transfermóvil QR kinds; null for anything else. */
export function parseTransfermovilQr(text: string): TransfermovilQrInfo | null {
  const t = (text || "").trim();
  if (!t) return null;
  if (/^TRANSFERMOVIL_ETECSA,TRANSFERENCIA,/i.test(t)) {
    const parts = t.split(",");
    return { kind: "transferencia", card: onlyDigits(parts[2] || ""), phone: onlyDigits(parts[3] || "") };
  }
  if (t.startsWith("{")) {
    try {
      const j = JSON.parse(t);
      if (j && (j.numero_proveedor !== undefined || j.id_transaccion !== undefined)) {
        return {
          kind: "pago_en_linea",
          providerNumber: String(j.numero_proveedor ?? ""),
          title: String(j.titulo ?? ""),
          currency: String(j.moneda ?? "CUP"),
          isStatic: String(j.id_transaccion ?? "").toUpperCase() === "ESTATICO",
        };
      }
    } catch {
      /* not JSON */
    }
  }
  return null;
}

/** Reads a QR from an image file (photo or screenshot). */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("No se pudo abrir la imagen"));
      i.src = url;
    });
    // Several sizes and the left/right halves (promo images often show two QRs).
    for (const scale of [1, 0.6, 1.6]) {
      for (const part of ["all", "left", "right"] as const) {
        const base = Math.min(1, 1600 / Math.max(img.width, img.height)) * scale;
        const sx = part === "right" ? img.width / 2 : 0;
        const sw = part === "all" ? img.width : img.width / 2;
        const w = Math.max(1, Math.round(sw * base));
        const h = Math.max(1, Math.round(img.height * base));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) continue;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, sx, 0, sw, img.height, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h);
        const res = jsQR(data.data, w, h, { inversionAttempts: "attemptBoth" });
        if (res?.data) return res.data;
      }
    }
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Data URL of a QR image for on-screen display. */
export async function qrTextToDataUrl(text: string, size = 360): Promise<string> {
  const QR = (await import("qrcode")).default;
  return QR.toDataURL(text, { errorCorrectionLevel: "M", margin: 2, width: size });
}

/** Normalises the SMS transaction number typed by the cashier. */
export function cleanTransactionId(s: string): string {
  return (s || "").replace(/\s+/g, "").replace(/[^0-9A-Za-z\-_.]/g, "").slice(0, 40);
}
