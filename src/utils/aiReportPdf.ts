import jsPDF from "jspdf";
import { deliverPdfFile } from "./pdfExport";
import { pdfText } from "./detailedManualPdf";
import { providerLabel } from "../services/aiProvider";

export interface AiReportPdfOptions {
  businessName?: string;
  periodLabel: string;
  question: string;
  answer: string;
  preferShare?: boolean;
}

/** Saves (or shares) the AI analyst's answer as a PDF document. */
export async function generateAiReportPdf(o: AiReportPdfOptions): Promise<boolean> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, H = 297, M = 16, CW = W - M * 2;
  const business = o.businessName || "CajaMaster POS";
  const now = new Date();
  const stamp = now.toLocaleString("es-ES", { dateStyle: "long", timeStyle: "short" });

  // header band
  doc.setFillColor(88, 28, 135);
  doc.rect(0, 0, W, 30, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text(pdfText("Informe del Analista IA"), M, 13);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(pdfText(`${business}  ·  Periodo: ${o.periodLabel}`), M, 20, { maxWidth: CW });
  doc.text(pdfText(`Generado el ${stamp}`), M, 25.5);

  let y = 40;
  const newPageIfNeeded = (need: number) => {
    if (y + need > H - 20) {
      doc.addPage();
      y = 18;
    }
  };

  // question box
  doc.setTextColor(60, 20, 100);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(pdfText("Pregunta"), M, y);
  y += 5;
  doc.setFont("helvetica", "italic");
  const qLines = doc.splitTextToSize(pdfText(o.question), CW - 8) as string[];
  const qH = qLines.length * 5 + 5;
  doc.setFillColor(245, 240, 255);
  doc.setDrawColor(200, 180, 240);
  doc.roundedRect(M, y - 4, CW, qH, 2, 2, "FD");
  doc.setTextColor(40, 30, 60);
  doc.text(qLines, M + 4, y + 1.5);
  y += qH + 6;

  doc.setTextColor(60, 20, 100);
  doc.setFont("helvetica", "bold");
  doc.text(pdfText("Respuesta"), M, y);
  y += 6;

  // answer: paragraphs, **bold** lines become headings, "- " / "* " become bullets
  doc.setTextColor(30, 30, 30);
  for (const raw of o.answer.replace(/\r/g, "").split("\n")) {
    const line = raw.trim();
    if (!line) {
      y += 2.5;
      continue;
    }
    const isHeading = /^#{1,6}\s/.test(line) || /^\*\*[^*]+\*\*:?$/.test(line);
    const bullet = /^[-*•]\s+/.test(line);
    const clean = pdfText(line.replace(/^#{1,6}\s/, "").replace(/^[-*•]\s+/, "").replace(/\*\*|__|`/g, ""));
    if (!clean) continue;
    doc.setFont("helvetica", isHeading ? "bold" : "normal");
    doc.setFontSize(isHeading ? 11 : 10);
    const indent = bullet ? 5 : 0;
    const lines = doc.splitTextToSize(clean, CW - indent) as string[];
    const lh = isHeading ? 5.6 : 5;
    if (isHeading) y += 1.5;
    newPageIfNeeded(Math.min(lines.length, 2) * lh);
    if (bullet) doc.text("•", M + 1, y);
    for (const l of lines) {
      newPageIfNeeded(lh);
      doc.text(l, M + indent, y);
      y += lh;
    }
  }

  // footers
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p);
    doc.setDrawColor(220, 220, 220);
    doc.line(M, H - 11, W - M, H - 11);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(120, 120, 120);
    doc.text(pdfText(`CajaMaster POS · Analista IA (${providerLabel()}) · ${business}`), M, H - 6.5);
    doc.text(pdfText(`Página ${p} de ${total}`), W - M, H - 6.5, { align: "right" });
    doc.setFontSize(7);
    if (p === total) {
      doc.text(
        pdfText("Este análisis lo genera una inteligencia artificial con los datos de la app. Revísalo antes de tomar decisiones."),
        M,
        H - 14
      );
    }
  }

  const d = now.toISOString().slice(0, 10);
  const filename = `Analisis_IA_${d}_${now.getHours()}${String(now.getMinutes()).padStart(2, "0")}.pdf`;
  return (await deliverPdfFile(doc, filename, "Informe del Analista IA", !!o.preferShare)).success;
}
