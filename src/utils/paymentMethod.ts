/** Spanish name of a payment method, the same on the screen, PDF, WhatsApp, Telegram and printer. */
const LABELS: Record<string, string> = {
  cash: "Efectivo",
  transfermovil: "Transfermóvil",
  enzona: "EnZona",
  transfer: "Transferencia",
  mixed: "Mixto",
};

export function paymentMethodLabel(method: string | undefined | null, upper = false): string {
  const key = String(method || "").toLowerCase();
  const label = LABELS[key] || (key ? key.charAt(0).toUpperCase() + key.slice(1) : "—");
  return upper ? label.toUpperCase() : label;
}
