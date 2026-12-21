// Primas Dominicales: lee el Excel de Incidencias OTC (asistencias marcadas en verde),
// cruza con el catálogo de nóminas por ruta y genera un Excel con formato profesional.
// Todo corre en el navegador: los archivos no salen del equipo.

const MONTHS = [
  "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
  "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
];
const MONTH_NAMES = MONTHS.map((m) => m.charAt(0) + m.slice(1).toLowerCase());

// Filas de "leyenda" del archivo de incidencias (no son personal).
const LEGEND_POSITIONS = new Set([
  "ASISTENCIA", "FALTA", "VACANTE", "BAJA", "PERMISO", "INCAPACIDADIMSS",
  "INCAPACIDADINTERNA", "VACACIONES", "FESTIVO", "CAPACITACION", "DESCANSO", "CUMPLEANOS",
]);

const norm = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

async function getExcel() {
  const mod = await import("exceljs");
  return mod.default || mod;
}

// Valor de celda como texto/número, resolviendo fórmulas, texto enriquecido y celdas combinadas.
function cellValue(cell) {
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if (v.result !== undefined && v.result !== null) return v.result;
    if (v.text !== undefined) return v.text;
    return "";
  }
  return v;
}

const cellText = (cell) => {
  const v = cellValue(cell);
  return v instanceof Date ? "" : String(v).trim();
};

// ---------- Detección de verde ----------
const GREEN_HEX = ["00B050", "92D050", "00FF00", "C6EFCE", "A9D08E", "E2EFDA", "70AD47", "548235"];

function isGreenRgb(argb) {
  const hex = (argb.length === 8 ? argb.slice(2) : argb).toUpperCase();
  if (GREEN_HEX.includes(hex)) return true;
  if (!/^[0-9A-F]{6}$/.test(hex)) return false;
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  return g > r + 25 && g > b + 25 && g >= 100;
}

function isGreenCell(cell) {
  const f = cell.fill;
  if (!f || f.type !== "pattern" || f.pattern === "none" || !f.fgColor) return false;
  const fg = f.fgColor;
  if (fg.argb) return isGreenRgb(fg.argb);
  if (fg.theme !== undefined) return fg.theme === 9; // acento 6 del tema de Office = verde
  if (fg.indexed !== undefined) return fg.indexed === 3 || fg.indexed === 17;
  return false;
}

// ---------- Archivo de incidencias ----------
export async function loadIncidencias(buffer) {
  const ExcelJS = await getExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("El archivo no tiene hojas.");
  const cell = (r, c) => ws.getRow(r).getCell(c);
  const lastCol = ws.columnCount;

  // Bloques de mes (fila 2, celdas combinadas; los nombres se repiten cada año).
  const blocks = [];
  let cur = null;
  for (let c = 5; c <= lastCol; c++) {
    const v = cellValue(cell(2, c));
    let label = "";
    let anchor = null;
    if (v instanceof Date) {
      label = MONTHS[v.getUTCMonth()];
      anchor = { y: v.getUTCFullYear(), m: v.getUTCMonth() };
    } else {
      label = String(v).trim().toUpperCase();
    }
    if (!label) {
      cur = null;
      continue;
    }
    const key = label + (anchor ? `@${anchor.y}-${anchor.m}` : "");
    if (!cur || cur.key !== key) {
      cur = { key, label, from: c, to: c, anchor, monthIdx: MONTHS.indexOf(norm(label)), year: null };
      blocks.push(cur);
    } else {
      cur.to = c;
    }
  }
  if (!blocks.length) {
    throw new Error("No se encontraron meses en la fila 2. ¿Es el archivo de Incidencias OTC?");
  }

  // Año de cada bloque a partir de una fecha real (p. ej. enero guardado como fecha).
  const anchorIdx = blocks.findIndex((b) => b.anchor);
  if (anchorIdx >= 0) {
    blocks[anchorIdx].year = blocks[anchorIdx].anchor.y;
    for (let i = anchorIdx + 1; i < blocks.length; i++) {
      const p = blocks[i - 1];
      blocks[i].year = p.year + (blocks[i].monthIdx >= 0 && p.monthIdx >= 0 && blocks[i].monthIdx < p.monthIdx ? 1 : 0);
    }
    for (let i = anchorIdx - 1; i >= 0; i--) {
      const n = blocks[i + 1];
      blocks[i].year = n.year - (blocks[i].monthIdx >= 0 && n.monthIdx >= 0 && n.monthIdx < blocks[i].monthIdx ? 1 : 0);
    }
  }

  // Domingos de cada bloque (fila 3 = día de la semana, fila 4 = número del día).
  for (const b of blocks) {
    b.sundays = [];
    for (let c = b.from; c <= b.to; c++) {
      if (!norm(cellText(cell(3, c))).startsWith("DOM")) continue;
      const day = Number(cellValue(cell(4, c)));
      if (Number.isFinite(day) && day > 0) b.sundays.push({ col: c, day });
    }
  }

  // Personal (a partir de la fila 5).
  const people = [];
  for (let r = 5; r <= ws.rowCount; r++) {
    const supervisor = cellText(cell(r, 1));
    const posicion = cellText(cell(r, 2));
    const ruta = cellText(cell(r, 3));
    const nombre = cellText(cell(r, 4));
    if (!supervisor && !ruta && !nombre) continue;
    if (LEGEND_POSITIONS.has(norm(posicion))) continue;
    people.push({ r, supervisor, posicion, ruta, nombre });
  }

  const greenCache = new Map();
  const isGreen = (r, c) => isGreenCell(cell(r, c));
  const greenCount = (col) => {
    if (!greenCache.has(col)) greenCache.set(col, people.reduce((n, p) => n + (isGreen(p.r, col) ? 1 : 0), 0));
    return greenCache.get(col);
  };

  for (const b of blocks) {
    for (const s of b.sundays) s.greens = greenCount(s.col);
    b.hasData = b.sundays.some((s) => s.greens > 0);
    b.name = b.monthIdx >= 0 ? MONTH_NAMES[b.monthIdx] : b.label;
    b.title = b.year ? `${b.name} ${b.year}` : b.name;
  }

  return { blocks, people, isGreen };
}

// ---------- Catálogo por ruta ----------
const RUTA_H = ["RUTA", "NRUTA", "NORUTA", "NUMRUTA", "NUMERORUTA", "NUMERODERUTA"];
const NOMINA_H = ["NOMINA", "NNOMINA", "NONOMINA", "NUMNOMINA", "NUMERONOMINA", "NUMERODENOMINA", "IDNOMINA"];

function detectCatalogHeader(ws) {
  for (let r = 1; r <= Math.min(10, ws.rowCount); r++) {
    const cols = {};
    ws.getRow(r).eachCell({ includeEmpty: false }, (cell, c) => {
      const h = norm(cellText(cell));
      if (RUTA_H.includes(h)) cols.ruta = c;
      if (NOMINA_H.includes(h)) cols.nomina = c;
      if (h === "NOMBRES" || h === "NOMBRE") cols.nombres = cols.nombres ?? c;
      if (h === "APELLIDOPATERNO") cols.paterno = c;
      if (h === "APELLIDOMATERNO") cols.materno = c;
    });
    if (cols.ruta && cols.nomina) return { headerRow: r, cols };
  }
  return null;
}

export async function loadCatalogo(buffer) {
  const ExcelJS = await getExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const sheets = [];
  for (const ws of wb.worksheets) {
    const h = detectCatalogHeader(ws);
    if (h) sheets.push({ name: ws.name, ws, ...h });
  }
  if (!sheets.length) {
    throw new Error("No se encontró ninguna hoja con las columnas N° RUTA y N° NÓMINA.");
  }
  const mapCache = new Map();
  const getMap = (name) => {
    if (mapCache.has(name)) return mapCache.get(name);
    const s = sheets.find((x) => x.name === name) || sheets[0];
    const map = new Map();
    for (let r = s.headerRow + 1; r <= s.ws.rowCount; r++) {
      const row = s.ws.getRow(r);
      const ruta = cellText(row.getCell(s.cols.ruta)).toUpperCase();
      if (!ruta) continue;
      let nomina = cellText(row.getCell(s.cols.nomina));
      if (/^\d+$/.test(nomina) && nomina.length < 7) nomina = nomina.padStart(7, "0");
      const get = (c) => (c ? cellText(row.getCell(c)) : "");
      map.set(ruta, {
        nomina,
        nombres: get(s.cols.nombres),
        paterno: get(s.cols.paterno),
        materno: get(s.cols.materno),
      });
    }
    mapCache.set(name, map);
    return map;
  };
  return { sheets: sheets.map((s) => ({ name: s.name })), getMap };
}

// Hoja del catálogo que corresponde al mes (p. ej. "Estructura FDV Noviembre 2026").
export function guessCatalogSheet(catalog, block) {
  if (!catalog) return "";
  const names = catalog.sheets.map((s) => s.name);
  if (block) {
    const m = norm(block.name);
    const y = block.year ? String(block.year) : "";
    const exact = names.find((n) => norm(n).includes(m) && (!y || norm(n).includes(y)));
    if (exact) return exact;
    const byMonth = names.find((n) => norm(n).includes(m));
    if (byMonth) return byMonth;
  }
  return names[0];
}

// ---------- Resultado ----------
function splitName(full) {
  const clean = (full || "").trim().replace(/\s+/g, " ");
  if (!clean || clean.toUpperCase() === "VACANTE") return { nombre: clean || "VACANTE", paterno: "", materno: "" };
  const parts = clean.split(" ");
  if (parts.length <= 1) return { nombre: clean, paterno: "", materno: "" };
  if (parts.length === 2) return { nombre: parts[0], paterno: parts[1], materno: "" };
  const materno = parts.pop();
  const paterno = parts.pop();
  return { nombre: parts.join(" "), paterno, materno };
}

export function buildResult({ inc, catalogMap, block, sundays, onlyWithPrima = false }) {
  const rows = [];
  const unmatched = [];
  for (const p of inc.people) {
    const entry = catalogMap ? catalogMap.get(p.ruta.trim().toUpperCase()) || null : null;
    const split = splitName(p.nombre);
    const marks = sundays.map((s) => inc.isGreen(p.r, s.col));
    if (catalogMap && p.ruta && !entry) unmatched.push(p.ruta);
    rows.push({
      supervisor: p.supervisor,
      posicion: p.posicion,
      ruta: p.ruta,
      nomina: entry ? entry.nomina : "",
      nombreCompleto: p.nombre,
      nombres: entry && entry.nombres ? entry.nombres : split.nombre,
      paterno: entry && entry.paterno ? entry.paterno : split.paterno,
      materno: entry && entry.materno ? entry.materno : split.materno,
      marks,
      sinCatalogo: Boolean(catalogMap) && Boolean(p.ruta) && !entry,
    });
  }
  const shown = onlyWithPrima ? rows.filter((r) => r.marks.some(Boolean)) : rows;
  const perSunday = sundays.map((s, i) => rows.filter((r) => r.marks[i]).length);
  return {
    rows: shown,
    stats: {
      total: rows.length,
      conPrima: rows.filter((r) => r.marks.some(Boolean)).length,
      primas: perSunday.reduce((a, b) => a + b, 0),
      perSunday,
      sinNomina: unmatched,
      domingosSinVerde: sundays.filter((_, i) => perSunday[i] === 0).map((s) => s.day),
      hayCatalogo: Boolean(catalogMap),
    },
    meta: {
      title: block ? block.title : "",
      mes: block ? block.name : "",
      year: block && block.year ? block.year : "",
      days: sundays.map((s) => s.day),
    },
  };
}

export function outputFileName(meta) {
  const days = meta.days.join("_") || "sin_domingos";
  const mes = (meta.mes || "mes").toLowerCase();
  return `primas_dominicales(${days}_${mes}${meta.year ? "_" + meta.year : ""}).xlsx`;
}

// ---------- Excel con formato profesional ----------
const C = {
  dark: "FF134E4A",
  teal: "FF0F766E",
  tealLight: "FFCCFBF1",
  band: "FFE6F4F1",
  zebra: "FFF8FAFC",
  line: "FFD9E2EC",
  okFill: "FFDCFCE7",
  okFont: "FF166534",
  warnFill: "FFFEF3C7",
  warnFont: "FF92400E",
  grey: "FF64748B",
  white: "FFFFFFFF",
};
const thin = (argb = C.line) => ({ style: "thin", color: { argb } });
const box = (argb) => ({ top: thin(argb), left: thin(argb), bottom: thin(argb), right: thin(argb) });

export async function buildWorkbook(result, { sourceName = "", catalogName = "" } = {}) {
  const ExcelJS = await getExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Arnes";
  wb.created = new Date();
  wb.title = `Primas Dominicales ${result.meta.title}`;

  const { rows, stats, meta } = result;
  const days = meta.days;
  const fixed = [
    { h: "SUPERVISOR", w: 30, k: "supervisor" },
    { h: "POSICIÓN", w: 18, k: "posicion" },
    { h: "RUTA", w: 10, k: "ruta", center: true },
    { h: "# NÓMINA", w: 12, k: "nomina", center: true, text: true },
    { h: "NOMBRE COMPLETO", w: 36, k: "nombreCompleto" },
    { h: "NOMBRE(S)", w: 22, k: "nombres" },
    { h: "APELLIDO PATERNO", w: 18, k: "paterno" },
    { h: "APELLIDO MATERNO", w: 18, k: "materno" },
  ];
  const nCols = fixed.length + days.length;
  const lastLetter = (n) => {
    let s = "";
    for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
    return s;
  };
  const L = lastLetter(nCols);

  // ----- Hoja 1: datos -----
  const ws = wb.addWorksheet("Primas Dominicales", {
    views: [{ state: "frozen", ySplit: 5, showGridLines: false }],
    properties: { tabColor: { argb: C.teal } },
  });
  ws.columns = [...fixed.map((f) => ({ width: f.w })), ...days.map(() => ({ width: 9 }))];

  ws.mergeCells(`A1:${L}1`);
  Object.assign(ws.getCell("A1"), { value: "PRIMAS DOMINICALES" });
  ws.getCell("A1").font = { name: "Calibri", size: 18, bold: true, color: { argb: C.white } };
  ws.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.dark } };
  ws.getRow(1).height = 34;

  ws.mergeCells(`A2:${L}2`);
  ws.getCell("A2").value = `${meta.title || "—"}  ·  Domingos: ${days.join(", ") || "—"}`;
  ws.getCell("A2").font = { name: "Calibri", size: 12, bold: true, color: { argb: C.white } };
  ws.getCell("A2").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getCell("A2").fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.teal } };
  ws.getRow(2).height = 22;

  ws.mergeCells(`A3:${L}3`);
  const when = new Date().toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" });
  ws.getCell("A3").value = `Generado el ${when}${sourceName ? `  ·  Origen: ${sourceName}` : ""}${catalogName ? `  ·  Catálogo: ${catalogName}` : ""}`;
  ws.getCell("A3").font = { name: "Calibri", size: 9, italic: true, color: { argb: C.grey } };
  ws.getCell("A3").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(3).height = 16;

  // Banda "DOMINGOS" sobre las columnas de fechas
  const firstDay = fixed.length + 1;
  if (days.length) {
    if (days.length > 1) ws.mergeCells(4, firstDay, 4, nCols);
    const b = ws.getCell(4, firstDay);
    b.value = "DOMINGOS";
    b.font = { name: "Calibri", size: 9, bold: true, color: { argb: C.dark } };
    b.alignment = { horizontal: "center", vertical: "middle" };
    b.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.tealLight } };
    b.border = box(C.teal);
  }
  ws.getRow(4).height = 16;

  const headerRow = ws.getRow(5);
  headerRow.height = 30;
  [...fixed.map((f) => f.h), ...days].forEach((h, i) => {
    const c = headerRow.getCell(i + 1);
    c.value = h;
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.white } };
    c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.dark } };
    c.border = box(C.teal);
  });

  const first = 6;
  rows.forEach((r, i) => {
    const row = ws.getRow(first + i);
    row.height = 18;
    const zebra = i % 2 === 1;
    fixed.forEach((f, j) => {
      const c = row.getCell(j + 1);
      c.value = r[f.k] === "" ? null : r[f.k];
      if (f.text) c.numFmt = "@";
      c.font = { name: "Calibri", size: 10 };
      c.alignment = { vertical: "middle", horizontal: f.center ? "center" : "left", indent: f.center ? 0 : 1 };
      c.border = box();
      if (zebra) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.zebra } };
      if (f.k === "nomina" && r.sinCatalogo) {
        c.value = "SIN CATÁLOGO";
        c.font = { name: "Calibri", size: 8, bold: true, color: { argb: C.warnFont } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.warnFill } };
      }
    });
    r.marks.forEach((on, j) => {
      const c = row.getCell(fixed.length + 1 + j);
      c.border = box();
      c.alignment = { horizontal: "center", vertical: "middle" };
      if (on) {
        c.value = "SI";
        c.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.okFont } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.okFill } };
      } else if (zebra) {
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.zebra } };
      }
    });
  });

  // Totales
  const lastData = first + rows.length - 1;
  const totalRowN = lastData + 1;
  const totalRow = ws.getRow(totalRowN);
  totalRow.height = 22;
  if (fixed.length > 1) ws.mergeCells(totalRowN, 1, totalRowN, fixed.length);
  const tl = ws.getCell(totalRowN, 1);
  tl.value = "TOTAL DE PRIMAS";
  tl.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.dark } };
  tl.alignment = { horizontal: "right", vertical: "middle", indent: 1 };
  for (let c = 1; c <= nCols; c++) {
    const cell = ws.getCell(totalRowN, c);
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
    cell.border = { top: { style: "medium", color: { argb: C.teal } }, bottom: thin(C.teal), left: thin(), right: thin() };
  }
  days.forEach((_, j) => {
    const col = fixed.length + 1 + j;
    const cell = ws.getCell(totalRowN, col);
    const colL = lastLetter(col);
    cell.value = rows.length ? { formula: `COUNTIF(${colL}${first}:${colL}${lastData},"SI")`, result: rows.filter((r) => r.marks[j]).length } : 0;
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: C.dark } };
    cell.alignment = { horizontal: "center", vertical: "middle" };
  });

  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: Math.max(5, lastData), column: nCols } };
  ws.pageSetup = {
    paperSize: 1,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    margins: { left: 0.4, right: 0.4, top: 0.6, bottom: 0.6, header: 0.3, footer: 0.3 },
    printTitlesRow: "5:5",
  };
  ws.headerFooter = {
    oddFooter: `&L&8Primas Dominicales — ${meta.title}&R&8Página &P de &N`,
  };

  // ----- Hoja 2: resumen -----
  const rs = wb.addWorksheet("Resumen", { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.dark } } });
  rs.columns = [{ width: 34 }, { width: 22 }, { width: 22 }, { width: 22 }];
  rs.mergeCells("A1:D1");
  rs.getCell("A1").value = "RESUMEN — PRIMAS DOMINICALES";
  rs.getCell("A1").font = { name: "Calibri", size: 16, bold: true, color: { argb: C.white } };
  rs.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.dark } };
  rs.getCell("A1").alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  rs.getRow(1).height = 32;

  const kv = [
    ["Mes", meta.title || "—"],
    ["Domingos considerados", days.join(", ") || "—"],
    ["Personal en el archivo", stats.total],
    ["Personal con al menos una prima", stats.conPrima],
    ["Total de primas (SI)", stats.primas],
    ["Rutas sin nómina en el catálogo", stats.hayCatalogo ? stats.sinNomina.length : "Sin catálogo cargado"],
  ];
  let rr = 3;
  kv.forEach(([k, v]) => {
    const a = rs.getCell(rr, 1);
    const b = rs.getCell(rr, 2);
    a.value = k;
    b.value = v;
    a.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.dark } };
    a.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.band } };
    b.font = { name: "Calibri", size: 11 };
    b.alignment = { horizontal: "left" };
    a.border = box();
    b.border = box();
    rr++;
  });

  rr += 1;
  ["Domingo", "Primas (SI)"].forEach((h, i) => {
    const c = rs.getCell(rr, i + 1);
    c.value = h;
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.white } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.dark } };
    c.alignment = { horizontal: "center" };
    c.border = box(C.teal);
  });
  rr++;
  days.forEach((d, i) => {
    const a = rs.getCell(rr, 1);
    const b = rs.getCell(rr, 2);
    a.value = `Domingo ${d}`;
    b.value = stats.perSunday[i];
    [a, b].forEach((c) => {
      c.border = box();
      c.font = { name: "Calibri", size: 10 };
    });
    b.alignment = { horizontal: "center" };
    if (stats.perSunday[i] === 0) {
      b.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.warnFill } };
      b.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.warnFont } };
    }
    rr++;
  });

  if (stats.hayCatalogo && stats.sinNomina.length) {
    rr += 1;
    const h = rs.getCell(rr, 1);
    h.value = "Rutas sin nómina en el catálogo";
    h.font = { name: "Calibri", size: 10, bold: true, color: { argb: C.warnFont } };
    h.fill = { type: "pattern", pattern: "solid", fgColor: { argb: C.warnFill } };
    h.border = box();
    rr++;
    stats.sinNomina.forEach((ruta) => {
      const c = rs.getCell(rr, 1);
      c.value = ruta;
      c.font = { name: "Calibri", size: 10 };
      c.border = box();
      rr++;
    });
  }
  rs.pageSetup = { paperSize: 1, orientation: "portrait", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  return wb.xlsx.writeBuffer();
}
