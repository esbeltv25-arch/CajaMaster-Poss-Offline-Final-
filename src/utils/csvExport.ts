import type {
  Movement,
  BusinessInfo,
  ExchangeRates,
  Product,
  DailyClosing,
  Sale,
  DeliveryOrder,
} from "../types";
import type { IPVRow } from "./ipv";
import { sanitizeClosingData } from "./auditEngine";
import { inventoryFlowTotals } from "./inventoryFlow";
import { zShiftText, zDate, zClosedLater, zClosedAtText } from "./zReport";
import { paymentMethodLabel } from "./paymentMethod";
import { fiscalIdLines } from "./receiptHeader";
import { runIPVSentinel, toTitleCase, normalizeUnit } from "./accountingSentinel";
import { saveToInternalOrDownload, type FileExportPayload } from "./fileStorage";
import { universalShare } from "./universalShare";
import { csvToXlsxBlob, toXlsxFilename, XLSX_MIME } from "./xlsx";

const escapeCsv = (val: any) => {
  if (val === undefined || val === null) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
};

const pad = (n: number) => n.toString().padStart(2, "0");

/**
 * Tables are delivered as real Excel files (.xlsx): a comma-separated CSV shows
 * everything in one column in Excel/Office set to Spanish (Windows, Android).
 */
export function createCsvBlob(csvContent: string, sheetName = "CajaMaster"): Blob {
  return csvToXlsxBlob(csvContent, sheetName);
}

export function buildIpvCsvPayload(
  rows: IPVRow[],
  totals: any,
  periodLabel: string,
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportIpvReportToCsv(rows, totals, periodLabel, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Informe IPVE / IPV (${periodLabel})`,
      description: `Reporte oficial de mercancía, precios y existencias de ${business.name || "Negocio"}`,
      category: "EXCEL",
    },
  };
}

export function buildInventoryCatalogCsvPayload(
  products: Product[],
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportInventoryCatalogToCsv(products, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Catálogo de Inventario (${products.length} productos)`,
      description: `Listado completo de productos, costos, precios y existencias`,
      category: "EXCEL",
    },
  };
}

export function buildKardexCsvPayload(
  movements: Movement[],
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportKardexToCsv(movements, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Kardex de Movimientos (${movements.length} registros)`,
      description: `Historial de entradas, salidas por ventas y mermas`,
      category: "EXCEL",
    },
  };
}

export function buildZReportCsvPayload(
  closing: DailyClosing,
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportDailyClosingToCsv(closing, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Comprobante Z Cierre de Caja (${zDate(closing.date)})`,
      description: `Arqueo de caja diario y balance contable de ${business.name || "Negocio"}`,
      category: "EXCEL",
    },
  };
}

export function buildAllClosingsCsvPayload(
  closings: DailyClosing[],
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportAllClosingsHistoryToCsv(closings, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Historial Consolidado de Cierres (${closings.length} días)`,
      description: `Libro contable de balances de caja diarios`,
      category: "EXCEL",
    },
  };
}

export function exportSalesReportToCsv(
  sales: Sale[],
  business: BusinessInfo,
  _rates?: ExchangeRates
): { filename: string; csvContent: string } {
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const filename = `Ventas_Registro_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}_${dateStr}.xlsx`;

  const headers = [
    "ID Venta",
    "Ticket No.",
    "Fecha",
    "Hora",
    "Método de Pago",
    "Moneda",
    "Total CUP",
    "Artículos Cant.",
    "Desglose Productos",
    "Estado de Pago",
    "Ref. Gateway",
    "Cajero / Vendedor",
  ];

  let sumTotal = 0;
  let sumItems = 0;

  const rows = sales.map((s) => {
    const dateObj = new Date(s.ts);
    const dateFormatted = dateObj.toLocaleDateString("es-ES");
    const timeFormatted = dateObj.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const itemsCount = s.items.reduce((acc, it) => acc + it.qty, 0);
    const itemsSummary = s.items.map((it) => `${it.qty}x ${it.name}`).join(" | ");

    sumTotal += s.total || 0;
    sumItems += itemsCount;

    return [
      escapeCsv(s.id),
      escapeCsv(s.ticketNumber || String(s.id).slice(-4)),
      escapeCsv(dateFormatted),
      escapeCsv(timeFormatted),
      escapeCsv(paymentMethodLabel(s.paymentMethod || "cash")),
      escapeCsv(s.currency || "CUP"),
      escapeCsv((s.total || 0).toFixed(2)),
      escapeCsv(itemsCount),
      escapeCsv(itemsSummary),
      escapeCsv(s.paymentStatus || "COMPLETADO"),
      escapeCsv(s.gatewayReference || "-"),
      escapeCsv((s as any).cashier || business.owner || "Caja"),
    ].join(",");
  });

  const totalsRow = [
    escapeCsv("TOTALES"),
    escapeCsv(`${sales.length} ventas`),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("CUP"),
    escapeCsv(sumTotal.toFixed(2)),
    escapeCsv(sumItems),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
  ].join(",");

  const csvContent = [headers.join(","), ...rows, totalsRow].join("\r\n");
  return { filename, csvContent };
}

export function buildSalesCsvPayload(
  sales: Sale[],
  business: BusinessInfo,
  rates?: ExchangeRates
): { payload: FileExportPayload; filename: string; csvContent: string } {
  const { filename, csvContent } = exportSalesReportToCsv(sales, business, rates);
  const blob = createCsvBlob(csvContent);
  return {
    filename,
    csvContent,
    payload: {
      filename,
      blob,
      mimeType: XLSX_MIME,
      title: `Registro de Ventas (${sales.length} transacciones)`,
      description: `Detalle cronológico de tickets y ventas`,
      category: "EXCEL",
    },
  };
}

export const triggerCsvDownloadOrShare = async (
  filename: string,
  csvContent: string,
  title: string,
  text: string,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> => {
  // Real Excel file: looks the same in Excel on Windows/Mac, Office on Android, Google Sheets…
  filename = toXlsxFilename(filename);
  const blob = csvToXlsxBlob(csvContent, title.slice(0, 31));

  if (preferShare) {
    try {
      const shareRes = await universalShare({
        title,
        text,
        file: {
          blob,
          filename,
          mimeType: XLSX_MIME,
        },
      });

      if (shareRes.success) {
        return { success: true, method: "share" };
      }
    } catch (e: any) {
      if (e.name !== "AbortError") {
        console.warn("Universal share failed, falling back to download:", e);
      } else {
        return { success: false, method: "share" };
      }
    }
  }

  // In the APK a browser «download» does nothing (the WebView ignores it): save the file in
  // Documents and open Android's sheet to open or send it, like the PDFs. On the web: normal download.
  try {
    await saveToInternalOrDownload(blob, filename, { mimeType: XLSX_MIME });
  } catch {
    return { success: false, method: "download" };
  }
  return { success: true, method: "download" };
};

/**
 * Formats movements as CSV compatible with Microsoft Excel and Google Sheets.
 */
export function exportKardexToCsv(
  movements: Movement[],
  business: BusinessInfo,
  _rates: ExchangeRates
): { filename: string; blob: Blob; url: string; csvContent: string } {
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const filename = `Kardex_Movimientos_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}_${dateStr}.xlsx`;

  const headers = [
    "Fecha",
    "Hora",
    "ID Movimiento",
    "Producto",
    "Categoría",
    "Tipo de Movimiento",
    "Cantidad",
    "Unidad",
    "Stock Previo",
    "Stock Resultante",
    "Costo Unitario (CUP)",
    "Impacto Costo Total (CUP)",
    "Motivo / Referencia",
    "Usuario / Responsable",
    "Ticket / Venta ID",
  ];

  const getMovementLabel = (type: string) => {
    switch (type) {
      case "ENTRY":
        return "Entrada / Reabastecimiento (+)";
      case "SALE":
        return "Salida por Venta (-)";
      case "LOSS":
        return "Salida por Merma / Rotura (-)";
      case "ADJUST":
        return "Ajuste de Inventario";
      case "INITIAL":
        return "Alta Inicial de Catálogo (+)";
      case "PHYSICAL_COUNT":
        return "Arqueo Físico Cierre Z";
      case "RETURN":
        return "Devolución / Reingreso (+)";
      default:
        return type;
    }
  };

  const rows = movements.map((m) => {
    const dateObj = new Date(m.ts);
    const fecha = dateObj.toLocaleDateString("es-ES");
    const hora = dateObj.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const movLabel = getMovementLabel(m.type);
    const sign = m.type === "ENTRY" || m.type === "INITIAL" || m.type === "RETURN" ? "+" : (m.type === "SALE" || m.type === "LOSS" ? "-" : (Number(m.resultingStock) < Number(m.previousStock) ? "-" : Number(m.resultingStock) > Number(m.previousStock) ? "+" : ""));
    const qtyFormatted = `${sign}${m.qty}`;
    const totalCost = m.totalCost !== undefined ? m.totalCost : m.qty * (m.unitCost || 0);

    return [
      escapeCsv(fecha),
      escapeCsv(hora),
      escapeCsv(m.id),
      escapeCsv(m.productName || "Producto"),
      escapeCsv(m.productCategory || "General"),
      escapeCsv(movLabel),
      escapeCsv(qtyFormatted),
      escapeCsv(m.productUnit || "u"),
      escapeCsv(m.previousStock !== undefined ? m.previousStock : "-"),
      escapeCsv(m.resultingStock !== undefined ? m.resultingStock : "-"),
      escapeCsv((m.unitCost || 0).toFixed(2)),
      escapeCsv(totalCost.toFixed(2)),
      escapeCsv(m.reason || m.notes || "-"),
      escapeCsv(m.user || "Sistema"),
      escapeCsv(m.ticketNumber ? `Ticket #${m.ticketNumber}` : (m.saleId || "-")),
    ].join(",");
  });

  const csvContent = [headers.join(","), ...rows].join("\r\n");
  const blob = csvToXlsxBlob(csvContent, "Kardex");
  const url = URL.createObjectURL(blob);

  return { filename, blob, url, csvContent };
}

export async function downloadOrShareKardexCsv(
  movements: Movement[],
  business: BusinessInfo,
  rates: ExchangeRates,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> {
  const { filename, csvContent } = exportKardexToCsv(movements, business, rates);
  return triggerCsvDownloadOrShare(
    filename,
    csvContent,
    `Auditoría Kardex - ${business.name || "Negocio"}`,
    `Informe de movimientos de inventario de ${business.name || "Negocio"}`,
    preferShare
  );
}

/**
 * Exports current Inventory Catalog (Stock, Cost, Price, Valuation) to CSV.
 */
export function exportInventoryCatalogToCsv(
  products: Product[],
  business: BusinessInfo,
  _rates?: ExchangeRates
): { filename: string; csvContent: string } {
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const filename = `Inventario_Stock_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}_${dateStr}.xlsx`;

  const headers = [
    "Código / Barras",
    "Producto",
    "Categoría",
    "Stock Actual",
    "Unidad",
    "Costo Unitario (CUP)",
    "Precio Venta (CUP)",
    "Valor Total Costo (CUP)",
    "Valor Total Venta (CUP)",
    "Margen Estimado (%)",
    "Stock Mínimo Alerta",
    "Estado de Stock",
    "Estado Catálogo",
  ];

  let totalUnits = 0;
  let totalCostVal = 0;
  let totalSaleVal = 0;

  const rows = products.map((p) => {
    const costVal = p.stock * (p.cost || 0);
    const saleVal = p.stock * (p.price || 0);
    totalUnits += p.stock;
    totalCostVal += costVal;
    totalSaleVal += saleVal;

    const marginPct = p.price > 0 ? (((p.price - p.cost) / p.price) * 100).toFixed(1) : "0.0";
    let status = "Óptimo";
    if (p.stock <= 0) {
      status = "Agotado";
    } else if (p.stock <= p.lowStockAlert) {
      status = "Bajo Stock";
    }

    return [
      escapeCsv(p.barcode || p.id),
      escapeCsv(p.name),
      escapeCsv(p.category || "General"),
      escapeCsv(p.stock),
      escapeCsv(p.unit || "u"),
      escapeCsv((p.cost || 0).toFixed(2)),
      escapeCsv((p.price || 0).toFixed(2)),
      escapeCsv(costVal.toFixed(2)),
      escapeCsv(saleVal.toFixed(2)),
      escapeCsv(`${marginPct}%`),
      escapeCsv(p.lowStockAlert || 5),
      escapeCsv(status),
      escapeCsv(p.active !== false ? "Activo" : "Inactivo"),
    ].join(",");
  });

  // Summary Totals Row
  const totalMarginPct = totalSaleVal > 0 ? (((totalSaleVal - totalCostVal) / totalSaleVal) * 100).toFixed(1) : "0.0";
  const totalsRow = [
    escapeCsv("TOTALES GENERALES"),
    escapeCsv(`${products.length} productos`),
    escapeCsv("-"),
    escapeCsv(totalUnits),
    escapeCsv("u"),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv(totalCostVal.toFixed(2)),
    escapeCsv(totalSaleVal.toFixed(2)),
    escapeCsv(`${totalMarginPct}%`),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
  ].join(",");

  const csvContent = [headers.join(","), ...rows, totalsRow].join("\r\n");
  return { filename, csvContent };
}

export async function downloadOrShareInventoryCatalogCsv(
  products: Product[],
  business: BusinessInfo,
  rates?: ExchangeRates,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> {
  const { filename, csvContent } = exportInventoryCatalogToCsv(products, business, rates);
  return triggerCsvDownloadOrShare(
    filename,
    csvContent,
    `Catálogo de Inventario - ${business.name || "Negocio"}`,
    `Existencias y valoración de inventario de ${business.name || "Negocio"}`,
    preferShare
  );
}

/**
 * Exports IPVE (Informe Periódico de Ventas y Existencias) to CSV.
 */
export function exportIpvReportToCsv(
  rows: IPVRow[],
  totals: {
    invInicialCant?: number;
    invInicialValor: number;
    entradasCant?: number;
    entradasValor: number;
    mermasCant?: number;
    mermasValor?: number;
    dispVentaCant?: number;
    dispVentaValor: number;
    invFinalCant?: number;
    invFinalValor: number;
    vendidoCant: number;
    importeVendido: number;
    costoTotal: number;
  },
  periodLabel: string,
  business: BusinessInfo,
  _rates?: ExchangeRates
): { filename: string; csvContent: string } {
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const filename = `Reporte_IPVE_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}_${dateStr}.xlsx`;

  const metaRows = [
    [escapeCsv("INFORME PERIÓDICO DE VENTAS Y EXISTENCIAS (IPVE / IPV)")].join(","),
    [escapeCsv("Establecimiento:"), escapeCsv(business.name || "Negocio"), escapeCsv("Responsable:"), escapeCsv(business.owner || "-")].join(","),
    [escapeCsv("Período de Liquidación:"), escapeCsv(periodLabel), escapeCsv("Fecha de Emisión:"), escapeCsv(d.toLocaleDateString("es-ES"))].join(","),
    // NIT, licencia y cuenta fiscal, como en el PDF (el titular ya sale como «Responsable»)
    ...fiscalIdLines(business)
      .filter((l) => l.key !== "owner")
      .map((l) => [escapeCsv(`${l.label}:`), escapeCsv(l.value)].join(",")),
    "",
  ];

  const headers = [
    "No.",
    "SKU / Código",
    "Producto",
    "U/M",
    "Inv. Inicial (Cant)",
    "Inv. Inicial (Valor CUP)",
    "Entradas (Cant)",
    "Entradas (Valor CUP)",
    "Disp. Venta (Cant)",
    "Disp. Venta (Valor CUP)",
    "Mermas/Ajustes (Cant)",
    "Mermas/Ajustes (Valor CUP)",
    "Inv. Final (Cant)",
    "Inv. Final (Valor CUP)",
    "Cantidad Vendida",
    "Costo Unitario (CUP)",
    "Precio Venta (CUP)",
    "Importe Vendido (CUP)",
    "Costo de Venta (CUP)",
    "Utilidad Bruta (CUP)",
    "Margen Bruto (%)",
  ];

  const sentinel = runIPVSentinel(rows, totals);
  const auditedRows = sentinel.healedRows;
  const auditedTotals = sentinel.healedTotals;

  const dataRows = auditedRows.map((r, idx) => {
    return [
      escapeCsv(idx + 1),
      escapeCsv(r.sku || "-"),
      escapeCsv(toTitleCase(r.name)),
      escapeCsv(normalizeUnit(r.unit)),
      escapeCsv(r.invInicialCant),
      escapeCsv(r.invInicialValor.toFixed(2)),
      escapeCsv(r.entradasCant),
      escapeCsv(r.entradasValor.toFixed(2)),
      escapeCsv(r.dispVentaCant),
      escapeCsv(r.dispVentaValor.toFixed(2)),
      escapeCsv(r.mermasCant ?? 0),
      escapeCsv((r.mermasValor ?? 0).toFixed(2)),
      escapeCsv(r.invFinalCant),
      escapeCsv(r.invFinalValor.toFixed(2)),
      escapeCsv(r.vendidoCant),
      escapeCsv(r.costoUnitario.toFixed(2)),
      escapeCsv(r.precioVenta.toFixed(2)),
      escapeCsv(r.importeVendido.toFixed(2)),
      escapeCsv(r.costoTotal.toFixed(2)),
      escapeCsv(r.gananciaBruta.toFixed(2)),
      escapeCsv(`${r.margenPct.toFixed(1)}%`),
    ].join(",");
  });

  const totalsRow = [
    escapeCsv("TOTALES GENERALES"),
    escapeCsv("-"),
    escapeCsv(`${auditedRows.length} productos`),
    escapeCsv("-"),
    escapeCsv(auditedTotals.invInicialCant),
    escapeCsv(auditedTotals.invInicialValor.toFixed(2)),
    escapeCsv(auditedTotals.entradasCant),
    escapeCsv(auditedTotals.entradasValor.toFixed(2)),
    escapeCsv(auditedTotals.dispVentaCant),
    escapeCsv(auditedTotals.dispVentaValor.toFixed(2)),
    escapeCsv(auditedTotals.mermasCant ?? 0),
    escapeCsv((auditedTotals.mermasValor ?? 0).toFixed(2)),
    escapeCsv(auditedTotals.invFinalCant),
    escapeCsv(auditedTotals.invFinalValor.toFixed(2)),
    escapeCsv(auditedTotals.vendidoCant),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv(auditedTotals.importeVendido.toFixed(2)),
    escapeCsv(auditedTotals.costoTotal.toFixed(2)),
    escapeCsv(auditedTotals.gananciaBruta.toFixed(2)),
    escapeCsv(`${auditedTotals.margenPct.toFixed(1)}%`),
  ].join(",");

  const valuationSection = [
    "",
    [escapeCsv("VALORACIÓN ECONÓMICA DEL INVENTARIO FINAL & TRAZABILIDAD DE ARQUEO")].join(","),
    [escapeCsv("Concepto"), escapeCsv("Detalle / Valor")].join(","),
    [escapeCsv("Stock Final en Existencia"), escapeCsv(`${auditedTotals.existenciasCant} unidades`)].join(","),
    [escapeCsv("Valoración a Precio de Costo (Capital Inmovilizado)"), escapeCsv(`${auditedTotals.invFinalValorCosto.toFixed(2)} CUP`)].join(","),
    [escapeCsv("Valoración a Precio de Venta (PVP)"), escapeCsv(`${auditedTotals.invFinalValorVenta.toFixed(2)} CUP`)].join(","),
    [
      escapeCsv(
        sentinel.negativeStockItems.length
          ? `Total Importe Vendido (REVISAR: inventario final negativo en ${sentinel.negativeStockItems.join("; ")})`
          : "Total Importe Vendido (efectivo + transferencias, 100% Cuadre)"
      ),
      escapeCsv(`${auditedTotals.importeVendido.toFixed(2)} CUP`),
    ].join(","),
    "",
    [escapeCsv("ANÁLISIS DE INMOVILIZACIÓN DE CAPITAL Y RENTABILIDAD POR PRODUCTO")].join(","),
    [
      escapeCsv("Producto"),
      escapeCsv("Capital en Inv. Final (Costo CUP)"),
      escapeCsv("Importe Vendido (CUP)"),
      escapeCsv("Utilidad Generada (CUP)"),
      escapeCsv("Margen (%)"),
    ].join(","),
  ];

  const analysisRows = sentinel.capitalAnalysis.map((it) => {
    let prodLabel = `${it.name}: ${it.invFinalCant} ${it.invFinalCant === 1 ? "unidad" : "unidades"}`;
    if (it.isNoRotation) {
      prodLabel += " (Alerta: Capital inmovilizado sin rotación)";
    }
    return [
      escapeCsv(prodLabel),
      escapeCsv(it.capitalInvFinalCosto.toFixed(2)),
      escapeCsv(it.importeVendido.toFixed(2)),
      escapeCsv(it.utilidadGenerada.toFixed(2)),
      escapeCsv(`${it.margenPct.toFixed(1)}%`),
    ].join(",");
  });

  const analysisTotalsRow = [
    escapeCsv(`Totales Generales: ${auditedTotals.invFinalCant} unidades`),
    escapeCsv(auditedTotals.invFinalValorCosto.toFixed(2)),
    escapeCsv(auditedTotals.importeVendido.toFixed(2)),
    escapeCsv(auditedTotals.gananciaBruta.toFixed(2)),
    escapeCsv(`${auditedTotals.margenPct.toFixed(1)}%`),
  ].join(",");

  const alertRows: string[] = [];
  if (sentinel.concentrationRiskAlerts && sentinel.concentrationRiskAlerts.length > 0) {
    alertRows.push("");
    alertRows.push([escapeCsv("ALERTAS DE RIESGO FINANCIERO Y CONCENTRACIÓN (>50%)")].join(","));
    sentinel.concentrationRiskAlerts.forEach((a) => {
      alertRows.push([escapeCsv(a)].join(","));
    });
  }

  const csvContent = [
    ...metaRows,
    headers.join(","),
    ...dataRows,
    totalsRow,
    ...valuationSection,
    ...analysisRows,
    analysisTotalsRow,
    ...alertRows,
  ].join("\r\n");
  return { filename, csvContent };
}

export async function downloadOrShareIpvCsv(
  rows: IPVRow[],
  totals: any,
  periodLabel: string,
  business: BusinessInfo,
  rates?: ExchangeRates,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> {
  const { filename, csvContent } = exportIpvReportToCsv(rows, totals, periodLabel, business, rates);
  return triggerCsvDownloadOrShare(
    filename,
    csvContent,
    `Liquidación IPVE - ${business.name || "Negocio"}`,
    `Informe Periódico de Ventas y Existencias IPVE (${periodLabel})`,
    preferShare
  );
}

/**
 * Exports an individual Daily Cash Closing (Cierre Z) with detailed counts to CSV.
 */
export function exportDailyClosingToCsv(
  rawClosing: DailyClosing,
  business: BusinessInfo,
  _rates?: ExchangeRates
): { filename: string; csvContent: string } {
  const closing = sanitizeClosingData(rawClosing);
  const filename = `Cierre_Caja_Z_${closing.date}_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}.xlsx`;
  const timeStr = new Date(closing.closedAt).toLocaleTimeString("es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });

  let statusText = "Cuadrada (0.00 CUP)";
  if (closing.cashDiscrepancy > 0) {
    statusText = `Sobrante (+${closing.cashDiscrepancy.toFixed(2)} CUP)`;
  } else if (closing.cashDiscrepancy < 0) {
    statusText = `Faltante (${closing.cashDiscrepancy.toFixed(2)} CUP)`;
  }

  const sections: string[] = [
    // Header
    [escapeCsv("INFORME Z - CIERRE DIARIO Y ARQUEO DE CAJA")].join(","),
    [escapeCsv("Establecimiento:"), escapeCsv(business.name || "Negocio"), escapeCsv("Responsable / Cajero:"), escapeCsv(closing.cashier || business.owner || "Cajero")].join(","),
    [escapeCsv(zClosedLater(closing) ? "Fecha del turno:" : "Fecha del Cierre:"), escapeCsv(zDate(closing.date)), escapeCsv(zClosedLater(closing) ? "Cerrado el:" : "Hora de Emisión:"), escapeCsv(zClosedLater(closing) ? zClosedAtText(closing) : timeStr)].join(","),
    ...(closing.periodStart ? [[escapeCsv("Turno:"), escapeCsv(zShiftText(closing).replace(/^Turno: /, ""))].join(",")] : []),
    ...fiscalIdLines(business).map((l) => [escapeCsv(`${l.label}:`), escapeCsv(l.value)].join(",")),
    "",
    // Cash Drawer Reconciliation Summary
    [escapeCsv("1. BALANCE FINANCIERO Y ARQUEO DE CAJA")].join(","),
    [escapeCsv("Concepto"), escapeCsv("Importe (CUP)")].join(","),
    [escapeCsv("Fondo de Caja Inicial"), escapeCsv(closing.openingCash.toFixed(2))].join(","),
    [escapeCsv("Ventas en Efectivo"), escapeCsv(closing.cashSales.toFixed(2))].join(","),
    [escapeCsv("Ventas por Transferencia"), escapeCsv(closing.transferSales.toFixed(2))].join(","),
    ...(closing.pendingCashSales ? [[escapeCsv("Efectivo por cobrar (pedidos a domicilio)"), escapeCsv(closing.pendingCashSales.toFixed(2))].join(",")] : []),
    [escapeCsv("Total de Ventas de la Jornada"), escapeCsv(closing.totalSales.toFixed(2))].join(","),
    [escapeCsv("Tickets / Facturas Emitidos"), escapeCsv(closing.totalTickets)].join(","),
    ...(closing.lateCashCollections ? [[escapeCsv("Cobros de pedidos a domicilio de turnos anteriores (+)"), escapeCsv(closing.lateCashCollections.toFixed(2))].join(",")] : []),
    ...(closing.cashExpenses ? [[escapeCsv("Gastos pagados con dinero de la caja (-)"), escapeCsv(closing.cashExpenses.toFixed(2))].join(",")] : []),
    ...(closing.cashRefunds ? [[escapeCsv("Devoluciones pagadas con dinero de la caja (-)"), escapeCsv(closing.cashRefunds.toFixed(2))].join(",")] : []),
    [escapeCsv("Debe haber en la caja (Fondo + Efectivo - Gastos - Devoluciones)"), escapeCsv((closing.expectedCash ?? (closing.openingCash + closing.cashSales + (closing.lateCashCollections || 0) - (closing.cashExpenses || 0) - (closing.cashRefunds || 0))).toFixed(2))].join(","),
    [escapeCsv("Efectivo Contado (Físico)"), escapeCsv(closing.countedCash.toFixed(2))].join(","),
    [escapeCsv("Descuadre / Diferencia en Caja"), escapeCsv(closing.cashDiscrepancy.toFixed(2))].join(","),
    [escapeCsv("Estado del Arqueo"), escapeCsv(statusText)].join(","),
    [escapeCsv("Observaciones"), escapeCsv(closing.notes || "Sin observaciones")].join(","),
    "",
    // Inventory Counts Table
    [escapeCsv("2. BALANCE FÍSICO DE INVENTARIO CONCILIADO")].join(","),
    [
      escapeCsv("Producto"),
      escapeCsv("Unidad"),
      escapeCsv("Stock Sistema"),
      escapeCsv("Conteo Físico Real"),
      escapeCsv("Diferencia / Cuadre"),
      escapeCsv("Costo Unitario (CUP)"),
      escapeCsv("Precio Venta (CUP)"),
      escapeCsv("Subtotal Costo Físico (CUP)"),
      escapeCsv("Subtotal Venta Física (CUP)"),
    ].join(","),
  ];

  if (closing.counts && closing.counts.length > 0) {
    closing.counts.forEach((item) => {
      const disc = item.physicalStock - item.systemStock;
      const subCost = item.physicalStock * (item.cost || 0);
      const subPrice = item.physicalStock * (item.price || 0);

      sections.push(
        [
          escapeCsv(item.name),
          escapeCsv(item.unit || "u"),
          escapeCsv(item.systemStock),
          escapeCsv(item.physicalStock),
          escapeCsv(disc > 0 ? `+${disc}` : disc),
          escapeCsv((item.cost || 0).toFixed(2)),
          escapeCsv((item.price || 0).toFixed(2)),
          escapeCsv(subCost.toFixed(2)),
          escapeCsv(subPrice.toFixed(2)),
        ].join(",")
      );
    });

    // Totals row for inventory
    sections.push(
      [
        escapeCsv("TOTALES INVENTARIO FÍSICO"),
        escapeCsv("-"),
        escapeCsv("-"),
        escapeCsv(closing.inventoryUnitsCounted),
        escapeCsv("-"),
        escapeCsv("-"),
        escapeCsv("-"),
        escapeCsv(closing.inventoryTotalCost.toFixed(2)),
        escapeCsv(closing.inventoryTotalValue.toFixed(2)),
      ].join(",")
    );
  } else {
    sections.push([escapeCsv("Sin desglose físico registrado")].join(","));
  }

  if (closing.annulments && closing.annulments.length > 0) {
    sections.push("");
    sections.push([escapeCsv("VENTAS ANULADAS EN EL TURNO")].join(","));
    sections.push(["Ticket", "Fecha de la venta", "Importe (CUP)", "Anulada el", "Anulada por", "Motivo", "Devuelto de la caja (CUP)"].map(escapeCsv).join(","));
    for (const a of closing.annulments) {
      const d = (ts: number) => new Date(ts).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short" });
      sections.push(
        [String(a.ticketNumber), d(a.saleTs), a.total.toFixed(2), d(a.annulledAt), a.annulledBy || "", a.reason || "", (a.refunded || 0).toFixed(2)].map(escapeCsv).join(",")
      );
    }
  }

  if (closing.inventoryFlow && closing.inventoryFlow.length > 0) {
    sections.push("");
    sections.push([escapeCsv("3. MOVIMIENTO DEL INVENTARIO EN EL TURNO")].join(","));
    sections.push(
      ["Producto", "Unidad", "Había al empezar", "Entradas (+)", "Vendido (-)", "Mermas (-)", "Ajustes (+/-)", "Queda (sistema)", "Contado"].map(escapeCsv).join(",")
    );
    const flowRows = closing.inventoryFlow.filter((r) => r.moved);
    flowRows.forEach((r) =>
      sections.push(
        [r.name, r.unit, r.inicial, r.entradas, r.vendido, r.mermas, r.ajustes, r.final, r.contado ?? ""].map(escapeCsv).join(",")
      )
    );
    const t = inventoryFlowTotals(closing.inventoryFlow);
    sections.push(["TOTAL", "-", t.inicial, t.entradas, t.vendido, t.mermas, t.ajustes, t.final, ""].map(escapeCsv).join(","));
    if (flowRows.length === 0) sections.push([escapeCsv("Sin entradas, ventas ni mermas en este turno")].join(","));
  }

  const csvContent = sections.join("\r\n");
  return { filename, csvContent };
}

export async function downloadOrShareDailyClosingCsv(
  closing: DailyClosing,
  business: BusinessInfo,
  rates?: ExchangeRates,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> {
  const { filename, csvContent } = exportDailyClosingToCsv(closing, business, rates);
  return triggerCsvDownloadOrShare(
    filename,
    csvContent,
    `Cierre de Caja Z - ${zDate(closing.date)}`,
    `Arqueo de caja y balance de inventario del día ${zDate(closing.date)}`,
    preferShare
  );
}

/**
 * Exports historical list of all Daily Cash Closings to a consolidated CSV ledger.
 */
export function exportAllClosingsHistoryToCsv(
  closings: DailyClosing[],
  business: BusinessInfo,
  _rates?: ExchangeRates
): { filename: string; csvContent: string } {
  const d = new Date();
  const dateStr = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const filename = `Historial_Cierres_Caja_${(business.name || "Negocio").replace(/[^a-zA-Z0-9]/g, "_")}_${dateStr}.xlsx`;

  const headers = [
    "ID Cierre",
    "Fecha",
    "Hora Cierre",
    "Responsable / Cajero",
    "Tickets Emitidos",
    "Fondo Inicial (CUP)",
    "Ventas Efectivo (CUP)",
    "Ventas Transferencia (CUP)",
    "Ventas Totales (CUP)",
    "Efectivo Esperado Teórico (CUP)",
    "Efectivo Real Contado (CUP)",
    "Diferencia en Caja (CUP)",
    "Estado del Arqueo",
    "Unidades Stock Contadas",
    "Valoración Costo Stock (CUP)",
    "Valoración Venta Stock (CUP)",
    "Notas / Observaciones",
  ];

  let sumTickets = 0;
  let sumCashSales = 0;
  let sumTransSales = 0;
  let sumTotalSales = 0;
  let sumExpectedCash = 0;
  let sumCountedCash = 0;
  let sumDiscrepancy = 0;

  const rows = closings.map((c) => {
    const timeStr = new Date(c.closedAt).toLocaleTimeString("es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const expCash = c.expectedCash ?? (c.openingCash + c.cashSales);

    sumTickets += c.totalTickets || 0;
    sumCashSales += c.cashSales || 0;
    sumTransSales += c.transferSales || 0;
    sumTotalSales += c.totalSales || 0;
    sumExpectedCash += expCash;
    sumCountedCash += c.countedCash || 0;
    sumDiscrepancy += c.cashDiscrepancy || 0;

    let status = "Cuadrada";
    if (c.cashDiscrepancy > 0) {
      status = `Sobrante (+${c.cashDiscrepancy.toFixed(2)})`;
    } else if (c.cashDiscrepancy < 0) {
      status = `Faltante (${c.cashDiscrepancy.toFixed(2)})`;
    }

    return [
      escapeCsv(c.id),
      escapeCsv(c.date),
      escapeCsv(timeStr),
      escapeCsv(c.cashier || business.owner || "Cajero"),
      escapeCsv(c.totalTickets),
      escapeCsv(c.openingCash.toFixed(2)),
      escapeCsv(c.cashSales.toFixed(2)),
      escapeCsv(c.transferSales.toFixed(2)),
      escapeCsv(c.totalSales.toFixed(2)),
      escapeCsv(expCash.toFixed(2)),
      escapeCsv(c.countedCash.toFixed(2)),
      escapeCsv(c.cashDiscrepancy.toFixed(2)),
      escapeCsv(status),
      escapeCsv(c.inventoryUnitsCounted),
      escapeCsv(c.inventoryTotalCost.toFixed(2)),
      escapeCsv(c.inventoryTotalValue.toFixed(2)),
      escapeCsv(c.notes || "-"),
    ].join(",");
  });

  // Totals Row
  const totalsRow = [
    escapeCsv("TOTALES CONSOLIDADOS"),
    escapeCsv(`${closings.length} cierres`),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv(sumTickets),
    escapeCsv("-"),
    escapeCsv(sumCashSales.toFixed(2)),
    escapeCsv(sumTransSales.toFixed(2)),
    escapeCsv(sumTotalSales.toFixed(2)),
    escapeCsv(sumExpectedCash.toFixed(2)),
    escapeCsv(sumCountedCash.toFixed(2)),
    escapeCsv(sumDiscrepancy.toFixed(2)),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
    escapeCsv("-"),
  ].join(",");

  const csvContent = [headers.join(","), ...rows, totalsRow].join("\r\n");
  return { filename, csvContent };
}

export async function downloadOrShareAllClosingsCsv(
  closings: DailyClosing[],
  business: BusinessInfo,
  rates?: ExchangeRates,
  preferShare = false
): Promise<{ success: boolean; method: "share" | "download" }> {
  const { filename, csvContent } = exportAllClosingsHistoryToCsv(closings, business, rates);
  return triggerCsvDownloadOrShare(
    filename,
    csvContent,
    `Historial de Cierres de Caja - ${business.name || "Negocio"}`,
    `Historial consolidado de cierres de caja Z de ${business.name || "Negocio"}`,
    preferShare
  );
}
