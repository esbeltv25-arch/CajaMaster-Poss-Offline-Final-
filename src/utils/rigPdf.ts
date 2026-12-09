import jsPDF from "jspdf";
import { deliverPdfFile } from "./pdfExport";
import { pdfText } from "./detailedManualPdf";
import { expenseCategory, baseLabel, type RigMonth } from "./rig";

/** 1234567.5 -> "1.234.567,50" (always groups thousands, also 4-digit amounts). */
const money = (v: number) => {
  const neg = v < 0;
  const [int, dec] = Math.abs(v).toFixed(2).split(".");
  return (neg ? "-" : "") + int.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + "," + dec;
};

/** PDF of the Registro de Ingresos y Gastos for one month. */
export async function generateRigPdf(
  rig: RigMonth,
  opts: { businessName: string; taxpayerName?: string; taxpayerId?: string; licenseNumber?: string; preferShare?: boolean; includeReceipts?: boolean }
): Promise<boolean> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 12, CW = W - M * 2;
  let y = 0;

  const header = (first: boolean) => {
    doc.setFillColor(6, 78, 59);
    doc.rect(0, 0, W, first ? 30 : 14, "F");
    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    if (first) {
      doc.setFontSize(15);
      doc.text(pdfText("Registro de Ingresos y Gastos"), M, 12);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(9.5);
      doc.text(pdfText(`${opts.businessName}  ·  ${rig.label}`), M, 19);
      const who = [opts.taxpayerName, opts.taxpayerId ? `NIT ${opts.taxpayerId}` : "", opts.licenseNumber ? `Licencia ${opts.licenseNumber}` : ""].filter(Boolean).join("  ·  ");
      if (who) doc.text(pdfText(who), M, 24.5);
      y = 38;
    } else {
      doc.setFontSize(9.5);
      doc.text(pdfText(`Registro de Ingresos y Gastos · ${opts.businessName} · ${rig.label}`), M, 9);
      y = 22;
    }
    doc.setTextColor(30, 30, 30);
  };
  const ensure = (need: number) => {
    if (y + need > H - 16) {
      doc.addPage();
      header(false);
    }
  };
  header(true);

  // Summary boxes
  const boxes: [string, number, [number, number, number]][] = [
    ["Ingresos", rig.totalIngresos, [5, 150, 105]],
    ["Gastos", rig.totalGastos, [190, 18, 60]],
    [rig.utilidad >= 0 ? "Resultado (ganancia)" : "Resultado (pérdida)", rig.utilidad, [30, 41, 59]],
  ];
  const bw = (CW - 8) / 3;
  boxes.forEach(([label, value, color], i) => {
    const x = M + i * (bw + 4);
    doc.setDrawColor(...color);
    doc.setLineWidth(0.6);
    doc.roundedRect(x, y, bw, 17, 2, 2, "S");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(90, 90, 90);
    doc.text(pdfText(label), x + 3, y + 5.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(...color);
    doc.text(pdfText(`CUP ${money(value)}`), x + 3, y + 13);
  });
  doc.setTextColor(30, 30, 30);
  y += 25;

  // Daily table
  const cols: { h: string; w: number; a?: "left" }[] = [
    { h: "Día", w: 22, a: "left" },
    { h: "Ingresos", w: 30 },
    { h: "Efectivo", w: 27 },
    { h: "Transfer.", w: 27 },
    { h: "Tickets", w: 16 },
    { h: "Gastos", w: 28 },
    { h: "Resultado", w: 36 },
  ];
  const scale = CW / cols.reduce((a, c) => a + c.w, 0);
  cols.forEach((c) => (c.w *= scale));
  const row = (cells: string[], bold = false, fill?: [number, number, number]) => {
    ensure(6);
    if (fill) {
      doc.setFillColor(...fill);
      doc.rect(M, y - 4, CW, 5.6, "F");
    }
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(8.2);
    let x = M;
    cells.forEach((t, i) => {
      const c = cols[i];
      const txt = pdfText(t);
      if (c.a === "left") doc.text(txt, x + 1.5, y);
      else doc.text(txt, x + c.w - 1.5, y, { align: "right" });
      x += c.w;
    });
    y += 5.6;
  };
  row(cols.map((c) => c.h), true, [226, 240, 233]);
  rig.days.forEach((d, i) => {
    const date = `${String(d.day).padStart(2, "0")}/${String(rig.month + 1).padStart(2, "0")}`;
    const empty = !d.ingresos && !d.gastos;
    doc.setTextColor(empty ? 150 : 30, empty ? 150 : 30, empty ? 150 : 30);
    row(
      [date, money(d.ingresos), money(d.ingresosEfectivo), money(d.ingresosTransferencia), String(d.tickets), money(d.gastos), money(d.resultado)],
      false,
      i % 2 ? [248, 250, 249] : undefined
    );
  });
  doc.setTextColor(30, 30, 30);
  row(["TOTAL", money(rig.totalIngresos), money(rig.totalEfectivo), money(rig.totalTransferencia), String(rig.totalTickets), money(rig.totalGastos), money(rig.utilidad)], true, [226, 240, 233]);
  if (rig.totalCompras > 0) {
    ensure(6);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.text(pdfText(`Los gastos incluyen CUP ${money(rig.totalCompras)} de compras de mercancía registradas en Stock.`), M, y);
    y += 6;
  }

  // Expenses by concept
  y += 3;
  ensure(14);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.text(pdfText("Gastos por concepto"), M, y);
  y += 6;
  doc.setFontSize(8.5);
  for (const c of rig.byCategory) {
    ensure(5.5);
    doc.setFont("helvetica", "normal");
    doc.text(pdfText(`${c.label} (${c.count})`), M + 2, y);
    doc.setFont("helvetica", "bold");
    doc.text(pdfText(`CUP ${money(c.amount)}`), W - M, y, { align: "right" });
    y += 5.2;
  }
  if (!rig.byCategory.length) {
    doc.setFont("helvetica", "italic");
    doc.text(pdfText("Sin gastos registrados este mes."), M + 2, y);
    y += 5.2;
  }

  if (rig.documentedPct !== null) {
    ensure(7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    const ok = rig.documentedPct >= 80;
    doc.setTextColor(ok ? 5 : 190, ok ? 120 : 18, ok ? 80 : 60);
    doc.text(
      pdfText(`Gastos con comprobante: ${rig.documentedPct}% ${ok ? "(cumple el mínimo del 80% que exige la ONAT)" : "(la ONAT exige respaldar al menos el 80%)"}`),
      M + 2,
      y + 1
    );
    doc.setTextColor(30, 30, 30);
    y += 7;
  }

  // Expense detail
  if (rig.expenses.length) {
    y += 4;
    ensure(14);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(pdfText("Detalle de gastos"), M, y);
    y += 6;
    doc.setFontSize(8);
    for (const e of rig.expenses) {
      ensure(5.5);
      const d = e.date.slice(8, 10) + "/" + e.date.slice(5, 7);
      const desc = `${expenseCategory(e.category).label}: ${e.description}${e.supplier ? ` (${e.supplier})` : ""}${e.hasReceipt ? "" : "  [sin comprobante]"}`;
      doc.setFont("helvetica", "normal");
      doc.text(d, M + 1, y);
      const lines = doc.splitTextToSize(pdfText(desc), CW - 50) as string[];
      doc.text(lines[0], M + 14, y);
      doc.text(pdfText(e.paymentMethod === "cash" ? "Efectivo" : "Transf."), W - M - 30, y, { align: "right" });
      doc.setFont("helvetica", "bold");
      doc.text(pdfText(money(e.amount)), W - M, y, { align: "right" });
      y += 5;
    }
  }

  // Taxes
  if (rig.taxes.length) {
    y += 4;
    ensure(24);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.text(pdfText("Tributos estimados del mes"), M, y);
    y += 6;
    doc.setFontSize(8.5);
    for (const t of rig.taxes) {
      ensure(5.5);
      doc.setFont("helvetica", "normal");
      doc.text(
        pdfText(`${t.label}: ${t.percent}% de ${baseLabel(t.base)} (CUP ${money(t.baseAmount)}${t.exempt ? `, tras restar CUP ${money(t.exempt)} exentos` : ""})`),
        M + 2,
        y
      );
      doc.setFont("helvetica", "bold");
      doc.text(pdfText(`CUP ${money(t.amount)}`), W - M, y, { align: "right" });
      y += 5.2;
    }
    ensure(10);
    doc.setFont("helvetica", "italic");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(
      doc.splitTextToSize(
        pdfText("Estimación orientativa con los porcentajes configurados en la app. Compruébalos con la ONAT o con tu contador antes de declarar."),
        CW
      ) as string[],
      M,
      y + 2
    );
    doc.setTextColor(30, 30, 30);
  }

  // Annex: receipt photos (optional, chosen when exporting)
  const withPhoto = opts.includeReceipts ? rig.expenses.filter((e) => typeof e.receiptImage === "string" && e.receiptImage.startsWith("data:image")) : [];
  if (withPhoto.length) {
    doc.addPage();
    header(false);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(pdfText(`ANEXO · COMPROBANTES DE GASTOS (${rig.label})`), M, y);
    y += 4;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 110, 110);
    doc.text(pdfText(`${withPhoto.length} foto${withPhoto.length === 1 ? "" : "s"} de facturas o comprobantes guardadas en la app.`), M, y + 1.5);
    doc.setTextColor(30, 30, 30);
    y += 7;
    // 2 columns x 2 rows per page
    const gap = 6;
    const cellW = (CW - gap) / 2;
    const capH = 9;
    let pageTop = y;
    let cellH = (H - 18 - pageTop - gap) / 2;
    let slot = 0;
    for (const e of withPhoto) {
      if (slot === 4) {
        doc.addPage();
        header(false);
        pageTop = y;
        cellH = (H - 18 - pageTop - gap) / 2;
        slot = 0;
      }
      const x = M + (slot % 2) * (cellW + gap);
      const yy = pageTop + Math.floor(slot / 2) * (cellH + gap);
      // Caption: date · supplier · amount
      const [yy4, mm, dd] = e.date.split("-");
      const cap = [`${dd}/${mm}/${yy4}`, e.supplier || expenseCategory(e.category).label].filter(Boolean).join(" · ");
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text(pdfText(cap), x, yy + 3.5, { maxWidth: cellW - 30 });
      doc.text(pdfText(`CUP ${money(e.amount)}`), x + cellW, yy + 3.5, { align: "right" });
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7.5);
      doc.setTextColor(90, 90, 90);
      doc.text(pdfText(e.description || ""), x, yy + 7.3, { maxWidth: cellW });
      doc.setTextColor(30, 30, 30);
      // Photo, fitted inside the cell keeping its proportions
      const boxY = yy + capH;
      const boxH = cellH - capH;
      try {
        const props = doc.getImageProperties(e.receiptImage!);
        const k = Math.min(cellW / props.width, boxH / props.height);
        const w = props.width * k, h = props.height * k;
        doc.addImage(e.receiptImage!, "JPEG", x + (cellW - w) / 2, boxY + (boxH - h) / 2, w, h, undefined, "FAST");
      } catch {
        doc.setFontSize(8);
        doc.text(pdfText("(no se pudo leer la foto)"), x + 2, boxY + 6);
      }
      doc.setDrawColor(200, 200, 200);
      doc.setLineWidth(0.2);
      doc.rect(x, boxY, cellW, boxH, "S");
      slot++;
    }
  }

  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text(pdfText(`CajaMaster POS · Registro de Ingresos y Gastos · ${opts.businessName}`), M, H - 7);
    doc.text(pdfText(`Página ${p} de ${total}`), W - M, H - 7, { align: "right" });
  }
  const filename = `RIG_${rig.year}-${String(rig.month + 1).padStart(2, "0")}_${opts.businessName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_")}.pdf`;
  return (await deliverPdfFile(doc, filename, `Registro de Ingresos y Gastos ${rig.label}`, !!opts.preferShare)).success;
}
