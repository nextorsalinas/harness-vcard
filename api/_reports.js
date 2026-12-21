// Generadores de reportes en memoria (Excel, PDF, PowerPoint).
// Portados de excel_generator.py / pdf_generator.py / pptx_generator.py de Neolchat.
// Vercel no guarda archivos: cada función devuelve { filename, mime, buffer }.
const ExcelJS = require("exceljs");
const { PDFDocument, StandardFonts, rgb } = require("pdf-lib");
const PptxGenJS = require("pptxgenjs");

const NAVY = "1A365D";
const TEAL = "0D9488";
const MUTED = "64748B";
const DARK = "1F2937";
const ALT = "F8FAFC";
const BORDER = "CBD5E1";

const MIME = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

function sanitizeFilename(name, ext, fallback) {
  const base = String(name || fallback || "reporte")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\.(xlsx|pdf|pptx)$/i, "")
    .replace(/[^a-zA-Z0-9_\-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);
  return `${base || fallback || "reporte"}.${ext}`;
}

function norm(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim();
}

const TEXT_KEYWORDS = [
  "ruta", "distrito", "region", "cve", "clave", "sku", "codigo",
  "sucursal", "postal", "cp", "telefono", "id_", "_id", "cuenta",
];
const isTextColumn = (h) => {
  const n = norm(h);
  return n && (TEXT_KEYWORDS.some((k) => n.includes(k)) || n === "id");
};
const isPercentageColumn = (h) => {
  const n = norm(h);
  return n && ["porcentaje", "%", "pct", "tasa", "efectividad"].some((k) => n.includes(k));
};

// Convierte a número solo si es seguro (respeta códigos con ceros a la izquierda).
function tryParseNumber(val) {
  if (val === null || val === undefined) return "";
  if (typeof val === "number") return val;
  const s = String(val).trim();
  if (!s) return "";
  const clean = s.replace(/\$/g, "").replace(/,/g, "").trim();
  if (clean.length > 1 && /^-?0/.test(clean) && !/^-?0\./.test(clean)) return s;
  if (/^-?\d+$/.test(clean)) return parseInt(clean, 10);
  if (/^-?\d*\.\d+$/.test(clean)) return parseFloat(clean);
  return s;
}

// Normaliza una tabla { headers, rows } venga como arreglo o como objeto.
function normalizeTable(t, fallbackTitle) {
  const headers = (t.headers || []).map((h) => String(h ?? ""));
  const rows = (t.rows || []).map((r) =>
    Array.isArray(r) ? r : headers.map((h) => (r && typeof r === "object" ? r[h] : ""))
  );
  return { title: t.title || fallbackTitle || "Datos", sheet_name: t.sheet_name, headers, rows };
}

// ---------------------------------------------------------------- Excel
async function createExcel({ title, tables, author, filename }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = author || "Arnes";
  wb.created = new Date();
  const used = new Set();

  tables.forEach((raw, idx) => {
    const t = normalizeTable(raw, title);
    let name = String(t.sheet_name || t.title || `Hoja${idx + 1}`)
      .replace(/[\\/?*[\]:]/g, " ")
      .slice(0, 31) || `Hoja${idx + 1}`;
    let n = 2;
    while (used.has(name.toLowerCase())) name = `${name.slice(0, 28)}_${n++}`;
    used.add(name.toLowerCase());

    const ws = wb.addWorksheet(name);
    const headerRow = ws.addRow(t.headers);
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.font = { name: "Segoe UI", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${NAVY}` } };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = { bottom: { style: "thin", color: { argb: `FF${BORDER}` } } };
    });

    const textCols = t.headers.map(isTextColumn);
    const pctCols = t.headers.map(isPercentageColumn);

    t.rows.forEach((r, ri) => {
      const values = t.headers.map((_, ci) => {
        const v = r[ci];
        if (textCols[ci]) return v === null || v === undefined ? "" : String(v);
        return tryParseNumber(v);
      });
      const row = ws.addRow(values);
      row.eachCell({ includeEmpty: true }, (cell, ci) => {
        cell.font = { name: "Segoe UI", size: 10, color: { argb: `FF${DARK}` } };
        if (ri % 2 === 1) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: `FF${ALT}` } };
        }
        const isNum = typeof cell.value === "number";
        if (textCols[ci - 1]) {
          cell.numFmt = "@";
          cell.alignment = { horizontal: "center", vertical: "middle" };
        } else if (isNum) {
          cell.numFmt = pctCols[ci - 1]
            ? '0.0"%"'
            : Number.isInteger(cell.value)
            ? "#,##0"
            : "#,##0.00";
          cell.alignment = { horizontal: "right", vertical: "middle" };
        } else {
          cell.alignment = { horizontal: "left", vertical: "middle" };
        }
      });
    });

    // Anchos automáticos
    t.headers.forEach((h, ci) => {
      let max = String(h).length;
      for (const r of t.rows.slice(0, 500)) {
        const len = String(r[ci] ?? "").length;
        if (len > max) max = len;
      }
      ws.getColumn(ci + 1).width = Math.min(Math.max(max + 3, 10), 55);
    });

    ws.views = [{ state: "frozen", ySplit: 1 }];
    if (t.headers.length) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: Math.max(1, t.rows.length + 1), column: t.headers.length },
      };
    }
  });

  const buffer = Buffer.from(await wb.xlsx.writeBuffer());
  return { filename: sanitizeFilename(filename || title, "xlsx", "reporte"), mime: MIME.xlsx, buffer };
}

// ---------------------------------------------------------------- PDF
// Las fuentes estándar de PDF solo admiten WinAnsi: se reemplaza lo que no se pueda codificar.
function pdfSafe(font, text) {
  const s = String(text ?? "").replace(/\r/g, "").replace(/\t/g, "  ");
  let out = "";
  for (const ch of s) {
    if (ch === "\n") {
      out += ch;
      continue;
    }
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  return out;
}

function wrapText(font, text, size, maxWidth) {
  const lines = [];
  for (const para of String(text).split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(test, size) <= maxWidth) line = test;
      else {
        if (line) lines.push(line);
        line = w;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

const hex = (h) => rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);

async function createPdf({ title, content, summary, tables, author, organization, filename }) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(String(title || "Reporte"));
  pdf.setAuthor(String(author || "Arnes"));
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const W = 595.28;
  const H = 841.89;
  const M = 50;
  const maxW = W - M * 2;
  let page;
  let y;

  const newPage = () => {
    page = pdf.addPage([W, H]);
    page.drawRectangle({ x: 0, y: H - 6, width: W, height: 6, color: hex(NAVY) });
    y = H - M - 10;
  };
  const ensure = (needed) => {
    if (y - needed < M + 20) newPage();
  };
  const drawLines = (text, f, size, color, lineGap = 4, indent = 0) => {
    const lines = wrapText(f, pdfSafe(f, text), size, maxW - indent);
    for (const l of lines) {
      ensure(size + lineGap);
      page.drawText(l, { x: M + indent, y: y - size, size, font: f, color });
      y -= size + lineGap;
    }
  };

  newPage();
  if (organization) {
    page.drawText(pdfSafe(bold, String(organization).toUpperCase()), {
      x: M, y: y - 10, size: 10, font: bold, color: hex(TEAL),
    });
    y -= 22;
  }
  drawLines(title || "Reporte", bold, 22, hex(NAVY), 6);
  const dateStr = new Date().toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric" });
  drawLines(`${author || ""}${author ? " · " : ""}${dateStr}`, font, 9, hex(MUTED), 4);
  y -= 6;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1, color: hex(BORDER) });
  y -= 16;

  if (summary) {
    const lines = wrapText(font, pdfSafe(font, summary), 10.5, maxW - 24);
    const boxH = lines.length * 15 + 34;
    ensure(Math.min(boxH, H - 2 * M));
    page.drawRectangle({ x: M, y: y - boxH, width: maxW, height: boxH, color: hex("F1F5F9") });
    page.drawRectangle({ x: M, y: y - boxH, width: 4, height: boxH, color: hex(TEAL) });
    page.drawText("RESUMEN EJECUTIVO", { x: M + 14, y: y - 18, size: 9, font: bold, color: hex(TEAL) });
    let ly = y - 34;
    for (const l of lines) {
      if (ly < M) break;
      page.drawText(l, { x: M + 14, y: ly, size: 10.5, font, color: hex(DARK) });
      ly -= 15;
    }
    y -= boxH + 16;
  }

  // Markdown ligero: #, ##, ###, listas y párrafos.
  const clean = (s) => String(s).replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/`([^`]+)`/g, "$1");
  for (const raw of String(content || "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      y -= 6;
      continue;
    }
    let m;
    if ((m = line.match(/^#\s+(.*)/))) { y -= 6; drawLines(clean(m[1]), bold, 16, hex(NAVY), 5); }
    else if ((m = line.match(/^##\s+(.*)/))) { y -= 4; drawLines(clean(m[1]), bold, 13.5, hex(NAVY), 4); }
    else if ((m = line.match(/^#{3,}\s+(.*)/))) { y -= 2; drawLines(clean(m[1]), bold, 11.5, hex(TEAL), 4); }
    else if ((m = line.match(/^\s*[-*•]\s+(.*)/))) {
      ensure(16);
      page.drawText("•", { x: M + 4, y: y - 10.5, size: 10.5, font, color: hex(TEAL) });
      drawLines(clean(m[1]), font, 10.5, hex(DARK), 4, 16);
    } else drawLines(clean(line), font, 10.5, hex(DARK), 4);
  }

  // Tablas
  for (const raw of tables || []) {
    const t = normalizeTable(raw);
    if (!t.headers.length) continue;
    y -= 10;
    if (t.title) drawLines(t.title, bold, 12, hex(NAVY), 6);
    const cols = t.headers.length;
    const colW = maxW / cols;
    const size = cols > 6 ? 7.5 : 9;
    const cut = (f, text, w) => {
      let s = pdfSafe(f, String(text ?? "")).replace(/\n/g, " ");
      while (s.length > 1 && f.widthOfTextAtSize(s, size) > w - 8) s = s.slice(0, -2);
      return s;
    };
    const drawHeader = () => {
      ensure(24);
      page.drawRectangle({ x: M, y: y - 20, width: maxW, height: 20, color: hex(NAVY) });
      t.headers.forEach((h, i) =>
        page.drawText(cut(bold, h, colW), { x: M + i * colW + 4, y: y - 14, size, font: bold, color: rgb(1, 1, 1) })
      );
      y -= 20;
    };
    drawHeader();
    t.rows.forEach((r, ri) => {
      if (y - 18 < M + 20) {
        newPage();
        drawHeader();
      }
      if (ri % 2 === 1) page.drawRectangle({ x: M, y: y - 18, width: maxW, height: 18, color: hex(ALT) });
      t.headers.forEach((_, i) =>
        page.drawText(cut(font, r[i], colW), { x: M + i * colW + 4, y: y - 12.5, size, font, color: hex(DARK) })
      );
      y -= 18;
    });
  }

  // Pie de página con numeración
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    p.drawText(`${i + 1} / ${pages.length}`, { x: W - M - 30, y: 24, size: 8, font, color: hex(MUTED) });
    if (organization) p.drawText(pdfSafe(font, organization), { x: M, y: 24, size: 8, font, color: hex(MUTED) });
  });

  const buffer = Buffer.from(await pdf.save());
  return { filename: sanitizeFilename(filename || title, "pdf", "reporte"), mime: MIME.pdf, buffer };
}

// ---------------------------------------------------------------- PowerPoint
function contentToSlides(content) {
  const slides = [];
  let cur = null;
  for (const raw of String(content || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const h = line.match(/^#{1,3}\s+(.*)/);
    if (h) {
      cur = { title: h[1].replace(/\*\*/g, ""), bullets: [] };
      slides.push(cur);
    } else {
      if (!cur) {
        cur = { title: "Análisis", bullets: [] };
        slides.push(cur);
      }
      cur.bullets.push(line.replace(/^[-*•]\s+/, "").replace(/\*\*/g, ""));
    }
  }
  return slides;
}

async function createPptx({ title, subtitle, summary, slides, tables, content, author, organization, filename }) {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE"; // 16:9
  pptx.author = author || "Arnes";
  pptx.title = String(title || "Presentación");
  const FONT = "Segoe UI";
  const total = [];

  const chrome = (slide, heading, category) => {
    slide.background = { color: "FFFFFF" };
    slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: 13.33, h: 0.12, fill: { color: NAVY } });
    if (category) {
      slide.addText(String(category).toUpperCase(), { x: 0.6, y: 0.3, w: 8, h: 0.3, fontFace: FONT, fontSize: 10, bold: true, color: TEAL });
    }
    slide.addText(String(heading || ""), { x: 0.6, y: 0.6, w: 12.1, h: 0.7, fontFace: FONT, fontSize: 26, bold: true, color: NAVY, fit: "shrink" });
    slide.addShape(pptx.ShapeType.line, { x: 0.6, y: 1.35, w: 12.1, h: 0, line: { color: BORDER, width: 1 } });
    total.push(slide);
  };

  // Portada
  const cover = pptx.addSlide();
  cover.background = { color: NAVY };
  cover.addShape(pptx.ShapeType.rect, { x: 0.6, y: 2.2, w: 0.12, h: 2.2, fill: { color: TEAL } });
  if (organization) cover.addText(String(organization).toUpperCase(), { x: 1.0, y: 1.6, w: 11, h: 0.4, fontFace: FONT, fontSize: 14, bold: true, color: "5EEAD4" });
  cover.addText(String(title || "Presentación"), { x: 1.0, y: 2.2, w: 11.3, h: 1.4, fontFace: FONT, fontSize: 38, bold: true, color: "FFFFFF", fit: "shrink" });
  if (subtitle) cover.addText(String(subtitle), { x: 1.0, y: 3.7, w: 11.3, h: 0.7, fontFace: FONT, fontSize: 18, color: "CBD5E1" });
  const dateStr = new Date().toLocaleDateString("es-MX", { year: "numeric", month: "long", day: "numeric" });
  cover.addText(`${author || ""}${author ? " · " : ""}${dateStr}`, { x: 1.0, y: 6.4, w: 11, h: 0.4, fontFace: FONT, fontSize: 12, color: "94A3B8" });

  if (summary) {
    const s = pptx.addSlide();
    chrome(s, "Resumen ejecutivo", "Visión general");
    s.addShape(pptx.ShapeType.rect, { x: 0.6, y: 1.7, w: 12.1, h: 4.8, fill: { color: "F1F5F9" }, line: { color: BORDER, width: 1 } });
    s.addShape(pptx.ShapeType.rect, { x: 0.6, y: 1.7, w: 0.1, h: 4.8, fill: { color: TEAL } });
    s.addText(String(summary), { x: 1.0, y: 1.9, w: 11.4, h: 4.4, fontFace: FONT, fontSize: 18, color: DARK, valign: "top", fit: "shrink" });
  }

  const tableSlides = (heading, category, raw) => {
    const t = normalizeTable(raw, heading);
    if (!t.headers.length) return;
    const PER = 11;
    const chunks = Math.max(1, Math.ceil(t.rows.length / PER));
    for (let c = 0; c < chunks; c++) {
      const s = pptx.addSlide();
      chrome(s, chunks > 1 ? `${heading} (${c + 1}/${chunks})` : heading, category);
      const head = t.headers.map((h) => ({
        text: h,
        options: { bold: true, color: "FFFFFF", fill: { color: NAVY }, align: "center", fontFace: FONT, fontSize: 11 },
      }));
      const body = t.rows.slice(c * PER, (c + 1) * PER).map((r, ri) =>
        t.headers.map((_, ci) => ({
          text: String(r[ci] ?? ""),
          options: {
            fontFace: FONT, fontSize: 10.5, color: DARK,
            fill: { color: ri % 2 ? "F1F5F9" : "FFFFFF" },
            align: typeof r[ci] === "number" ? "right" : "left",
          },
        }))
      );
      s.addTable([head, ...body], { x: 0.6, y: 1.6, w: 12.1, border: { type: "solid", color: BORDER, pt: 0.5 }, rowH: 0.4 });
    }
  };

  const allSlides = [...(slides || []), ...(content ? contentToSlides(content) : [])];
  for (const sl of allSlides) {
    if (sl.bullets?.length || !sl.table) {
      const s = pptx.addSlide();
      chrome(s, sl.title || "", sl.category);
      if (sl.bullets?.length) {
        s.addText(
          sl.bullets.map((b) => ({ text: String(b), options: { bullet: { code: "25CF" }, breakLine: true } })),
          { x: 0.8, y: 1.7, w: 11.7, h: 4.9, fontFace: FONT, fontSize: 18, color: DARK, valign: "top", paraSpaceAfter: 10, fit: "shrink" }
        );
      }
    }
    if (sl.table) tableSlides(sl.title || "Datos", sl.category, sl.table);
  }
  for (const t of tables || []) tableSlides(t.title || "Datos", "Datos", t);

  const buffer = Buffer.from(await pptx.write({ outputType: "nodebuffer" }));
  return { filename: sanitizeFilename(filename || title, "pptx", "presentacion"), mime: MIME.pptx, buffer };
}

module.exports = { createExcel, createPdf, createPptx, tryParseNumber, isTextColumn, isPercentageColumn };
