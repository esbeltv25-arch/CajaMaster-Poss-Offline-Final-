/**
 * Payment lines of a sale receipt, shared by the screen, PDF, WhatsApp, Telegram and printer, so all of
 * them say the same:
 *  - the total label depends on the state: «TOTAL PAGADO», «TOTAL A PAGAR» (payment still pending) or
 *    «TOTAL ANULADO» (annulled sale);
 *  - a mixed payment shows its two parts (cash + transfer) instead of «Efectivo entregado / Cambio 0»;
 *  - an annulled sale does not thank the customer for the purchase.
 */
import type { Sale } from "../types";
import { saleCashPart } from "./annulments";

type ReceiptSale = Pick<Sale, "paymentMethod" | "paymentStatus" | "total" | "cashPaid" | "change"> & { estado_pago?: Sale["estado_pago"] };

const status = (s: ReceiptSale) => s.paymentStatus || s.estado_pago || "COMPLETADO";

export function isAnnulledSale(s: ReceiptSale): boolean {
  return status(s) === "CANCELADO";
}

export function receiptTotalLabel(s: ReceiptSale): string {
  const st = status(s);
  if (st === "CANCELADO") return "TOTAL ANULADO";
  if (st === "PENDIENTE") return "TOTAL A PAGAR";
  return "TOTAL PAGADO";
}

export type ReceiptPaymentLine = { label: string; amount: number; note?: string; strong?: boolean };

/** Cash / transfer breakdown under the total. Empty when there is nothing useful to add. */
export function receiptPaymentLines(s: ReceiptSale): ReceiptPaymentLine[] {
  const total = Number(s.total) || 0;
  if (s.paymentMethod === "mixed") {
    const cash = saleCashPart(s);
    const transfer = Math.max(0, Math.round((total - cash) * 100) / 100);
    if (cash <= 0 || transfer <= 0) return [];
    const pending = status(s) === "PENDIENTE";
    return [
      { label: "Pagado en efectivo", amount: cash },
      { label: "Por transferencia", amount: transfer, note: pending ? "pendiente" : undefined },
    ];
  }
  // A cash sale still pending (delivery handed over unpaid) has not received any money yet
  if (s.paymentMethod === "cash" && status(s) === "PENDIENTE") return [{ label: "Por cobrar al entregar", amount: total, strong: true }];
  if (s.paymentMethod === "cash" && typeof s.cashPaid === "number" && s.cashPaid > 0) {
    return [
      { label: "Efectivo entregado", amount: s.cashPaid },
      { label: "Cambio devuelto", amount: Number(s.change) || 0, strong: true },
    ];
  }
  return [];
}

/** Closing line of the receipt: the business message, or a warning for an annulled sale. */
export function receiptFooterText(s: ReceiptSale, businessMessage?: string): string {
  if (isAnnulledSale(s)) return "Venta anulada: este ticket no vale como comprobante de pago.";
  return businessMessage || "¡Gracias por su compra!";
}
