/**
 * Minimal, dependency-free Excel (.xlsx) writer.
 *
 * The app used to export CSV files. Excel in Spanish on Windows and Office on
 * Android expect «;» as separator and «,» as decimal mark, so a comma-separated
 * CSV opened there shows everything in one column. A real .xlsx file looks the
 * same everywhere (Excel on Windows/Mac/Android/iPhone, Google Sheets, WPS,
 * LibreOffice).
 *
 * `csvToXlsxBlob` turns the CSV text the exporters already build into a
 * formatted workbook: bold titles, highlighted header rows, numbers as real
 * numbers (#,##0.00), percentages, bold total rows, column widths and a frozen
 * header. The zip container is written synchronously (stored, no compression),
 * so it can be used from synchronous code.
 */

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const toXlsxFilename = (name: string) => name.replace(/\.(csv|xlsx)$/i, "") + ".xlsx";

// ---------------------------------------------------------------------------
// CSV parsing
// ---------------------------------------------------------------------------
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, "");
  // Separator: «;» if the first lines use it more than «,» outside quotes
  const sample = src.split(/\r?\n/).slice(0, 15).join("\n").replace(/"[^"]*"/g, "");
  const sep = (sample.match(/;/g) || []).length > (sample.match(/,/g) || []).length ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

type Cell =
  | { kind: "text"; v: string }
  | { kind: "num"; v: number; decimals: boolean }
  | { kind: "pct"; v: number }
  | { kind: "empty" };

/** Recognises numbers the exporters write: 1234.50, -12, 1.234,50, 1234,50, 28.0% */
function classify(raw: string): Cell {
  const s = raw.trim();
  if (!s || s === "-") return s ? { kind: "text", v: s } : { kind: "empty" };
  // Long digit strings (barcodes, phone numbers) and leading zeros stay as text
  if (/^0\d+$/.test(s) || /^\d{9,}$/.test(s)) return { kind: "text", v: s };
  let m = s.match(/^(-?\d+(?:[.,]\d+)?)\s?%$/);
  if (m) return { kind: "pct", v: Math.round(parseFloat(m[1].replace(",", ".")) * 1e4) / 1e6 };
  if (/^-?\d+$/.test(s)) return { kind: "num", v: parseInt(s, 10), decimals: false };
  if (/^-?\d+\.\d+$/.test(s)) return { kind: "num", v: parseFloat(s), decimals: true };
  if (/^-?\d+,\d+$/.test(s)) return { kind: "num", v: parseFloat(s.replace(",", ".")), decimals: true };
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) return { kind: "num", v: parseFloat(s.replace(/\./g, "").replace(",", ".")), decimals: true };
  if (/^-?\d{1,3}(,\d{3})+\.\d+$/.test(s)) return { kind: "num", v: parseFloat(s.replace(/,/g, "")), decimals: true };
  return { kind: "text", v: s };
}

// ---------------------------------------------------------------------------
// Sheet XML
// ---------------------------------------------------------------------------
const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    // characters not allowed in XML 1.0
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");

const colName = (i: number) => {
  let n = i + 1;
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

// Style ids (see STYLES_XML cellXfs)
const ST = { text: 1, num2: 2, int: 3, header: 4, title: 5, totalText: 6, totalNum2: 7, pct: 8, totalPct: 9, totalInt: 10, subtitle: 11 };

function buildSheetXml(rows: string[][]): string {
  const cells = rows.map((r) => r.map(classify));
  const nonEmpty = (r: Cell[]) => r.filter((c) => c.kind !== "empty").length;
  // A text-only row is a table header when the next row holds numbers (key/value rows like
  // «Establecimiento | Mi negocio» are not headers)
  const nextHasNumber = (ri: number) => {
    for (let k = ri + 1; k < cells.length; k++) {
      if (nonEmpty(cells[k]) === 0) return false;
      return cells[k].some((c) => c.kind === "num" || c.kind === "pct");
    }
    return false;
  };
  const widths: number[] = [];
  let firstHeader = -1;
  let afterBlank = true;
  let inTable = false;

  const xmlRows = cells.map((r, ri) => {
    const filled = nonEmpty(r);
    const textOnly = r.every((c) => c.kind === "text" || c.kind === "empty");
    let rowType: "blank" | "title" | "subtitle" | "header" | "total" | "data" = "data";
    if (filled === 0) rowType = "blank";
    else if (filled === 1 && r.length <= 2 && !inTable) rowType = ri === 0 ? "title" : "subtitle";
    else if (filled >= 2 && textOnly && (afterBlank || !inTable) && (filled >= 5 || nextHasNumber(ri))) rowType = "header";
    else if (r[0].kind === "text" && /^total/i.test((r[0] as any).v)) rowType = "total";

    if (rowType === "blank") {
      afterBlank = true;
      inTable = false;
      return `<row r="${ri + 1}"/>`;
    }
    if (rowType === "header") {
      inTable = true;
      if (firstHeader < 0) firstHeader = ri;
    }
    afterBlank = false;

    const xs = r
      .map((c, ci) => {
        const ref = `${colName(ci)}${ri + 1}`;
        if (c.kind === "empty") return rowType === "header" || rowType === "data" || rowType === "total" ? `<c r="${ref}" s="${rowType === "header" ? ST.header : rowType === "total" ? ST.totalText : ST.text}"/>` : "";
        // Titles/subtitles are not measured for widths (they spread over the columns)
        if (rowType !== "title" && rowType !== "subtitle") {
          const len = c.kind === "text" ? Math.max(...c.v.split("\n").map((l) => l.length)) : String(c.v).length + 4;
          widths[ci] = Math.max(widths[ci] || 0, len);
        }
        if (c.kind === "text") {
          const s =
            rowType === "title" ? ST.title : rowType === "subtitle" ? ST.subtitle : rowType === "header" ? ST.header : rowType === "total" ? ST.totalText : ST.text;
          return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
        }
        const total = rowType === "total";
        const s = c.kind === "pct" ? (total ? ST.totalPct : ST.pct) : c.decimals ? (total ? ST.totalNum2 : ST.num2) : total ? ST.totalInt : ST.int;
        return `<c r="${ref}" s="${s}"><v>${c.v}</v></c>`;
      })
      .join("");
    const ht = rowType === "title" ? ' ht="22" customHeight="1"' : rowType === "header" ? ' ht="30" customHeight="1"' : "";
    return `<row r="${ri + 1}"${ht}>${xs}</row>`;
  });

  const cols = widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(60, Math.max(9, Math.round((w || 8) * 1.15 + 3)))}" customWidth="1"/>`)
    .join("");
  const pane =
    firstHeader >= 0 && firstHeader < 8
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${firstHeader + 1}" topLeftCell="A${firstHeader + 2}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : `<sheetViews><sheetView workbookViewId="0"/></sheetViews>`;
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
    `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` +
    pane +
    `<sheetFormatPr defaultRowHeight="16"/>` +
    (cols ? `<cols>${cols}</cols>` : "") +
    `<sheetData>${xmlRows.join("")}</sheetData>` +
    `<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>` +
    `<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>` +
    `</worksheet>`
  );
}

const STYLES_XML =
  `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
  `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
  `<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="0.0%"/></numFmts>` +
  `<fonts count="5">` +
  `<font><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="14"/><color rgb="FF064E3B"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/><family val="2"/></font>` +
  `<font><i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/><family val="2"/></font>` +
  `</fonts>` +
  `<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FF065F46"/><bgColor indexed="64"/></patternFill></fill>` +
  `<fill><patternFill patternType="solid"><fgColor rgb="FFE2F0E9"/><bgColor indexed="64"/></patternFill></fill></fills>` +
  `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>` +
  `<border><left style="thin"><color rgb="FFCBD5E1"/></left><right style="thin"><color rgb="FFCBD5E1"/></right><top style="thin"><color rgb="FFCBD5E1"/></top><bottom style="thin"><color rgb="FFCBD5E1"/></bottom><diagonal/></border></borders>` +
  `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
  `<cellXfs count="12">` +
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>` + // 0 default
  `<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>` + // 1 text
  `<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>` + // 2 #,##0.00
  `<xf numFmtId="3" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>` + // 3 #,##0
  `<xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>` + // 4 header
  `<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 5 title
  `<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>` + // 6 total text
  `<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 7 total #,##0.00
  `<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>` + // 8 pct
  `<xf numFmtId="165" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 9 total pct
  `<xf numFmtId="3" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>` + // 10 total int
  `<xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1"/>` + // 11 subtitle
  `</cellXfs>` +
  `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>` +
  `</styleSheet>`;

// ---------------------------------------------------------------------------
// Zip (stored) writer
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zipStored(files: { name: string; data: string }[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const now = new Date();
  const dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2);
  const dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const f of files) {
    const name = enc.encode(f.name);
    const data = enc.encode(f.data);
    const crc = crc32(data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, data);
    const cd = new DataView(new ArrayBuffer(46));
    cd.setUint32(0, 0x02014b50, true);
    cd.setUint16(4, 20, true);
    cd.setUint16(6, 20, true);
    cd.setUint16(8, 0x0800, true);
    cd.setUint16(10, 0, true);
    cd.setUint16(12, dosTime, true);
    cd.setUint16(14, dosDate, true);
    cd.setUint32(16, crc, true);
    cd.setUint32(20, data.length, true);
    cd.setUint32(24, data.length, true);
    cd.setUint16(28, name.length, true);
    cd.setUint32(42, offset, true);
    central.push(new Uint8Array(cd.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const cdSize = central.reduce((a, p) => a + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, cdSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, p) => a + p.length, 0));
  let pos = 0;
  for (const p of all) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function rowsToXlsxBytes(rows: string[][], sheetName = "Hoja1"): Uint8Array {
  const safeName = esc(sheetName.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Hoja1");
  return zipStored([
    {
      name: "[Content_Types].xml",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>` +
        `<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>` +
        `</Types>`,
    },
    {
      name: "_rels/.rels",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>` +
        `</Relationships>`,
    },
    {
      name: "docProps/app.xml",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>CajaMaster POS</Application></Properties>`,
    },
    {
      name: "xl/workbook.xml",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="${safeName}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data:
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
        `</Relationships>`,
    },
    { name: "xl/styles.xml", data: STYLES_XML },
    { name: "xl/worksheets/sheet1.xml", data: buildSheetXml(rows) },
  ]);
}

/** Converts the CSV text built by the exporters into a formatted .xlsx file. */
export function csvToXlsxBlob(csvContent: string, sheetName = "Hoja1"): Blob {
  return new Blob([rowsToXlsxBytes(parseCsv(csvContent), sheetName)], { type: XLSX_MIME });
}
