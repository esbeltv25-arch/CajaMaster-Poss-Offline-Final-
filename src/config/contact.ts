/**
 * CajaMaster sales contact: where license and «CajaMaster IA» requests are sent.
 * The same data is on the website (web/index.html) and at the end of the promo videos.
 */
import { openExternalUrl } from "../utils/nativeBridge";

export const SALES_WHATSAPP = "32488249002"; // +32 488 24 90 02 (country code, digits only)
export const SALES_TELEGRAM = "CajaMaster"; // @CajaMaster
export const SALES_EMAIL = "contacto@cajamasterpos.com";
export const SALES_WEBSITE = "https://cajamasterpos.com";

/** Opens WhatsApp with the CajaMaster sales number and the message already written. */
export function contactSalesWhatsApp(text: string): void {
  void openExternalUrl(`https://wa.me/${SALES_WHATSAPP}?text=${encodeURIComponent(text)}`);
}

/** Opens the @CajaMaster chat in Telegram with the message already written. */
export function contactSalesTelegram(text: string): void {
  void openExternalUrl(`https://t.me/${SALES_TELEGRAM}?text=${encodeURIComponent(text)}`);
}
