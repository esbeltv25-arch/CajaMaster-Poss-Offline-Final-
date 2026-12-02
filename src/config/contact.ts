/**
 * CajaMaster sales contact: where license and «CajaMaster IA» requests are sent.
 * The same data is on the website (web/index.html) and at the end of the promo videos.
 */
import { openExternalUrl } from "../utils/nativeBridge";

export const SALES_WHATSAPP = "32488249002"; // +32 488 24 90 02 (country code, digits only)
export const SALES_TELEGRAM = "CajaMaster"; // @CajaMaster (personal account, to talk to a person)
export const SALES_TELEGRAM_BOT = "CajaMaster_POSBot"; // @CajaMaster_POSBot (answers at once)
export const SALES_EMAIL = "contacto@cajamasterpos.com";
export const SALES_WEBSITE = "https://cajamasterpos.com";

/** Opens WhatsApp with the CajaMaster sales number and the message already written. */
export function contactSalesWhatsApp(text: string): void {
  void openExternalUrl(`https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}`);
}

/**
 * Opens the CajaMaster bot in Telegram. The bot answers at once and tells the owner.
 * `start` tells the bot what the customer wants: «lic_<device ID>», «ia_<device ID>», «prueba»…
 * (only letters, digits, «_» and «-», up to 64 characters).
 */
export function contactSalesTelegram(start: string): void {
  const param = String(start || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
  void openExternalUrl(`https://t.me/${SALES_TELEGRAM_BOT}${param ? `?start=${param}` : ""}`);
}
