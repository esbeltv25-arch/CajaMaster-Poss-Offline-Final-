import { useState, useEffect, useRef } from "react";
import { paymentMethodLabel } from "../utils/paymentMethod";
import { receiptTotalLabel, receiptPaymentLines, receiptFooterText } from "../utils/receiptPayment";
import { receiptHeaderLines, receiptHeaderText } from "../utils/receiptHeader";
import { motion } from "motion/react";
import {
  IconPrinter,
  IconCheck,
  IconReceipt,
  IconDownload,
  IconShare,
  IconWhatsApp,
  IconTelegram,
  IconBluetooth,
  IconWifi,
  IconUsb,
  IconEthernet,
  IconSliders,
} from "./Icons";
import { formatCurrency } from "../utils/currency";
import { useStore } from "../store";
import type { Sale, PrinterDevice } from "../types";
import { generateTicketPdf, buildTicketPdfPayload } from "../utils/pdfExport";
import {
  printSaleTicket,
  getDefaultPrinter,
  getPrinterSettings,
} from "../services/printerService";
import { PrinterSelectionModal } from "./PrinterSelectionModal";
import { StorageDestinationModal } from "./StorageDestinationModal";
import type { FileExportPayload } from "../utils/fileStorage";
import { openTelegramShare, generateTelegramTicketText } from "../utils/telegramSharing";
import { openWhatsAppUniversal, openTelegramUniversal } from "../utils/universalShare";
import jsPDF from "jspdf";

export interface ReceiptModalProps {
  sale: Sale;
  onClose: () => void;
  key?: string;
  /** Just charged: print automatically if «Imprimir automáticamente al cobrar» is on. */
  autoPrint?: boolean;
}

export function ReceiptModal({
  sale,
  onClose,
  autoPrint = false,
}: ReceiptModalProps) {
  const state = useStore();
  // The receipt shows the sale in the currency it was charged in, with the rate of that moment
  const saleCurrency = (sale as any)?.currency || "CUP";
  const saleRates =
    saleCurrency !== "CUP" && (sale as any)?.exchangeRate
      ? { ...state.rates, [saleCurrency]: (sale as any).exchangeRate }
      : state.rates;
  const biz = state.business;
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [ticketToast, setTicketToast] = useState<string | null>(null);
  const [showPrinterSelector, setShowPrinterSelector] = useState(false);
  const [storagePayload, setStoragePayload] = useState<FileExportPayload | null>(null);

  const handleGeneratePdf = async (preferShare = false) => {
    if (!preferShare) {
      try {
        setIsGeneratingPdf(true);
        const { payload } = buildTicketPdfPayload(sale, biz, state.rates);
        setStoragePayload(payload);
      } catch (err) {
        console.error("Error preparing ticket PDF:", err);
        setTicketToast("Error al compilar PDF.");
      } finally {
        setIsGeneratingPdf(false);
      }
      return;
    }
    try {
      setIsGeneratingPdf(true);
      const res = await generateTicketPdf(sale, biz, state.rates, preferShare);
      if (res.method === "share" && res.success) {
        setTicketToast("¡Ticket compartido!");
      }
    } catch (err) {
      console.error("Error generating ticket PDF:", err);
      setTicketToast("Error al compilar PDF.");
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setTicketToast(null), 3000);
    }
  };

  const handleWhatsAppText = () => {
    const ticketNum = sale.ticketNumber || String(sale.id).slice(-4);
    const dateStr = new Date(sale.ts).toLocaleString("es-ES", {
      dateStyle: "short",
      timeStyle: "short",
    });
    let text = `🧾 *${(biz.name || "CAJAMASTER POS").toUpperCase()}*\n`;
    if (biz.headerSubtitle) text += `${biz.headerSubtitle}\n`;
    receiptHeaderText(biz).forEach((l) => (text += `${l}\n`));
    text += `\n*Comprobante de Venta #${ticketNum}*\n`;
    text += `📅 ${dateStr}\n`;
    if ((sale as any).sellerName) text += `👤 Atendido por: ${(sale as any).sellerName}\n`;
    if (sale.paymentStatus === "CANCELADO" && sale.annulledAt) {
      text += `\n❌ *VENTA ANULADA* (${new Date(sale.annulledAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })})\n`;
      if (sale.annulReason) text += `Motivo: ${sale.annulReason}\n`;
    }
    text += `\n`;
    text += `*Artículos:*\n`;
    sale.items.forEach((it) => {
      text += `• ${it.qty} ${it.unit || "u"} x ${it.name} = ${formatCurrency(it.qty * it.price, saleCurrency, saleRates)}\n`;
    });
    text += `\n*${receiptTotalLabel(sale)}:* ${formatCurrency(sale.total, saleCurrency, saleRates)}\n`;
    text += `Método: ${paymentMethodLabel(sale.paymentMethod)}\n`;
    receiptPaymentLines(sale).forEach((l) => (text += `${l.label}: ${formatCurrency(l.amount, saleCurrency, saleRates)}${l.note ? ` (${l.note})` : ""}\n`));
    if (sale.gatewayReference) {
      text += `Ref: ${sale.gatewayReference}\n`;
    }
    text += `\n_${receiptFooterText(sale, biz.footerMessage)}_`;

    openWhatsAppUniversal(text);
  };

  const handleTelegramText = () => {
    const text = generateTelegramTicketText(sale, biz, state.rates);
    openTelegramUniversal(text);
  };

  const handleExecutePrint = async (printer?: PrinterDevice) => {
    const settings = getPrinterSettings();
    const target = printer || getDefaultPrinter();

    // If no printer or user preference is to always choose and no specific printer was given
    if (!target && settings.autoOpenSelectorIfNoDefault) {
      setShowPrinterSelector(true);
      return;
    }

    let toastMs = 3500;
    try {
      setIsPrinting(true);
      const res = await printSaleTicket(sale, biz, state.rates, target);
      setTicketToast(res.message);
      if (!res.success) toastMs = 8000;
    } catch (err: any) {
      console.warn("Print receipt error:", err);
      setTicketToast(err.message || "Error al procesar la impresión.");
    } finally {
      setIsPrinting(false);
      setTimeout(() => setTicketToast(null), toastMs);
    }
  };

  // «Imprimir automáticamente al cobrar»: only direct printers (Bluetooth / Wi-Fi / LAN),
  // never the system dialog, so charging is not interrupted by a print screen.
  const autoPrintDone = useRef(false);
  useEffect(() => {
    if (!autoPrint || autoPrintDone.current) return;
    autoPrintDone.current = true;
    const settings = getPrinterSettings();
    const target = getDefaultPrinter();
    if (!settings.autoPrintOnFinishSale || !target) return;
    if (!["bluetooth", "wifi", "ethernet"].includes(target.connectionType)) return;
    handleExecutePrint(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrint]);

  const currentDefaultPrinter = getDefaultPrinter();

  const formattedDate = new Date(sale.ts).toLocaleString("es-ES", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  return (
    <>
      <motion.div
        id="receipt-modal-backdrop"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 print:bg-white print:p-0 print:static"
        onClick={onClose}
      >
        <motion.div
          initial={{ scale: 0.9, opacity: 0, y: 15 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.9, opacity: 0, y: 15 }}
          transition={{ type: "spring", damping: 25, stiffness: 350 }}
          className="bg-white rounded-3xl w-full max-w-sm overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[calc(92vh/var(--app-scale,1))] print:max-w-none print:shadow-none print:border-none print:rounded-none"
          onClick={(e) => e.stopPropagation()}
        >
          {/* Modal Toolbar (hidden on print) */}
          <div className="p-3 bg-slate-900 text-white flex items-center justify-between print:hidden shrink-0">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-xl bg-amber-400 text-slate-950 flex items-center justify-center font-bold shrink-0">
                <IconReceipt size={16} />
              </div>
              <div>
                <span className="font-extrabold text-xs block leading-tight">{sale.paymentStatus === "CANCELADO" ? "Venta anulada" : "Venta Finalizada"}</span>
                <span className="text-[10px] text-amber-300 font-bold block">
                  Ticket #{sale.ticketNumber || String(sale.id).slice(-4)}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => handleGeneratePdf(false)}
                disabled={isGeneratingPdf}
                className="px-2 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-1 shadow-sm transition cursor-pointer active:scale-95 shrink-0"
                title="Descargar Ticket en PDF"
              >
                {isGeneratingPdf ? (
                  <div className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <IconDownload size={13} />
                )}
                <span className="hidden xs:inline">PDF</span>
              </button>

              {/* Combined Print Button with quick manager dropdown */}
              <div className="flex items-center bg-slate-800 rounded-xl overflow-hidden shadow-sm border border-slate-700 shrink-0">
                <button
                  onClick={() => handleExecutePrint()}
                  disabled={isPrinting}
                  className="px-2 sm:px-2.5 py-1.5 hover:bg-slate-700 text-white font-black text-xs flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                  title={`Imprimir ticket en ${currentDefaultPrinter?.name || "impresora predeterminada"}`}
                >
                  <IconPrinter size={13} />
                  <span className="hidden xs:inline">{isPrinting ? "..." : "Imprimir"}</span>
                </button>
                <button
                  onClick={() => setShowPrinterSelector(true)}
                  className="px-1.5 py-1.5 hover:bg-slate-700 text-slate-300 hover:text-white transition cursor-pointer border-l border-slate-700"
                  title="Cambiar impresora o configurar Bluetooth/Wi-Fi/USB"
                >
                  <IconSliders size={12} />
                </button>
              </div>

              <button
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center font-bold text-xs cursor-pointer transition shrink-0"
                title="Cerrar"
              >
                ✕
              </button>
            </div>
          </div>

        {/* Quick Action Share Bar */}
        <div className="p-2 bg-slate-100 border-b border-slate-200 print:hidden grid grid-cols-3 gap-1.5 shrink-0">
          <button
            onClick={() => handleGeneratePdf(true)}
            disabled={isGeneratingPdf}
            className="py-1.5 px-2 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Compartir PDF del Ticket vía Sistema Operativo"
          >
            <IconShare size={13} className="shrink-0" />
            <span className="truncate">PDF</span>
          </button>
          <button
            onClick={handleWhatsAppText}
            className="py-1.5 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Enviar Comprobante por WhatsApp"
          >
            <IconWhatsApp size={13} className="shrink-0" />
            <span className="truncate">WhatsApp</span>
          </button>
          <button
            onClick={handleTelegramText}
            className="py-1.5 px-2 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Enviar Comprobante por Telegram"
          >
            <IconTelegram size={13} className="shrink-0" />
            <span className="truncate">Telegram</span>
          </button>
        </div>

        {ticketToast && (
          <div className="bg-amber-400 text-slate-950 font-black text-xs px-3 py-1.5 flex items-center justify-between animate-pop">
            <span>{ticketToast}</span>
            <button onClick={() => setTicketToast(null)} className="font-bold">✕</button>
          </div>
        )}

        {/* Printable Ticket Body */}
        <div className="receipt-paper keep-light p-5 overflow-y-auto bg-[#FFFDF9] font-mono text-slate-900 text-xs space-y-3.5 flex-1 min-h-0">
          {/* Header */}
          <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-3">
            <div className="font-black text-base tracking-wider uppercase text-slate-950">
              {biz.name || "CAJAMASTER POS"}
            </div>
            {biz.headerSubtitle && <div className="text-[10.5px] text-slate-600 font-sans italic">{biz.headerSubtitle}</div>}
            <div className="text-[10px] text-slate-600 font-sans leading-snug" id="receipt-fiscal">
              {receiptHeaderLines(biz).map((l) => (
                <div key={l.key} data-receipt-line={l.key}>
                  {l.key === "address" ? l.value : `${l.label}: ${l.value}`}
                </div>
              ))}
            </div>
            {sale.paymentStatus === "CANCELADO" && sale.annulledAt && (
              <div className="mt-1 rounded-lg border-2 border-rose-500 text-rose-600 font-black text-[11px] py-1 font-sans" id="receipt-annulled">
                VENTA ANULADA · {new Date(sale.annulledAt).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" })} · {sale.annulledBy}
                <div className="font-semibold text-[10px]">Motivo: {sale.annulReason}</div>
              </div>
            )}
            <div className="text-[10px] text-slate-500 font-sans pt-1 font-semibold">
              Ticket #{sale.ticketNumber || String(sale.id).slice(-4)} • {formattedDate}
            </div>
            {(sale as any).sellerName && (
              <p className="text-[10.5px] text-slate-500 font-semibold mt-0.5" id="receipt-seller">
                Atendido por: {(sale as any).sellerName}
              </p>
            )}
          </div>

          {/* Items Table */}
          <div className="space-y-2 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between font-bold text-[10px] text-slate-500 uppercase tracking-wider">
              <span>Cant. / Descripción</span>
              <span>Importe</span>
            </div>

            {sale.items.map((it, idx) => (
              <div key={idx} className="flex justify-between items-start text-xs leading-tight">
                <div className="flex-1 pr-2">
                  <div className="font-extrabold text-slate-900">{it.name}</div>
                  <div className="text-[10.5px] text-slate-500 font-sans">
                    {it.qty} {it.unit || "u"} x {formatCurrency(it.price, saleCurrency, saleRates)}
                  </div>
                </div>
                <div className="font-black text-slate-900 whitespace-nowrap">
                  {formatCurrency(it.qty * it.price, saleCurrency, saleRates)}
                </div>
              </div>
            ))}
          </div>

          {/* Totals Calculation */}
          <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3">
            <div className="flex justify-between text-xs text-slate-600">
              <span>Subtotal:</span>
              <span>{formatCurrency(sale.subtotal || sale.total, saleCurrency, saleRates)}</span>
            </div>

            {sale.discount > 0 && (
              <div className="flex justify-between text-xs text-rose-600 font-bold">
                <span>Descuento:</span>
                <span>-{formatCurrency(sale.discount, saleCurrency, saleRates)}</span>
              </div>
            )}

            <div className="flex justify-between text-sm font-black text-slate-950 pt-1">
              <span id="receipt-total-label">{receiptTotalLabel(sale)}:</span>
              <span className="text-base text-slate-950">{formatCurrency(sale.total, saleCurrency, saleRates)}</span>
            </div>

            {/* Method of payment */}
            <div className="flex justify-between items-center text-[11px] text-slate-600 font-sans pt-1">
              <span>Método de pago:</span>
              <span className="font-bold uppercase text-slate-800 flex items-center gap-1.5">
                <span>
                  {paymentMethodLabel(sale.paymentMethod, true)}
                </span>
                {/* Status indicator tag */}
                {(sale.paymentStatus || sale.estado_pago) && (
                  <span
                    className={`text-[9px] font-black px-1.5 py-0.2 rounded-md ${
                      (sale.paymentStatus === "COMPLETADO" || sale.estado_pago === "COMPLETADO")
                        ? "bg-emerald-100 text-emerald-800"
                        : (sale.paymentStatus === "PENDIENTE" || sale.estado_pago === "PENDIENTE")
                        ? "bg-amber-100 text-amber-800"
                        : "bg-rose-100 text-rose-800"
                    }`}
                  >
                    {(sale.paymentStatus || sale.estado_pago) === "COMPLETADO"
                      ? "COMPLETADO"
                      : (sale.paymentStatus || sale.estado_pago) === "PENDIENTE"
                      ? "PENDIENTE"
                      : (sale.paymentStatus || sale.estado_pago) === "CANCELADO"
                      ? "ANULADA"
                      : "FALLIDO"}
                  </span>
                )}
              </span>
            </div>

            {/* Gateway transaction reference code if present */}
            {sale.gatewayReference && (
              <div className="flex justify-between text-[10px] text-slate-500 font-sans">
                <span>Referencia / Op:</span>
                <span className="font-mono text-[9.5px] font-bold text-slate-700">
                  {sale.gatewayReference}
                </span>
              </div>
            )}

            {/* Multi-currency equivalent for customer transparency */}
            {saleCurrency !== "CUP" ? (
              <>
                <div className="flex justify-between text-[10.5px] text-slate-500 font-sans pt-0.5">
                  <span>Equiv. en CUP:</span>
                  <span>{formatCurrency(sale.total, "CUP", saleRates)}</span>
                </div>
                <div className="flex justify-between text-[10.5px] text-slate-500 font-sans">
                  <span>Tasa aplicada:</span>
                  <span>1 {saleCurrency} = {formatCurrency(saleRates[saleCurrency as keyof typeof saleRates] || 1, "CUP", saleRates)}</span>
                </div>
              </>
            ) : (
              <>
                <div className="flex justify-between text-[10.5px] text-slate-500 font-sans pt-0.5">
                  <span>Equiv. en USD:</span>
                  <span>{formatCurrency(sale.total, "USD", state.rates)}</span>
                </div>
                <div className="flex justify-between text-[10.5px] text-slate-500 font-sans">
                  <span>Equiv. en EUR:</span>
                  <span>{formatCurrency(sale.total, "EUR", state.rates)}</span>
                </div>
              </>
            )}

            {receiptPaymentLines(sale).length > 0 && (
              <div className="pt-2 border-t border-slate-200 mt-2 space-y-1" id="receipt-payment-lines">
                {receiptPaymentLines(sale).map((l) => (
                  <div key={l.label} className={`flex justify-between text-xs ${l.strong ? "font-bold text-emerald-700" : "text-slate-700"}`}>
                    <span>
                      {l.label}:{l.note && <span className="ml-1 text-[9px] font-black px-1.5 rounded-md bg-amber-100 text-amber-800 uppercase">{l.note}</span>}
                    </span>
                    <span className={l.strong ? "font-black" : ""}>{formatCurrency(l.amount, saleCurrency, saleRates)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer Message */}
          <div className="text-center text-[10.5px] text-slate-500 font-sans space-y-1 pt-1">
            <div className="font-bold text-slate-800">
              {receiptFooterText(sale, biz.footerMessage)}
            </div>
            <div className="text-[9.5px]">Conservar este ticket para cualquier reclamación</div>
          </div>
        </div>

        {/* Action Button on bottom */}
        <div
          className="p-3 bg-white border-t border-slate-200 print:hidden shrink-0"
          style={{
            paddingBottom: "max(env(safe-area-inset-bottom, 0px) + 0.75rem, 1rem)",
          }}
        >
          <button
            id="btn-close-receipt-modal"
            onClick={onClose}
            className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-md active:scale-95"
          >
            <IconCheck size={16} className="text-amber-400" /> Nueva Venta / Listo
          </button>
        </div>
      </motion.div>
    </motion.div>

    {/* Dynamic Printer Selector Modal */}
    <PrinterSelectionModal
      isOpen={showPrinterSelector}
      onClose={() => setShowPrinterSelector(false)}
      onSelectAndPrint={(selectedPrinter) => {
        handleExecutePrint(selectedPrinter);
      }}
      title="Seleccionar Impresora para Ticket"
      subtitle={`Venta #${sale.ticketNumber || String(sale.id).slice(-4)} - ${formatCurrency(sale.total, saleCurrency, saleRates)}`}
    />

    {/* Universal Storage Destination Dialog for Ticket */}
    <StorageDestinationModal
      isOpen={!!storagePayload}
      payload={storagePayload}
      onClose={() => setStoragePayload(null)}
      onSaved={(res) => {
        if (res.success) {
          setTicketToast(res.message);
          setTimeout(() => setTicketToast(null), 3000);
        }
      }}
    />
  </>
  );
}
