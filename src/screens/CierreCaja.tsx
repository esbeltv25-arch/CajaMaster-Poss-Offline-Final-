import { useState, useMemo } from "react";
import { NumericInput } from "../components/NumericInput";
import { useStore, actions, getState } from "../store";
import { useTheme } from "../themeContext";
import { TopBar } from "../components/Layout";
import {
  IconClipboardCheck,
  IconCoins,
  IconCheck,
  IconPrinter,
  IconAlert,
  IconCalendar,
  IconReceipt,
  IconBox,
  IconWhatsApp,
  IconTelegram,
  IconMail,
  IconCopy,
  IconShare,
  IconSend,
  IconDownload,
  IconSliders,
  IconFileSpreadsheet,
  IconShieldCheck,
  IconScale,
} from "../components/Icons";
import { formatCurrency, roundCurrency } from "../utils/currency";
import { useUserSession, getSession, endShift } from "../services/userSession";

/** Cash portion of a sale. Same rule as the IPVE report (Reportes.tsx). */
import { annulmentLine, annulmentsRefundTotal, currentShiftStart, inShift, shiftAnnulments } from "../utils/annulments";
import { localDateKey } from "../utils/expiry";
function mixedCashPart(s: { paymentMethod: string; total: number; cashPaid?: number }): number {
  const total = Number(s.total) || 0;
  if (s.paymentMethod !== "mixed") return total;
  return typeof s.cashPaid === "number" && s.cashPaid > 0 && s.cashPaid < total ? s.cashPaid : total;
}
import type {
  CashCurrencyCount,
  CurrencyCode, DailyClosing, PhysicalCountItem, BusinessInfo, ExchangeRates, PrinterDevice } from "../types";
import { generateZReportPdf, buildZReportPdfPayload } from "../utils/pdfExport";
import {
  downloadOrShareDailyClosingCsv,
  downloadOrShareAllClosingsCsv,
  buildZReportCsvPayload,
  buildAllClosingsCsvPayload,
} from "../utils/csvExport";
import {
  printZReportTicket,
  getDefaultPrinter,
  getPrinterSettings,
} from "../services/printerService";
import { PrinterSelectionModal } from "../components/PrinterSelectionModal";
import { ExpensesRigModal } from "../components/ExpensesRigModal";
import { todayKey } from "../utils/rig";
import { auditCashClosing, sanitizeClosingData, type AuditReport } from "../utils/auditEngine";
import { AuditReportModal } from "../components/AuditReportModal";
import { StorageDestinationModal } from "../components/StorageDestinationModal";
import type { FileExportPayload } from "../utils/fileStorage";
import { openTelegramShare, generateTelegramZReportText } from "../utils/telegramSharing";
import { openWhatsAppUniversal, openTelegramUniversal, universalShare } from "../utils/universalShare";
import { openExternalUrl } from "../utils/nativeBridge";
import { performAutomaticClosingBackup } from "../utils/backupEngine";
import { zCashRows, zSalesRows, zReportBodyLines, zShiftText, zDate, zDateText, zDiscrepancyText } from "../utils/zReport";
import { computeInventoryFlow, inventoryFlowTotals } from "../utils/inventoryFlow";
import jsPDF from "jspdf";
import { fiscalIdLines, fiscalIdText } from "../utils/receiptHeader";

export function generateZReportShareText(
  closing: DailyClosing,
  biz: BusinessInfo,
  rates: ExchangeRates
): string {
  const bizName = biz.name || "ESTABLECIMIENTO COMERCIAL";
  const lines = [
    `📊 *INFORME Z - CIERRE DE CAJA*`,
    `🏢 *${bizName.toUpperCase()}*`,
    closing.cashier || biz.owner ? `👤 Responsable: ${closing.cashier || biz.owner}` : "",
    fiscalIdText(biz) ? `🧾 ${fiscalIdText(biz)}` : "",
    biz.phone ? `📞 Tel: ${biz.phone}` : "",
    biz.address ? `📍 Dirección: ${biz.address}` : "",
    `📅 ${zDateText(closing)}`,
    zShiftText(closing) ? `🕘 ${zShiftText(closing)}` : "",
    `--------------------------------`,
    ...zReportBodyLines(closing, rates),
    `--------------------------------`,
    `Emitido con CajaMaster POS 📱`,
  ];
  return lines.filter(Boolean).join("\n");
}

export const CUBAN_DENOMINATIONS = [
  { value: 20000, label: "20.000 CUP", tag: "Nuevo", isNew: true },
  { value: 10000, label: "10.000 CUP", tag: "Nuevo", isNew: true },
  { value: 5000, label: "5.000 CUP", tag: "Billete", isNew: false },
  { value: 2000, label: "2.000 CUP", tag: "Billete", isNew: false },
  { value: 1000, label: "1.000 CUP", tag: "Billete", isNew: false },
  { value: 500, label: "500 CUP", tag: "Billete", isNew: false },
  { value: 200, label: "200 CUP", tag: "Billete", isNew: false },
  { value: 100, label: "100 CUP", tag: "Billete", isNew: false },
  { value: 50, label: "50 CUP", tag: "Billete", isNew: false },
  { value: 20, label: "20 CUP", tag: "Billete", isNew: false },
  { value: 10, label: "10 CUP", tag: "Billete", isNew: false },
  { value: 5, label: "5 CUP", tag: "Moneda / Billete", isNew: false },
  { value: 1, label: "1 CUP / Monedas", tag: "Moneda", isNew: false },
];

export function CierreCajaScreen() {
  const state = useStore();
  const { layoutMode } = useTheme();
  const isPhone = layoutMode === "phone";

  // Fondo de caja inicial sugerido: el del último cierre (1000 si no hay ninguno)
  const [openingCash, setOpeningCash] = useState<number>(() => {
    const last = [...(state.closings || [])].sort((a, b) => b.closedAt - a.closedAt)[0];
    return last && typeof last.openingCash === "number" && last.openingCash >= 0 ? last.openingCash : 1000;
  });
  const [showExpenses, setShowExpenses] = useState<null | "gastos" | "rig">(null);
  const [countedCash, setCountedCash] = useState<number | "">("");
  // Physical count of foreign currency cash (USD/EUR/MLC), in that currency
  const [foreignCounted, setForeignCounted] = useState<Record<string, number | "">>({});
  const [showDenomCalculator, setShowDenomCalculator] = useState(false);
  const [billCounts, setBillCounts] = useState<Record<number, number>>({});
  const [physicalCounts, setPhysicalCounts] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    state.products.forEach((p) => {
      map[p.id] = p.stock;
    });
    return map;
  });
  const [notes, setNotes] = useState("");
  const [lastClosing, setLastClosing] = useState<DailyClosing | null>(null);
  // Shown after the Z of a closing that was just made: «Turno cerrado», before the PIN screen
  const [shiftClosedCard, setShiftClosedCard] = useState<DailyClosing | null>(null);
  const { session } = useUserSession();
  const [selectedHistoricalClosing, setSelectedHistoricalClosing] = useState<DailyClosing | null>(null);
  const [copyToast, setCopyToast] = useState<string | null>(null);
  const [auditModalReport, setAuditModalReport] = useState<AuditReport | null>(null);
  const [storagePayload, setStoragePayload] = useState<FileExportPayload | null>(null);

  // Shift period: from the last closing (even if it was yesterday: a shift that crosses midnight, or
  // a closing forgotten until the next day, keeps its sales). Recomputed on every render.
  const nowTs = Date.now();
  const periodStart = currentShiftStart(state.closings, nowTs, state.sales);
  const lastClosingToday = state.closings.find((c) => c.closedAt === periodStart) || null;
  const startOfToday = (() => {
    const d = new Date(nowTs);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  })();

  const todaySales = useMemo(() => {
    return state.sales.filter(
      (s) =>
        inShift(s.ts, periodStart, state.closings) &&
        s.paymentStatus !== "CANCELADO" &&
        s.paymentStatus !== "FALLIDO"
    );
  }, [state.sales, state.closings, periodStart]);
  // The shift holds sales of an earlier day (forgotten closing or a night shift)
  const firstSaleTs = todaySales.reduce((acc, s) => Math.min(acc, s.ts), Infinity);
  const shiftFromEarlierDay = Number.isFinite(firstSaleTs) && firstSaleTs < startOfToday;
  // The Z belongs to the business day on which its first sale was made
  const closingDate = localDateKey(new Date(Number.isFinite(firstSaleTs) ? firstSaleTs : nowTs));
  // Start written on the Z: a normal day (last closing was last night, no sales before midnight) still
  // reads «desde el inicio del día»; the exact boundary is only shown for a shift that spans two days.
  const reportStart = shiftFromEarlierDay || periodStart >= startOfToday ? periodStart : startOfToday;
  // When the open shift started: the previous closing (what the Z prints), or the first sale if there was none
  const shiftStartTs = periodStart > 0 ? periodStart : Number.isFinite(firstSaleTs) ? firstSaleTs : nowTs;
  const shortDayTime = (ts: number) =>
    new Date(ts).toLocaleString("es-ES", { weekday: "long", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

  // Sales per seller in this period (only when users are configured)
  const salesBySeller = useMemo(() => {
    const map = new Map<string, { tickets: number; total: number }>();
    todaySales.forEach((s) => {
      if (!s.sellerName) return;
      const cur = map.get(s.sellerName) || { tickets: 0, total: 0 };
      cur.tickets++;
      cur.total += s.total || 0;
      map.set(s.sellerName, cur);
    });
    return [...map.entries()];
  }, [todaySales]);

  const cashSalesTotal = useMemo(() => {
    return roundCurrency(
      todaySales
        // A cash sale still PENDIENTE is a delivery handed over unpaid: that money is not in the drawer yet
        .filter((s) => (s.paymentMethod === "cash" && s.paymentStatus !== "PENDIENTE") || s.paymentMethod === "mixed")
        .reduce((a, b) => a + mixedCashPart(b), 0)
    );
  }, [todaySales]);

  const pendingCashTotal = useMemo(() => {
    return roundCurrency(
      todaySales.filter((s) => s.paymentMethod === "cash" && s.paymentStatus === "PENDIENTE").reduce((a, b) => a + (b.total || 0), 0)
    );
  }, [todaySales]);

  const transferSalesTotal = useMemo(() => {
    return roundCurrency(
      todaySales
        .filter(
          (s) =>
            s.paymentMethod === "transfer" ||
            s.paymentMethod === "transfermovil" ||
            s.paymentMethod === "enzona" ||
            s.paymentMethod === "mixed"
        )
        .reduce((a, b) => a + (b.paymentMethod === "mixed" ? (b.total || 0) - mixedCashPart(b) : b.total || 0), 0)
    );
  }, [todaySales]);

  const totalSalesAmount = roundCurrency(cashSalesTotal + transferSalesTotal + pendingCashTotal);
  // Fórmula obligatoria: [Efectivo Esperado (Teórico)] = [Fondo Inicial] + [Ventas en Efectivo]
  // Expenses paid in CUP with money taken from the till during this shift
  const drawerExpensesCUP = useMemo(
    () =>
      roundCurrency(
        (state.expenses || [])
          .filter(
            (e) =>
              e.fromCashDrawer &&
              e.paymentMethod === "cash" &&
              (!e.currency || e.currency === "CUP") &&
              inShift(e.createdAt, periodStart, state.closings)
          )
          .reduce((a, e) => a + e.amount, 0)
      ),
    [state.expenses, state.closings, periodStart]
  );
  // Sales annulled during this shift; refunds of sales of earlier shifts come out of the drawer
  const annulments = useMemo(() => shiftAnnulments(state.sales, periodStart), [state.sales, periodStart]);
  const drawerRefundsCUP = annulmentsRefundTotal(annulments);
  // Deliveries of earlier shifts handed over unpaid and collected during this shift: that cash is in the drawer now
  const lateCashCollected = useMemo(
    () =>
      roundCurrency(
        state.sales
          .filter(
            (s) =>
              s.paymentMethod === "cash" &&
              s.paymentStatus === "COMPLETADO" &&
              typeof s.paidAt === "number" &&
              !inShift(s.ts, periodStart, state.closings) &&
              inShift(s.paidAt, periodStart, state.closings)
          )
          .reduce((a, s) => a + (s.total || 0), 0)
      ),
    [state.sales, state.closings, periodStart]
  );
  const expectedCashInDrawer = roundCurrency(openingCash + cashSalesTotal + lateCashCollected - drawerExpensesCUP - drawerRefundsCUP);

  // ---- Cash by currency: sales charged in USD/EUR/MLC leave that currency in the drawer
  const foreignCash = useMemo(() => {
    const map: Record<string, { expected: number; expectedCUP: number }> = {};
    todaySales.forEach((s) => {
      if (s.paymentMethod !== "cash" && s.paymentMethod !== "mixed") return;
      const cur = s.currency || "CUP";
      if (cur === "CUP") return;
      const partCUP = mixedCashPart(s);
      const rate = s.exchangeRate || state.rates[cur] || 1;
      if (!map[cur]) map[cur] = { expected: 0, expectedCUP: 0 };
      map[cur].expected += partCUP / rate;
      map[cur].expectedCUP += partCUP;
    });
    return Object.entries(map).map(([currency, v]) => {
      const expected = roundCurrency(v.expected);
      // Average rate of the day's sales in that currency: counting exactly what was received gives 0 difference
      const rate = v.expected > 0 ? v.expectedCUP / v.expected : state.rates[currency as CurrencyCode] || 1;
      const raw = foreignCounted[currency];
      const counted = raw === "" || raw === undefined ? expected : raw;
      return {
        currency: currency as CurrencyCode,
        expected,
        expectedCUP: roundCurrency(v.expectedCUP),
        counted: roundCurrency(counted),
        entered: !(raw === "" || raw === undefined),
        difference: roundCurrency(counted - expected),
        countedCUP: roundCurrency(counted * rate),
        rate,
      };
    });
  }, [todaySales, state.rates, foreignCounted]);
  const hasForeignCash = foreignCash.length > 0;
  const foreignExpectedCUP = roundCurrency(foreignCash.reduce((a, r) => a + r.expectedCUP, 0));
  const foreignCountedCUP = roundCurrency(foreignCash.reduce((a, r) => a + r.countedCUP, 0));
  // CUP that must be in the drawer: opening + sales charged in CUP
  const expectedCUPInDrawer = roundCurrency(expectedCashInDrawer - foreignExpectedCUP);
  // A drawer can never hold less than 0: used when nothing was counted
  const defaultCountCUP = Math.max(0, expectedCUPInDrawer);
  const defaultCountTotal = Math.max(0, expectedCashInDrawer);
  const expectedIsNegative = expectedCashInDrawer < 0;
  const anyCountEntered = countedCash !== "" || foreignCash.some((r) => r.entered);

  // Total counted, expressed in CUP (CUP count + foreign counts converted)
  const realCountedNum = roundCurrency(
    (typeof countedCash === "number" ? Math.max(0, countedCash) : hasForeignCash ? defaultCountCUP : 0) + foreignCountedCUP
  );
  // Fórmula obligatoria: [Descuadre / Diferencia] = [Efectivo Contado (Físico)] - [Efectivo Esperado (Teórico)]
  const cashDiscrepancy = roundCurrency(realCountedNum - expectedCashInDrawer);

  const totalFromBills = useMemo(() => {
    return Object.entries(billCounts).reduce((sum, [valStr, count]) => {
      return sum + (Number(valStr) * (Number(count) || 0));
    }, 0);
  }, [billCounts]);

  const handleUpdateBillCount = (denomVal: number, count: number) => {
    setBillCounts((prev) => ({
      ...prev,
      [denomVal]: Math.max(0, count || 0),
    }));
  };

  const handleApplyBillsToCounted = () => {
    setCountedCash(totalFromBills);
  };

  // Physical Inventory Metrics
  const countItems: PhysicalCountItem[] = useMemo(() => {
    return state.products.map((p) => {
      const physical = physicalCounts[p.id] !== undefined ? physicalCounts[p.id] : p.stock;
      return {
        productId: p.id,
        name: p.name,
        unit: p.unit,
        systemStock: p.stock,
        physicalStock: physical,
        discrepancy: physical - p.stock,
        cost: roundCurrency(p.cost),
        price: roundCurrency(p.price),
      };
    });
  }, [state.products, physicalCounts]);

  const totalPhysicalUnits = countItems.reduce((a, b) => a + b.physicalStock, 0);
  const totalPhysicalCost = roundCurrency(countItems.reduce((a, b) => a + b.physicalStock * b.cost, 0));
  const totalPhysicalValue = roundCurrency(countItems.reduce((a, b) => a + b.physicalStock * b.price, 0));

  // Exhaustive Live Audit Check of current closing formulas
  const liveAuditReport = useMemo(() => {
    return auditCashClosing(
      {
        openingCash,
        cashSales: cashSalesTotal,
        cashExpenses: drawerExpensesCUP || undefined,
        cashRefunds: drawerRefundsCUP || undefined,
        lateCashCollections: lateCashCollected || undefined,
        pendingCashSales: pendingCashTotal || undefined,
        transferSales: transferSalesTotal,
        totalSales: totalSalesAmount,
        totalTickets: todaySales.length,
        countedCash: anyCountEntered ? realCountedNum : defaultCountTotal,
        expectedCash: expectedCashInDrawer,
        cashDiscrepancy: anyCountEntered ? cashDiscrepancy : roundCurrency(defaultCountTotal - expectedCashInDrawer),
        inventoryUnitsCounted: totalPhysicalUnits,
        inventoryTotalCost: totalPhysicalCost,
        inventoryTotalValue: totalPhysicalValue,
      },
      {
        todaySales,
        allProducts: state.products,
      }
    );
  }, [
    openingCash,
    cashSalesTotal,
    transferSalesTotal,
    totalSalesAmount,
    todaySales,
    countedCash,
    expectedCashInDrawer,
    realCountedNum,
    cashDiscrepancy,
    totalPhysicalUnits,
    totalPhysicalCost,
    totalPhysicalValue,
    state.products,
  ]);

  const handleUpdateCount = (productId: string, val: number) => {
    setPhysicalCounts((prev) => ({
      ...prev,
      [productId]: Math.max(0, val),
    }));
  };

  /** Builds the Z of the open shift without saving anything (for the preview and for the real closing). */
  const buildClosingData = () => {
    const finalCounted = anyCountEntered ? roundCurrency(realCountedNum) : defaultCountTotal;
    const finalDiscrepancy = roundCurrency(finalCounted - expectedCashInDrawer);
    const countedCUPOnly = countedCash === "" ? defaultCountCUP : roundCurrency(Math.max(0, countedCash));
    const cashByCurrency: CashCurrencyCount[] | undefined = hasForeignCash
      ? [
          {
            currency: "CUP",
            expected: expectedCUPInDrawer,
            counted: countedCUPOnly,
            difference: roundCurrency(countedCUPOnly - expectedCUPInDrawer),
            rate: 1,
          },
          ...foreignCash.map((r) => ({
            currency: r.currency,
            expected: r.expected,
            counted: r.counted,
            difference: r.difference,
            rate: Math.round(r.rate * 10000) / 10000,
          })),
        ]
      : undefined;

    // Pre-closure auto-healing & sanitization to eliminate floating point inconsistencies
    const sanitized = sanitizeClosingData({
      openingCash: roundCurrency(openingCash),
      cashSales: roundCurrency(cashSalesTotal),
      cashExpenses: drawerExpensesCUP || undefined,
      cashRefunds: drawerRefundsCUP || undefined,
      lateCashCollections: lateCashCollected || undefined,
      annulments: annulments.length ? annulments : undefined,
      periodStart: reportStart,
      date: closingDate,
      transferSales: roundCurrency(transferSalesTotal),
      pendingCashSales: pendingCashTotal || undefined,
      totalSales: roundCurrency(totalSalesAmount),
      totalTickets: todaySales.length,
      expectedCash: roundCurrency(expectedCashInDrawer),
      countedCash: roundCurrency(finalCounted),
      cashDiscrepancy: finalDiscrepancy,
      inventoryUnitsCounted: totalPhysicalUnits,
      inventoryTotalCost: totalPhysicalCost,
      inventoryTotalValue: totalPhysicalValue,
      counts: countItems,
      billCounts: Object.keys(billCounts).length > 0 ? billCounts : undefined,
      cashByCurrency,
      // Before the count adjusts the stock: «queda» is the system stock, «contado» what was counted
      inventoryFlow: computeInventoryFlow(state, periodStart, Date.now(), physicalCounts),
      cashier: session?.userName,
      notes: notes.trim() || undefined,
    });

    return sanitized;
  };

  // «Cerrar día» first shows the Z as a preview: nothing is closed until it is confirmed
  const [previewClosing, setPreviewClosing] = useState<DailyClosing | null>(null);
  const handleRegisterClosing = () => {
    setPreviewClosing({ ...buildClosingData(), id: "preview", closedAt: Date.now() });
  };

  const confirmClosing = () => {
    const { id: _id, closedAt: _at, ...data } = buildClosingData();
    const closing = actions.registerDailyClosing(data);
    setPreviewClosing(null);
    setShiftClosedCard(closing);

    // Respaldo Automático Integral en JSON de toda la base de datos (inventario, ventas, almacén, caja)
    // The copy must already hold this closing: restoring it must not bring the closed shift back
    performAutomaticClosingBackup(getState(), closing)
      .then((res) => {
        if (res.success) {
          setCopyToast(`💾 Copia de seguridad guardada en Documentos (${res.filename})`);
          setTimeout(() => setCopyToast(null), 4500);
        }
      })
      .catch((err) => {
        console.warn("Fallo al ejecutar respaldo automático:", err);
      });
  };

  const handleQuickWhatsApp = (c: DailyClosing) => {
    const text = generateZReportShareText(c, state.business, state.rates);
    openWhatsAppUniversal(text);
  };

  const handleQuickTelegram = (c: DailyClosing) => {
    const text = generateTelegramZReportText(c, state.business, state.rates);
    openTelegramUniversal(text);
  };

  const handleQuickEmail = (c: DailyClosing) => {
    const text = generateZReportShareText(c, state.business, state.rates);
    const subject = `Cierre de Caja Z - ${zDate(c.date)} - ${state.business.name || "Mi Negocio"}`;
    openExternalUrl(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`);
  };

  const handleQuickCopy = (c: DailyClosing) => {
    const text = generateZReportShareText(c, state.business, state.rates);
    navigator.clipboard.writeText(text);
    setCopyToast("¡Informe Z copiado al portapapeles!");
    setTimeout(() => setCopyToast(null), 3000);
  };

  const handleExportAllClosingsCsv = async (preferShare = false) => {
    if (!state.closings || state.closings.length === 0) {
      setCopyToast("No hay cierres registrados para exportar.");
      setTimeout(() => setCopyToast(null), 3000);
      return;
    }
    if (!preferShare) {
      const { payload } = buildAllClosingsCsvPayload(state.closings, state.business, state.rates);
      setStoragePayload(payload);
      return;
    }
    try {
      const res = await downloadOrShareAllClosingsCsv(
        state.closings,
        state.business,
        state.rates,
        preferShare
      );
      if (res.method === "share" && res.success) {
        setCopyToast("¡Historial de cierres compartido!");
      }
    } catch (err) {
      console.error("Error exporting closings CSV:", err);
      setCopyToast("Error al exportar los cierres a Excel.");
    } finally {
      setTimeout(() => setCopyToast(null), 3000);
    }
  };

  const handleExportSingleClosingCsv = async (c: DailyClosing, preferShare = false) => {
    if (!preferShare) {
      const { payload } = buildZReportCsvPayload(c, state.business, state.rates);
      setStoragePayload(payload);
      return;
    }
    try {
      const res = await downloadOrShareDailyClosingCsv(
        c,
        state.business,
        state.rates,
        preferShare
      );
      if (res.method === "share" && res.success) {
        setCopyToast("¡Cierre Z compartido!");
      }
    } catch (err) {
      console.error("Error exporting closing CSV:", err);
      setCopyToast("Error al exportar el cierre a Excel.");
    } finally {
      setTimeout(() => setCopyToast(null), 3000);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-transparent relative">
      <TopBar
        title="Cierre de Caja & Conteo"
        subtitle="Arqueo diario y balance físico de inventario"
        right={
          state.closings && state.closings.length > 0 ? (
            <button
              onClick={() => handleExportAllClosingsCsv(false)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 font-extrabold text-xs flex items-center gap-1.5 transition cursor-pointer border border-teal-200 shadow-2xs active:scale-95"
              title="Descargar el libro de cierres de caja en Excel"
            >
              <IconFileSpreadsheet size={14} className="text-teal-700 shrink-0" />
              <span className="hidden sm:inline">Exportar Cierres (Excel)</span>
              <span className="sm:hidden">Excel</span>
            </button>
          ) : null
        }
      />

      {copyToast && (
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-3.5 py-2 rounded-2xl shadow-xl font-bold text-xs flex items-center gap-2 border border-slate-700 animate-pop whitespace-nowrap max-w-[90%]">
          <IconCheck size={15} className="text-emerald-400 shrink-0" />
          <span className="truncate">{copyToast}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 text-slate-900">
        {shiftFromEarlierDay && (
          <div id="cierre-pending-shift" className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 space-y-1">
            <div className="font-black">⏰ Este turno viene del {shortDayTime(shiftStartTs)} y no se cerró</div>
            <div>
              Este cierre incluye todas las ventas desde entonces y se guardará con la fecha <b>{closingDate.split("-").reverse().join("/")}</b>,
              el día en que empezó el turno. Cuenta el dinero que hay ahora en la caja.
            </div>
          </div>
        )}

        {/* Section 1: Sales of the Day Summary */}
        <div className="rounded-3xl bg-slate-900 text-white p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <IconCoins size={20} className="text-amber-400" />
              <h2 className="font-extrabold text-sm uppercase tracking-wider">
                {shiftFromEarlierDay
                  ? `Ventas del turno (desde el ${new Date(Math.min(shiftStartTs, nowTs)).toLocaleString("es-ES", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })})`
                  : lastClosingToday && periodStart >= startOfToday
                  ? `Ventas del turno (desde las ${new Date(periodStart).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })})`
                  : "Ventas de la Jornada (Hoy)"}
              </h2>
            </div>
            <span className="text-xs bg-white/10 px-2.5 py-1 rounded-full font-bold">
              {todaySales.length} Tickets Emitidos
            </span>
          </div>
          {(session || salesBySeller.length > 0) && (
            <div className="text-[11px] text-white/70 space-y-0.5" id="cierre-sellers">
              {session && (
                <div>
                  Responsable del turno: <b className="text-white">{session.userName}</b>
                </div>
              )}
              {salesBySeller.map(([name, v]) => (
                <div key={name}>
                  {name}: {v.tickets} ticket{v.tickets === 1 ? "" : "s"} · {formatCurrency(v.total, "CUP", state.rates)}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
            <div className="bg-white/5 px-2.5 py-3 rounded-2xl border border-white/10 min-w-0">
              <div className="text-[10px] text-slate-400 font-bold uppercase">VENTAS EN EFECTIVO</div>
              <div className="text-[15px] sm:text-base leading-tight font-extrabold text-white mt-0.5 tabular-nums break-words">
                {formatCurrency(cashSalesTotal, "CUP", state.rates)}
              </div>
            </div>

            <div className="bg-white/5 px-2.5 py-3 rounded-2xl border border-white/10 min-w-0">
              <div className="text-[10px] text-slate-400 font-bold uppercase">TRANSFERENCIAS</div>
              <div className="text-[15px] sm:text-base leading-tight font-extrabold text-white mt-0.5 tabular-nums break-words">
                {formatCurrency(transferSalesTotal, "CUP", state.rates)}
              </div>
            </div>

            <div className="bg-amber-400/10 p-3 rounded-2xl border border-amber-400/30 col-span-2 sm:col-span-1">
              <div className="text-[10px] text-amber-300 font-bold uppercase">{lastClosingToday || shiftFromEarlierDay ? "TOTAL DEL TURNO" : "TOTAL GENERAL DÍA"}</div>
              <div className="text-base font-extrabold text-amber-400 mt-0.5">
                {formatCurrency(totalSalesAmount, "CUP", state.rates)}
              </div>
            </div>
          </div>
          {pendingCashTotal > 0 && (
            <p id="cierre-pending-cash" className="mt-2 text-[11px] font-semibold text-amber-200">
              🛵 Incluye {formatCurrency(pendingCashTotal, "CUP", state.rates)} en efectivo de pedidos a domicilio aún sin cobrar: no cuentan en «debe haber en la caja». Cuando el repartidor te lo dé, márcalo como cobrado en el pedido o en el historial de tickets.
            </p>
          )}
        </div>

        {annulments.length > 0 && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3 space-y-1" id="cierre-annulments">
            <div className="text-xs font-black text-rose-800 uppercase">Ventas anuladas en el turno ({annulments.length})</div>
            {annulments.map((a) => (
              <div key={`${a.ticketNumber}-${a.annulledAt}`} className="text-[11px] text-rose-900 leading-snug">
                • {annulmentLine(a, (n) => formatCurrency(n, "CUP", state.rates))}
              </div>
            ))}
            <div className="text-[10px] text-rose-700">Las anuladas no cuentan como vendidas. Solo el dinero devuelto de ventas de turnos anteriores se resta de la caja.</div>
          </div>
        )}

        {/* Expenses and RIG (Registro de Ingresos y Gastos) */}
        {(() => {
          const today = todayKey();
          const todays = (state.expenses || []).filter((e) => e.date === today);
          const totalToday = todays.reduce((a, e) => a + e.amount, 0);
          const fromDrawer = todays.filter((e) => e.fromCashDrawer).reduce((a, e) => a + e.amount, 0);
          return (
            <div className="rounded-3xl border border-emerald-200 bg-emerald-50/60 p-4 space-y-3" id="expenses-card">
              <div className="flex items-center gap-2.5">
                <span className="text-2xl">💸</span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-extrabold text-sm text-slate-900">Gastos y Registro de Ingresos (RIG)</h3>
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Hoy: {todays.length ? `${todays.length} gasto${todays.length > 1 ? "s" : ""} · ${formatCurrency(totalToday, "CUP", state.rates)}` : "sin gastos anotados"}
                    {fromDrawer > 0 ? ` (${formatCurrency(fromDrawer, "CUP", state.rates)} salieron de la caja)` : ""}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  id="btn-open-expenses"
                  onClick={() => setShowExpenses("gastos")}
                  className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  ＋ Anotar gasto
                </button>
                <button
                  type="button"
                  id="btn-open-rig"
                  onClick={() => setShowExpenses("rig")}
                  className="py-2.5 rounded-xl bg-white border-2 border-emerald-200 text-emerald-900 text-xs font-extrabold cursor-pointer"
                >
                  📒 Registro del mes
                </button>
              </div>
            </div>
          );
        })()}
        {showExpenses && <ExpensesRigModal initialTab={showExpenses} onClose={() => setShowExpenses(null)} />}

        {/* Section 2: Cash Drawer Reconciliation (Arqueo de Efectivo) */}
        <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50 space-y-4 shadow-xs">
          <div className="flex items-center gap-2">
            <IconCoins size={18} className="text-slate-800" />
            <h3 className="font-extrabold text-sm uppercase tracking-wider text-slate-900">
              1. Arqueo de Efectivo en Caja
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-extrabold text-slate-500 uppercase block mb-1">
                FONDO DE CAJA INICIAL (CUP)
              </label>
              <div className="neu-inset rounded-2xl px-3.5 h-12 flex items-center gap-1.5">
                <span className="text-slate-400 font-bold text-xs">CUP</span>
                <NumericInput
                  
                  value={openingCash}
                  onValueChange={(n) => setOpeningCash(n)}
                  className="flex-1 min-w-0 bg-transparent outline-none font-extrabold text-base text-[var(--color-ink)]"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-extrabold text-slate-500 uppercase block">
                  {hasForeignCash ? "EFECTIVO CONTADO EN PESOS (CUP)" : "EFECTIVO FÍSICO CONTADO EN CAJA (CUP)"}
                </label>
                <button
                  type="button"
                  onClick={() => setShowDenomCalculator(!showDenomCalculator)}
                  className="text-[11px] font-extrabold text-amber-700 dark:text-amber-400 hover:text-amber-900 flex items-center gap-1 cursor-pointer transition active:scale-95"
                >
                  <span>💵 {showDenomCalculator ? "Ocultar Calculadora" : "Desglose Billetes (Nuevos 10k y 20k)"}</span>
                </button>
              </div>
              <div className="neu-inset rounded-2xl px-3.5 h-12 flex items-center gap-1.5">
                <span className="text-slate-400 font-bold text-xs">CUP</span>
                <input
                  type="number"
                  min={0}
                  inputMode="decimal"
                  id="counted-cash"
                  value={countedCash}
                  onChange={(e) => {
                    if (e.target.value === "") return setCountedCash("");
                    const v = parseFloat(e.target.value);
                    // Counted cash can never be negative
                    setCountedCash(Number.isFinite(v) ? Math.max(0, v) : "");
                  }}
                  placeholder={String(hasForeignCash ? defaultCountCUP : defaultCountTotal)}
                  className="flex-1 min-w-0 bg-transparent outline-none font-extrabold text-base text-[var(--color-ink)]"
                />
              </div>
            </div>
          </div>

          {/* Interactive Cuban Denominations Calculator Card */}
          {showDenomCalculator && (
            <div className="p-4 rounded-2xl bg-[var(--color-card-bg)] border-2 border-amber-400/80 shadow-sm space-y-3 animate-pop">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-black/10 dark:border-white/10 pb-2">
                <div className="min-w-0">
                  <h4 className="font-extrabold text-xs text-[var(--color-ink)] flex flex-wrap items-center gap-1.5">
                    <span>💵 Calculadora de Billetes de Cuba</span>
                    <span className="bg-amber-400 text-slate-950 px-2 py-0.2 rounded-full text-[9px] font-black uppercase">
                      Incluye $10.000 y $20.000
                    </span>
                  </h4>
                  <p className="text-[10.5px] text-slate-500">
                    Introduce la cantidad de piezas de cada denominación para sumar automáticamente.
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Suma de billetes:</span>
                  <span className="text-base font-black text-amber-700">
                    {formatCurrency(totalFromBills, "CUP", state.rates)}
                  </span>
                </div>
              </div>

              {/* Grid of Denominations */}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2">
                {CUBAN_DENOMINATIONS.map((d) => {
                  const currentCount = billCounts[d.value] || "";
                  const subtotal = (Number(currentCount) || 0) * d.value;

                  return (
                    <div
                      key={d.value}
                      className={`p-2 rounded-xl border flex flex-col justify-between transition ${
                        d.isNew
                          ? "bg-amber-50/70 border-amber-300 ring-1 ring-amber-300/50"
                          : "bg-slate-50 border-slate-200"
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <span className="font-black text-xs text-slate-900 whitespace-nowrap">
                          ${d.value.toLocaleString("es-ES")}
                        </span>
                        {d.isNew && (
                          <span className="bg-amber-400 text-slate-950 font-black text-[8.5px] px-1.5 py-0.2 rounded-md shadow-2xs">
                            NUEVO
                          </span>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          value={currentCount}
                          onChange={(e) =>
                            handleUpdateBillCount(
                              d.value,
                              e.target.value === "" ? 0 : parseInt(e.target.value, 10)
                            )
                          }
                          placeholder="0 cant."
                          className="w-full h-8 px-2 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-white/10 font-bold text-xs text-[var(--color-ink)] outline-none text-right"
                        />
                      </div>

                      {subtotal > 0 && (
                        <div className="text-[9.5px] font-black text-emerald-700 text-right mt-1">
                          = ${subtotal.toLocaleString("es-ES")} CUP
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between pt-1 border-t border-slate-100 gap-2">
                <button
                  type="button"
                  onClick={() => setBillCounts({})}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 font-bold text-xs cursor-pointer"
                >
                  Limpiar Billetes
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleApplyBillsToCounted();
                    setShowDenomCalculator(false);
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer shadow-md transition active:scale-95"
                >
                  <IconCheck size={14} className="text-amber-400" />
                  <span>Aplicar {formatCurrency(totalFromBills, "CUP", state.rates)} a Efectivo Contado</span>
                </button>
              </div>
            </div>
          )}

          {/* Cash count by currency (only when something was charged in USD/EUR/MLC) */}
          {hasForeignCash && (
            <div className="p-4 rounded-2xl bg-white border border-slate-200 space-y-2" id="cash-by-currency">
              <div className="text-xs font-extrabold text-slate-900">Efectivo por moneda</div>
              <p className="text-[11px] text-slate-500 leading-snug">
                Cuenta cada moneda por separado. Lo esperado en divisas sale de las ventas cobradas en esa moneda,
                con la tasa a la que se cobraron.
              </p>
              <div className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 gap-y-2 text-xs">
                <span className="font-extrabold text-slate-900">CUP</span>
                <span className="text-slate-600">
                  Esperado: <b>{formatCurrency(expectedCUPInDrawer, "CUP", state.rates)}</b>
                  <span className="block text-[10px] text-slate-400">Fondo + ventas cobradas en CUP · cuenta arriba</span>
                </span>
                <span
                  className={`font-extrabold ${
                    countedCash === "" || roundCurrency(Number(countedCash) - expectedCUPInDrawer) === 0
                      ? "text-emerald-700"
                      : Number(countedCash) > expectedCUPInDrawer
                      ? "text-blue-700"
                      : "text-rose-700"
                  }`}
                >
                  {countedCash === ""
                    ? "—"
                    : (Number(countedCash) - expectedCUPInDrawer > 0 ? "+" : "") +
                      formatCurrency(roundCurrency(Number(countedCash) - expectedCUPInDrawer), "CUP", state.rates)}
                </span>
                {foreignCash.map((r) => (
                  <div key={r.currency} className="contents">
                    <span className="font-extrabold text-slate-900">{r.currency}</span>
                    <div className="min-w-0 space-y-1">
                      <span className="text-slate-600 block">
                        Esperado: <b>{formatCurrency(r.expected * r.rate, r.currency, { ...state.rates, [r.currency]: r.rate })}</b>
                        <span className="text-[10px] text-slate-400"> (≈ {formatCurrency(r.expectedCUP, "CUP", state.rates)})</span>
                      </span>
                      <div className="neu-inset rounded-xl px-2.5 h-9 flex items-center gap-1.5">
                        <span className="text-slate-400 font-bold text-[10px]">{r.currency}</span>
                        <input
                          type="number"
                          id={`input-counted-${r.currency}`}
                          value={foreignCounted[r.currency] ?? ""}
                          onChange={(e) =>
                            setForeignCounted((prev) => ({
                              ...prev,
                              [r.currency]: e.target.value === "" ? "" : parseFloat(e.target.value),
                            }))
                          }
                          placeholder={String(r.expected)}
                          className="flex-1 min-w-0 bg-transparent outline-none font-extrabold text-sm text-[var(--color-ink)]"
                        />
                      </div>
                    </div>
                    <span
                      className={`font-extrabold ${
                        !r.entered || r.difference === 0 ? "text-emerald-700" : r.difference > 0 ? "text-blue-700" : "text-rose-700"
                      }`}
                    >
                      {!r.entered ? "—" : `${r.difference > 0 ? "+" : ""}${r.difference.toFixed(2)} ${r.currency}`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Cash Balance Box */}
          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500 font-bold">
                {`Efectivo Teórico Esperado (Fondo + Ventas${drawerExpensesCUP > 0 ? " − Gastos de la caja" : ""}${drawerRefundsCUP > 0 ? " − Devoluciones" : ""}):`}
              </div>
              <div className="text-base font-extrabold text-slate-900" id="expected-cash-in-drawer">
                {formatCurrency(expectedCashInDrawer, "CUP", state.rates)}
              </div>
              {lateCashCollected > 0 && (
                <div className="text-[11px] text-emerald-700 font-bold" id="drawer-late-collections-note">
                  + {formatCurrency(lateCashCollected, "CUP", state.rates)} cobrados de pedidos a domicilio de turnos anteriores
                </div>
              )}
              {pendingCashTotal > 0 && (
                <div className="text-[11px] text-amber-700 font-bold" id="drawer-pending-note">
                  {formatCurrency(pendingCashTotal, "CUP", state.rates)} de pedidos a domicilio aún por cobrar (no cuentan aquí)
                </div>
              )}
              {drawerExpensesCUP > 0 && (
                <div className="text-[11px] text-rose-700 font-bold" id="drawer-expenses-note">
                  − {formatCurrency(drawerExpensesCUP, "CUP", state.rates)} en gastos pagados con dinero de la caja
                </div>
              )}
              {drawerRefundsCUP > 0 && (
                <div className="text-[11px] text-rose-700 font-bold" id="drawer-refunds-note">
                  − {formatCurrency(drawerRefundsCUP, "CUP", state.rates)} devueltos de la caja por ventas anuladas de turnos anteriores
                </div>
              )}
              {expectedIsNegative && (
                <div className="mt-1.5 text-[11px] text-amber-900 font-semibold bg-amber-50 border border-amber-200 rounded-lg p-2 leading-snug" id="expected-negative-note">
                  ⚠️ Sale negativo porque se anotaron como pagados de la caja más gastos o devoluciones que el dinero que había (fondo + ventas en efectivo). En una caja no puede haber menos de 0: cuenta el efectivo real. La diferencia saldrá como sobrante, y es correcto si ese dinero salió de otro sitio (tu bolsillo, la caja fuerte…).
                </div>
              )}
              {hasForeignCash && (
                <div className="text-[11px] text-slate-500 font-semibold">
                  {[
                    formatCurrency(expectedCUPInDrawer, "CUP", state.rates),
                    ...foreignCash.map((r) => `${r.currency} ${r.expected.toFixed(2)}`),
                  ].join(" + ")}
                  {" "}(total equivalente en CUP)
                </div>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {anyCountEntered && (
                <div
                  className={`px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 ${
                    cashDiscrepancy === 0
                      ? "bg-emerald-100 text-emerald-900"
                      : cashDiscrepancy > 0
                      ? "bg-blue-100 text-blue-900"
                      : "bg-rose-100 text-rose-900"
                  }`}
                >
                  {cashDiscrepancy === 0 ? (
                    <>
                      <IconCheck size={14} className="text-emerald-700" /> Caja Cuadrada
                    </>
                  ) : cashDiscrepancy > 0 ? (
                    `Sobrante: +${formatCurrency(cashDiscrepancy, "CUP", state.rates)}`
                  ) : (
                    `Faltante: ${formatCurrency(cashDiscrepancy, "CUP", state.rates)}`
                  )}
                </div>
              )}

              {/* Audit Badge Button */}
              <button
                type="button"
                onClick={() => setAuditModalReport(liveAuditReport)}
                className="px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-[11px] flex items-center gap-1.5 cursor-pointer shadow-2xs transition active:scale-95"
                title="Inspeccionar auditoría contable y fórmulas de cálculo"
              >
                <IconShieldCheck size={14} className="text-emerald-400" />
                <span>Auditoría: {liveAuditReport.score}% OK</span>
              </button>
            </div>
          </div>
        </div>

        {/* Section 3: Physical Inventory Count (Conteo Físico) */}
        <div className="p-5 rounded-3xl border border-slate-200 bg-slate-50 space-y-4 shadow-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <IconBox size={18} className="text-slate-800" />
              <h3 className="font-extrabold text-sm uppercase tracking-wider text-slate-900">
                2. Conteo Físico de Inventario
              </h3>
            </div>
            <span className="text-xs text-slate-500 font-bold">
              {state.products.length} Líneas de Producto
            </span>
          </div>

          {/* Physical Inventory Valuation Metrics */}
          <div className="grid grid-cols-3 gap-2.5 text-center bg-slate-900 text-white p-4 rounded-2xl">
            <div>
              <div className="text-[10px] text-slate-400 font-bold uppercase">TOTAL UNIDADES</div>
              <div className="text-base font-extrabold text-amber-400">{totalPhysicalUnits}</div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold uppercase">VALOR A COSTO</div>
              <div className="text-xs md:text-sm font-extrabold text-white">
                {formatCurrency(totalPhysicalCost, "CUP", state.rates)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-400 font-bold uppercase">VALOR A VENTA</div>
              <div className="text-xs md:text-sm font-extrabold text-white">
                {formatCurrency(totalPhysicalValue, "CUP", state.rates)}
              </div>
            </div>
          </div>

          {/* Table of Counts */}
          <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
            {countItems.map((it) => (
              <div
                key={it.productId}
                className="p-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-xs text-slate-900 truncate">
                    {it.name}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Stock Sistema: <span className="font-bold">{it.systemStock} {it.unit}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="flex items-center gap-1">
                    <span className="text-[11px] text-slate-500 font-bold">Conteo:</span>
                    <NumericInput
                      
                      value={it.physicalStock}
                      onValueChange={(n) => handleUpdateCount(it.productId, n)} integer
                      className="w-16 h-9 rounded-xl border border-slate-300 dark:border-white/10 text-center font-extrabold text-sm outline-none bg-slate-50 dark:bg-slate-800 text-[var(--color-ink)]"
                    />
                    <span className="text-xs text-slate-400 font-bold">{it.unit}</span>
                  </div>

                  {it.discrepancy !== 0 && (
                    <span
                      className={`text-[10px] font-extrabold px-2 py-1 rounded-lg ${
                        it.discrepancy > 0
                          ? "bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300"
                          : "bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300"
                      }`}
                    >
                      {it.discrepancy > 0 ? `+${it.discrepancy}` : it.discrepancy}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Section 4: Notes and Closure Action */}
        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-extrabold text-slate-500 uppercase tracking-wider block mb-1">
              OBSERVACIONES DEL CIERRE DIARIO (OPCIONAL)
            </label>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Ej. Todo conforme, un producto dañado, faltó cambio..."
              className="w-full neu-inset rounded-2xl px-4 h-12 text-xs font-semibold outline-none text-[var(--color-ink)] bg-transparent"
            />
          </div>

          <button
            onClick={handleRegisterClosing}
            className="w-full h-14 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs shadow-xl flex items-center justify-center gap-2 transition active:scale-[0.98] cursor-pointer"
          >
            <IconClipboardCheck size={20} className="text-amber-400" />
            <span>CERRAR DÍA Y REGISTRAR BALANCE Z</span>
          </button>
        </div>

        {/* Historical Closures Table */}
        {state.closings.length > 0 && (
          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-xs text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                <IconCalendar size={16} /> Historial de Cierres Registrados
              </h3>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handleExportAllClosingsCsv(false)}
                  className="px-2.5 py-1 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-extrabold flex items-center gap-1.5 transition cursor-pointer shadow-2xs active:scale-95"
                  title="Exportar todo el historial de cierres a Excel"
                >
                  <IconFileSpreadsheet size={13} className="text-teal-700" />
                  <span>Exportar Historial (Excel)</span>
                </button>
                <span className="text-[11px] font-bold text-slate-400">
                  {state.closings.length} {state.closings.length === 1 ? "cierre" : "cierres"}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {state.closings.map((c) => {
                const dateObj = new Date(c.closedAt);
                const timeStr = dateObj.toLocaleTimeString("es-ES", {
                  hour: "2-digit",
                  minute: "2-digit",
                });

                return (
                  <div
                    key={c.id}
                    className="p-4 rounded-3xl border border-slate-200 bg-white shadow-xs hover:border-slate-300 transition space-y-3"
                  >
                    {/* Header: Date, Time & Balance Status Badge */}
                    <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-extrabold text-sm text-slate-950">
                            Cierre del {zDate(c.date)}
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                            {timeStr}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-medium">
                          {c.totalTickets} {c.totalTickets === 1 ? "ticket emitido" : "tickets emitidos"}
                        </div>
                      </div>

                      {/* Discrepancy Badge */}
                      <div>
                        {c.cashDiscrepancy === 0 ? (
                          <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                            <IconCheck size={12} className="text-emerald-700" />
                            <span>Cuadrada</span>
                          </span>
                        ) : c.cashDiscrepancy > 0 ? (
                          <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-xl bg-blue-50 text-blue-800 border border-blue-200 inline-flex items-center gap-1">
                            <span>+{c.cashDiscrepancy.toFixed(0)} CUP Sobrante</span>
                          </span>
                        ) : (
                          <span className="text-[11px] font-extrabold px-2.5 py-1 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                            <span>{c.cashDiscrepancy.toFixed(0)} CUP Faltante</span>
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Compact Metrics Row */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-xs">
                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase">VENTAS TOTAL</div>
                        <div className="font-mono font-black text-slate-900 mt-0.5 text-xs">
                          {formatCurrency(c.totalSales, "CUP", state.rates)}
                        </div>
                      </div>

                      <div className="p-2 rounded-xl bg-amber-50/70 border border-amber-200/70">
                        <div className="text-[9px] font-extrabold text-amber-800 uppercase">EFECT. ESPERADO</div>
                        <div className="font-mono font-black text-amber-950 mt-0.5 text-xs">
                          {formatCurrency(c.expectedCash ?? roundCurrency(c.openingCash + c.cashSales), "CUP", state.rates)}
                        </div>
                      </div>

                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase">EFECT. CONTADO</div>
                        <div className="font-mono font-bold text-slate-800 mt-0.5 text-xs">
                          {formatCurrency(c.countedCash, "CUP", state.rates)}
                        </div>
                      </div>

                      <div className="p-2 rounded-xl bg-slate-50 border border-slate-100">
                        <div className="text-[9px] font-extrabold text-slate-400 uppercase">STOCK FÍSICO</div>
                        <div className="font-mono font-bold text-slate-800 mt-0.5 text-xs">
                          {c.inventoryUnitsCounted} u
                        </div>
                      </div>
                    </div>

                    {/* Actions Toolbar: Primary "Ver Z-Report" + Quick Share Buttons */}
                    <div className={`pt-1 flex gap-2 ${isPhone ? "flex-col items-stretch" : "flex-row items-center justify-between"}`}>
                      {/* Primary Z-Report View Button */}
                      <button
                        onClick={() => setSelectedHistoricalClosing(c)}
                        className={`${isPhone ? "w-full" : "flex-1 sm:flex-initial"} px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-xs active:scale-98`}
                      >
                        <IconReceipt size={14} className="text-amber-400" />
                        <span>Ver Z-Report</span>
                      </button>

                      {/* Quick Digital Dispatch Tools: 5 buttons contained in clean row */}
                      <div className={`${isPhone ? "grid grid-cols-5 gap-1.5 w-full" : "flex items-center gap-1.5 shrink-0"}`}>
                        <button
                          onClick={() => handleExportSingleClosingCsv(c)}
                          className={`${isPhone ? "w-full h-8" : "w-8.5 h-8.5"} rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs`}
                          title="Descargar este Cierre Z en Excel"
                          aria-label="Exportar a Excel"
                        >
                          <IconFileSpreadsheet size={15} className="text-teal-700" />
                        </button>

                        <button
                          onClick={() => handleQuickWhatsApp(c)}
                          className={`${isPhone ? "w-full h-8" : "w-8.5 h-8.5"} rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs`}
                          title="Enviar resumen por WhatsApp"
                          aria-label="WhatsApp"
                        >
                          <IconWhatsApp size={15} className="text-emerald-700" />
                        </button>

                        <button
                          onClick={() => handleQuickTelegram(c)}
                          className={`${isPhone ? "w-full h-8" : "w-8.5 h-8.5"} rounded-xl bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs`}
                          title="Enviar resumen por Telegram"
                          aria-label="Telegram"
                        >
                          <IconTelegram size={15} className="text-sky-600" />
                        </button>

                        <button
                          onClick={() => handleQuickEmail(c)}
                          className={`${isPhone ? "w-full h-8" : "w-8.5 h-8.5"} rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs`}
                          title="Enviar resumen por Correo Electrónico"
                          aria-label="Email"
                        >
                          <IconMail size={15} className="text-blue-700" />
                        </button>

                        <button
                          onClick={() => handleQuickCopy(c)}
                          className={`${isPhone ? "w-full h-8" : "w-8.5 h-8.5"} rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 flex items-center justify-center cursor-pointer transition active:scale-95 shadow-2xs`}
                          title="Copiar texto al portapapeles"
                          aria-label="Copiar"
                        >
                          <IconCopy size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {previewClosing && (
        <ZReportModal
          closing={previewClosing}
          preview
          onOpenAudit={(report) => setAuditModalReport(report)}
          onConfirm={confirmClosing}
          onClose={() => setPreviewClosing(null)}
        />
      )}

      {/* Printable and Digitally Shareable Z-Report Modal for Today or Historic Closing */}
      {(lastClosing || selectedHistoricalClosing) && (
        <ZReportModal
          closing={lastClosing || selectedHistoricalClosing!}
          onOpenAudit={(report) => setAuditModalReport(report)}
          onClose={() => {
            const justClosed = lastClosing;
            setLastClosing(null);
            setSelectedHistoricalClosing(null);
            // Tell the seller clearly that the shift is over before the PIN screen appears
            if (justClosed) setShiftClosedCard(justClosed);
          }}
        />
      )}

      {shiftClosedCard && (() => {
        const c = shiftClosedCard;
        const withUsers = Boolean(getSession());
        const diff = roundCurrency(c.cashDiscrepancy || 0);
        const diffCls = Math.abs(diff) < 0.01 ? "text-emerald-700" : diff > 0 ? "text-sky-700" : "text-rose-700";
        const finish = () => {
          setShiftClosedCard(null);
          // The Z closing ends the shift: the next person must identify with their PIN
          if (getSession()) endShift();
        };
        return (
          <div id="shift-closed-card" role="dialog" aria-modal="true" className="fixed inset-0 z-[90] bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-white rounded-3xl shadow-2xl p-6 text-center space-y-4">
              <div className="mx-auto w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center text-4xl">✅</div>
              <div>
                <div className="text-2xl font-black text-slate-950">Turno cerrado</div>
                {c.cashier && <div className="text-sm font-bold text-slate-700 mt-1">Turno de {c.cashier}</div>}
                {zShiftText(c) && <div className="text-xs text-slate-500 mt-0.5">{zShiftText(c)}</div>}
              </div>
              <div className="rounded-2xl bg-slate-50 border border-slate-200 p-3 text-sm space-y-1.5 text-left">
                <div className="flex justify-between gap-2"><span className="text-slate-600">Tickets</span><b>{c.totalTickets}</b></div>
                <div className="flex justify-between gap-2"><span className="text-slate-600">Total vendido</span><b>{formatCurrency(c.totalSales, "CUP", state.rates)}</b></div>
                <div className="flex justify-between gap-2"><span className="text-slate-600">Caja</span><b className={diffCls} id="shift-closed-diff">{zDiscrepancyText(c, state.rates)}</b></div>
              </div>
              <div className="text-xs text-slate-600 leading-relaxed">
                El Informe Z quedó guardado en «Historial de cierres». Las ventas que se hagan a partir de ahora son del <b>turno siguiente</b>.
              </div>
              <button
                id="btn-shift-closed-next"
                onClick={finish}
                className="w-full py-3.5 rounded-2xl bg-slate-950 text-white font-black text-sm active:scale-[0.98] transition"
              >
                {withUsers ? "Pasar al turno siguiente (pedir PIN)" : "Empezar el turno siguiente"}
              </button>
            </div>
          </div>
        );
      })()}

      {/* Interactive Audit Verification Modal */}
      <AuditReportModal
        report={auditModalReport}
        onClose={() => setAuditModalReport(null)}
        title="Auditoría Contable & Balances"
        subtitle="Verificación rigurosa de fórmulas matemáticas y arqueos"
      />

      {/* Universal Storage Destination Dialog (Memoria Interna / Externa / Nube) */}
      <StorageDestinationModal
        isOpen={!!storagePayload}
        payload={storagePayload}
        onClose={() => setStoragePayload(null)}
        onSaved={(res) => {
          if (res.success) {
            setCopyToast(res.message);
            setTimeout(() => setCopyToast(null), 3500);
          }
        }}
      />
    </div>
  );
}

function ZReportModal({
  closing,
  onClose,
  onOpenAudit,
  preview = false,
  onConfirm,
}: {
  closing: DailyClosing;
  preview?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
  onOpenAudit?: (report: AuditReport) => void;
  onShareText?: (text: string) => void;
}) {
  const state = useStore();
  const { layoutMode } = useTheme();
  const isPhone = layoutMode === "phone";
  const biz = state.business;
  const [modalCopyToast, setModalCopyToast] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isExportingCsv, setIsExportingCsv] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [showPrinterSelector, setShowPrinterSelector] = useState(false);
  const [pdfToast, setPdfToast] = useState<string | null>(null);
  const [modalStoragePayload, setModalStoragePayload] = useState<FileExportPayload | null>(null);

  const closingAudit = useMemo(() => {
    return auditCashClosing(closing, {
      allProducts: state.products,
    });
  }, [closing, state.products]);

  const reportText = useMemo(() => {
    return generateZReportShareText(closing, biz, state.rates);
  }, [closing, biz, state.rates]);

  const handleGeneratePdf = async (preferShare = false) => {
    if (!preferShare) {
      try {
        setIsGeneratingPdf(true);
        const { payload } = buildZReportPdfPayload(closing, biz, state.rates);
        setModalStoragePayload(payload);
      } catch (err) {
        console.error("Error preparing Z PDF:", err);
        setPdfToast("Error al compilar PDF.");
      } finally {
        setIsGeneratingPdf(false);
      }
      return;
    }
    try {
      setIsGeneratingPdf(true);
      const res = await generateZReportPdf(closing, biz, state.rates, preferShare);
      if (res.method === "share" && res.success) {
        setPdfToast("¡Informe Z compartido!");
      }
    } catch (err) {
      console.error("Error generating Z PDF:", err);
      setPdfToast("Error al compilar PDF.");
    } finally {
      setIsGeneratingPdf(false);
      setTimeout(() => setPdfToast(null), 3000);
    }
  };

  const handleExportCsv = async (preferShare = false) => {
    if (!preferShare) {
      const { payload } = buildZReportCsvPayload(closing, biz, state.rates);
      setModalStoragePayload(payload);
      return;
    }
    try {
      setIsExportingCsv(true);
      const res = await downloadOrShareDailyClosingCsv(
        closing,
        biz,
        state.rates,
        preferShare
      );
      if (res.method === "share" && res.success) {
        setPdfToast("¡Informe Z en Excel compartido!");
      }
    } catch (err) {
      console.error("Error exporting Z CSV:", err);
      setPdfToast("Error al exportar a Excel.");
    } finally {
      setIsExportingCsv(false);
      setTimeout(() => setPdfToast(null), 3000);
    }
  };

  const handleExecutePrint = async (printer?: PrinterDevice) => {
    const settings = getPrinterSettings();
    const target = printer || getDefaultPrinter();

    if (!target && settings.autoOpenSelectorIfNoDefault) {
      setShowPrinterSelector(true);
      return;
    }

    let toastMs = 3500;
    try {
      setIsPrinting(true);
      const res = await printZReportTicket(closing, biz, state.rates, target);
      setPdfToast(res.message);
      if (!res.success) toastMs = 8000;
    } catch (err: any) {
      console.warn("Print Z-report error:", err);
      setPdfToast(err.message || "Error al procesar la impresión.");
    } finally {
      setIsPrinting(false);
      setTimeout(() => setPdfToast(null), toastMs);
    }
  };

  const handleWhatsApp = () => {
    openWhatsAppUniversal(reportText);
  };

  const handleTelegram = () => {
    const text = generateTelegramZReportText(closing, biz, state.rates);
    openTelegramUniversal(text);
  };

  const handleEmail = () => {
    const subject = `Cierre de Caja Z - ${zDate(closing.date)} - ${biz.name || "Mi Negocio"}`;
    openExternalUrl(`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(reportText)}`);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(reportText);
    setModalCopyToast(true);
    setTimeout(() => setModalCopyToast(false), 2500);
  };

  const handleNativeShare = async () => {
    const shareRes = await universalShare({
      title: `Informe Z Cierre Diario - ${zDate(closing.date)}`,
      text: reportText,
      dialogTitle: `Informe Z - ${zDate(closing.date)}`,
    });

    if (shareRes.methodUsed === "clipboardFallback") {
      setModalCopyToast(true);
      setTimeout(() => setModalCopyToast(false), 2500);
    }
  };

  const currentDefaultPrinter = getDefaultPrinter();

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 md:p-6 print:p-0 print:bg-white print:static overflow-y-auto"
        onClick={onClose}
      >
        <div
          className="bg-white rounded-3xl w-full max-w-md overflow-hidden shadow-2xl border border-black/10 flex flex-col max-h-[calc(88vh/var(--app-scale,1))] print:max-w-none print:shadow-none print:border-none print:rounded-none animate-pop my-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {preview && (
            <div id="z-preview-banner" className="order-first px-3.5 py-2 bg-amber-100 text-amber-900 text-[11px] font-bold border-b border-amber-300 print:hidden">
              👀 Vista previa: el turno <b>todavía no está cerrado</b>. Revisa el informe y toca «Confirmar y cerrar el turno». Con la ✕ o «Volver sin cerrar» no se cierra nada.
            </div>
          )}
          {/* Header with Title and Close Button */}
          <div className="p-3.5 bg-slate-900 text-white flex items-center justify-between print:hidden shrink-0">
            <div className="flex items-center gap-2">
              <IconClipboardCheck size={18} className="text-amber-400" />
              <span className="font-extrabold text-xs">{preview ? "Vista previa del Informe Z" : "Comprobante Z - Cierre Diario"}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                onClick={() => handleGeneratePdf(false)}
                disabled={isGeneratingPdf}
                className="px-2.5 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1 shadow-xs cursor-pointer transition active:scale-95"
                title="Generar y descargar archivo PDF"
              >
                {isGeneratingPdf ? (
                  <div className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <IconDownload size={13} />
                )}
                <span>PDF</span>
              </button>

              <button
                onClick={() => handleExportCsv(false)}
                disabled={isExportingCsv}
                className="px-2.5 py-1.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center gap-1 shadow-xs cursor-pointer transition active:scale-95"
                title="Descargar este Cierre Z en Excel"
              >
                {isExportingCsv ? (
                  <div className="w-3 h-3 border-2 border-slate-950 border-t-transparent rounded-full animate-spin" />
                ) : (
                  <IconFileSpreadsheet size={13} />
                )}
                <span>Excel</span>
              </button>

              <div className="flex items-center bg-slate-800 rounded-xl overflow-hidden shadow-xs border border-slate-700">
                <button
                  onClick={() => handleExecutePrint()}
                  disabled={isPrinting}
                  className="px-2.5 py-1.5 hover:bg-slate-700 text-white font-extrabold text-xs flex items-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-50"
                  title={`Imprimir informe Z en ${currentDefaultPrinter?.name || "impresora predeterminada"}`}
                >
                  <IconPrinter size={13} />
                  <span className="hidden sm:inline">{isPrinting ? "Enviando..." : "Imprimir"}</span>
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
                className="w-7 h-7 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-xs font-bold cursor-pointer transition"
              >
                ✕
              </button>
            </div>
          </div>

        {/* Digital Sharing Bar (PDF, CSV, WhatsApp, Telegram, Email, Copy) */}
        <div className={`p-2 bg-slate-100 border-b border-slate-200 print:hidden grid ${isPhone ? "grid-cols-3 gap-1.5" : "grid-cols-3 sm:grid-cols-6 gap-1"} shrink-0`}>
          <button
            onClick={() => handleGeneratePdf(true)}
            disabled={isGeneratingPdf}
            className="py-2 px-1.5 rounded-xl bg-purple-700 hover:bg-purple-800 disabled:opacity-50 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Compartir PDF vía sistema operativo"
          >
            <IconShare size={13} className="shrink-0" />
            <span className="truncate">PDF</span>
          </button>

          <button
            onClick={() => handleExportCsv(true)}
            disabled={isExportingCsv}
            className="py-2 px-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Compartir o descargar en Excel"
          >
            <IconFileSpreadsheet size={13} className="shrink-0" />
            <span className="truncate">Excel</span>
          </button>

          <button
            onClick={handleWhatsApp}
            className="py-2 px-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Enviar texto por WhatsApp"
          >
            <IconWhatsApp size={13} className="shrink-0" />
            <span className="truncate">WhatsApp</span>
          </button>

          <button
            onClick={handleTelegram}
            className="py-2 px-1.5 rounded-xl bg-sky-500 hover:bg-sky-600 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Enviar informe Z por Telegram"
          >
            <IconTelegram size={13} className="shrink-0" />
            <span className="truncate">Telegram</span>
          </button>

          <button
            onClick={handleEmail}
            className="py-2 px-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-[11px] flex items-center justify-center gap-1 shadow-xs transition active:scale-95 cursor-pointer truncate"
            title="Enviar por Correo Electrónico"
          >
            <IconMail size={13} className="shrink-0" />
            <span className="truncate">Email</span>
          </button>

          <button
            onClick={handleCopy}
            className="py-2 px-1.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 font-extrabold text-[11px] flex items-center justify-center gap-1 border border-slate-300 transition active:scale-95 cursor-pointer truncate"
            title="Copiar texto para pegar en cualquier app"
          >
            {modalCopyToast ? (
              <>
                <IconCheck size={13} className="text-emerald-600 shrink-0" />
                <span className="text-emerald-700 font-bold text-[10px] truncate">¡Copiado!</span>
              </>
            ) : (
              <>
                <IconCopy size={13} className="shrink-0" />
                <span className="truncate">Copiar</span>
              </>
            )}
          </button>
        </div>

        {pdfToast && (
          <div className="bg-amber-400 text-slate-950 font-black text-xs px-3 py-1.5 flex items-center justify-between animate-pop">
            <span>{pdfToast}</span>
            <button onClick={() => setPdfToast(null)} className="font-bold">✕</button>
          </div>
        )}

        {/* Printable Ticket Receipt Area */}
        <div className="p-5 md:p-6 overflow-y-auto bg-[#FFFDF9] font-mono text-slate-900 text-xs space-y-4">
          <div className="text-center space-y-1 border-b border-dashed border-slate-300 pb-3">
            <div className="font-extrabold text-base tracking-wider uppercase text-slate-950">
              {biz.name || "CAJAMASTER POS"}
            </div>
            <div className="font-bold text-xs text-slate-700">
              INFORME Z DE CIERRE DIARIO
            </div>
            <div className="text-[10px] text-slate-500 font-sans">
              {zDateText(closing, true)}
            </div>
            {zShiftText(closing) && (
              <div className="text-[10.5px] text-slate-800 font-sans font-bold" id="z-shift">
                {zShiftText(closing)}
              </div>
            )}
            {(closing.cashier || biz.owner) && (
              <div className="text-[10px] text-slate-500 font-sans">
                Responsable: {closing.cashier || biz.owner}
              </div>
            )}
            {fiscalIdLines(biz).length > 0 && (
              <div className="text-[10px] text-slate-600 font-sans" id="z-fiscal">
                {fiscalIdLines(biz).map((l) => (
                  <div key={l.key}>
                    {l.label}: {l.value}
                  </div>
                ))}
              </div>
            )}
            {biz.phone && (
              <div className="text-[10px] text-slate-500 font-sans">
                Tel: {biz.phone}
              </div>
            )}

            {/* Audit Verification Seal */}
            <div className="pt-1.5 flex justify-center">
              <button
                type="button"
                onClick={() => onOpenAudit?.(closingAudit)}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-900 text-[10px] font-black tracking-wide cursor-pointer transition shadow-2xs"
                title="Ver informe de auditoría matemática de este cierre"
              >
                <IconShieldCheck size={13} className="text-emerald-700" />
                <span>AUDITORÍA: {closingAudit.score}% CONFORME</span>
              </button>
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 text-xs">
            <div className="font-bold text-slate-800 mb-1">VENTAS DEL TURNO:</div>
            {zSalesRows(closing, state.rates).map((r) => (
              <div key={r.label} className={`flex justify-between gap-2 ${r.strong ? "font-extrabold pt-1 border-t border-slate-200" : ""}`}>
                <span>{r.label}:</span>
                <span className="text-right">{r.value}</span>
              </div>
            ))}
            <div className="font-bold text-slate-800 mb-1 pt-2" id="z-cash-title">CAJA (EFECTIVO):</div>
            {zCashRows(closing, state.rates).map((r, i, all) => {
              const isDiff = i === all.length - 1;
              const tone = isDiff
                ? Math.abs(closing.cashDiscrepancy) < 0.01
                  ? "text-emerald-700"
                  : closing.cashDiscrepancy > 0
                    ? "text-blue-700"
                    : "text-rose-700"
                : "";
              return (
                <div
                  key={r.label}
                  data-z-row={r.label}
                  className={`flex justify-between gap-2 ${r.label.startsWith("=") ? "font-extrabold border-t border-slate-300 bg-amber-50 px-2 py-0.5 rounded-lg text-slate-950" : ""} ${isDiff ? "font-black pt-1 border-t border-dashed border-slate-200" : ""}`}
                >
                  <span>{r.label}:</span>
                  <span className={`text-right ${tone}`}>{r.value}</span>
                </div>
              );
            })}

            {closing.cashByCurrency && closing.cashByCurrency.length > 0 && (
              <div className="pt-1 space-y-0.5" id="z-cash-by-currency">
                <div className="font-black text-[10.5px] uppercase text-slate-600">Arqueo por moneda</div>
                {closing.cashByCurrency.map((r) => (
                  <div key={r.currency} className="flex justify-between text-[11px] gap-2">
                    <span className="font-bold">{r.currency}</span>
                    <span className="text-right">
                      {r.expected.toFixed(2)} esperado · {r.counted.toFixed(2)} contado ·{" "}
                      <b className={r.difference === 0 ? "text-emerald-700" : r.difference > 0 ? "text-blue-700" : "text-rose-700"}>
                        {r.difference === 0 ? "0.00" : `${r.difference > 0 ? "+" : ""}${r.difference.toFixed(2)}`}
                      </b>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {closing.billCounts && Object.keys(closing.billCounts).length > 0 && (
              <div className="pt-2 border-t border-dotted border-slate-300 space-y-1">
                <div className="text-[10px] font-black uppercase text-slate-500 tracking-wider">
                  Desglose de Billetes Contados (CUP):
                </div>
                <div className="grid grid-cols-2 gap-1 bg-slate-50 p-2 rounded-xl border border-slate-200">
                  {Object.entries(closing.billCounts)
                    .map(([val, cnt]) => ({ value: Number(val), count: Number(cnt) }))
                    .filter((b) => b.count > 0)
                    .sort((a, b) => b.value - a.value)
                    .map((b) => (
                      <div key={b.value} className="text-[10.5px] flex justify-between font-bold">
                        <span className={b.value >= 10000 ? "text-amber-800 font-black" : "text-slate-700"}>
                          {b.count}x ${b.value.toLocaleString("es-ES")}:
                        </span>
                        <span className="text-slate-900 font-extrabold">
                          ${(b.count * b.value).toLocaleString("es-ES")}
                        </span>
                      </div>
                    ))}
                </div>
              </div>
            )}
          </div>

          {closing.annulments && closing.annulments.length > 0 && (
            <div className="space-y-1 border-b border-dashed border-slate-300 pb-3 text-xs" id="z-annulments">
              <div className="font-bold text-slate-800 mb-1">VENTAS ANULADAS EN EL TURNO ({closing.annulments.length}):</div>
              {closing.annulments.map((a) => (
                <div key={`${a.ticketNumber}-${a.annulledAt}`} className="text-[10.5px] text-rose-800 font-sans leading-snug">
                  • {annulmentLine(a, (v) => formatCurrency(v, "CUP", state.rates))}
                </div>
              ))}
            </div>
          )}

          {closing.inventoryFlow && closing.inventoryFlow.length > 0 && (() => {
            const flow = closing.inventoryFlow!;
            const moved = flow.filter((r) => r.moved);
            const t = inventoryFlowTotals(flow);
            const n = (v: number) => String(+v.toFixed(3));
            return (
              <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 text-xs" id="z-inventory-flow">
                <div className="font-bold text-slate-800 mb-1">MOVIMIENTO DEL INVENTARIO EN EL TURNO:</div>
                <div className="text-[10.5px] text-slate-600 font-sans">
                  Había + Entradas − Vendido − Mermas ± Ajustes = Queda
                </div>
                {moved.length === 0 ? (
                  <div className="text-[11px] text-slate-500">Sin entradas, ventas ni mermas en este turno.</div>
                ) : (
                  <table className="w-full text-[10.5px] border-collapse">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-200">
                        <th className="text-left font-bold py-0.5">Producto</th>
                        <th className="text-right font-bold">Había</th>
                        <th className="text-right font-bold">Entró</th>
                        <th className="text-right font-bold">Vend.</th>
                        <th className="text-right font-bold">Merma</th>
                        <th className="text-right font-bold">Queda</th>
                      </tr>
                    </thead>
                    <tbody>
                      {moved.map((r) => (
                        <tr key={r.productId} className="border-b border-dotted border-slate-200">
                          <td className="py-0.5 pr-1 break-words">
                            {r.name}
                            {r.ajustes !== 0 && <span className="text-slate-500"> (ajuste {r.ajustes > 0 ? "+" : ""}{n(r.ajustes)})</span>}
                            {r.contado !== undefined && r.contado !== r.final && <span className="text-amber-800"> · contado {n(r.contado)}</span>}
                          </td>
                          <td className="text-right">{n(r.inicial)}</td>
                          <td className="text-right text-emerald-700">{r.entradas ? "+" + n(r.entradas) : "—"}</td>
                          <td className="text-right">{r.vendido ? "−" + n(r.vendido) : "—"}</td>
                          <td className="text-right text-rose-700">{r.mermas ? "−" + n(r.mermas) : "—"}</td>
                          <td className="text-right font-extrabold">{n(r.final)}</td>
                        </tr>
                      ))}
                      <tr className="font-extrabold">
                        <td className="py-0.5">Total</td>
                        <td className="text-right">{n(t.inicial)}</td>
                        <td className="text-right">{t.entradas ? "+" + n(t.entradas) : "—"}</td>
                        <td className="text-right">{t.vendido ? "−" + n(t.vendido) : "—"}</td>
                        <td className="text-right">{t.mermas ? "−" + n(t.mermas) : "—"}</td>
                        <td className="text-right">{n(t.final)}</td>
                      </tr>
                    </tbody>
                  </table>
                )}
              </div>
            );
          })()}

          <div className="space-y-1.5 border-b border-dashed border-slate-300 pb-3 text-xs">
            <div className="font-bold text-slate-800 mb-1">CONTEO FÍSICO DEL INVENTARIO:</div>
            <div className="flex justify-between">
              <span>Unidades Físicas Contadas:</span>
              <span>{closing.inventoryUnitsCounted} u</span>
            </div>
            <div className="flex justify-between">
              <span>Valoración al Costo:</span>
              <span>{formatCurrency(closing.inventoryTotalCost, "CUP", state.rates)}</span>
            </div>
            <div className="flex justify-between font-extrabold">
              <span>Valoración a la Venta:</span>
              <span>{formatCurrency(closing.inventoryTotalValue, "CUP", state.rates)}</span>
            </div>
          </div>

          {closing.notes && (
            <div className="text-[11px] text-slate-600 italic">
              Nota: {closing.notes}
            </div>
          )}

          <div className="pt-6 grid grid-cols-2 gap-4 text-center text-[10px] text-slate-500 font-sans border-t border-dashed border-slate-300">
            <div>
              <div className="border-t border-slate-400 pt-1 mt-6">Cajero / Responsable</div>
            </div>
            <div>
              <div className="border-t border-slate-400 pt-1 mt-6">Administrador / Auditor</div>
            </div>
          </div>
        </div>

        {/* Bottom Actions Footer */}
        {preview ? (
        <div className="p-3 bg-white border-t border-slate-200 print:hidden flex items-center gap-2 shrink-0">
          <button
            id="btn-z-preview-back"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-extrabold text-xs cursor-pointer transition active:scale-98"
          >
            Volver sin cerrar
          </button>
          <button
            id="btn-z-confirm"
            onClick={onConfirm}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs cursor-pointer transition active:scale-98"
          >
            ✅ Confirmar y cerrar el turno
          </button>
        </div>
        ) : (
        <div className="p-3 bg-white border-t border-slate-200 print:hidden flex items-center gap-2 shrink-0">
          <button
            onClick={() => handleExecutePrint()}
            disabled={isPrinting}
            className="flex-1 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold text-xs flex items-center justify-center gap-1.5 cursor-pointer transition shadow-xs active:scale-98"
          >
            <IconPrinter size={15} />
            <span>{isPrinting ? "Enviando a impresora..." : "Imprimir Informe Z"}</span>
          </button>
          <button
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-extrabold text-xs cursor-pointer transition active:scale-98"
          >
            Cerrar
          </button>
        </div>
        )}
      </div>
    </div>

    {/* Dynamic Printer Selector Modal */}
    <PrinterSelectionModal
      isOpen={showPrinterSelector}
      onClose={() => setShowPrinterSelector(false)}
      onSelectAndPrint={(selectedPrinter) => {
        handleExecutePrint(selectedPrinter);
      }}
      title="Seleccionar Impresora para Informe Z"
      subtitle={`Cierre de Caja - Fecha: ${zDate(closing.date)}`}
    />

    {/* Universal Storage Destination Dialog for Z-Report Modal */}
    <StorageDestinationModal
      isOpen={!!modalStoragePayload}
      payload={modalStoragePayload}
      onClose={() => setModalStoragePayload(null)}
      onSaved={(res) => {
        if (res.success) {
          setPdfToast(res.message);
          setTimeout(() => setPdfToast(null), 3000);
        }
      }}
    />
  </>
  );
}
