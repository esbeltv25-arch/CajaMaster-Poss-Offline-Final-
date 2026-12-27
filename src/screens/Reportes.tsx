import { useState, useMemo, useRef, useEffect } from "react";
import { fiscalIdLines } from "../utils/receiptHeader";
import { useStore, actions } from "../store";
import { useTheme } from "../themeContext";
import { TopBar } from "../components/Layout";
import {
  IconDoc,
  IconPrinter,
  IconCalendar,
  IconChart,
  IconCoins,
  IconDownload,
  IconEdit,
  IconCheck,
  IconSearch,
  IconBox,
  IconFilter,
  IconShare,
  IconWhatsApp,
  IconSliders,
  IconFileSpreadsheet,
  IconShieldCheck,
  IconSparkles,
} from "../components/Icons";
import { generateIPVReport, IPVRow } from "../utils/ipv";
import { buildAnalystExtras } from "../utils/analystContext";
import { formatCurrency, roundCurrency, formatAccounting, formatQuantity } from "../utils/currency";
import { runIPVSentinel, normalizeUnit, toTitleCase } from "../utils/accountingSentinel";
import { generateIPVReportPdf, buildIPVReportPdfPayload } from "../utils/pdfExport";
import { downloadOrShareIpvCsv, buildIpvCsvPayload, buildSalesCsvPayload } from "../utils/csvExport";
import {
  printIPVEReportTicket,
  getDefaultPrinter,
  getPrinterSettings,
} from "../services/printerService";
import { PrinterSelectionModal } from "../components/PrinterSelectionModal";
import type { PrinterDevice } from "../types";
import { auditInventoryData, type AuditReport } from "../utils/auditEngine";
import { AuditReportModal } from "../components/AuditReportModal";
import { StorageDestinationModal } from "../components/StorageDestinationModal";
import type { FileExportPayload } from "../utils/fileStorage";
import { analyzeStockAndSales, hasGeminiApiKey } from "../services/geminiService";
import { speakText, stopSpeaking } from "../services/speech";
import { cmiaRenewRequest } from "../components/AiSettingsCard";
import { contactSalesWhatsApp, contactSalesTelegram } from "../config/contact";
import { getPersistentDeviceId } from "../utils/licenseSecurity";
import { providerLabel } from "../services/aiProvider";
import { generateAiReportPdf } from "../utils/aiReportPdf";
import { universalShare } from "../utils/universalShare";
import { ConfirmationModal } from "../components/ConfirmationModal";
import jsPDF from "jspdf";

type PeriodPreset = "today" | "week" | "month" | "last_month" | "all" | "custom";
type ViewMode = "table" | "cards";

const IPV_CUSTOM_SETTINGS_KEY = "cajamaster_ipue_custom_settings_v8";

interface IPUESettings {
  documentTitle: string;
  documentSubtitle: string;
  signature1: string;
  signature2: string;
  signature3: string;
  customNotes: string;
}

export function ReportesScreen() {
  const state = useStore();
  const { layoutMode } = useTheme();
  const isPhone = layoutMode === "phone";

  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [customFrom, setCustomFrom] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [customTo, setCustomTo] = useState(() => {
    return new Date().toISOString().slice(0, 10);
  });

  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [searchTerm, setSearchTerm] = useState("");
  const [isEditingHeader, setIsEditingHeader] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [showPrinterSelector, setShowPrinterSelector] = useState(false);

  // Editable header state
  const [bizName, setBizName] = useState(state.business.name || "");
  const [bizOwner, setBizOwner] = useState(state.business.owner || "");
  const [bizAddress, setBizAddress] = useState(state.business.address || "");
  const [bizPhone, setBizPhone] = useState(state.business.phone || "");

  const [ipueSettings, setIpueSettings] = useState<IPUESettings>(() => {
    try {
      const raw = localStorage.getItem(IPV_CUSTOM_SETTINGS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {}
    return {
      documentTitle: "CONTROL DE MERCANCÍA EN ÁREA DE VENTA (INFORME IPVE / IPV)",
      documentSubtitle: "Control Oficial de Existencias, Precios y Utilidades",
      signature1: "Conformado por (Dependiente)",
      signature2: "Fondo de Caja & Efectivo",
      signature3: "Aprobado por (Administrador)",
      customNotes: "",
    };
  });

  const [editDocTitle, setEditDocTitle] = useState(ipueSettings.documentTitle);
  const [editDocSubtitle, setEditDocSubtitle] = useState(ipueSettings.documentSubtitle);
  const [editSig1, setEditSig1] = useState(ipueSettings.signature1);
  const [editSig2, setEditSig2] = useState(ipueSettings.signature2);
  const [editSig3, setEditSig3] = useState(ipueSettings.signature3);
  const [editNotes, setEditNotes] = useState(ipueSettings.customNotes);

  // Synchronize when state.business changes
  useEffect(() => {
    if (!isEditingHeader) {
      setBizName(state.business.name || "");
      setBizOwner(state.business.owner || "");
      setBizAddress(state.business.address || "");
      setBizPhone(state.business.phone || "");
    }
  }, [state.business, isEditingHeader]);

  // Mobile Table Scroll Ref & State
  const tableContainerRef = useRef<HTMLDivElement>(null);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);

  const checkScroll = () => {
    const el = tableContainerRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 5);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 5);
    const totalScrollable = scrollWidth - clientWidth;
    if (totalScrollable > 0) {
      setScrollProgress(Math.min(100, Math.max(0, (scrollLeft / totalScrollable) * 100)));
    }
  };

  useEffect(() => {
    const el = tableContainerRef.current;
    if (!el) return;
    el.addEventListener("scroll", checkScroll, { passive: true });
    checkScroll();
    return () => el.removeEventListener("scroll", checkScroll);
  }, [viewMode]);

  const slideTable = (direction: "left" | "right") => {
    const el = tableContainerRef.current;
    if (!el) return;
    const amount = direction === "left" ? -240 : 240;
    el.scrollBy({ left: amount, behavior: "smooth" });
  };

  const jumpToColumnSection = (position: number) => {
    const el = tableContainerRef.current;
    if (!el) return;
    el.scrollTo({ left: position, behavior: "smooth" });
  };

  // Calculate timestamps from period
  const { fromTs, toTs, periodLabel } = useMemo(() => {
    const now = new Date();

    if (preset === "today") {
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).getTime();
      return { fromTs: start, toTs: end, periodLabel: "Hoy (" + now.toLocaleDateString("es-ES") + ")" };
    }

    if (preset === "week") {
      const day = now.getDay() || 7;
      const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day + 1, 0, 0, 0).getTime();
      const end = new Date().getTime();
      return { fromTs: start, toTs: end, periodLabel: "Esta Semana" };
    }

    if (preset === "month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0).getTime();
      const end = new Date().getTime();
      return {
        fromTs: start,
        toTs: end,
        periodLabel: now.toLocaleString("es-ES", { month: "long", year: "numeric" }),
      };
    }

    if (preset === "last_month") {
      const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0).getTime();
      const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59).getTime();
      const refDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      return {
        fromTs: start,
        toTs: end,
        periodLabel: refDate.toLocaleString("es-ES", { month: "long", year: "numeric" }),
      };
    }

    if (preset === "all") {
      return { fromTs: 0, toTs: Date.now() + 86400000, periodLabel: "Todo el Histórico" };
    }

    // Custom
    const start = new Date(customFrom + "T00:00:00").getTime();
    const end = new Date(customTo + "T23:59:59").getTime();
    return {
      fromTs: isNaN(start) ? 0 : start,
      toTs: isNaN(end) ? Date.now() : end,
      periodLabel: `Del ${customFrom} al ${customTo}`,
    };
  }, [preset, customFrom, customTo]);

  // Generate IPV rows rigorously audited by the Sentinel
  const allIpvRows = useMemo(() => {
    const raw = generateIPVReport(state, fromTs, toTs);
    const sentinel = runIPVSentinel(raw);
    return sentinel.healedRows;
  }, [state, fromTs, toTs]);

  // Filtered rows by search term
  const ipvRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return allIpvRows;
    return allIpvRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.unit.toLowerCase().includes(q)
    );
  }, [allIpvRows, searchTerm]);

  // Sentinel with exact mathematical reconciliation & capital immobilization analysis
  const sentinelResult = useMemo(() => {
    return runIPVSentinel(ipvRows);
  }, [ipvRows]);

  const totals = sentinelResult.healedTotals;
  // Products with stock or sales but no cost: valuation at cost and profit would be wrong
  const noCostRows = allIpvRows.filter((r) => !(r.costoUnitario > 0) && r.precioVenta > 0 && (r.invFinalCant > 0 || r.vendidoCant > 0));
  const negativeStockItems = sentinelResult.negativeStockItems;
  const capitalAnalysis = sentinelResult.capitalAnalysis;
  const concentrationRiskAlerts = sentinelResult.concentrationRiskAlerts;

  const grossProfit = roundCurrency(totals.importeVendido - totals.costoTotal);
  const overallMargin = totals.importeVendido > 0 ? (grossProfit / totals.importeVendido) * 100 : 0;

  // Desglose de formas de pago del período (Efectivo vs. Transferencias/Pagos Digitales)
  const paymentBreakdown = useMemo(() => {
    const validSales = (state.sales || []).filter(
      (s) =>
        s.ts >= fromTs &&
        s.ts <= toTs &&
        s.paymentStatus !== "CANCELADO" &&
        s.paymentStatus !== "FALLIDO"
    );

    let cashTotal = 0;
    let digitalTotal = 0;
    let transfermovilTotal = 0;
    let enzonaTotal = 0;
    let transferTotal = 0;

    validSales.forEach((s) => {
      const total = Number(s.total) || 0;
      if (s.paymentMethod === "cash") {
        cashTotal += total;
      } else if (s.paymentMethod === "mixed") {
        const cashPart = typeof s.cashPaid === "number" && s.cashPaid > 0 && s.cashPaid < total ? s.cashPaid : total;
        cashTotal += cashPart;
        digitalTotal += Math.max(0, total - cashPart);
      } else {
        digitalTotal += total;
        if (s.paymentMethod === "transfermovil") transfermovilTotal += total;
        else if (s.paymentMethod === "enzona") enzonaTotal += total;
        else transferTotal += total;
      }
    });

    const rawCash = roundCurrency(cashTotal);
    const rawDigital = roundCurrency(digitalTotal);
    const rawSum = roundCurrency(rawCash + rawDigital);

    let reconciledCash = totals.importeVendido;
    let reconciledDigital = 0;
    if (rawSum > 0) {
      if (Math.abs(rawSum - totals.importeVendido) <= 0.05) {
        reconciledCash = rawCash;
        reconciledDigital = rawDigital;
      } else {
        const ratio = totals.importeVendido / rawSum;
        reconciledCash = roundCurrency(rawCash * ratio);
        reconciledDigital = roundCurrency(totals.importeVendido - reconciledCash);
      }
    }

    return {
      cashTotal: reconciledCash,
      digitalTotal: reconciledDigital,
      transfermovilTotal: roundCurrency(transfermovilTotal),
      enzonaTotal: roundCurrency(enzonaTotal),
      transferTotal: roundCurrency(transferTotal),
      salesCount: validSales.length,
    };
  }, [state.sales, fromTs, toTs, totals.importeVendido]);

  // Period Closings and Cash Reconciliation
  const periodClosings = useMemo(() => {
    return (state.closings || []).filter((c) => {
      const ts = c.closedAt || new Date(c.date).getTime();
      return ts >= fromTs && ts <= toTs;
    });
  }, [state.closings, fromTs, toTs]);

  const totalPeriodCountedCash = periodClosings.reduce((sum, c) => sum + (c.countedCash || 0), 0);
  const totalPeriodCashDiscrepancy = periodClosings.reduce((sum, c) => sum + (c.cashDiscrepancy || 0), 0);

  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [pdfToast, setPdfToast] = useState<string | null>(null);
  const [auditModalReport, setAuditModalReport] = useState<AuditReport | null>(null);
  const [storagePayload, setStoragePayload] = useState<FileExportPayload | null>(null);

  // AI Analyst State
  const [aiQuery, setAiQuery] = useState("");
  const [aiAnalysisResult, setAiAnalysisResult] = useState<string | null>(null);
  const [isAnalyzingAI, setIsAnalyzingAI] = useState(false);
  const [aiAnalystError, setAiAnalystError] = useState<string | null>(null);
  const [showAiAnalystPanel, setShowAiAnalystPanel] = useState(false);
  const [aiAskedQuestion, setAiAskedQuestion] = useState("");
  const [aiElapsed, setAiElapsed] = useState<number | null>(null);
  const [aiWaitSecs, setAiWaitSecs] = useState(0);
  useEffect(() => {
    if (!isAnalyzingAI) return;
    setAiWaitSecs(0);
    const t0 = Date.now();
    const id = window.setInterval(() => setAiWaitSecs(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(id);
  }, [isAnalyzingAI]);
  const [aiSpeaking, setAiSpeaking] = useState(false);
  const [aiActionMsg, setAiActionMsg] = useState<string | null>(null);
  const [aiPdfBusy, setAiPdfBusy] = useState(false);

  useEffect(() => () => void stopSpeaking(), []);

  const flashAiMsg = (m: string, ms = 4000) => {
    setAiActionMsg(m);
    window.setTimeout(() => setAiActionMsg((cur) => (cur === m ? null : cur)), ms);
  };

  const aiReportText = () =>
    `Informe del Analista IA (${providerLabel()}) — ${state.business?.name || "CajaMaster POS"}\nPeriodo: ${periodLabel}\n\nPregunta: ${aiAskedQuestion}\n\n${aiAnalysisResult || ""}`;

  const handleToggleSpeakAi = async () => {
    if (aiSpeaking) {
      await stopSpeaking();
      setAiSpeaking(false);
      return;
    }
    if (!aiAnalysisResult) return;
    setAiSpeaking(true);
    try {
      await speakText(aiAnalysisResult);
    } catch (e: any) {
      flashAiMsg(e?.message || "No se pudo leer en voz alta.", 15000);
    } finally {
      setAiSpeaking(false);
    }
  };

  const handleAiPdf = async (preferShare: boolean) => {
    if (!aiAnalysisResult) return;
    setAiPdfBusy(true);
    try {
      const ok = await generateAiReportPdf({
        businessName: state.business?.name,
        periodLabel,
        question: aiAskedQuestion,
        answer: aiAnalysisResult,
        preferShare,
      });
      flashAiMsg(ok ? (preferShare ? "Informe listo para compartir." : "PDF del informe guardado.") : "No se pudo crear el PDF.");
    } finally {
      setAiPdfBusy(false);
    }
  };

  const handleCopyAi = async () => {
    try {
      await navigator.clipboard.writeText(aiReportText());
      flashAiMsg("Texto copiado. Pégalo donde quieras.");
    } catch {
      flashAiMsg("No se pudo copiar en este equipo.");
    }
  };

  const handleShareAiText = async () => {
    const res = await universalShare({ title: "Informe del Analista IA", text: aiReportText() });
    if (!res.success) flashAiMsg("No se pudo abrir el menú de compartir.");
  };
  const hasAiKey = hasGeminiApiKey();

  const handleRunAIAnalysis = async (customQuestion?: string) => {
    const questionToAsk = customQuestion || aiQuery.trim();
    if (!questionToAsk) return;

    if (!hasAiKey) {
      setAiAnalystError("Configura la Inteligencia Artificial (Gemini, Z.ai…) en Ajustes para activar el analista.");
      return;
    }

    setIsAnalyzingAI(true);
    setAiAnalystError(null);
    const askedAt = Date.now();
    try {
      const topProducts = [...ipvRows]
        .sort((a, b) => b.importeVendido - a.importeVendido)
        .slice(0, 5)
        .map((p) => ({ name: p.name, qty: p.vendidoCant, total: p.importeVendido }));

      const liveStock = (id: string, fallback: number) => {
        const p = state.products.find((x) => x.id === id);
        return p && Number.isFinite(Number(p.stock)) ? Number(p.stock) : fallback;
      };

      const lowStockProducts = state.products
        .filter((p) => p.stock <= p.lowStockAlert)
        .map((p) => ({ name: p.name, stock: p.stock, unit: p.unit }));

      const answer = await analyzeStockAndSales(questionToAsk, {
        periodLabel,
        totalSales: totals.importeVendido,
        totalCost: totals.costoTotal,
        grossProfit,
        marginPercent: overallMargin,
        topProducts,
        lowStockProducts,
        products: [...ipvRows]
          .sort((a, b) => b.gananciaBruta - a.gananciaBruta)
          .map((r) => ({
            name: r.name,
            unit: r.unit,
            sold: r.vendidoCant,
            revenue: r.importeVendido,
            profit: r.gananciaBruta,
            marginPct: r.margenPct,
            // The real stock in the warehouse now (the same as the STOCK tab), not the IPV's computed final
            stock: liveStock(r.productId, r.invFinalCant),
            ...(Math.abs(liveStock(r.productId, r.invFinalCant) - r.invFinalCant) > 0.001 ? { ipvFinal: r.invFinalCant } : {}),
            price: r.precioVenta,
            cost: r.costoUnitario,
          })),
        businessName: state.business?.name,
        extras: buildAnalystExtras(state, fromTs, toTs),
      });

      void stopSpeaking();
      setAiSpeaking(false);
      setAiAskedQuestion(questionToAsk);
      setAiAnalysisResult(answer);
      setAiElapsed(Math.round((Date.now() - askedAt) / 1000));
    } catch (err: any) {
      setAiAnalystError(err.message || "Error al procesar la consulta con la IA.");
    } finally {
      setIsAnalyzingAI(false);
    }
  };

  // Mathematical audit of all inventory valuations and formulas
  const inventoryAuditReport = useMemo(() => {
    return auditInventoryData(state.products, state.movements);
  }, [state.products, state.movements]);

  const handleOpenPdfDestinationModal = async () => {
    try {
      setIsGeneratingPdf(true);
      const { payload } = buildIPVReportPdfPayload(
        ipvRows,
        totals,
        periodLabel,
        state.business,
        ipueSettings,
        state.rates,
        paymentBreakdown
      );
      setStoragePayload(payload);
    } catch (err: any) {
      console.error("Error preparing IPVE PDF:", err);
      const isAuditErr = err?.message?.includes("Error de Auditoría");
      setPdfToast(
        isAuditErr
          ? "Error de Auditoría: Descuadre matemático detectado en los datos del reporte. PDF no emitido."
          : "Error al compilar el PDF."
      );
      setTimeout(() => setPdfToast(null), 5000);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleOpenCsvDestinationModal = () => {
    try {
      setIsExportingCsv(true);
      const { payload } = buildIpvCsvPayload(
        ipvRows,
        totals,
        periodLabel,
        state.business,
        state.rates
      );
      setStoragePayload(payload);
    } catch (err) {
      console.error("Error preparing CSV:", err);
      setPdfToast("Error al exportar a Excel.");
      setTimeout(() => setPdfToast(null), 3000);
    } finally {
      setIsExportingCsv(false);
    }
  };

  const handleOpenSalesJsonDestinationModal = () => {
    const dataStr = JSON.stringify(state.sales, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const filename = `Ventas_CajaMaster_${new Date().toISOString().slice(0, 10)}.json`;
    setStoragePayload({
      filename,
      blob,
      mimeType: "application/json",
      title: `Registro de Ventas (${state.sales.length} ventas)`,
      description: `Historial de tickets y ventas en formato JSON`,
      category: "JSON",
    });
  };

  const handleGeneratePdf = async (preferShare = false) => {
    if (!preferShare) {
      handleOpenPdfDestinationModal();
      return;
    }
    try {
      setIsGeneratingPdf(true);
      const res = await generateIPVReportPdf(
        ipvRows,
        totals,
        periodLabel,
        state.business,
        ipueSettings,
        state.rates,
        preferShare,
        paymentBreakdown
      );

      if (res.method === "share" && res.success) {
        setPdfToast("¡Informe compartido con éxito!");
      }
    } catch (err: any) {
      console.error("Error generating IPUE PDF:", err);
      const isAuditErr = err?.message?.includes("Error de Auditoría");
      setPdfToast(
        isAuditErr
          ? "Error de Auditoría: Descuadre matemático detectado en los datos del reporte. PDF no emitido."
          : "Error al compilar el PDF."
      );
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setPdfToast(null), 5000);
    }
  };

  const handleExportCsv = async (preferShare = false) => {
    if (!preferShare) {
      handleOpenCsvDestinationModal();
      return;
    }
    try {
      setIsExportingCsv(true);
      const res = await downloadOrShareIpvCsv(
        ipvRows,
        totals,
        periodLabel,
        state.business,
        state.rates,
        preferShare
      );

      if (res.method === "share" && res.success) {
        setPdfToast("¡Informe IPVE en Excel compartido!");
      }
    } catch (err) {
      console.error("Error exporting IPVE CSV:", err);
      setPdfToast("Error al exportar el reporte a Excel.");
    } finally {
      setIsExportingCsv(false);
      setTimeout(() => setPdfToast(null), 3500);
    }
  };

  const handlePrint = async (printer?: PrinterDevice) => {
    const settings = getPrinterSettings();
    const target = printer || getDefaultPrinter();

    if (!target && settings.autoOpenSelectorIfNoDefault) {
      setShowPrinterSelector(true);
      return;
    }

    let toastMs = 3500;
    try {
      setIsPrinting(true);
      const res = await printIPVEReportTicket(
        ipvRows,
        totals,
        periodLabel,
        state.business,
        state.rates,
        target
      );
      setPdfToast(res.message);
      if (!res.success) toastMs = 8000;
    } catch (err: any) {
      console.warn("Print IPVE error:", err);
      setPdfToast(err.message || "Error al imprimir reporte IPVE.");
    } finally {
      setIsPrinting(false);
      setTimeout(() => setPdfToast(null), toastMs);
    }
  };

  const currentDefaultPrinter = getDefaultPrinter();

  const handleSaveHeader = () => {
    // Save to global business state
    actions.updateBusinessInfo({
      name: bizName.trim(),
      owner: bizOwner.trim(),
      address: bizAddress.trim(),
      phone: bizPhone.trim(),
    });

    const newSettings: IPUESettings = {
      documentTitle: editDocTitle.trim() || "CONTROL DE MERCANCÍA EN ÁREA DE VENTA (INFORME IPVE / IPV)",
      documentSubtitle: editDocSubtitle.trim(),
      signature1: editSig1.trim() || "Conformado por (Dependiente)",
      signature2: editSig2.trim() || "Fondo de Caja & Efectivo",
      signature3: editSig3.trim() || "Aprobado por (Administrador)",
      customNotes: editNotes.trim(),
    };

    setIpueSettings(newSettings);
    try {
      localStorage.setItem(IPV_CUSTOM_SETTINGS_KEY, JSON.stringify(newSettings));
    } catch {}

    setIsEditingHeader(false);
  };

  const [confirmResetHeader, setConfirmResetHeader] = useState(false);

  const handleResetHeaderToDefaults = () => {
    setConfirmResetHeader(true);
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent">
      <TopBar
        title="Informe IPVE / IPV"
        subtitle="Control de Mercancía, Existencias y Precios"
        right={
          <div className="flex items-center gap-1 sm:gap-1.5 print:hidden">
            <button
              onClick={() => setAuditModalReport(inventoryAuditReport)}
              className="w-7 h-7 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer border border-emerald-300 shrink-0 whitespace-nowrap shadow-2xs"
              title={`Auditoría matemática (${inventoryAuditReport.score}% OK)`}
              aria-label="Auditoría matemática"
            >
              <IconShieldCheck size={14} className="shrink-0 text-emerald-700" />
              <span className="hidden sm:inline">Auditoría: {inventoryAuditReport.score}% OK</span>
            </button>
            <button
              onClick={() => setIsEditingHeader(true)}
              className="w-7 h-7 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer border border-purple-200 shrink-0 whitespace-nowrap shadow-2xs"
              title="Personalizar datos del establecimiento y encabezado"
              aria-label="Editar Encabezado"
            >
              <IconEdit size={14} className="shrink-0" />
              <span className="hidden sm:inline">Editar Encabezado</span>
            </button>
            <button
              onClick={handleOpenSalesJsonDestinationModal}
              className="hidden sm:flex w-7 h-7 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-extrabold text-xs items-center justify-center gap-1.5 transition cursor-pointer border border-slate-300 shrink-0 whitespace-nowrap shadow-2xs"
              title="Descargar registro de ventas en JSON"
              aria-label="Exportar JSON"
            >
              <IconDownload size={14} className="shrink-0" />
              <span>Exportar JSON</span>
            </button>
            <button
              onClick={() => handleExportCsv(false)}
              disabled={isExportingCsv}
              className="hidden sm:flex w-7 h-7 sm:w-auto sm:px-3 sm:py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 font-extrabold text-xs items-center justify-center gap-1.5 transition cursor-pointer border border-teal-200 shrink-0 whitespace-nowrap shadow-2xs"
              title="Exportar el informe IPVE a Excel"
              aria-label="Exportar a Excel"
            >
              <IconFileSpreadsheet size={14} className="shrink-0 text-teal-700" />
              <span>Exportar Excel</span>
            </button>
          </div>
        }
      />

      <div className="flex-1 overflow-y-auto p-3 md:p-6 space-y-4 text-slate-900">
        {/* Period Selector Controls (Hidden on print) */}
        <div className="p-4 rounded-3xl border border-slate-200 bg-slate-50 space-y-3 print:hidden shadow-xs">
          <div className={`flex justify-between gap-2.5 ${isPhone ? "flex-col items-stretch" : "flex-col sm:flex-row sm:items-center"}`}>
            <div className="flex items-center gap-2 min-w-0">
              <IconCalendar size={18} className="text-slate-800 shrink-0" />
              <h3 className="font-extrabold text-xs uppercase tracking-wider text-slate-700 truncate">
                Periodo del Informe IPVE / IPV
              </h3>
            </div>

            <button
              onClick={() => setIsEditingHeader(true)}
              className="px-2.5 py-1.5 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[11px] font-extrabold flex items-center gap-1.5 cursor-pointer transition active:scale-95 shrink-0"
              title="Personalizar datos del establecimiento y encabezado"
            >
              <IconEdit size={12} className="shrink-0" />
              <span>Personalizar Establecimiento</span>
            </button>
          </div>

          {/* Quick Presets (Fluid Responsive Pills) */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { key: "today", label: "Hoy" },
              { key: "week", label: "Esta Semana" },
              { key: "month", label: "Este Mes" },
              { key: "last_month", label: "Mes Anterior" },
              { key: "all", label: "Todo el Historial" },
              { key: "custom", label: "Personalizado" },
            ].map((p) => (
              <button
                key={p.key}
                onClick={() => setPreset(p.key as PeriodPreset)}
                className={`px-3 py-1.5 rounded-xl text-xs font-extrabold whitespace-nowrap transition cursor-pointer shrink-0 active:scale-95 ${
                  preset === p.key
                    ? "bg-slate-900 text-white shadow-sm ring-2 ring-slate-900/20"
                    : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          {/* Custom Date Pickers (Shown when custom is selected) */}
          {preset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 animate-pop">
              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">
                  Desde (Fecha inicial):
                </label>
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full neu-inset rounded-xl px-3 h-10 text-xs font-bold outline-none text-slate-800"
                />
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-500 block mb-1">
                  Hasta (Fecha final):
                </label>
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full neu-inset rounded-xl px-3 h-10 text-xs font-bold outline-none text-slate-800"
                />
              </div>
            </div>
          )}
        </div>

        {/* Documento Oficial de Liquidación IPVE - Cuadro Superior con Compartir e Imprimir 2 botones pequeños debajo */}
        <div className="p-4 rounded-3xl bg-gradient-to-r from-slate-900 via-blue-950 to-slate-900 text-white shadow-md border border-blue-800/40 print:hidden space-y-3">
          {/* Header arriba */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-400/20 border border-amber-400/30 flex items-center justify-center shrink-0 text-amber-400 shadow-inner">
                <IconDoc size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-sm font-black tracking-wide text-white">
                    Documento Oficial de Liquidación IPVE
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/30 font-bold hidden sm:inline-block">
                    Oficial
                  </span>
                </div>
                <div className="text-xs text-blue-200/80 font-medium mt-0.5">
                  Genera el archivo PDF, compártelo por WhatsApp, Telegram o imprímelo al instante
                </div>
              </div>
            </div>

            {/* Acciones complementarias compactas en pantallas medianas */}
            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <button
                onClick={() => handleGeneratePdf(false)}
                disabled={isGeneratingPdf}
                className="px-2.5 py-1.5 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/30 text-amber-300 text-xs font-bold flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                title="Descargar archivo PDF"
              >
                <IconDownload size={13} />
                <span>PDF</span>
              </button>
              <button
                onClick={() => handleExportCsv(false)}
                disabled={isExportingCsv}
                className="px-2.5 py-1.5 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/30 text-teal-300 text-xs font-bold flex items-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                title="Descargar el reporte IPVE en Excel"
              >
                <IconFileSpreadsheet size={13} />
                <span>Excel</span>
              </button>
            </div>
          </div>

          {/* Botones de Acción Debajo: Compartir e Imprimir (Azul) */}
          <div className={`pt-2 border-t border-blue-900/60 ${isPhone ? "grid grid-cols-2 gap-2" : "flex flex-wrap items-center gap-2"}`}>
            {/* Botón: Compartir */}
            <button
              onClick={() => handleGeneratePdf(true)}
              disabled={isGeneratingPdf}
              className="w-full px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-sm active:scale-95"
              title="Compartir PDF por WhatsApp, Telegram, Correo o Redes Sociales"
            >
              {isGeneratingPdf ? (
                <>
                  <div className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Compartiendo...</span>
                </>
              ) : (
                <>
                  <IconShare size={14} />
                  <span>Compartir</span>
                </>
              )}
            </button>

            {/* Botón: Imprimir (Azul) */}
            <div className="w-full flex items-center bg-blue-900/90 hover:bg-blue-800/90 border border-blue-500/40 rounded-xl overflow-hidden shadow-sm transition">
              <button
                onClick={() => handlePrint()}
                disabled={isPrinting}
                className="flex-1 px-3 py-2 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50"
                title={`Imprimir reporte en ${currentDefaultPrinter?.name || "impresora predeterminada"}`}
              >
                <IconPrinter size={14} />
                <span>{isPrinting ? "Enviando..." : "Imprimir"}</span>
              </button>
              <button
                onClick={() => setShowPrinterSelector(true)}
                className="px-2 py-2 hover:bg-blue-700 text-blue-200 hover:text-white transition cursor-pointer border-l border-blue-500/40 shrink-0"
                title="Configurar o seleccionar impresora (Bluetooth, Wi-Fi, USB)"
              >
                <IconSliders size={13} />
              </button>
            </div>

            {/* PDF y Excel en pantallas estrechas: según el ancho real, no según el modo de diseño
                (en modo Tablet o Pantalla completa en un móvil, los botones de arriba quedan ocultos) */}
            {(
              <button
                id="btn-ipve-pdf-narrow"
                onClick={() => handleGeneratePdf(false)}
                disabled={isGeneratingPdf}
                className={`${isPhone ? "" : "sm:hidden"} w-full col-span-2 py-2 px-3 rounded-xl bg-amber-400/20 hover:bg-amber-400/30 border border-amber-400/30 text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50`}
                title="Descargar archivo PDF"
              >
                <IconDownload size={14} />
                <span>Descargar Documento Oficial PDF</span>
              </button>
            )}
            {(
              <button
                id="btn-ipve-excel-phone"
                onClick={() => handleExportCsv(false)}
                disabled={isExportingCsv}
                className={`${isPhone ? "" : "sm:hidden"} w-full col-span-2 py-2 px-3 rounded-xl bg-teal-500/20 hover:bg-teal-500/30 border border-teal-500/30 text-teal-200 text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 disabled:opacity-50`}
                title="Descargar el informe IPVE en Excel"
              >
                <IconFileSpreadsheet size={14} />
                <span>Descargar en Excel</span>
              </button>
            )}
          </div>
        </div>

        {/* Dynamic Toast Feedback Notification */}
        {pdfToast && (
          <div className="p-3 rounded-2xl bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-between shadow-lg animate-pop print:hidden">
            <div className="flex items-center gap-2">
              <IconCheck size={16} />
              <span>{pdfToast}</span>
            </div>
            <button
              onClick={() => setPdfToast(null)}
              className="text-xs px-2 py-0.5 font-bold hover:opacity-75"
            >
              ✕
            </button>
          </div>
        )}

        {/* Executive KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3 print:hidden">
          <div className="p-3.5 rounded-2xl bg-slate-900 text-white shadow-sm overflow-hidden flex flex-col justify-between">
            <div className="text-[10px] sm:text-[11px] text-slate-400 font-extrabold uppercase tracking-wide truncate">IMPORTE VENDIDO</div>
            <div className="text-base sm:text-lg font-extrabold text-amber-400 mt-0.5 truncate">
              {formatCurrency(totals.importeVendido, "CUP", state.rates)}
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5 truncate">{totals.vendidoCant} u vendidas</div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between">
            <div className="text-[10px] sm:text-[11px] text-slate-500 font-extrabold uppercase tracking-wide truncate">COSTO DE MERCANCÍA</div>
            <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5 truncate">
              {formatCurrency(totals.costoTotal, "CUP", state.rates)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 truncate">Inversión directa</div>
          </div>

          <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 shadow-xs overflow-hidden flex flex-col justify-between">
            <div className="text-[10px] sm:text-[11px] text-emerald-800 font-extrabold uppercase tracking-wide truncate">GANANCIA BRUTA</div>
            <div className="text-base sm:text-lg font-extrabold text-emerald-700 mt-0.5 truncate">
              {formatCurrency(grossProfit, "CUP", state.rates)}
            </div>
            <div className="text-[10px] text-emerald-700 mt-0.5 truncate">Margen {overallMargin.toFixed(1)}%</div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white border border-slate-200 shadow-xs overflow-hidden flex flex-col justify-between">
            <div className="text-[10px] sm:text-[11px] text-slate-500 font-extrabold uppercase tracking-wide truncate">VALOR STOCK FINAL</div>
            <div className="text-base sm:text-lg font-extrabold text-slate-900 mt-0.5 truncate">
              {formatCurrency(totals.invFinalValor, "CUP", state.rates)}
            </div>
            <div className="text-[10px] text-slate-500 mt-0.5 truncate">Remanente en tienda</div>
          </div>
        </div>

        {/* Cash & Arqueo Reconciliation with IPVE */}
        {periodClosings.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 shadow-2xs print:hidden space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <IconCoins size={16} className="text-amber-600" />
                <span className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Conciliación de Efectivo & Cierres Z ({periodClosings.length} arqueo(s))
                </span>
              </div>
              <span className="text-[10.5px] font-bold text-slate-500">
                Soporte de billetes de 10.000 y 20.000 CUP
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Efectivo Contado (Físico):</span>
                <span className="text-sm font-extrabold text-slate-900">
                  {formatCurrency(totalPeriodCountedCash, "CUP", state.rates)}
                </span>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-slate-200">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Venta en Mercancía (IPVE):</span>
                <span className="text-sm font-extrabold text-amber-700">
                  {formatCurrency(totals.importeVendido, "CUP", state.rates)}
                </span>
              </div>

              <div className="bg-white p-2.5 rounded-xl border border-slate-200 col-span-2 sm:col-span-1">
                <span className="text-[10px] text-slate-400 font-bold uppercase block">Descuadre Neto Acumulado:</span>
                <span
                  className={`text-sm font-black ${
                    totalPeriodCashDiscrepancy === 0
                      ? "text-emerald-700"
                      : totalPeriodCashDiscrepancy > 0
                      ? "text-blue-700"
                      : "text-rose-700"
                  }`}
                >
                  {totalPeriodCashDiscrepancy === 0
                    ? "0.00 CUP (Cuadrada)"
                    : (totalPeriodCashDiscrepancy > 0 ? "+" : "") + formatCurrency(totalPeriodCashDiscrepancy, "CUP", state.rates)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* AI Stock & Sales Analyst Card (Google Gemini) */}
        <div className="p-4 rounded-3xl border border-purple-200 bg-gradient-to-br from-purple-50/70 via-white to-slate-50 shadow-xs print:hidden space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold shadow-xs">
                <IconSparkles size={16} />
              </div>
              <div>
                <h3 className="font-extrabold text-xs text-slate-900 flex items-center gap-1.5">
                  <span>Analista de Ventas & Stock con IA</span>
                  <span className="text-[9px] bg-purple-200 text-purple-950 font-black px-2 py-0.2 rounded-full uppercase">
                    {providerLabel()}
                  </span>
                </h3>
                <p className="text-[10.5px] text-slate-500">
                  Consulta tus métricas, rentabilidad y riesgos de inventario en lenguaje natural
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAiAnalystPanel(!showAiAnalystPanel)}
              className="px-3 py-1.5 rounded-xl bg-purple-100 hover:bg-purple-200 text-purple-950 font-black text-xs transition cursor-pointer active:scale-95 border border-purple-300"
            >
              {showAiAnalystPanel ? "Ocultar" : "Abrir Analista"}
            </button>
          </div>

          {showAiAnalystPanel && (
            <div className="space-y-2.5 pt-2 border-t border-purple-100 animate-pop">
              {/* Pre-canned Quick Questions */}
              <div className="space-y-1">
                <span className="text-[10px] font-bold text-slate-400 uppercase">Preguntas rápidas sugeridas:</span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "¿Cuáles son mis 3 productos más rentables y cuáles no se venden?",
                    "¿Qué productos tienen riesgo de agotarse pronto?",
                    "¿Cómo puedo mejorar mi margen de ganancia general?",
                    "Resume el rendimiento general de las ventas de este periodo.",
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => {
                        setAiQuery(q);
                        handleRunAIAnalysis(q);
                      }}
                      className="px-2.5 py-1 rounded-xl bg-white hover:bg-purple-100 text-slate-700 hover:text-purple-950 text-[11px] font-semibold transition cursor-pointer border border-purple-200 active:scale-95 text-left"
                    >
                      💡 {q}
                    </button>
                  ))}
                </div>
              </div>

              {/* Free-form Input */}
              <div className="flex gap-2">
                <div className="neu-inset rounded-2xl flex-1 px-3.5 h-11 flex items-center bg-white">
                  <input
                    value={aiQuery}
                    onChange={(e) => setAiQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") handleRunAIAnalysis();
                    }}
                    placeholder="Escribe tu pregunta sobre las ventas o stock..."
                    className="w-full bg-transparent outline-none text-xs font-semibold text-slate-900"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => handleRunAIAnalysis()}
                  disabled={isAnalyzingAI || !aiQuery.trim()}
                  className="px-4 h-11 rounded-2xl bg-purple-900 hover:bg-purple-800 disabled:opacity-50 text-white font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-md transition active:scale-95 shrink-0"
                >
                  {isAnalyzingAI ? (
                    <>
                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Analizando{aiWaitSecs ? ` ${aiWaitSecs} s` : "..."}</span>
                    </>
                  ) : (
                    <>
                      <IconSparkles size={14} className="text-amber-300" />
                      <span>Preguntar</span>
                    </>
                  )}
                </button>
              </div>

              {aiAnalystError && (
                <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-bold space-y-2" id="ai-analyst-error">
                  <div className="flex items-center gap-2">
                    <span>⚠️</span>
                    <span className="whitespace-pre-line break-words">{aiAnalystError}</span>
                  </div>
                  {/CajaMaster IA caducó|CajaMaster IA desactivado|consultas de IA de este mes|código de CajaMaster IA no/i.test(aiAnalystError) && (
                    <div className="space-y-1.5" id="ai-analyst-renew">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          id="ai-renew-wa"
                          onClick={() => contactSalesWhatsApp(cmiaRenewRequest(getPersistentDeviceId()))}
                          className="text-[11px] font-extrabold text-white bg-[#25D366] px-2.5 py-2 rounded-xl cursor-pointer"
                        >
                          Renovar por WhatsApp
                        </button>
                        <button
                          type="button"
                          id="ai-renew-tg"
                          onClick={() => contactSalesTelegram(`ia_${getPersistentDeviceId()}`)}
                          className="text-[11px] font-extrabold text-white bg-[#2AABEE] px-2.5 py-2 rounded-xl cursor-pointer"
                        >
                          Renovar por Telegram
                        </button>
                      </div>
                      <p className="font-semibold text-rose-800 text-[11px] leading-snug">
                        El mensaje ya va escrito con el ID de este equipo. Cuando te manden el código nuevo, pégalo en Ajustes → Inteligencia Artificial. También puedes elegir allí otro proveedor con tu propia clave (por ejemplo Z.ai).
                      </p>
                    </div>
                  )}
                </div>
              )}

              {aiAnalysisResult && (
                <div className="p-3.5 rounded-2xl bg-white border-2 border-purple-200 text-slate-800 text-xs space-y-2 shadow-xs leading-relaxed animate-pop">
                  <div className="flex items-center justify-between border-b border-purple-100 pb-1.5">
                    <span className="font-extrabold text-purple-950 flex items-center gap-1.5">
                      <span>✨ Análisis Financiero & Stock:</span>
                      {aiElapsed !== null && (
                        <span id="ai-elapsed" className="text-[10px] font-bold text-slate-400">⏱ {aiElapsed} s</span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void stopSpeaking();
                        setAiSpeaking(false);
                        setAiAnalysisResult(null);
                      }}
                      className="text-[10.5px] font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      Limpiar
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5" id="ai-report-actions">
                    <button
                      type="button"
                      id="btn-ai-speak"
                      onClick={handleToggleSpeakAi}
                      aria-pressed={aiSpeaking}
                      className={`px-3 py-2 rounded-xl text-[11.5px] font-extrabold border-2 cursor-pointer transition-colors ${
                        aiSpeaking
                          ? "bg-rose-600 border-rose-600 text-white"
                          : "bg-purple-600 border-purple-600 text-white hover:bg-purple-700"
                      }`}
                    >
                      {aiSpeaking ? "⏹ Detener" : "🔊 Escuchar"}
                    </button>
                    <button
                      type="button"
                      id="btn-ai-pdf"
                      disabled={aiPdfBusy}
                      onClick={() => handleAiPdf(false)}
                      className="px-3 py-2 rounded-xl text-[11.5px] font-extrabold border-2 border-purple-200 bg-purple-50 text-purple-900 hover:bg-purple-100 cursor-pointer disabled:opacity-60"
                    >
                      📄 {aiPdfBusy ? "Creando…" : "Guardar PDF"}
                    </button>
                    <button
                      type="button"
                      id="btn-ai-share"
                      disabled={aiPdfBusy}
                      onClick={() => handleAiPdf(true)}
                      className="px-3 py-2 rounded-xl text-[11.5px] font-extrabold border-2 border-purple-200 bg-purple-50 text-purple-900 hover:bg-purple-100 cursor-pointer disabled:opacity-60"
                    >
                      📤 Compartir PDF
                    </button>
                    <button
                      type="button"
                      id="btn-ai-share-text"
                      onClick={handleShareAiText}
                      className="px-3 py-2 rounded-xl text-[11.5px] font-extrabold border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      💬 Enviar texto
                    </button>
                    <button
                      type="button"
                      id="btn-ai-copy"
                      onClick={handleCopyAi}
                      className="px-3 py-2 rounded-xl text-[11.5px] font-extrabold border-2 border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      📋 Copiar
                    </button>
                  </div>
                  {aiActionMsg && (
                    <div id="ai-action-msg" role="status" className="text-[11px] font-bold text-purple-900 bg-purple-50 rounded-lg px-2.5 py-1.5">
                      {aiActionMsg}
                    </div>
                  )}
                  <div id="ai-answer-text" className="text-slate-800 text-[11.5px] font-medium space-y-1">
                    {aiAnalysisResult.replace(/\r/g, "").split("\n").map((raw, i) => {
                      const line = raw.trim();
                      if (!line) return <div key={i} className="h-1" />;
                      const heading = /^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line);
                      const bullet = /^[-*•]\s+/.test(line);
                      const text = line.replace(/^#{1,6}\s/, "").replace(/^[-*•]\s+/, "");
                      const parts = text.split(/\*\*(.+?)\*\*/g).map((seg, j) =>
                        j % 2 === 1 ? <strong key={j} className="font-extrabold text-slate-900">{seg}</strong> : seg.replace(/\*\*|__|`/g, "")
                      );
                      if (heading) return <div key={i} className="font-extrabold text-purple-950 text-[12.5px] pt-1">{parts}</div>;
                      if (bullet) return <div key={i} className="flex gap-1.5 pl-1"><span className="text-purple-500">•</span><span>{parts}</span></div>;
                      return <div key={i}>{parts}</div>;
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* DASHBOARD ANALÍTICO INTERACTIVO (SOLO INTERFAZ - EXCLUSIVO PANTALLA, NUNCA EN PDF/IMPRESIÓN OFICIAL) */}
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3 shadow-xs print:hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
            <h4 className="font-extrabold text-xs text-slate-900 dark:text-slate-100 uppercase tracking-wide">
              Análisis Interno de Capital Inmovilizado & Alertas de Riesgo
            </h4>
            <span className="text-[10.5px] font-bold text-slate-500">
              Panel exclusivo de control gerencial (no se incluye en PDF oficial)
            </span>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-[11px] text-left border-collapse min-w-[700px]">
              <thead>
                <tr className="bg-slate-800 text-white text-[10px] uppercase font-extrabold">
                  <th className="p-2.5 border border-slate-700">Producto</th>
                  <th className="p-2.5 border border-slate-700 text-right">Capital en Inv. Final (Costo CUP)</th>
                  <th className="p-2.5 border border-slate-700 text-right">Importe Vendido (CUP)</th>
                  <th className="p-2.5 border border-slate-700 text-right">Utilidad Generada (CUP)</th>
                  <th className="p-2.5 border border-slate-700 text-right">Margen (%)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {capitalAnalysis.map((it) => {
                  const isZeroRotation = it.isNoRotation;
                  return (
                    <tr key={it.productId} className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition">
                      <td className="p-2.5 border border-slate-200 dark:border-slate-800 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span>
                            {it.name}: {formatQuantity(it.invFinalCant)} {it.invFinalCant === 1 ? "unidad" : "unidades"}
                          </span>
                          {isZeroRotation && (
                            <span className="text-[10px] font-extrabold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-1.5 py-0.5 rounded-md">
                              (Alerta: Capital inmovilizado sin rotación)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono font-medium text-slate-800 dark:text-slate-200">
                        {formatAccounting(it.capitalInvFinalCosto)} CUP
                      </td>
                      <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-amber-700 dark:text-amber-400">
                        {formatAccounting(it.importeVendido)} CUP
                      </td>
                      <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {formatAccounting(it.utilidadGenerada)} CUP
                      </td>
                      <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-slate-700 dark:text-slate-300">
                        {it.margenPct.toFixed(1)}%
                      </td>
                    </tr>
                  );
                })}

                <tr className="bg-amber-50 dark:bg-amber-950/30 font-extrabold text-xs">
                  <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-amber-300">
                    Totales Generales: {formatQuantity(totals.invFinalCant)} unidades
                  </td>
                  <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono text-slate-900 dark:text-slate-100">
                    {formatAccounting(totals.invFinalValorCosto)} CUP
                  </td>
                  <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono text-amber-800 dark:text-amber-300 font-black">
                    {formatAccounting(totals.importeVendido)} CUP
                  </td>
                  <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono text-emerald-700 dark:text-emerald-400 font-black">
                    {formatAccounting(totals.gananciaBruta)} CUP
                  </td>
                  <td className="p-2.5 border border-slate-200 dark:border-slate-800 text-right font-mono text-emerald-700 dark:text-emerald-400">
                    {totals.margenPct.toFixed(1)}%
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {concentrationRiskAlerts.length > 0 && (
            <div className="space-y-2 pt-1">
              {concentrationRiskAlerts.map((alertMsg, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-300 dark:border-rose-900 text-rose-900 dark:text-rose-200 text-xs font-bold flex items-start gap-2 shadow-xs"
                >
                  <span className="text-sm shrink-0">⚠️</span>
                  <span className="leading-snug">{alertMsg}</span>
                </div>
              ))}
            </div>
          )}
        </div>


        {/* View Mode & Search Filter Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 print:hidden">
          {/* Search Box */}
          <div className="relative flex-1">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar producto en la tabla IPVE..."
              className="w-full h-10 pl-9 pr-3 rounded-2xl border border-slate-200 bg-slate-50 text-xs font-semibold outline-none focus:border-slate-800 transition"
            />
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">
              <IconSearch size={14} />
            </div>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          {/* View Mode Switcher */}
          <div className="flex items-center bg-slate-100 p-1 rounded-2xl border border-slate-200 shrink-0">
            <button
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === "table"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <IconDoc size={13} />
              <span>Vista Tabla (Hoja)</span>
            </button>
            <button
              onClick={() => setViewMode("cards")}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition cursor-pointer flex items-center gap-1.5 ${
                viewMode === "cards"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <IconBox size={13} />
              <span>Vista Fichas Móvil</span>
            </button>
          </div>
        </div>

        {/* Mobile Slide Controls Bar (Visible on mobile / responsive) */}
        {viewMode === "table" && (
          <div className="p-3 bg-slate-900 text-white rounded-2xl shadow-sm space-y-2.5 print:hidden">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse"></span>
                <span className="text-[11px] font-extrabold uppercase tracking-wide text-slate-200">
                  Deslizador de Columnas
                </span>
              </div>

              {/* Slider Action Buttons */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => slideTable("left")}
                  disabled={!canScrollLeft}
                  className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 border border-white/10 text-xs font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed active:scale-95"
                  title="Deslizar hacia la izquierda"
                >
                  ◀ Izq
                </button>
                <button
                  onClick={() => slideTable("right")}
                  disabled={!canScrollRight}
                  className="px-2.5 py-1 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-extrabold flex items-center gap-1 transition cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed active:scale-95 shadow-xs"
                  title="Deslizar hacia la derecha"
                >
                  Der ▶
                </button>
              </div>
            </div>

            {/* Quick Column Jumps (Shortcuts) */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              <span className="text-[10px] text-slate-400 font-bold uppercase shrink-0 mr-1">
                Ir a:
              </span>
              <button
                onClick={() => jumpToColumnSection(0)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 whitespace-nowrap transition cursor-pointer"
              >
                🏷️ Producto
              </button>
              <button
                onClick={() => jumpToColumnSection(220)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-slate-200 whitespace-nowrap transition cursor-pointer"
              >
                📦 Inventarios
              </button>
              <button
                onClick={() => jumpToColumnSection(480)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-amber-300 whitespace-nowrap transition cursor-pointer"
              >
                💰 Ventas & CUP
              </button>
              <button
                onClick={() => jumpToColumnSection(750)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-emerald-300 whitespace-nowrap transition cursor-pointer"
              >
                📈 Rentabilidad
              </button>
            </div>

            {/* Progress bar line */}
            <div className="w-full bg-white/10 h-1 rounded-full overflow-hidden">
              <div
                className="bg-amber-400 h-full transition-all duration-150 rounded-full"
                style={{ width: `${Math.max(15, scrollProgress)}%` }}
              ></div>
            </div>
          </div>
        )}

        {/* Official IPV Printable Document Section */}
        <div className="rounded-3xl border border-slate-200 bg-white p-4 md:p-6 shadow-sm print:border-none print:shadow-none print:p-0 space-y-4">
          {/* Printable Header with Interactive Edit Button */}
          <div className="relative border-b border-slate-300 pb-4">
            <div className={`flex justify-between gap-3 ${isPhone ? "flex-col items-stretch" : "flex-col sm:flex-row sm:items-center"}`}>
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-extrabold text-base md:text-xl uppercase tracking-tight text-slate-950 truncate">
                    {state.business.name || "ESTABLECIMIENTO COMERCIAL"}
                  </h2>
                  <button
                    onClick={() => setIsEditingHeader(true)}
                    className="p-1 rounded-lg bg-slate-100 hover:bg-purple-100 text-slate-600 hover:text-purple-800 transition cursor-pointer print:hidden shrink-0"
                    title="Editar nombre y datos del negocio"
                  >
                    <IconEdit size={13} />
                  </button>
                </div>

                <h3 className="font-bold text-xs md:text-sm text-purple-900 uppercase tracking-wide truncate">
                  {ipueSettings.documentTitle}
                </h3>
                {ipueSettings.documentSubtitle && (
                  <p className="text-[11px] text-slate-600 font-medium truncate">
                    {ipueSettings.documentSubtitle}
                  </p>
                )}

                <div className="text-[11px] text-slate-600 font-medium flex flex-wrap items-center gap-x-3 gap-y-0.5 pt-1">
                  <span>
                    Periodo: <strong className="text-slate-900">{periodLabel}</strong>
                  </span>
                  <span>•</span>
                  <span>
                    Moneda: <strong className="text-slate-900">CUP</strong>
                  </span>
                  {state.business.owner && (
                    <>
                      <span>•</span>
                      <span>
                        Titular: <strong className="text-slate-900">{state.business.owner}</strong>
                      </span>
                    </>
                  )}
                  {fiscalIdLines(state.business)
                    .filter((l) => l.key !== "owner")
                    .map((l) => (
                      <span key={l.key} className="contents">
                        <span>•</span>
                        <span className="ipv-fiscal">
                          {l.label}: <strong className="text-slate-900">{l.value}</strong>
                        </span>
                      </span>
                    ))}
                  {state.business.address && (
                    <>
                      <span>•</span>
                      <span className="truncate max-w-[200px]">{state.business.address}</span>
                    </>
                  )}
                </div>
              </div>

              <div className={`flex flex-col gap-1.5 shrink-0 w-full sm:w-auto ${isPhone ? "items-start pt-2 border-t border-slate-200" : "items-start sm:items-end"}`}>
                <div className={`text-[11px] text-slate-500 font-mono ${isPhone ? "text-left" : "text-left sm:text-right"}`}>
                  <div className="font-bold text-slate-700">
                    Emitido: {new Date().toLocaleDateString("es-ES")} {new Date().toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}
                  </div>
                  <div>CajaMaster Pro POS</div>
                  {state.business.phone && (
                    <div className="text-[10px] text-slate-400">Tel: {state.business.phone}</div>
                  )}
                </div>

                {/* 2 Botones: Compartir e Imprimir (Azul) dentro de este cuadro */}
                <div className="flex items-center gap-1.5 print:hidden pt-0.5 w-full sm:w-auto">
                  <button
                    onClick={() => handleGeneratePdf(true)}
                    disabled={isGeneratingPdf}
                    className="flex-1 sm:flex-initial px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer shadow-2xs active:scale-95"
                    title="Compartir documento oficial IPVE (PDF, WhatsApp, Telegram, Correo)"
                  >
                    <IconShare size={12} />
                    <span>Compartir</span>
                  </button>

                  <div className="flex-1 sm:flex-initial flex items-center bg-blue-900/90 hover:bg-blue-800 border border-blue-700 text-white rounded-xl overflow-hidden shadow-2xs">
                    <button
                      onClick={() => handlePrint()}
                      disabled={isPrinting}
                      className="flex-1 px-3 py-1.5 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 transition cursor-pointer active:scale-95 disabled:opacity-50"
                      title="Imprimir documento oficial en impresora térmica o predeterminada"
                    >
                      <IconPrinter size={12} />
                      <span>{isPrinting ? "Enviando..." : "Imprimir"}</span>
                    </button>
                    <button
                      onClick={() => setShowPrinterSelector(true)}
                      className="px-1.5 py-1.5 hover:bg-blue-700 text-blue-200 hover:text-white transition cursor-pointer border-l border-blue-700/60 shrink-0"
                      title="Configurar o seleccionar impresora"
                    >
                      <IconSliders size={11} />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* VIEW MODE: SPREADSHEET TABLE */}
          {viewMode === "table" ? (
            <div
              ref={tableContainerRef}
              className="overflow-x-auto relative rounded-2xl border border-slate-200 shadow-inner scroll-smooth"
            >
              <table className="w-full text-[11px] text-left border-collapse min-w-[1050px]">
                <thead>
                  <tr className="bg-slate-900 text-white text-[10px] uppercase font-extrabold sticky top-0 z-30">
                    <th className="p-2.5 border border-slate-800 sticky left-0 bg-slate-900 z-30 min-w-[150px] shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                      Producto
                    </th>
                    <th className="p-2 border border-slate-800 text-center min-w-[40px]">U/M</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[70px]">Inv. Inicial</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[65px]">Entradas</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[65px]">Disp. Vta</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[60px] text-rose-300">Mermas</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[65px]">Inv. Final</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[65px] bg-slate-800">Vendido</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[75px] text-slate-300">Costo Unit.</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[75px]">Precio Vta</th>
                    <th className="p-2 border border-slate-800 text-right bg-amber-500 text-slate-950 min-w-[90px] font-black">
                      Importe CUP
                    </th>
                    <th className="p-2 border border-slate-800 text-right min-w-[85px]">Costo de Venta</th>
                    <th className="p-2 border border-slate-800 text-right min-w-[85px] bg-emerald-950/40 text-emerald-300 font-extrabold">
                      Utilidad CUP
                    </th>
                    <th className="p-2 border border-slate-800 text-right min-w-[60px]">Margen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ipvRows.length === 0 ? (
                    <tr>
                      <td colSpan={14} className="p-8 text-center text-slate-500 font-semibold text-xs">
                        No se encontraron productos que coincidan con la búsqueda.
                      </td>
                    </tr>
                  ) : (
                    ipvRows.map((r) => {
                      const cleanTitleName = toTitleCase(r.name);
                      const cleanUnit = normalizeUnit(r.unit);

                      return (
                        <tr key={r.productId} className="hover:bg-slate-50 transition">
                          {/* Sticky Product Column con Capitalización Title Case */}
                          <td className="p-2.5 border border-slate-200 dark:border-slate-800 font-extrabold text-slate-950 dark:text-slate-100 sticky left-0 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 z-20 shadow-[2px_0_5px_rgba(0,0,0,0.06)]">
                            <div className="truncate max-w-[150px] sm:max-w-[200px]" title={cleanTitleName}>
                              {cleanTitleName}
                            </div>
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-center font-bold text-slate-600 dark:text-slate-400">
                            {cleanUnit}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-medium">
                            {formatQuantity(r.invInicialCant)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono text-emerald-700 dark:text-emerald-400 font-bold">
                            {r.entradasCant > 0 ? `+${formatQuantity(r.entradasCant)}` : "0"}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-slate-800 dark:text-slate-200">
                            {formatQuantity(r.dispVentaCant)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-medium text-rose-600 dark:text-rose-400">
                            {r.mermasCant > 0 ? `-${formatQuantity(r.mermasCant)}` : "0"}
                          </td>
                          <td className={`p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold ${r.invFinalCant < 0 ? "text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40" : "text-slate-800 dark:text-slate-200"}`}>
                            {formatQuantity(r.invFinalCant)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-extrabold text-slate-950 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/40">
                            {formatQuantity(r.vendidoCant)}
                          </td>
                          <td className={`p-2 border border-slate-200 dark:border-slate-800 text-right font-mono ${r.costoUnitario > 0 ? "text-slate-600 dark:text-slate-400" : "text-amber-700 dark:text-amber-300 font-bold bg-amber-50 dark:bg-amber-950/40"}`}>
                            {formatAccounting(r.costoUnitario)}{r.costoUnitario > 0 ? "" : " ⚠️"}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono text-slate-700 dark:text-slate-300">
                            {formatAccounting(r.precioVenta)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-extrabold text-slate-950 dark:text-amber-200 bg-amber-100/70 dark:bg-amber-950/60">
                            {formatAccounting(r.importeVendido)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono text-slate-700 dark:text-slate-300">
                            {formatAccounting(r.costoTotal)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50/50 dark:bg-emerald-950/30">
                            {formatAccounting(r.gananciaBruta)}
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                            {r.importeVendido > 0 ? `${r.margenPct.toFixed(1)}%` : "-"}
                          </td>
                        </tr>
                      );
                    })
                  )}

                  {/* Table Totals Row */}
                  <tr className="bg-slate-900 text-white font-extrabold text-xs sticky bottom-0 z-30">
                    <td className="p-2.5 border border-slate-800 sticky left-0 bg-slate-900 z-30 shadow-[2px_0_5px_rgba(0,0,0,0.3)]">
                      TOTALES GENERALES
                    </td>
                    <td className="p-2 border border-slate-800 text-center">-</td>
                    <td className="p-2 border border-slate-800 text-right font-mono">
                      {formatQuantity(totals.invInicialCant)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-emerald-400">
                      {totals.entradasCant > 0 ? `+${formatQuantity(totals.entradasCant)}` : "0"}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-slate-200">
                      {formatQuantity(totals.dispVentaCant)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-rose-400">
                      {totals.mermasCant > 0 ? `-${formatQuantity(totals.mermasCant)}` : "0"}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-slate-200">
                      {formatQuantity(totals.invFinalCant)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-amber-300">
                      {formatQuantity(totals.vendidoCant)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right text-slate-500">-</td>
                    <td className="p-2 border border-slate-800 text-right text-slate-500">-</td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-amber-400 font-black">
                      {formatAccounting(totals.importeVendido)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono">
                      {formatAccounting(totals.costoTotal)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-emerald-400 font-black">
                      {formatAccounting(totals.gananciaBruta)}
                    </td>
                    <td className="p-2 border border-slate-800 text-right font-mono text-emerald-400">
                      {totals.margenPct.toFixed(1)}%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          ) : (
            /* VIEW MODE: MOBILE CARDS */
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {ipvRows.map((r) => {
                const cleanTitleName = toTitleCase(r.name);
                const cleanUnit = normalizeUnit(r.unit);

                return (
                  <div
                    key={r.productId}
                    className="p-4 rounded-2xl border border-slate-200 bg-slate-50/60 shadow-xs space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-2">
                      <div>
                        <h4 className="font-extrabold text-sm text-slate-900">{cleanTitleName}</h4>
                        <span className="text-[11px] text-slate-500 font-medium">
                          U/M: <strong className="text-slate-800">{cleanUnit}</strong> • Costo Unit.: {formatAccounting(r.costoUnitario)} CUP • Precio: {formatAccounting(r.precioVenta)} CUP
                        </span>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] font-extrabold uppercase text-slate-500 block">
                          IMPORTE VENTA
                        </span>
                        <span className="font-mono font-black text-sm text-amber-600">
                          {formatAccounting(r.importeVendido)} CUP
                        </span>
                      </div>
                    </div>

                    {/* 3 per row on phones (6 in one row on wide screens): labels never overflow */}
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-xs">
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase leading-tight">INICIAL</div>
                        <div className="font-mono font-bold text-slate-800 truncate">{formatQuantity(r.invInicialCant)}</div>
                      </div>
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase leading-tight">ENTRADAS</div>
                        <div className="font-mono font-bold text-emerald-700 truncate">{r.entradasCant > 0 ? `+${formatQuantity(r.entradasCant)}` : "0"}</div>
                      </div>
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase leading-tight">DISPONIBLE</div>
                        <div className="font-mono font-bold text-slate-900 truncate">{formatQuantity(r.dispVentaCant)}</div>
                      </div>
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase leading-tight">VENDIDAS</div>
                        <div className="font-mono font-bold text-amber-700 truncate">{r.vendidoCant > 0 ? `-${formatQuantity(r.vendidoCant)}` : "0"}</div>
                      </div>
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-rose-400 uppercase leading-tight">MERMAS</div>
                        <div className="font-mono font-bold text-rose-600 truncate">{r.mermasCant > 0 ? `-${formatQuantity(r.mermasCant)}` : "0"}</div>
                      </div>
                      <div className="px-1 py-1.5 rounded-xl bg-white border border-slate-200 min-w-0">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase leading-tight">FINAL</div>
                        <div className={`font-mono font-bold truncate ${r.invFinalCant < 0 ? "text-rose-600" : "text-slate-800"}`}>{formatQuantity(r.invFinalCant)}</div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between text-xs pt-1 border-t border-slate-200 gap-2">
                      <span className="text-slate-600 font-semibold">
                        Costo Venta: <strong className="text-slate-900">{formatAccounting(r.costoTotal)}</strong>
                      </span>
                      <span className="text-emerald-700 font-bold">
                        Utilidad: <strong>+{formatAccounting(r.gananciaBruta)} CUP</strong>
                      </span>
                      <span className="font-mono font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-md text-[11px]">
                        Margen: {r.margenPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {negativeStockItems.length > 0 && (
            <div id="ipv-negative-stock-warning" className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 text-rose-900 dark:text-rose-200 text-xs font-semibold">
              ⚠️ {negativeStockItems.length === 1 ? "Producto vendido sin entrada registrada" : `${negativeStockItems.length} productos vendidos sin entrada registrada`}:{" "}
              <strong>{negativeStockItems.join(", ")}</strong>. Su inventario final sale negativo: se vendió más de lo que consta como
              disponible. Registra la mercancía que entró (STOCK → «Movimiento» → «Entrada (+)») o corrígela con «Ajuste Físico» para que el informe cuadre.
            </div>
          )}

          {noCostRows.length > 0 && (
            <div id="ipv-no-cost-warning" className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold">
              ⚠️ {noCostRows.length === 1 ? "Producto sin costo registrado" : `${noCostRows.length} productos sin costo registrado`}:{" "}
              <strong>{noCostRows.map((r) => r.name).join(", ")}</strong>. La valoración a precio de costo y la utilidad no son
              exactas hasta que pongas su costo (Stock → editar el producto → «Costo Unitario»).
            </div>
          )}

          {/* SECCIÓN 1: VALORACIÓN DEL INVENTARIO FINAL & ARQUEO DE CIERRE POR MÉTODO DE PAGO */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="font-extrabold text-xs text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  Valoración del Inventario Final (Existencias)
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Stock Final Total:</span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatQuantity(totals.existenciasCant)} u
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Valor a Costo:</span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatAccounting(totals.invFinalValorCosto)} CUP
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Valor a Venta (PVP):</span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatAccounting(totals.invFinalValorVenta)} CUP
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3.5 sm:p-4 rounded-2xl bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-1 border-b border-slate-200 dark:border-slate-800 pb-2">
                <h4 className="font-extrabold text-xs text-slate-900 dark:text-slate-100 uppercase tracking-wide">
                  Arqueo de Cierre y Formas de Pago
                </h4>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Cobrado en Efectivo:</span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatAccounting(paymentBreakdown.cashTotal)} CUP
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                  <span className="text-[10px] text-slate-500 font-bold uppercase block">Transferencias / Digital:</span>
                  <span className="text-sm font-extrabold text-slate-900 dark:text-slate-100 font-mono">
                    {formatAccounting(paymentBreakdown.digitalTotal)} CUP
                  </span>
                </div>

                <div className="bg-white dark:bg-slate-800 p-2.5 rounded-xl border border-emerald-200 dark:border-emerald-800/60">
                  <span className="text-[10px] text-emerald-700 dark:text-emerald-400 font-bold uppercase block">Total Importe Vendido:</span>
                  <span className="text-sm font-black text-emerald-700 dark:text-emerald-400 font-mono">
                    {formatAccounting(totals.importeVendido)} CUP
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Official Signatures for IPUE / IPV Printout */}
          <div className="pt-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-center text-xs text-slate-600 font-sans border-t border-slate-300 mt-6">
            <div className="p-3 bg-slate-50/50 rounded-2xl border border-slate-100 print:bg-transparent print:border-none">
              <div className="border-t border-slate-900 pt-2 font-bold text-slate-900">
                {ipueSettings.signature1}
              </div>
              <div className="text-[10px] text-slate-500">Firma y Cuño</div>
            </div>
            <div className="p-3 bg-slate-50/50 rounded-2xl border border-slate-100 print:bg-transparent print:border-none">
              <div className="border-t border-slate-900 pt-2 font-bold text-slate-900">
                Arqueo: CUP {formatAccounting(totals.importeVendido)}
              </div>
              <div className={`text-[10px] ${negativeStockItems.length ? "text-rose-600 font-bold" : "text-slate-500"}`}>
                {negativeStockItems.length ? "Revisar: inventario final negativo" : "Verificado conforme (100% Cuadre)"}
              </div>
            </div>
            <div className="p-3 bg-slate-50/50 rounded-2xl border border-slate-100 print:bg-transparent print:border-none">
              <div className="border-t border-slate-900 pt-2 font-bold text-slate-900">
                {ipueSettings.signature3}
              </div>
              <div className="text-[10px] text-slate-500">Auditoría y Cierre</div>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL: PERSONALIZAR ENCABEZADO Y DATOS DE LA TABLA IPUE */}
      {isEditingHeader && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setIsEditingHeader(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-3xl p-5 sm:p-6 shadow-2xl space-y-4 my-auto border border-slate-200 animate-pop"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-3 gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold shrink-0">
                  <IconEdit size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-extrabold text-sm text-slate-900 truncate">
                    Personalizar Encabezado IPVE
                  </h3>
                  <p className="text-[11px] text-slate-500 leading-snug break-words">
                    Edita el nombre del establecimiento, títulos oficiales y firmas
                  </p>
                </div>
              </div>
              <button
                onClick={() => setIsEditingHeader(false)}
                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs flex items-center justify-center cursor-pointer shrink-0"
              >
                ✕
              </button>
            </div>

            <div className="space-y-3.5 max-h-[calc(65vh/var(--app-scale,1))] overflow-y-auto pr-1">
              {/* Business Name */}
              <div>
                <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                  Nombre del Establecimiento / Negocio *
                </label>
                <input
                  type="text"
                  value={bizName}
                  onChange={(e) => setBizName(e.target.value)}
                  placeholder="Ej: Cafetería El Prado / Mi Negocio"
                  className="w-full h-11 px-3.5 rounded-xl border border-slate-200 font-bold text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                  autoFocus
                />
              </div>

              {/* Document Title */}
              <div>
                <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                  Título Principal del Informe
                </label>
                <input
                  type="text"
                  value={editDocTitle}
                  onChange={(e) => setEditDocTitle(e.target.value)}
                  placeholder="Ej: CONTROL DE MERCANCÍA EN ÁREA DE VENTA (INFORME IPVE / IPV)"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 font-semibold text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                />
              </div>

              {/* Subtitle */}
              <div>
                <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                  Subtítulo / Régimen
                </label>
                <input
                  type="text"
                  value={editDocSubtitle}
                  onChange={(e) => setEditDocSubtitle(e.target.value)}
                  placeholder="Ej: Control Oficial de Existencias, Precios y Utilidades"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                />
              </div>

              {/* Owner & Phone Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                    Administrador / Responsable
                  </label>
                  <input
                    type="text"
                    value={bizOwner}
                    onChange={(e) => setBizOwner(e.target.value)}
                    placeholder="Ej: Juan Pérez"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                    Teléfono de Contacto
                  </label>
                  <input
                    type="text"
                    value={bizPhone}
                    onChange={(e) => setBizPhone(e.target.value)}
                    placeholder="Ej: +53 5200-0000"
                    className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                  />
                </div>
              </div>

              {/* Address */}
              <div>
                <label className="text-[11px] font-extrabold text-slate-700 block mb-1 uppercase">
                  Dirección del Local
                </label>
                <input
                  type="text"
                  value={bizAddress}
                  onChange={(e) => setBizAddress(e.target.value)}
                  placeholder="Ej: Calle 23 entre G y H, Vedado"
                  className="w-full h-10 px-3.5 rounded-xl border border-slate-200 text-xs text-slate-900 outline-none focus:border-purple-600 transition"
                />
              </div>

              {/* Signatures customization */}
              <div className="pt-2 border-t border-slate-200">
                <span className="text-[11px] font-extrabold text-slate-700 block mb-2 uppercase">
                  Cargos y Firmas en el Pie del Informe
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Firma 1:</label>
                    <input
                      type="text"
                      value={editSig1}
                      onChange={(e) => setEditSig1(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 font-medium outline-none focus:border-purple-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Firma 2:</label>
                    <input
                      type="text"
                      value={editSig2}
                      onChange={(e) => setEditSig2(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 font-medium outline-none focus:border-purple-500"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-slate-500 font-bold block mb-0.5">Firma 3:</label>
                    <input
                      type="text"
                      value={editSig3}
                      onChange={(e) => setEditSig3(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-xs text-slate-800 dark:text-slate-100 font-medium outline-none focus:border-purple-500"
                    />
                  </div>
                </div>
              </div>

              {/* Custom Notes */}
              <div>
                <label className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 block mb-1 uppercase">
                  Notas u Observaciones adicionales (Opcional)
                </label>
                <textarea
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="Escribe aclaraciones que aparecerán impresas en el informe..."
                  className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-slate-100 outline-none focus:border-purple-600 transition"
                />
              </div>
            </div>

            {/* Actions */}
            <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-2">
              <button
                onClick={handleResetHeaderToDefaults}
                className="text-xs font-bold text-slate-500 hover:text-rose-600 transition cursor-pointer"
              >
                Valores por defecto
              </button>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => setIsEditingHeader(false)}
                  className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveHeader}
                  className="px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-extrabold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs"
                >
                  <IconCheck size={14} />
                  <span>Guardar Cambios</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Printer Selector Modal */}
      <PrinterSelectionModal
        isOpen={showPrinterSelector}
        onClose={() => setShowPrinterSelector(false)}
        onSelectAndPrint={(selectedPrinter) => {
          handlePrint(selectedPrinter);
        }}
        title="Seleccionar Impresora para Reporte IPVE"
        subtitle={`Periodo: ${periodLabel} - Total: ${formatCurrency(totals.importeVendido, "CUP", state.rates)}`}
      />

      {/* Interactive Inventory & IPVE Audit Inspection Modal */}
      <AuditReportModal
        report={auditModalReport}
        onClose={() => setAuditModalReport(null)}
        title="Auditoría de Mercancía e Inventario"
        subtitle="Verificación de fórmulas de existencias, márgenes y Kardex"
      />

      {/* Universal Storage Destination Dialog (Memoria Interna / Externa / Nube) */}
      <StorageDestinationModal
        isOpen={!!storagePayload}
        payload={storagePayload}
        onClose={() => setStoragePayload(null)}
        onSaved={(res) => {
          if (res.success) {
            setPdfToast(res.message);
            setTimeout(() => setPdfToast(null), 3500);
          }
        }}
      />
      {/* Reset Header Confirmation Modal */}
      <ConfirmationModal
        isOpen={confirmResetHeader}
        title="¿Restablecer Encabezados y Firmas?"
        message="¿Deseas restablecer los títulos oficiales, subtítulos y cargos de firmas del informe IPVE a los valores predeterminados de fábrica?"
        confirmText="Sí, Restablecer"
        cancelText="Cancelar"
        danger={false}
        icon="alert"
        onConfirm={() => {
          setBizName("Mi Establecimiento Comercial");
          setBizOwner("Administración");
          setBizAddress("");
          setBizPhone("");
          setEditDocTitle("CONTROL DE MERCANCÍA EN ÁREA DE VENTA (INFORME IPVE / IPV)");
          setEditDocSubtitle("Control Oficial de Existencias, Precios y Utilidades");
          setEditSig1("Conformado por (Dependiente)");
          setEditSig2("Fondo de Caja & Efectivo");
          setEditSig3("Aprobado por (Administrador)");
          setEditNotes("");
          setConfirmResetHeader(false);
        }}
        onClose={() => setConfirmResetHeader(false)}
      />
    </div>
  );
}
