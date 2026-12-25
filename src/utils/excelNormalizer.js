import * as XLSX from "xlsx";
import { computeSha256Hex } from "./excelAudit";
import { buildAutoChartsFromSheets, buildAutoChartsWithMeta, appendChartsWorksheet } from "./excelLocalCharts";
import { createFormulaEvaluator, extractSumFormulaRanges } from "./excelFormulaEvaluator";

const EXCEL_ERROR_RE = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|CALC!|SPILL!)$/i;
const SUM_FORMULA_RE = /\b(SUM|SUBTOTAL|SUMA|SUBTOTALES)\s*\(/i;
const SUMMARY_FORMULA_RE =
  /\b(SUM|SUBTOTAL|SUMA|SUBTOTALES|AVERAGE|PROMEDIO|MAX|MIN|MEDIAN|MEDIANA|COUNT|COUNTA|CONTAR|CONTARA)\s*\(/i;
const TOTAL_LABEL_RE =
  /^(gran\s+)?(sub\s*-?\s*)?total(es)?(\b[\s:()\-a-záéíóúñ0-9./]{0,45})?$|^suma(\s+(total|general|de\b[\s\w]{0,30}))?$/i;
const SUMMARY_LABEL_RE =
  /^(gran\s+)?(sub\s*-?\s*)?total(es)?(\b[\s:()\-a-záéíóúñ0-9./]{0,45})?$|^suma(\s+(total|general|de\b[\s\w]{0,30}))?$|^promedio(s)?(\b[\s:()\-a-záéíóúñ0-9./]{0,40})?$|^media(\s+aritm[eé]tica)?$|^m[aá]ximo(s)?(\b[\s:()\-a-záéíóúñ0-9./]{0,30})?$|^m[ií]nimo(s)?(\b[\s:()\-a-záéíóúñ0-9./]{0,30})?$|^mediana(\b[\s:()\-a-záéíóúñ0-9./]{0,30})?$|^conteo(\b[\s:()\-a-záéíóúñ0-9./]{0,30})?$|^desviaci[oó]n(\s+est[aá]ndar)?$/i;

const DATE_STR_RE = /^(\d{4}[./-]\d{1,2}[./-]\d{1,2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4})(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?$/;
const CURRENCY_OR_NUM_STR_RE =
  /^(?:(?:(?:us|mx)?[\$\€\£]|usd|mxn|eur)\s*-?\d[\d.,]*(?:\s*(?:mxn|usd|eur|pesos?|d[oó]lares?|dlls?))?|-?\s*(?:(?:us|mx)?[\$\€\£])\s*\d[\d.,]*(?:\s*(?:mxn|usd|eur|pesos?|d[oó]lares?|dlls?))?|-?\d[\d.,]*\s*(?:%|mxn|usd|eur|pesos?|d[oó]lares?|dlls?)?)$/i;

const ID_COL_NAME_RE =
  /^(id|id[_\s-]?(pedido|cliente|empleado|producto|venta|gasto|operaci[oó]n)?|folio|sku|clave([_\s-]\w+)?|c[oó]digo([_\s-]\w+)?|codigo([_\s-]\w+)?|rfc|curp|n[oó]mina|nomina|(?:no\.?|n[uú]m(?:ero)?\.?)\s*(?:de\s+)?(empleado|pedido|orden|factura|cliente|art[ií]culo)|tel[eé]fono|correo|email|cuenta|factura|pedido|orden|no\.?)$/i;
const PRIMARY_ID_COL_RE =
  /^(id|id[_\s-]?(pedido|empleado|venta|operaci[oó]n)?|folio|pedido|orden|factura|clave([_\s-]?pedido)?|(?:no\.?|n[uú]m(?:ero)?\.?)\s*(?:de\s+)?(pedido|empleado|orden|factura|art[ií]culo))$/i;
const NON_ID_COL_RE =
  /^(concepto|categor[ií]a|descripci[oó]n|rubro|tipo|clase|grupo|producto|art[ií]culo|servicio|proveedor|cliente|vendedor|empleado|nombre|sucursal|regi[oó]n|[aá]rea|departamento|moneda|divisa|estatus|status|fecha|nota|observaci[oó]n|comentario)s?(?:\s+(?:de|del)\s+[\wáéíóúñ]+)?$/i;
const SKU_COL_RE = /^(sku|clave[_\s-]?prod(ucto)?|c[oó]digo[_\s-]?prod(ucto)?|cod[_\s-]?prod)$/i;
const PRODUCT_COL_RE = /^(producto|art[ií]culo|descripci[oó]n|item|concepto)$/i;
const DATE_COL_NAME_RE = /(fecha|date|f[_\s.-]?alta|f[_\s.-]?venta|vencimiento|emisi[oó]n)/i;
const CURRENCY_COL_NAME_RE =
  /(precio|subtotal|iva|total|importe|monto|costo|sueldo|salario|ingreso|utilidad|ganancia|facturaci[oó]n|pago|abono|cargo|saldo|venta|valor(\s+(total|inventario|neto|bruto|comercial|venta))?|neto|bruto|percepci[oó]n|deducci[oó]n|bono|presupuesto|gasto|egreso)/i;
const NON_CURRENCY_COL_NAME_RE =
  /(cantidad|unidades|piezas|qty|existencia(s)?|stock|d[ií]as|horas|conteo|num_|numero|folio|id\b|clave|codigo|c[oó]digo|porcentaje|%|tasa|descuento|desc\.?|estatus|estado|regi[oó]n)/i;
const PERCENT_COL_NAME_RE = /(descuento|desc\.?|porcentaje|tasa|%|variaci[oó]n\s*%|margen\s*%|comisi[oó]n)/i;
const QTY_COL_NAME_RE = /(cantidad|unidades|piezas|qty|cant\.?|existencia(s)?|stock|inventario\s*f[ií]sico)/i;
const DAYS_COL_NAME_RE = /^(d[ií]as(\s+(trabajados|laborados|pagados|h[aá]biles|cotizados))?|dias)$/i;
const PERSON_NAME_COL_RE =
  /^(nombre(s)?(\s+(completo|empleado|trabajador|cliente|vendedor|contacto|titular|del\s+empleado))?|empleado|trabajador|vendedor|cliente|contacto|gerente|representante|responsable|titular|colaborador|beneficiario|paciente|m[eé]dico)$/i;
const NON_PERSON_NAME_COL_RE =
  /nombre[_\s-]*(producto|archivo|hoja|empresa|sucursal|regi[oó]n|categor[ií]a|marca|l[ií]nea)/i;
const ALLOW_NEG_COL_RE = /(diferencia|variaci[oó]n|ajuste|utilidad|ganancia|margen|saldo|devoluci[oó]n|nota\s*cr[eé]dito)/i;
const DUBIOUS_PLACEHOLDER_RE =
  /^(\?+|n\/a|na|n\.a\.|s\/d|s\/n|sin\s+dato|sin\s+asignar|null|none|undefined|-+|_+|\.+|desconocido|por\s+definir|tbd)$/i;

const SPANISH_LOWER_PARTICLES = new Set(["de", "del", "la", "las", "los", "y", "e", "da", "do", "dos", "van", "von"]);

function toSpanishTitleCase(str) {
  const words = normalizeWhitespace(str).split(" ");
  return words
    .map((word, idx) => {
      if (!word) return word;
      // Conservar números, siglas con punto (S.A., C.V.) o códigos alfanuméricos con guión
      if (/^\d+$/.test(word) || /^([A-Z]\.){2,}$/.test(word) || /^[A-Z0-9]+-[A-Z0-9]+$/.test(word)) {
        return word;
      }
      const lower = word.toLocaleLowerCase("es-MX");
      if (idx > 0 && SPANISH_LOWER_PARTICLES.has(lower)) {
        return lower;
      }
      return lower.charAt(0).toLocaleUpperCase("es-MX") + lower.slice(1);
    })
    .join(" ");
}

function shouldNormalizeNameCase(str) {
  const s = normalizeWhitespace(str);
  if (!s || s.length < 4 || DUBIOUS_PLACEHOLDER_RE.test(s)) return false;
  if (!/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(s)) return false;
  // Evitar siglas cortas tipo "IBM" o códigos de 1 palabra sin espacios de <= 4 letras en mayúsculas
  const words = s.split(" ").filter((w) => /[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(w));
  if (words.length === 0) return false;
  const upper = s.toLocaleUpperCase("es-MX");
  const lower = s.toLocaleLowerCase("es-MX");
  if (s === upper && s !== lower) {
    // ALL-CAPS: normalizar si tiene al menos 2 palabras o 1 palabra >= 5 letras
    return words.length >= 2 || words[0].length >= 5;
  }
  if (s === lower && s !== upper) {
    return true;
  }
  return false;
}

const SPANISH_NUM_WORDS = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiun: 21,
  veintiuno: 21,
  veintiuna: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
  cien: 100,
  ciento: 100,
  doscientos: 200,
  trescientos: 300,
  cuatrocientos: 400,
  quinientos: 500,
  seiscientos: 600,
  setecientos: 700,
  ochocientos: 800,
  novecientos: 900,
  mil: 1000,
  // Inglés básico
  zero: 0,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  thirteen: 13,
  fourteen: 14,
  fifteen: 15,
  sixteen: 16,
  seventeen: 17,
  eighteen: 18,
  nineteen: 19,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  sixty: 60,
  seventy: 70,
  eighty: 80,
  ninety: 90,
  hundred: 100,
};

function isEmptyCellVal(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

function normalizeWhitespace(str) {
  return String(str ?? "").trim().replace(/\s+/g, " ");
}

function foldKey(str) {
  return normalizeWhitespace(str)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function isExcelDateFormat(fmt) {
  if (!fmt || typeof fmt !== "string") return false;
  if (typeof XLSX.SSF?.is_date === "function") {
    try {
      if (XLSX.SSF.is_date(fmt)) return true;
    } catch {
      // ignore
    }
  }
  const clean = fmt.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "");
  return /[ymd]/i.test(clean) && !/[#0?%$€]/.test(clean);
}

function isNumericLike(val) {
  if (typeof val === "number" && !Number.isNaN(val)) return true;
  if (typeof val === "string") {
    const s = val.trim();
    if (!s || DATE_STR_RE.test(s)) return false;
    return CURRENCY_OR_NUM_STR_RE.test(s);
  }
  return false;
}

function extractEmbeddedCurrency(val) {
  if (typeof val !== "string") return null;
  const s = val.trim();
  if (/\b(usd|d[oó]lares?|dlls?)\b|us\$/i.test(s)) return "USD";
  if (/\b(mxn|pesos?|mn)\b|mx\$/i.test(s)) return "MXN";
  if (/\beur\b|€/i.test(s)) return "EUR";
  return null;
}

function parseNumericValue(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val !== "string") return null;
  let s = val.trim();
  if (!s || DATE_STR_RE.test(s) || EXCEL_ERROR_RE.test(s)) return null;
  const isPct = s.endsWith("%");
  s = s.replace(/^(?:(?:us|mx)?[\$\€\£]|usd|mxn|eur)\s*/i, "");
  s = s.replace(/\s*(mxn|usd|eur|pesos?|d[oó]lares?|dlls?)\s*$/i, "");
  s = s.replace(/(?:us|mx)?[\$\€\£%\s]/gi, "");
  if (!s) return null;
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return isPct ? n / 100 : n;
}

export function parseWrittenNumber(str) {
  if (typeof str !== "string") return null;
  const clean = foldKey(str).replace(/-/g, " ");
  if (!clean || /\d/.test(clean)) return null;
  if (Object.prototype.hasOwnProperty.call(SPANISH_NUM_WORDS, clean)) {
    return SPANISH_NUM_WORDS[clean];
  }
  const parts = clean.split(/\s+/).filter((p) => p !== "y" && p !== "and");
  if (parts.length === 0 || parts.length > 4) return null;
  let total = 0;
  let current = 0;
  for (const w of parts) {
    if (!Object.prototype.hasOwnProperty.call(SPANISH_NUM_WORDS, w)) return null;
    const val = SPANISH_NUM_WORDS[w];
    if (val === 1000) {
      total += (current || 1) * 1000;
      current = 0;
    } else if (val === 100 && current > 0 && current < 10) {
      current *= 100;
    } else {
      current += val;
    }
  }
  return total + current;
}

function dateToExcelSerial(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const d = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(d.getTime()) ||
    d.getUTCFullYear() !== year ||
    d.getUTCMonth() !== month - 1 ||
    d.getUTCDate() !== day
  ) {
    return null;
  }
  return Math.round(d.getTime() / 86400000 + 25569);
}

function excelSerialToUtcDate(serial) {
  if (typeof serial !== "number" || !Number.isFinite(serial)) return null;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

function formatExcelDateDisplay(serial) {
  const d = excelSerialToUtcDate(serial);
  if (!d) return String(serial ?? "");
  const dd = String(d.getUTCDate()).padStart(2, "0");
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
  const yyyy = d.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatNumberDisplay(val, numFmt) {
  if (typeof val !== "number" || !Number.isFinite(val)) return String(val ?? "");
  if (numFmt && isExcelDateFormat(numFmt)) return formatExcelDateDisplay(val);
  if (numFmt && numFmt.includes("%")) {
    return `${(val * 100).toLocaleString("en-US", { maximumFractionDigits: 1 })}%`;
  }
  if (numFmt && /[\$\€\£]/.test(numFmt)) {
    const sym = numFmt.includes("€") ? "€" : numFmt.includes("£") ? "£" : "$";
    const sign = val < 0 ? "-" : "";
    return `${sign}${sym}${Math.abs(val).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return val.toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function damerauLevenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
      }
    }
  }
  return dp[m][n];
}

function isOrderedSubsequence(shortStr, longStr) {
  let j = 0;
  for (let i = 0; i < longStr.length && j < shortStr.length; i++) {
    if (longStr[i] === shortStr[j]) j += 1;
  }
  return j === shortStr.length;
}

function isHeaderTextCandidate(cell) {
  if (!cell || isEmptyCellVal(cell.v) || cell.isError) return false;
  if (cell.hasFormula) return false;
  if (cell.t === "n" || cell.t === "d") return false;
  const s = String(cell.v).trim();
  if (!s || s.length > 80) return false;
  if (DATE_STR_RE.test(s) || CURRENCY_OR_NUM_STR_RE.test(s)) return false;
  return true;
}

function buildRowRawMatrix(ws, maxRawRows = 50) {
  if (!ws || !ws["!ref"]) return [];
  const range = XLSX.utils.decode_range(ws["!ref"]);
  const endR = Math.min(range.e.r, range.s.r + maxRawRows - 1);
  const out = [];
  for (let r = range.s.r; r <= endR; r++) {
    const rowVals = [];
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell || (cell.t === "z" && !cell.f)) rowVals.push("");
      else if (cell.t === "e") rowVals.push(cell.w || "#ERROR!");
      else if (cell.f && isEmptyCellVal(cell.v)) rowVals.push(`=${cell.f}`);
      else if (cell.t === "n" && cell.w && cell.z && cell.z !== "General") rowVals.push(cell.w);
      else rowVals.push(cell.v ?? "");
    }
    out.push({ excelRow: r + 1, cells: rowVals });
  }
  return out;
}

function parseDateFamilyTokens(str) {
  const s = String(str ?? "").trim();
  if (!s) return null;
  const ymd = s.match(/^(\d{4})([./-])(\d{1,2})\2(\d{1,2})(?:[T\s].*)?$/);
  if (ymd) {
    return { kind: "ymd", y: Number(ymd[1]), m: Number(ymd[3]), d: Number(ymd[4]) };
  }
  const dmy = s.match(/^(\d{1,2})([./-])(\d{1,2})\2(\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
  if (dmy) {
    const p1 = Number(dmy[1]);
    const sep = dmy[2];
    const p2 = Number(dmy[3]);
    const yStr = dmy[4];
    const y = yStr.length === 2 ? 2000 + Number(yStr) : Number(yStr);
    return {
      kind: "dmy_or_mdy",
      family: `${sep}_${yStr.length}`,
      p1,
      p2,
      y,
    };
  }
  return null;
}

function scoreCanonicalVariant(variant, count) {
  const trimmed = normalizeWhitespace(variant);
  const hasLower = /[a-záéíóúñü]/.test(trimmed);
  const hasUpper = /[A-ZÁÉÍÓÚÑÜ]/.test(trimmed);
  const hasAccent = /[áéíóúñÁÉÍÓÚÑüÜ]/.test(trimmed);
  let score = count;
  if (hasLower && hasUpper) score += 1000;
  else if (hasUpper && !hasLower && trimmed.length <= 3) score += 400;
  if (hasAccent) score += 500;
  return score;
}

const EXCHANGE_RATE_LABEL_RE =
  /(tipo\s+de\s+cambio|\bt\.?\s*c\.?\b|exchange\s*rate|usd\s*\/?\s*mxn|paridad|d[oó]lar)/i;
const FOOTNOTE_START_RE = /^(\*|nota|fuente|observaci[oó]n|elabor[oó]|cifras|revis[oó]|autoriz[oó])/i;

function buildDenseGrid(ws, range) {
  const numRows = range.e.r - range.s.r + 1;
  const numCols = range.e.c - range.s.c + 1;
  const grid = Array.from({ length: numRows }, () => new Array(numCols).fill(null));
  for (let r = range.s.r; r <= range.e.r; r++) {
    const ri = r - range.s.r;
    for (let c = range.s.c; c <= range.e.c; c++) {
      const ci = c - range.s.c;
      const cell = ws[XLSX.utils.encode_cell({ r, c })];
      if (!cell) continue;
      const hasFormula = Boolean(cell.f);
      const isStub = cell.t === "z";
      const isError =
        cell.t === "e" ||
        (typeof cell.v === "string" && EXCEL_ERROR_RE.test(cell.v.trim()));
      const isEmptyVal = isStub || isEmptyCellVal(cell.v);
      const fStr = String(cell.f || "");
      grid[ri][ci] = {
        v: isStub ? "" : isError ? (cell.w || String(cell.v || "#ERROR!")) : cell.v,
        w: isStub ? "" : cell.w ?? null,
        t: cell.t,
        z: cell.z || null,
        f: hasFormula ? fStr : null,
        hasFormula,
        hadCachedValue: hasFormula && !isEmptyVal && !isError,
        evaluatedLocally: false,
        formulaFailed: false,
        failedFn: null,
        isStub,
        isError,
        isEmptyVal,
        isSumFormula: Boolean(hasFormula && SUM_FORMULA_RE.test(fStr)),
        isSummaryFormula: Boolean(hasFormula && SUMMARY_FORMULA_RE.test(fStr)),
        fromMerge: false,
      };
    }
  }
  return grid;
}

/**
 * Extrae un tipo de cambio a nivel de hoja desde el área superior (arriba del primer encabezado),
 * priorizando etiquetas de Tipo de cambio / TC y la celda C2 si está en esa zona.
 */
function extractSheetExchangeRate(ws, range, grid, firstHeaderRi) {
  if (!ws || !range || !grid || firstHeaderRi <= 0) return null;
  const numCols = range.e.c - range.s.c + 1;
  const parseRateCell = (cell) => {
    if (!cell || cell.isEmptyVal || cell.isError) return null;
    if (cell.z && isExcelDateFormat(cell.z)) return null;
    const n = parseNumericValue(cell.v);
    if (n !== null && n > 0 && n < 1000) return n;
    return null;
  };

  // 1. Buscar celda numérica junto a etiqueta de Tipo de cambio / TC / USD
  let labeledCandidate = null;
  for (let ri = 0; ri < firstHeaderRi; ri++) {
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (!cell || cell.isEmptyVal || typeof cell.v !== "string") continue;
      const txt = normalizeWhitespace(cell.v);
      if (!EXCHANGE_RATE_LABEL_RE.test(txt)) continue;

      // Buscar valor en la misma fila a la derecha (ci+1, ci+2) o justo debajo (ri+1, ci)
      const probes = [
        [ri, ci + 1],
        [ri, ci + 2],
        [ri + 1, ci],
      ];
      for (const [pr, pc] of probes) {
        if (pr >= firstHeaderRi || pc >= numCols) continue;
        const rate = parseRateCell(grid[pr][pc]);
        if (rate !== null) {
          const absR = range.s.r + pr;
          const absC = range.s.c + pc;
          const addr = XLSX.utils.encode_cell({ r: absR, c: absC });
          const cand = { rate, cellAddr: addr, absR, absC, label: txt };
          if (addr === "C2") return cand;
          if (!labeledCandidate) labeledCandidate = cand;
        }
      }
    }
  }
  if (labeledCandidate) return labeledCandidate;

  // 2. Respaldo directo en celda C2 (fila 2, col C) si queda arriba del primer encabezado
  const c2Ri = 1 - range.s.r;
  const c2Ci = 2 - range.s.c;
  if (c2Ri >= 0 && c2Ri < firstHeaderRi && c2Ci >= 0 && c2Ci < numCols) {
    const rate = parseRateCell(grid[c2Ri][c2Ci]);
    if (rate !== null) {
      return { rate, cellAddr: "C2", absR: 1, absC: 2, label: "C2" };
    }
  }
  return null;
}

/**
 * Detecta si una hoja contiene 1 o más tablas apiladas verticalmente.
 * Solo inicia una tabla nueva después de filas en blanco o de una fila de total/resumen,
 * cuando aparece un título de sección + nuevo encabezado o un nuevo encabezado distinto al actual
 * (nunca divide encabezados repetidos de la misma tabla ni notas al pie).
 */
function detectSheetTableSegments(ws, range, grid, merges, headerRowOverride = null) {
  const numRows = range.e.r - range.s.r + 1;
  const numCols = range.e.c - range.s.c + 1;
  if (numRows < 2) {
    return [{ startRi: 0, endRi: Math.max(0, numRows - 1), headerRi: 0, sectionTitle: null }];
  }

  const mergesByTopRow = new Map();
  for (const m of merges) {
    const r1 = m.s.r - range.s.r;
    if (!mergesByTopRow.has(r1)) mergesByTopRow.set(r1, []);
    mergesByTopRow.get(r1).push(m);
  }

  // Encontrar el primer encabezado (igual que normalizeWorksheet)
  const scanEnd = Math.min(numRows - 1, 30);
  const rowCounts = [];
  for (let ri = 0; ri <= scanEnd; ri++) {
    let nonEmpty = 0;
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) nonEmpty += 1;
    }
    if (nonEmpty >= 2) rowCounts.push(nonEmpty);
  }
  rowCounts.sort((a, b) => a - b);
  const typicalWidth =
    rowCounts.length > 0 ? rowCounts[Math.floor(rowCounts.length * 0.75)] : Math.max(numCols, 1);

  const isWideBannerRow = (ri) => {
    let nonEmpty = 0;
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) nonEmpty += 1;
    }
    if (nonEmpty === 0) return false;
    if (nonEmpty === 1 && typicalWidth >= 3) return true;
    const rowMerges = mergesByTopRow.get(ri) || [];
    const hasWideMerge = rowMerges.some(
      (m) => m.e.r === m.s.r && m.e.c - m.s.c + 1 >= Math.max(3, Math.floor(typicalWidth * 0.6))
    );
    return hasWideMerge && nonEmpty <= 2;
  };

  let firstHeaderRi = 0;
  if (typeof headerRowOverride === "number" && Number.isInteger(headerRowOverride) && headerRowOverride >= 1) {
    firstHeaderRi = Math.max(0, Math.min(numRows - 1, headerRowOverride - 1 - range.s.r));
  } else {
    let bestScore = -Infinity;
    for (let ri = 0; ri <= scanEnd; ri++) {
      let nonEmpty = 0;
      let textHeaders = 0;
      let numericOrDate = 0;
      const uniq = new Set();
      for (let ci = 0; ci < numCols; ci++) {
        const cell = grid[ri][ci];
        if (!cell || cell.isEmptyVal) continue;
        nonEmpty += 1;
        if (isHeaderTextCandidate(cell)) {
          textHeaders += 1;
          uniq.add(String(cell.v).trim().toLowerCase());
        } else if (
          cell.t === "n" ||
          cell.t === "d" ||
          isNumericLike(cell.v) ||
          DATE_STR_RE.test(String(cell.v).trim())
        ) {
          numericOrDate += 1;
        }
      }
      if (nonEmpty === 0) continue;
      if (typicalWidth >= 2 && nonEmpty < 2) continue;
      let score = 0;
      if (isWideBannerRow(ri)) score -= 120;
      const density = Math.min(nonEmpty / Math.max(typicalWidth, 1), 1.2);
      const textRatio = textHeaders / nonEmpty;
      const numRatio = numericOrDate / nonEmpty;
      const uniqRatio = uniq.size / nonEmpty;
      score += density * 40 + textRatio * 35 - numRatio * 30 + uniqRatio * 20;

      let nextRi = ri + 1;
      while (nextRi < numRows) {
        let cnt = 0;
        for (let ci = 0; ci < numCols; ci++) {
          if (grid[nextRi][ci] && (!grid[nextRi][ci].isEmptyVal || grid[nextRi][ci].hasFormula)) cnt += 1;
        }
        if (cnt > 0) break;
        nextRi += 1;
      }
      if (nextRi < numRows) {
        let nextNonEmpty = 0;
        let nextDataLike = 0;
        for (let ci = 0; ci < numCols; ci++) {
          const nc = grid[nextRi][ci];
          if (!nc || (nc.isEmptyVal && !nc.hasFormula)) continue;
          nextNonEmpty += 1;
          if (
            nc.t === "n" ||
            nc.t === "d" ||
            nc.hasFormula ||
            isNumericLike(nc.v) ||
            DATE_STR_RE.test(String(nc.v).trim())
          ) {
            nextDataLike += 1;
          }
        }
        if (nextNonEmpty >= Math.max(2, Math.floor(nonEmpty * 0.5))) {
          score += 12;
          if (nextDataLike > 0 && nextDataLike / nextNonEmpty > numRatio) score += 22;
        }
      }
      score -= ri * 0.4;
      if (score > bestScore) {
        bestScore = score;
        firstHeaderRi = ri;
      }
    }
  }

  const getHeaderKeysForRow = (ri) => {
    const keys = new Map(); // ci -> foldKey
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && !cell.isEmptyVal && !cell.isError) {
        const fk = foldKey(cell.v);
        if (fk) keys.set(ci, fk);
      }
    }
    return keys;
  };

  const inspectRowBasic = (ri) => {
    let nonEmpty = 0;
    let formulaCnt = 0;
    let summaryFormulaCnt = 0;
    let textHeaders = 0;
    let numericOrDate = 0;
    let firstText = "";
    let firstTextIdx = -1;
    const activeCols = [];
    const uniqTexts = new Set();

    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (!cell || (cell.isEmptyVal && !cell.hasFormula)) continue;
      nonEmpty += 1;
      activeCols.push(ci);
      if (cell.hasFormula) {
        formulaCnt += 1;
        if (cell.isSummaryFormula) summaryFormulaCnt += 1;
      }
      if (!cell.isEmptyVal) {
        if (firstTextIdx === -1 && !isNumericLike(cell.v) && !cell.isError && !cell.hasFormula) {
          firstText = normalizeWhitespace(cell.v);
          firstTextIdx = ci;
        }
        if (isHeaderTextCandidate(cell)) {
          textHeaders += 1;
          uniqTexts.add(foldKey(cell.v));
        } else if (
          cell.t === "n" ||
          cell.t === "d" ||
          isNumericLike(cell.v) ||
          DATE_STR_RE.test(String(cell.v).trim())
        ) {
          numericOrDate += 1;
        }
      }
    }
    return {
      nonEmpty,
      formulaCnt,
      summaryFormulaCnt,
      textHeaders,
      numericOrDate,
      firstText,
      firstTextIdx,
      activeCols,
      uniqTexts,
    };
  };

  const hasValidDataBelowHeader = (headerRi, headerCols) => {
    let dataRowsFound = 0;
    let sawNumDateOrFormula = false;
    const hSet = new Set(headerCols);
    for (let r = headerRi + 1; r < Math.min(numRows, headerRi + 8); r++) {
      const info = inspectRowBasic(r);
      if (info.nonEmpty === 0) {
        if (dataRowsFound > 0) break;
        continue;
      }
      // Si es fila total inmediatamente sin datos, no es tabla válida
      if (info.summaryFormulaCnt > 0 || (info.firstText && SUMMARY_LABEL_RE.test(info.firstText))) {
        break;
      }
      const overlap = info.activeCols.filter((c) => hSet.has(c)).length;
      if (overlap >= Math.max(2, Math.floor(headerCols.length * 0.5))) {
        dataRowsFound += 1;
        if (info.numericOrDate > 0 || info.formulaCnt > 0) sawNumDateOrFormula = true;
      }
    }
    return dataRowsFound >= 2 && sawNumDateOrFormula;
  };

  const isDistinctNewHeaderRow = (ri, currentHeaderMap) => {
    const info = inspectRowBasic(ri);
    if (info.nonEmpty < 2 || info.formulaCnt > 0 || info.numericOrDate > 0) return false;
    if (info.textHeaders < 2 || info.textHeaders / info.nonEmpty < 0.85) return false;
    if (info.uniqTexts.size < Math.max(2, Math.floor(info.textHeaders * 0.8))) return false;
    if (info.firstText && (SUMMARY_LABEL_RE.test(info.firstText) || FOOTNOTE_START_RE.test(info.firstText))) {
      return false;
    }

    // No confundir encabezados repetidos de la misma tabla con una tabla nueva
    const curVals = new Set(currentHeaderMap.values());
    let matchedCur = 0;
    for (const ci of info.activeCols) {
      const fk = foldKey(grid[ri][ci]?.v);
      if (fk && (currentHeaderMap.get(ci) === fk || curVals.has(fk))) matchedCur += 1;
    }
    const minRepeat = info.nonEmpty < 3 ? info.nonEmpty : Math.max(2, Math.ceil(info.nonEmpty * 0.5));
    if (matchedCur >= minRepeat) return false;

    return hasValidDataBelowHeader(ri, info.activeCols);
  };

  const findSectionTitleHeader = (ri, currentHeaderMap) => {
    const info = inspectRowBasic(ri);
    if (info.nonEmpty === 0 || info.nonEmpty > 2 || info.formulaCnt > 0 || info.numericOrDate > 0) {
      return null;
    }
    if (!info.firstText || info.firstText.length > 90) return null;
    if (SUMMARY_LABEL_RE.test(info.firstText) || FOOTNOTE_START_RE.test(info.firstText)) return null;

    // Buscar un nuevo encabezado distinto 1..3 filas debajo del título (saltando a lo sumo 2 vacías)
    let blanks = 0;
    for (let r2 = ri + 1; r2 < Math.min(numRows, ri + 4); r2++) {
      const inf2 = inspectRowBasic(r2);
      if (inf2.nonEmpty === 0) {
        blanks += 1;
        if (blanks > 2) break;
        continue;
      }
      if (isDistinctNewHeaderRow(r2, currentHeaderMap)) {
        return { title: info.firstText, headerRi: r2 };
      }
      break;
    }
    return null;
  };

  const segments = [
    {
      startRi: 0,
      endRi: numRows - 1,
      headerRi: firstHeaderRi,
      sectionTitle: null,
    },
  ];

  let curSeg = segments[0];
  let curHeaderMap = getHeaderKeysForRow(firstHeaderRi);
  let sawBlankSinceData = false;
  let sawSummarySinceData = false;
  let curDataRows = 0;

  for (let ri = firstHeaderRi + 1; ri < numRows; ri++) {
    const info = inspectRowBasic(ri);
    if (info.nonEmpty === 0) {
      if (curDataRows > 0) sawBlankSinceData = true;
      continue;
    }

    if (curDataRows >= 1 && (sawBlankSinceData || sawSummarySinceData)) {
      const titled = findSectionTitleHeader(ri, curHeaderMap);
      if (titled) {
        curSeg.endRi = ri - 1;
        const nextSeg = {
          startRi: ri,
          endRi: numRows - 1,
          headerRi: titled.headerRi,
          sectionTitle: titled.title,
        };
        segments.push(nextSeg);
        curSeg = nextSeg;
        curHeaderMap = getHeaderKeysForRow(titled.headerRi);
        sawBlankSinceData = false;
        sawSummarySinceData = false;
        curDataRows = 0;
        ri = titled.headerRi;
        continue;
      }
      if (isDistinctNewHeaderRow(ri, curHeaderMap)) {
        curSeg.endRi = ri - 1;
        const nextSeg = {
          startRi: ri,
          endRi: numRows - 1,
          headerRi: ri,
          sectionTitle: null,
        };
        segments.push(nextSeg);
        curSeg = nextSeg;
        curHeaderMap = getHeaderKeysForRow(ri);
        sawBlankSinceData = false;
        sawSummarySinceData = false;
        curDataRows = 0;
        continue;
      }
    }

    const labelMatchesSummary =
      info.firstTextIdx >= 0 && info.firstTextIdx <= 3 && SUMMARY_LABEL_RE.test(info.firstText);
    const isSparse = info.nonEmpty <= Math.max(curHeaderMap.size - 1, 2);
    const isSummary =
      (info.summaryFormulaCnt > 0 && (labelMatchesSummary || isSparse)) ||
      (labelMatchesSummary && (info.numericOrDate >= 1 || info.formulaCnt >= 1 || isSparse));

    if (isSummary) {
      sawSummarySinceData = true;
      continue;
    }

    // Encabezado repetido de la misma tabla: no cuenta como dato nuevo ni rompe el bloque
    const curVals = new Set(curHeaderMap.values());
    let matchedCur = 0;
    for (const ci of info.activeCols) {
      const fk = foldKey(grid[ri][ci]?.v);
      if (fk && (curHeaderMap.get(ci) === fk || curVals.has(fk))) matchedCur += 1;
    }
    const minRepeat =
      curHeaderMap.size < 3 ? curHeaderMap.size : Math.max(3, Math.ceil(curHeaderMap.size * 0.6));
    if (info.formulaCnt === 0 && matchedCur >= minRepeat) {
      continue;
    }

    curDataRows += 1;
    sawBlankSinceData = false;
    sawSummarySinceData = false;
  }

  return segments;
}

function cleanTableLabelCandidate(raw) {
  if (!raw) return "";
  let s = normalizeWhitespace(raw)
    .replace(/^(tabla|secci[oó]n|bloque|cuadro)\s*\d*\s*[:.\-–—]\s*/i, "")
    .replace(/^(reporte|resumen|detalle|listado)\s+(de\s+)?/i, "")
    .split(/\s*[—–\-:|(]\s*/)[0]
    .trim();
  s = s.replace(/[\*\?\:\/\\\[\]]/g, "_").trim();
  if (!s) return "";
  if (s === s.toLocaleUpperCase("es-MX") && s !== s.toLocaleLowerCase("es-MX") && s.length >= 4) {
    s = toSpanishTitleCase(s);
  }
  return s.slice(0, 26).trim();
}

function deriveTableSheetName(baseSheetName, seg, segIdx, totalSegs, norm, usedNames) {
  const ensureUnique = (candidate) => {
    const clean =
      String(candidate || "Datos")
        .replace(/[\*\?\:\/\\\[\]]/g, "_")
        .trim()
        .slice(0, 26) || "Datos";
    if (!usedNames.has(clean.toLowerCase())) {
      usedNames.add(clean.toLowerCase());
      return clean;
    }
    let n = 2;
    while (usedNames.has(`${clean.slice(0, 23)}_${n}`.toLowerCase())) n += 1;
    const uniq = `${clean.slice(0, 23)}_${n}`;
    usedNames.add(uniq.toLowerCase());
    return uniq;
  };

  if (totalSegs <= 1) {
    return ensureUnique(baseSheetName);
  }

  // 1. Título de sección detectado directamente arriba de esta tabla
  if (seg.sectionTitle) {
    const cleaned = cleanTableLabelCandidate(seg.sectionTitle);
    if (cleaned) return ensureUnique(cleaned);
  }

  // 2. Para la primera tabla, buscar un banner de sección arriba del encabezado (ignorando filas de parámetros como Tipo de cambio)
  if (segIdx === 0) {
    const banners = (norm?.normMeta?.titleBanners || []).filter(
      (b) => b && !EXCHANGE_RATE_LABEL_RE.test(b) && !/^\d[\d.,\s$]*$/.test(b.trim())
    );
    for (let i = banners.length - 1; i >= 0; i--) {
      const cleaned = cleanTableLabelCandidate(banners[i]);
      if (cleaned && cleaned.length >= 3) {
        return ensureUnique(cleaned);
      }
    }
  }

  // 3. Inferir por columnas semánticas si no había título explícito
  const colsFold = (norm?.columns || []).map((c) => foldKey(c));
  if (
    colsFold.some((c) => /\b(gasto|egreso|concepto)\b/.test(c)) &&
    colsFold.some((c) => /\b(monto|importe)\b/.test(c))
  ) {
    return ensureUnique("Gastos");
  }
  if (
    colsFold.some((c) => /\b(venta|cliente|vendedor|producto|cantidad)\b/.test(c)) &&
    colsFold.some((c) => /\b(total|subtotal|precio|importe)\b/.test(c))
  ) {
    return ensureUnique("Ventas");
  }

  // 4. Si es la primera tabla y el nombre de la hoja no es genérico, usarlo
  if (segIdx === 0 && !/^(hoja\d*|sheet\d*|datos|resumen|reporte)$/i.test(String(baseSheetName || "").trim())) {
    return ensureUnique(baseSheetName);
  }

  return ensureUnique(`${baseSheetName}_T${segIdx + 1}`);
}

/**
 * Normaliza una hoja completa detectando automáticamente si contiene 1 o varias tablas apiladas.
 * Cada tabla se procesa de forma independiente (propias columnas, tipos, validaciones, cuadre y gráficas)
 * conservando acceso a las coordenadas originales de toda la hoja (como el tipo de cambio en C2).
 */
export function normalizeWorksheetTables(ws, options = {}) {
  const { sheetName = "Datos", headerRowOverride = null } = options;
  if (!ws || !ws["!ref"]) {
    return [
      {
        tableName: sheetName,
        sourceSheetName: sheetName,
        tableIndex: 0,
        tableCount: 1,
        norm: normalizeWorksheet(ws, options),
      },
    ];
  }

  const range = XLSX.utils.decode_range(ws["!ref"]);
  const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];
  const grid = buildDenseGrid(ws, range);
  const segments = detectSheetTableSegments(ws, range, grid, merges, headerRowOverride);
  const sheetExchangeRate = extractSheetExchangeRate(ws, range, grid, segments[0].headerRi);

  if (segments.length <= 1) {
    const norm = normalizeWorksheet(ws, {
      ...options,
      sheetExchangeRate,
    });
    return [
      {
        tableName: sheetName,
        sourceSheetName: sheetName,
        tableIndex: 0,
        tableCount: 1,
        norm,
      },
    ];
  }

  const usedNames = new Set();
  const results = [];
  for (let idx = 0; idx < segments.length; idx++) {
    const seg = segments[idx];
    const norm = normalizeWorksheet(ws, {
      ...options,
      headerRowOverride: range.s.r + seg.headerRi + 1,
      rowSliceStart: seg.startRi,
      rowSliceEnd: seg.endRi,
      tableSectionTitle: seg.sectionTitle,
      sheetExchangeRate,
      isSplitTable: true,
    });
    const tableName = deriveTableSheetName(sheetName, seg, idx, segments.length, norm, usedNames);
    norm.normMeta.detectedTableName = tableName;
    norm.normMeta.sourceSheetName = sheetName;
    norm.normMeta.tableIndex = idx;
    norm.normMeta.tableCount = segments.length;
    results.push({
      tableName,
      sourceSheetName: sheetName,
      tableIndex: idx,
      tableCount: segments.length,
      norm,
    });
  }
  return results;
}

/**
 * Normaliza una hoja (o un segmento de tabla dentro de una hoja) localmente (Capa 0):
 * 1. Evalúa fórmulas sin valor en caché en coordenadas originales (incluidas referencias como $C$2, $L$3, VLOOKUP y rangos SUM).
 * 2. Detecta y separa encabezados repetidos, subtotales, totales y filas resumen.
 * 3. Convierte texto a fechas reales y números (monedas, porcentajes, montos con divisa).
 * 4. Normaliza nombres, códigos y catálogos (espacios, mayúsculas/acentos, abreviaturas y typos).
 * 5. Detecta y reporta en auditoría duplicados, valores dudosos y sobreescrituras manuales SIN borrarlos.
 */
export function normalizeWorksheet(ws, options = {}) {
  const {
    headerRowOverride = null,
    excludeTotals = true,
    cleanValues = true,
    recalculateManualOverrides = false,
    workbook = null,
    sheetName = "__active__",
    rowSliceStart = null,
    rowSliceEnd = null,
    tableSectionTitle = null,
    sheetExchangeRate: providedExchangeRate = null,
    isSplitTable = false,
  } = options;

  if (!ws || !ws["!ref"]) {
    return {
      columns: [],
      rows: [],
      displayRows: [],
      rowExcelNumbers: [],
      rawRows: [],
      rawRowsIndexed: [],
      colMeta: {},
      stats: {
        merges: 0,
        formulas: 0,
        formulasEvaluated: 0,
        formulasCached: 0,
        uncachedFormulas: 0,
        unresolvedFormulas: 0,
        excelErrors: 0,
      },
      normMeta: {
        headerRow: 1,
        headerRowEnd: 1,
        multiLevelHeader: false,
        wasNormalized: false,
        titleBanners: [],
        mergesResolved: 0,
        totalsExcluded: 0,
        repeatedHeadersExcluded: 0,
        blankRowsSkipped: 0,
        emptyColsTrimmed: 0,
        footnotes: [],
        computedColumns: [],
        reconciliation: null,
        detectedTotals: [],
        detectedRepeatedHeaders: [],
        cleaningStats: {
          textDatesConverted: 0,
          textNumbersConverted: 0,
          percentTextsConverted: 0,
          writtenNumbersConverted: 0,
          currencyTextsConverted: 0,
          whitespaceTrimmed: 0,
          catalogValuesNormalized: 0,
          catalogNormalizations: [],
        },
        auditFindings: {
          duplicateIds: [],
          dubiousValues: [],
          hardcodedOverrides: [],
          catalogMismatches: [],
          formulaErrors: [],
          emptyAfterCleanCols: [],
          unresolvedFormulaCols: [],
        },
      },
    };
  }

  const range = XLSX.utils.decode_range(ws["!ref"]);
  const numRows = range.e.r - range.s.r + 1;
  const numCols = range.e.c - range.s.c + 1;
  const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];
  const sliceStart =
    typeof rowSliceStart === "number" ? Math.max(0, Math.min(numRows - 1, rowSliceStart)) : 0;
  const sliceEnd =
    typeof rowSliceEnd === "number" ? Math.max(sliceStart, Math.min(numRows - 1, rowSliceEnd)) : numRows - 1;

  const rawRowsIndexed = buildRowRawMatrix(ws, 50);
  const rawRows = rawRowsIndexed.map((r) => r.cells);

  // 1. Construir matriz densa de toda la hoja (para evaluar referencias como $C$2) + conteos del segmento actual
  let totalFormulas = 0;
  let initialUncachedFormulas = 0;
  let totalExcelErrors = 0;

  const grid = buildDenseGrid(ws, range);
  for (let ri = sliceStart; ri <= sliceEnd; ri++) {
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (!cell) continue;
      if (cell.hasFormula) {
        totalFormulas += 1;
        if (cell.isEmptyVal && !cell.isError) initialUncachedFormulas += 1;
      }
      if (cell.isError) totalExcelErrors += 1;
    }
  }

  // Mapa rápido de merges por fila de inicio para detectar banners
  const mergesByTopRow = new Map();
  let sliceMergesCount = 0;
  for (const m of merges) {
    const r1 = m.s.r - range.s.r;
    const r2 = m.e.r - range.s.r;
    if (r2 >= sliceStart && r1 <= sliceEnd) sliceMergesCount += 1;
    if (!mergesByTopRow.has(r1)) mergesByTopRow.set(r1, []);
    mergesByTopRow.get(r1).push(m);
  }

  // 2. Detectar fila de encabezado (en índices relativos ri = sliceStart..sliceEnd)
  const scanEnd = Math.min(sliceEnd, sliceStart + 30);

  const rowCounts = [];
  for (let ri = sliceStart; ri <= scanEnd; ri++) {
    let nonEmpty = 0;
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) nonEmpty += 1;
    }
    if (nonEmpty >= 2) rowCounts.push(nonEmpty);
  }
  rowCounts.sort((a, b) => a - b);
  const typicalWidth =
    rowCounts.length > 0 ? rowCounts[Math.floor(rowCounts.length * 0.75)] : Math.max(numCols, 1);

  const isWideBannerRow = (ri) => {
    let nonEmpty = 0;
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) nonEmpty += 1;
    }
    if (nonEmpty === 0) return false;
    if (nonEmpty === 1 && typicalWidth >= 3) return true;
    const rowMerges = mergesByTopRow.get(ri) || [];
    const hasWideMerge = rowMerges.some(
      (m) => m.e.r === m.s.r && m.e.c - m.s.c + 1 >= Math.max(3, Math.floor(typicalWidth * 0.6))
    );
    return hasWideMerge && nonEmpty <= 2;
  };

  let headerRowIdx = sliceStart;
  if (
    typeof headerRowOverride === "number" &&
    Number.isInteger(headerRowOverride) &&
    headerRowOverride >= 1
  ) {
    headerRowIdx = Math.max(sliceStart, Math.min(sliceEnd, headerRowOverride - 1 - range.s.r));
  } else {
    let bestScore = -Infinity;
    for (let ri = 0; ri <= scanEnd; ri++) {
      let nonEmpty = 0;
      let textHeaders = 0;
      let numericOrDate = 0;
      const uniq = new Set();

      for (let ci = 0; ci < numCols; ci++) {
        const cell = grid[ri][ci];
        if (!cell || cell.isEmptyVal) continue;
        nonEmpty += 1;
        if (isHeaderTextCandidate(cell)) {
          textHeaders += 1;
          uniq.add(String(cell.v).trim().toLowerCase());
        } else if (
          cell.t === "n" ||
          cell.t === "d" ||
          isNumericLike(cell.v) ||
          DATE_STR_RE.test(String(cell.v).trim())
        ) {
          numericOrDate += 1;
        }
      }

      if (nonEmpty === 0) continue;
      if (typicalWidth >= 2 && nonEmpty < 2) continue;

      let score = 0;
      if (isWideBannerRow(ri)) score -= 120;

      const density = Math.min(nonEmpty / Math.max(typicalWidth, 1), 1.2);
      const textRatio = textHeaders / nonEmpty;
      const numRatio = numericOrDate / nonEmpty;
      const uniqRatio = uniq.size / nonEmpty;

      score += density * 40;
      score += textRatio * 35;
      score -= numRatio * 30;
      score += uniqRatio * 20;

      let nextRi = ri + 1;
      while (nextRi <= sliceEnd) {
        let cnt = 0;
        for (let ci = 0; ci < numCols; ci++) {
          if (grid[nextRi][ci] && (!grid[nextRi][ci].isEmptyVal || grid[nextRi][ci].hasFormula)) cnt += 1;
        }
        if (cnt > 0) break;
        nextRi += 1;
      }
      if (nextRi <= sliceEnd) {
        let nextNonEmpty = 0;
        let nextDataLike = 0;
        for (let ci = 0; ci < numCols; ci++) {
          const nc = grid[nextRi][ci];
          if (!nc || (nc.isEmptyVal && !nc.hasFormula)) continue;
          nextNonEmpty += 1;
          if (
            nc.t === "n" ||
            nc.t === "d" ||
            nc.hasFormula ||
            isNumericLike(nc.v) ||
            DATE_STR_RE.test(String(nc.v).trim())
          ) {
            nextDataLike += 1;
          }
        }
        if (nextNonEmpty >= Math.max(2, Math.floor(nonEmpty * 0.5))) {
          score += 12;
          if (nextDataLike > 0 && nextDataLike / nextNonEmpty > numRatio) {
            score += 22;
          }
        }
      }

      score -= (ri - sliceStart) * 0.4;

      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = ri;
      }
    }
  }

  // 3. Detectar encabezado multi-nivel
  let headerStartIdx = headerRowIdx;
  const headerEndIdx = headerRowIdx;
  let multiLevelHeader = false;

  if (headerRowOverride === null && headerRowIdx > sliceStart) {
    const prevRi = headerRowIdx - 1;
    const prevMerges = (mergesByTopRow.get(prevRi) || []).filter(
      (m) => m.e.r === m.s.r && m.e.c > m.s.c
    );
    const hasSubGroupMerges =
      prevMerges.length >= 1 &&
      !isWideBannerRow(prevRi) &&
      prevMerges.every((m) => m.e.c - m.s.c + 1 < Math.max(numCols, 3));

    if (hasSubGroupMerges) {
      let prevTextCount = 0;
      for (let ci = 0; ci < numCols; ci++) {
        if (isHeaderTextCandidate(grid[prevRi][ci])) prevTextCount += 1;
      }
      if (prevTextCount >= 1) {
        headerStartIdx = prevRi;
        multiLevelHeader = true;
      }
    }
  }

  // Tipo de cambio a nivel de hoja (ej. C2)
  const effectiveExchangeRate =
    providedExchangeRate || extractSheetExchangeRate(ws, range, grid, headerStartIdx);

  // 4. Extraer títulos / banners arriba del encabezado (dentro del segmento de esta tabla)
  const titleBanners = [];
  for (let ri = sliceStart; ri < headerStartIdx; ri++) {
    const parts = [];
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && !cell.isEmptyVal && !cell.isError) {
        const txt = String(cell.v).trim();
        if (txt && !parts.includes(txt)) parts.push(txt);
      }
    }
    if (parts.length > 0) titleBanners.push(parts.join(" — "));
  }

  // 5. Resolver merges en banda de encabezados y merges verticales en cuerpo (dentro de esta tabla)
  let mergesResolved = 0;
  for (const m of merges) {
    const r1 = m.s.r - range.s.r;
    const r2 = Math.min(sliceEnd, m.e.r - range.s.r);
    const c1 = m.s.c - range.s.c;
    const c2 = Math.min(numCols - 1, m.e.c - range.s.c);
    if (r2 < headerStartIdx || r1 > sliceEnd) continue;
    const src = grid[r1]?.[c1];
    if (!src || src.isEmptyVal) continue;

    const inHeader = r1 <= headerEndIdx;
    const inBody = r1 > headerEndIdx;
    if (inBody && r1 === r2) continue;
    if (!inHeader && !inBody) continue;

    let changed = false;
    for (let r = Math.max(r1, headerStartIdx); r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (r === r1 && c === c1) continue;
        if (!grid[r][c] || (grid[r][c].isEmptyVal && !grid[r][c].hasFormula)) {
          grid[r][c] = {
            ...src,
            f: null,
            hasFormula: false,
            isSumFormula: false,
            isSummaryFormula: false,
            fromMerge: true,
          };
          changed = true;
        }
      }
    }
    if (changed) mergesResolved += 1;
  }

  // 6. Construir encabezados limpios y recortar columnas vacías de ESTA tabla
  const activeColIndices = [];
  const colHeaderInfo = [];
  let emptyColsTrimmed = 0;

  for (let ci = 0; ci < numCols; ci++) {
    const headerParts = [];
    for (let r = headerStartIdx; r <= headerEndIdx; r++) {
      const cell = grid[r][ci];
      if (cell && !cell.isEmptyVal) {
        const s = normalizeWhitespace(cell.v);
        if (s && headerParts[headerParts.length - 1] !== s) {
          headerParts.push(s);
        }
      }
    }
    const bottomCell = grid[headerEndIdx][ci];
    const bottomLabel =
      bottomCell && !bottomCell.isEmptyVal ? normalizeWhitespace(bottomCell.v) : "";

    let hasBodyData = false;
    for (let r = headerEndIdx + 1; r <= sliceEnd; r++) {
      const cell = grid[r][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) {
        hasBodyData = true;
        break;
      }
    }
    if (headerParts.length === 0 && !hasBodyData) {
      emptyColsTrimmed += 1;
      continue;
    }
    activeColIndices.push(ci);
    colHeaderInfo.push({ headerParts, bottomLabel });
  }

  const bottomFreq = {};
  for (const info of colHeaderInfo) {
    if (info.bottomLabel) {
      const key = info.bottomLabel.toLowerCase();
      bottomFreq[key] = (bottomFreq[key] || 0) + 1;
    }
  }

  let usedParentPrefix = false;
  const rawColNames = colHeaderInfo.map((info, idx) => {
    if (info.bottomLabel && bottomFreq[info.bottomLabel.toLowerCase()] === 1) {
      return info.bottomLabel;
    }
    if (info.headerParts.length > 1) usedParentPrefix = true;
    return info.headerParts.length > 0 ? info.headerParts.join(" > ") : `Columna_${idx + 1}`;
  });

  if (multiLevelHeader && !usedParentPrefix) {
    const groupTexts = [];
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[headerStartIdx][ci];
      if (cell && !cell.isEmptyVal && !cell.isError) {
        const txt = normalizeWhitespace(cell.v);
        if (txt && !groupTexts.includes(txt)) groupTexts.push(txt);
      }
    }
    if (groupTexts.length > 0) titleBanners.push(groupTexts.join(" — "));
    headerStartIdx = headerEndIdx;
    multiLevelHeader = false;
  }

  const nameCounts = {};
  const columns = rawColNames.map((name) => {
    const count = (nameCounts[name] || 0) + 1;
    nameCounts[name] = count;
    return count === 1 ? name : `${name}_${count}`;
  });
  const normHeaderKeys = columns.map((c) => foldKey(c));

  // 7. Clasificar filas del cuerpo (vacías, notas al pie, encabezados repetidos, subtotales/totales, datos)
  const bodyIndices = [];
  for (let ri = headerEndIdx + 1; ri <= sliceEnd; ri++) {
    bodyIndices.push(ri);
  }

  const footnotes = [];
  let endBodyPtr = bodyIndices.length - 1;
  let sawTrailingBlank = false;
  while (endBodyPtr >= 0) {
    const ri = bodyIndices[endBodyPtr];
    let nonEmptyOrFormula = 0;
    let firstText = "";
    let hasNumOrFormula = false;
    for (const ci of activeColIndices) {
      const cell = grid[ri][ci];
      if (cell && (!cell.isEmptyVal || cell.hasFormula)) {
        nonEmptyOrFormula += 1;
        if (!firstText && !cell.isEmptyVal) firstText = String(cell.v).trim();
        if (isNumericLike(cell.v) || cell.hasFormula) hasNumOrFormula = true;
      }
    }
    if (nonEmptyOrFormula === 0) {
      sawTrailingBlank = true;
      endBodyPtr -= 1;
      continue;
    }
    const looksLikeFootnote =
      nonEmptyOrFormula === 1 &&
      !hasNumOrFormula &&
      activeColIndices.length >= 3 &&
      (sawTrailingBlank || /^(\*|nota|fuente|observaci[oó]n|elabor[oó]|cifras)/i.test(firstText));

    if (looksLikeFootnote) {
      footnotes.unshift(firstText);
      endBodyPtr -= 1;
      continue;
    }
    break;
  }

  const effectiveBodyIndices = bodyIndices.slice(0, endBodyPtr + 1);
  const dataRowIndices = [];
  const summaryRowMeta = [];
  const detectedRepeatedHeaders = [];
  let blankRowsSkipped = 0;

  for (const ri of effectiveBodyIndices) {
    let nonEmptyOrFormula = 0;
    let sumFormulaCount = 0;
    let summaryFormulaCount = 0;
    let anyFormulaCount = 0;
    let firstTextLabel = "";
    let firstTextColIdx = -1;
    let numericCount = 0;
    let headerMatches = 0;

    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const cell = grid[ri][ci];
      if (!cell || (cell.isEmptyVal && !cell.hasFormula)) continue;
      nonEmptyOrFormula += 1;

      if (cell.hasFormula) {
        anyFormulaCount += 1;
        if (cell.isSumFormula) sumFormulaCount += 1;
        if (cell.isSummaryFormula) summaryFormulaCount += 1;
      }
      if (!cell.isEmptyVal) {
        if (
          !cell.hasFormula &&
          !cell.isError &&
          typeof cell.v === "string" &&
          foldKey(cell.v) === normHeaderKeys[k] &&
          normHeaderKeys[k] !== ""
        ) {
          headerMatches += 1;
        }
        if (firstTextColIdx === -1 && !isNumericLike(cell.v) && !cell.isError && !cell.hasFormula) {
          firstTextLabel = normalizeWhitespace(cell.v);
          firstTextColIdx = k;
        }
        if (isNumericLike(cell.v) || cell.t === "n") numericCount += 1;
      }
    }

    if (nonEmptyOrFormula === 0) {
      blankRowsSkipped += 1;
      continue;
    }

    // Encabezado repetido en medio de la tabla (ej. filas 63, 121, 179)
    const minHeaderMatches =
      activeColIndices.length < 3
        ? activeColIndices.length
        : Math.max(3, Math.ceil(activeColIndices.length * 0.6));
    if (anyFormulaCount === 0 && headerMatches >= minHeaderMatches) {
      detectedRepeatedHeaders.push({
        excelRow: range.s.r + ri + 1,
        matchedCols: headerMatches,
      });
      if (excludeTotals) continue;
    }

    // Fila de resumen (Subtotales, Totales, Gran Total, Promedio, Máximo, Mínimo)
    const labelMatchesSummary =
      firstTextColIdx >= 0 && firstTextColIdx <= 2 && SUMMARY_LABEL_RE.test(firstTextLabel);
    const labelMatchesSumTotal =
      firstTextColIdx >= 0 && firstTextColIdx <= 2 && TOTAL_LABEL_RE.test(firstTextLabel);
    const isSparseRow = nonEmptyOrFormula <= Math.max(activeColIndices.length - 1, 2);

    const isSummaryRow =
      (summaryFormulaCount > 0 && (labelMatchesSummary || isSparseRow)) ||
      (labelMatchesSummary && (numericCount >= 1 || anyFormulaCount >= 1 || isSparseRow));

    if (isSummaryRow) {
      summaryRowMeta.push({
        ri,
        excelRow: range.s.r + ri + 1,
        label: firstTextLabel || "Total (fórmula)",
        byFormula: summaryFormulaCount > 0 || anyFormulaCount > 0,
        isSumTotalRow: sumFormulaCount > 0 || (summaryFormulaCount === 0 && labelMatchesSumTotal),
        isGrandTotal:
          (sumFormulaCount > 0 || (summaryFormulaCount === 0 && labelMatchesSumTotal)) &&
          (/gran\s+total|^total(es)?(\s+general|\s+global)?(\s*\([^)]*\))?$|suma\s+total/i.test(
            firstTextLabel
          ) ||
            ri === effectiveBodyIndices[effectiveBodyIndices.length - 1]),
      });
      if (excludeTotals) continue;
    }

    dataRowIndices.push(ri);
  }

  // Track source non-empty/formula presence per column BEFORE cleaning/eval (para guardia de columna vacía)
  const sourceColHadData = {};
  const sourceColFormulaCount = {};
  for (let k = 0; k < activeColIndices.length; k++) {
    const ci = activeColIndices[k];
    const colName = columns[k];
    let had = 0;
    let fCnt = 0;
    for (const ri of dataRowIndices) {
      const cell = grid[ri][ci];
      if (!cell) continue;
      if (!cell.isEmptyVal || cell.hasFormula) had += 1;
      if (cell.hasFormula) fCnt += 1;
    }
    sourceColHadData[colName] = had;
    sourceColFormulaCount[colName] = fCnt;
  }

  // 8. Limpieza de tipos en filas de datos (Paso 3: Texto -> Fechas y Números) ANTES de evaluar fórmulas
  //    para que fórmulas como =H9*I9*(1-J9) calculen bien aunque I9="$280", J68="10%" o H83="diez".
  const cleaningStats = {
    textDatesConverted: 0,
    textNumbersConverted: 0,
    percentTextsConverted: 0,
    writtenNumbersConverted: 0,
    currencyTextsConverted: 0,
    whitespaceTrimmed: 0,
    catalogValuesNormalized: 0,
    catalogNormalizations: [],
  };

  const colIntent = {};
  if (cleanValues && dataRowIndices.length > 0) {
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      let excelDates = 0;
      let textDates = 0;
      let pureNums = 0;
      let currencyTexts = 0;
      let percentCells = 0;
      let percentTexts = 0;
      let numTexts = 0;
      let writtenNums = 0;
      let leadingZeroCodes = 0;
      let nonFormulaNonEmpty = 0;
      let alphaCodeLike = 0;
      let dominantDateFmt = null;

      // Recolectar evidencia de familias de fecha (para desambiguar DD/MM vs MM-DD-YY)
      const dateFamilyProofs = {};

      for (const ri of dataRowIndices) {
        const cell = grid[ri][ci];
        if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError) continue;
        nonFormulaNonEmpty += 1;
        if (cell.t === "d") {
          excelDates += 1;
          continue;
        }
        if (cell.t === "n") {
          if (cell.z && isExcelDateFormat(cell.z)) {
            excelDates += 1;
            if (!dominantDateFmt) dominantDateFmt = cell.z;
          } else {
            pureNums += 1;
            if (cell.z && cell.z.includes("%")) percentCells += 1;
          }
          continue;
        }
        if (typeof cell.v === "string") {
          const s = cell.v.trim();
          if (/^0\d{2,}$/.test(s)) {
            leadingZeroCodes += 1;
            continue;
          }
          if (/^[A-Z]{1,5}[-_]\d{2,}$/i.test(s)) {
            alphaCodeLike += 1;
            continue;
          }
          const dt = parseDateFamilyTokens(s);
          if (dt) {
            textDates += 1;
            if (dt.kind === "dmy_or_mdy") {
              const fam = (dateFamilyProofs[dt.family] ||= { dmy: 0, mdy: 0 });
              if (dt.p1 > 12 && dt.p2 <= 12) fam.dmy += 1;
              else if (dt.p2 > 12 && dt.p1 <= 12) fam.mdy += 1;
            }
            continue;
          }
          if (/^-?\d[\d.,]*\s*%$/.test(s)) {
            percentTexts += 1;
            continue;
          }
          if (
            CURRENCY_OR_NUM_STR_RE.test(s) &&
            /[\$\€\£]|mxn|usd|eur|pesos?|d[oó]lares?|dlls?/i.test(s)
          ) {
            currencyTexts += 1;
            continue;
          }
          if (/^-?\d[\d.,]*$/.test(s) && parseNumericValue(s) !== null) {
            numTexts += 1;
            continue;
          }
          if (parseWrittenNumber(s) !== null) {
            writtenNums += 1;
            continue;
          }
        }
      }

      const denom = Math.max(nonFormulaNonEmpty, 1);
      const isIdCol =
        !NON_ID_COL_RE.test(colName.trim()) &&
        (ID_COL_NAME_RE.test(colName.trim()) ||
          leadingZeroCodes / denom > 0.4 ||
          alphaCodeLike / denom > 0.5);

      if (isIdCol) {
        colIntent[colName] = "id";
        continue;
      }

      const isDateCol =
        (excelDates + textDates) / denom > 0.6 ||
        (DATE_COL_NAME_RE.test(colName) && (excelDates + textDates) / denom >= 0.3);

      if (isDateCol) {
        colIntent[colName] = "date";
        // Convertir todas las fechas como texto a número serial Excel
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError) continue;
          if (typeof cell.v !== "string") continue;
          const dt = parseDateFamilyTokens(cell.v);
          if (!dt) continue;
          let serial = null;
          if (dt.kind === "ymd") {
            serial = dateToExcelSerial(dt.y, dt.m, dt.d);
          } else {
            const proof = dateFamilyProofs[dt.family] || { dmy: 0, mdy: 0 };
            let useMdy = false;
            if (dt.p2 > 12 && dt.p1 <= 12) useMdy = true;
            else if (dt.p1 > 12 && dt.p2 <= 12) useMdy = false;
            else if (proof.mdy > 0 && proof.dmy === 0) useMdy = true;
            else useMdy = false; // Default español/MX: DD/MM
            serial = useMdy
              ? dateToExcelSerial(dt.y, dt.p1, dt.p2)
              : dateToExcelSerial(dt.y, dt.p2, dt.p1);
          }
          if (serial !== null) {
            const targetFmt = dominantDateFmt || "dd/mm/yyyy";
            cell.v = serial;
            cell.t = "n";
            cell.z = targetFmt;
            cell.w = formatExcelDateDisplay(serial);
            cell.convertedFromText = "date";
            cleaningStats.textDatesConverted += 1;
          }
        }
        continue;
      }

      const isPercentCol =
        (percentCells + percentTexts) / denom > 0.5 ||
        (PERCENT_COL_NAME_RE.test(colName) &&
          (pureNums + percentCells + percentTexts + numTexts) / denom > 0.5);

      if (isPercentCol) {
        colIntent[colName] = "percent";
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError) continue;
          if (typeof cell.v !== "string") continue;
          const s = cell.v.trim();
          const isPctStr = /^-?\d[\d.,]*\s*%$/.test(s);
          const parsed = parseNumericValue(s);
          if (parsed !== null) {
            cell.v = parsed;
            cell.t = "n";
            cell.z = cell.z && cell.z !== "General" ? cell.z : "0.0%";
            cell.w = null;
            cell.convertedFromText = isPctStr ? "percent" : "number";
            if (isPctStr) cleaningStats.percentTextsConverted += 1;
            else cleaningStats.textNumbersConverted += 1;
          }
        }
        continue;
      }

      const totalNumCandidates = pureNums + currencyTexts + numTexts + writtenNums;
      const isNumericCol =
        totalNumCandidates / denom > 0.6 ||
        ((CURRENCY_COL_NAME_RE.test(colName) || QTY_COL_NAME_RE.test(colName)) &&
          totalNumCandidates / denom >= 0.4);

      if (isNumericCol) {
        colIntent[colName] =
          currencyTexts > 0 || (CURRENCY_COL_NAME_RE.test(colName) && !NON_CURRENCY_COL_NAME_RE.test(colName))
            ? "currency"
            : "number";

        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError) continue;
          if (typeof cell.v !== "string") continue;
          const s = cell.v.trim();
          if (!s || DUBIOUS_PLACEHOLDER_RE.test(s)) continue;

          // Solo convertir números/monedas inequívocos (ej. "15", "$280", "280 MXN", "$120 USD", "USD 450");
          // palabras como "diez" se dejan sin convertir y se marcan para revisión.
          const parsed = parseNumericValue(s);
          if (parsed !== null) {
            const kind = /[\$\€\£]|mxn|usd|eur|pesos?|d[oó]lares?|dlls?/i.test(s) ? "currency" : "number";
            const embCurr = extractEmbeddedCurrency(s);
            if (embCurr) cell.embeddedCurrency = embCurr;
            cell.v = parsed;
            cell.t = "n";
            cell.w = null;
            cell.convertedFromText = kind;
            cleaningStats.textNumbersConverted += 1;
            if (kind === "currency") cleaningStats.currencyTextsConverted += 1;
          }
        }
        continue;
      }

      colIntent[colName] = "text";
    }
  }

  // 8a-code. Antes de evaluar fórmulas de búsqueda (VLOOKUP/MATCH/XLOOKUP):
  //          limpiar espacios sobrantes y normalizar mayúsculas/minúsculas en códigos y claves,
  //          registrando cada corrección en Auditoría (catalogNormalizations).
  if (cleanValues && dataRowIndices.length > 0) {
    const scoreCodeCase = (s) => {
      if (!/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(s)) return 0;
      const up = s.toLocaleUpperCase("es-MX");
      const low = s.toLocaleLowerCase("es-MX");
      if (s === up && s !== low) return 3; // MAYÚSCULAS (ej. PRD-02, USD)
      if (s !== up && s !== low) return 2; // Mixto
      return 1; // minúsculas
    };

    // Recolectar códigos canónicos desde otras hojas del libro (catálogos / tipos de cambio)
    const externalCodeByLower = new Map();
    if (workbook?.SheetNames?.length > 1) {
      for (const otherName of workbook.SheetNames) {
        if (otherName === sheetName) continue;
        const ows = workbook.Sheets?.[otherName];
        if (!ows || !ows["!ref"]) continue;
        const oRange = XLSX.utils.decode_range(ows["!ref"]);
        const maxR = Math.min(oRange.e.r, oRange.s.r + 5000);
        for (let r = oRange.s.r; r <= maxR; r++) {
          for (let c = oRange.s.c; c <= Math.min(oRange.e.c, oRange.s.c + 30); c++) {
            const oCell = ows[XLSX.utils.encode_cell({ r, c })];
            if (!oCell || oCell.t !== "s" || typeof oCell.v !== "string") continue;
            const tVal = normalizeWhitespace(oCell.v);
            if (!tVal || tVal.length > 48) continue;
            const sc = scoreCodeCase(tVal);
            if (sc < 2) continue; // Nunca adoptar minúsculas como forma canónica de un código
            const low = tVal.toLocaleLowerCase("es-MX");
            const prev = externalCodeByLower.get(low);
            if (!prev || sc > scoreCodeCase(prev)) {
              externalCodeByLower.set(low, tVal);
            }
          }
        }
      }
    }

    const CODE_LOOKUP_COL_RE = /^(c[oó]digo|codigo|clave|sku|id|folio|moneda|divisa|prod(ucto)?[_\s-]?id|cod\.?)/i;

    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const intent = colIntent[colName];
      const isCodeCol =
        intent === "id" ||
        ID_COL_NAME_RE.test(colName.trim()) ||
        SKU_COL_RE.test(colName.trim()) ||
        CODE_LOOKUP_COL_RE.test(colName.trim());

      if (isCodeCol) {
        // Determinar forma canónica por código dentro de la columna (por si no está en otra hoja)
        const colCaseCounts = new Map(); // lower -> Map<trimmed, count>
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
          const tr = normalizeWhitespace(cell.v);
          if (!tr) continue;
          const low = tr.toLocaleLowerCase("es-MX");
          if (!colCaseCounts.has(low)) colCaseCounts.set(low, new Map());
          const vm = colCaseCounts.get(low);
          vm.set(tr, (vm.get(tr) || 0) + 1);
        }
        const colDominantCase = new Map();
        for (const [low, vm] of colCaseCounts.entries()) {
          let bestV = "";
          let bestSc = -1;
          for (const [v, cnt] of vm.entries()) {
            const sc = cnt + scoreCodeCase(v) * 500;
            if (sc > bestSc) {
              bestSc = sc;
              bestV = v;
            }
          }
          if (bestV) colDominantCase.set(low, bestV);
        }

        const codeRuleCounts = new Map();
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
          const orig = cell.v;
          const trimmed = normalizeWhitespace(orig);
          if (!trimmed) {
            cell.v = "";
            cell.isEmptyVal = true;
            continue;
          }
          const low = trimmed.toLocaleLowerCase("es-MX");
          const curScore = scoreCodeCase(trimmed);
          const extCanon = externalCodeByLower.get(low);
          const colCanon = colDominantCase.get(low);
          let target = trimmed;
          if (extCanon && scoreCodeCase(extCanon) > curScore) {
            target = extCanon;
          } else if (colCanon && scoreCodeCase(colCanon) > curScore) {
            target = colCanon;
          }
          const hadSpaceDiff = trimmed !== orig;
          const hadCaseDiff = target !== trimmed;

          if (hadSpaceDiff || hadCaseDiff) {
            cell.v = target;
            if (hadSpaceDiff) cleaningStats.whitespaceTrimmed += 1;
            cleaningStats.catalogValuesNormalized += 1;
            const reason =
              hadSpaceDiff && hadCaseDiff
                ? "espacios y mayúsculas en código"
                : hadSpaceDiff
                  ? "espacios en código"
                  : "mayúsculas en código";
            const rKey = `${orig}|||${target}`;
            const prev = codeRuleCounts.get(rKey) || {
              col: colName,
              from: orig,
              to: target,
              count: 0,
              reason,
            };
            prev.count += 1;
            codeRuleCounts.set(rKey, prev);
          }
        }
        for (const rec of codeRuleCounts.values()) {
          cleaningStats.catalogNormalizations.push(rec);
        }
      } else if (intent === "text") {
        // Recortar espacios sobrantes en texto antes de evaluar fórmulas (ej. IF o VLOOKUP sobre texto)
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.hasFormula || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
          const orig = cell.v;
          const trimmed = normalizeWhitespace(orig);
          if (!trimmed) {
            cell.v = "";
            cell.isEmptyVal = true;
            continue;
          }
          if (trimmed !== orig) {
            cell.v = trimmed;
            cleaningStats.whitespaceTrimmed += 1;
          }
        }
      }
    }
  }

  // 8b. Marcar entradas numéricas inválidas en filas de datos antes de evaluar fórmulas
  //     (texto no numérico como "diez", cantidad negativa, precio vacío/negativo, descuento fuera de [0, 1])
  //     para que sus fórmulas dependientes (Subtotal, Total) queden marcadas para revisión sin calcularse.
  const invalidCellsByRow = new Map(); // ri -> Array<{ col, value, reason }>
  const addInvalidCell = (ri, ci, colName, displayVal, reason) => {
    if (ci !== null && ci !== undefined) {
      if (!grid[ri][ci]) {
        grid[ri][ci] = {
          v: "",
          w: "",
          t: "z",
          z: null,
          f: null,
          hasFormula: false,
          hadCachedValue: false,
          evaluatedLocally: false,
          formulaFailed: false,
          failedFn: null,
          isStub: true,
          isError: false,
          isEmptyVal: true,
          isSumFormula: false,
          isSummaryFormula: false,
          fromMerge: false,
        };
      }
      grid[ri][ci].isInvalidInput = true;
      grid[ri][ci].invalidReason = reason;
    }
    if (!invalidCellsByRow.has(ri)) invalidCellsByRow.set(ri, []);
    const list = invalidCellsByRow.get(ri);
    if (!list.some((x) => x.col === colName && String(x.value) === String(displayVal) && x.reason === reason)) {
      list.push({ col: colName, value: displayVal, reason });
    }
  };

  if (dataRowIndices.length > 0) {
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const intent = colIntent[colName];
      if (intent !== "number" && intent !== "currency" && intent !== "percent") continue;
      // Solo validar columnas de entrada (no columnas calculadas mayoritariamente con fórmula)
      if ((sourceColFormulaCount[colName] || 0) / dataRowIndices.length >= 0.5) continue;

      let nonEmptyCnt = 0;
      for (const ri of dataRowIndices) {
        const c = grid[ri][ci];
        if (c && !c.isEmptyVal) nonEmptyCnt += 1;
      }
      const mostlyPopulated = dataRowIndices.length >= 5 && nonEmptyCnt / dataRowIndices.length >= 0.9;
      const isQty = QTY_COL_NAME_RE.test(colName);
      const isDays = DAYS_COL_NAME_RE.test(colName.trim());
      const isPrice = /^(precio|precio[_\s-]?unit|costo[_\s-]?unit|sueldo|salario)/i.test(colName.trim());
      const isPct = intent === "percent" || PERCENT_COL_NAME_RE.test(colName);

      for (const ri of dataRowIndices) {
        const cell = grid[ri][ci];
        if (cell?.hasFormula) continue;

        if (!cell || cell.isEmptyVal) {
          if (mostlyPopulated && (isPrice || isQty || isDays)) {
            addInvalidCell(ri, ci, colName, "(vacío)", `${colName} vacío`);
          }
          continue;
        }
        if (cell.isError) continue;

        if (typeof cell.v === "string") {
          const s = cell.v.trim();
          const wordHint = parseWrittenNumber(s);
          addInvalidCell(
            ri,
            ci,
            colName,
            s,
            wordHint !== null
              ? `Texto no numérico ("${s}") en ${colName}; revisar y capturar número`
              : `Texto inválido ("${s}") en columna numérica ${colName}`
          );
          continue;
        }

        if (typeof cell.v === "number" && Number.isFinite(cell.v)) {
          if (isPct && (cell.v < 0 || cell.v > 1)) {
            addInvalidCell(
              ri,
              ci,
              colName,
              cell.v,
              cell.v > 1 && cell.v <= 100
                ? `${colName} = ${cell.v} (>100%); posible captura de ${cell.v}% sin dividir entre 100`
                : `${colName} fuera de rango (${cell.v})`
            );
          } else if (isQty && cell.v < 0) {
            addInvalidCell(ri, ci, colName, cell.v, `${colName} negativa (${cell.v})`);
          } else if (isDays && cell.v < 0) {
            addInvalidCell(ri, ci, colName, cell.v, `${colName} negativos (${cell.v})`);
          } else if (isPrice && cell.v < 0) {
            addInvalidCell(ri, ci, colName, cell.v, `${colName} negativo (${cell.v})`);
          }
        }
      }
    }
  }

  // 8c. Detectar columnas con patrón de fórmula dominante y sobreescrituras manuales (ej. 8 subtotales escritos a mano)
  const manualOverrideSpecs = []; // { ri, ci, colName, manualValue, expectedFormula }
  if (dataRowIndices.length >= 5) {
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const fCnt = sourceColFormulaCount[colName] || 0;
      if (fCnt / dataRowIndices.length < 0.7 || fCnt >= dataRowIndices.length) continue;

      const templateCounts = new Map();
      for (const ri of dataRowIndices) {
        const cell = grid[ri][ci];
        if (!cell?.hasFormula || !cell.f) continue;
        const rNum = range.s.r + ri + 1;
        const tpl = cell.f.replace(new RegExp(`(?<![A-Za-z0-9_$])([A-Za-z]{1,3})${rNum}(?!\\d)`, "g"), "$1{ROW}");
        templateCounts.set(tpl, (templateCounts.get(tpl) || 0) + 1);
      }
      let dominantTpl = null;
      let dominantCnt = 0;
      for (const [tpl, cnt] of templateCounts.entries()) {
        if (cnt > dominantCnt) {
          dominantCnt = cnt;
          dominantTpl = tpl;
        }
      }
      if (!dominantTpl || dominantCnt / dataRowIndices.length < 0.65 || !dominantTpl.includes("{ROW}")) continue;

      for (const ri of dataRowIndices) {
        const cell = grid[ri][ci];
        if (!cell || cell.hasFormula || cell.isEmptyVal || typeof cell.v !== "number") continue;
        const rNum = range.s.r + ri + 1;
        const expectedFormula = dominantTpl.replace(/\{ROW\}/g, String(rNum));
        const manualValue = cell.v;
        manualOverrideSpecs.push({ ri, ci, colName, manualValue, expectedFormula });

        if (recalculateManualOverrides) {
          cell.originalManualValue = manualValue;
          cell.wasManualOverrideRecalculated = true;
          cell.f = expectedFormula;
          cell.hasFormula = true;
          cell.v = "";
          cell.w = null;
          cell.t = "z";
          cell.isEmptyVal = true;
          cell.isError = false;
          totalFormulas += 1;
        }
      }
    }
  }

  // 9. Evaluar fórmulas sin valor en caché (o con error previo) en coordenadas originales según sus dependencias
  let formulasEvaluated = 0;
  let formulasCached = 0;
  let formulasSkippedInvalid = 0;
  let unresolvedFormulas = 0;
  const formulaErrorsList = [];
  const skippedFormulaColsByRow = new Map(); // ri -> Set<colName>
  const failedFormulaDiagByCol = new Map(); // colName -> { fns: Set<string>, sampleFormula: string }
  let formulaEvaluator = null;

  if (totalFormulas > 0) {
    const colNameByCi = new Map();
    activeColIndices.forEach((ci, k) => colNameByCi.set(ci, columns[k]));
    const dataRowSet = new Set(dataRowIndices);

    // Mapa insensible a mayúsculas para hojas del libro + rangos/nombres definidos
    const sheetByLower = new Map();
    const otherBoundsCache = new Map();
    if (workbook?.SheetNames) {
      for (const sn of workbook.SheetNames) {
        sheetByLower.set(String(sn).toLowerCase(), sn);
      }
    }
    const definedNames = new Map();
    if (Array.isArray(workbook?.Workbook?.Names)) {
      for (const nm of workbook.Workbook.Names) {
        if (!nm?.Name || !nm?.Ref) continue;
        const scopeSheet =
          typeof nm.Sheet === "number" && workbook.SheetNames?.[nm.Sheet]
            ? workbook.SheetNames[nm.Sheet]
            : null;
        definedNames.set(String(nm.Name).toUpperCase(), { ref: nm.Ref, sheet: scopeSheet });
      }
    }

    const resolveOtherWs = (targetSheet) => {
      if (!workbook?.Sheets || !targetSheet) return null;
      if (workbook.Sheets[targetSheet]) return workbook.Sheets[targetSheet];
      const realName = sheetByLower.get(String(targetSheet).toLowerCase());
      return realName ? workbook.Sheets[realName] : null;
    };

    const getSheetBounds = (targetSheet) => {
      if (!targetSheet || String(targetSheet).toLowerCase() === String(sheetName).toLowerCase()) {
        return { minRow: range.s.r, maxRow: range.e.r, minCol: range.s.c, maxCol: range.e.c };
      }
      const key = String(targetSheet).toLowerCase();
      if (otherBoundsCache.has(key)) return otherBoundsCache.get(key);
      const ows = resolveOtherWs(targetSheet);
      if (!ows || !ows["!ref"]) return null;
      const r = XLSX.utils.decode_range(ows["!ref"]);
      const b = { minRow: r.s.r, maxRow: r.e.r, minCol: r.s.c, maxCol: r.e.c };
      otherBoundsCache.set(key, b);
      return b;
    };

    formulaEvaluator = createFormulaEvaluator({
      defaultSheet: sheetName,
      getSheetBounds,
      definedNames,
      getCell: (targetSheet, absR, absC) => {
        if (!targetSheet || String(targetSheet).toLowerCase() === String(sheetName).toLowerCase()) {
          const ri = absR - range.s.r;
          const ci = absC - range.s.c;
          if (ri < 0 || ri >= numRows || ci < 0 || ci >= numCols) return null;
          const g = grid[ri][ci];
          if (!g) return null;
          return {
            v: g.v,
            f: g.f,
            isError: g.isError,
            isEmpty: g.isEmptyVal,
            isInvalidInput: Boolean(g.isInvalidInput || g.skippedInvalidInput),
            invalidReason: g.invalidReason || null,
            lookupNotFound: Boolean(g.lookupNotFound),
            lookupValue: g.lookupValue ?? null,
            needsEval: Boolean(g.hasFormula && (g.isEmptyVal || g.isError) && !g.skippedInvalidInput),
          };
        }
        // Referencia a otra hoja del mismo libro (ej. Catálogo, Tipo de cambio)
        const otherWs = resolveOtherWs(targetSheet);
        if (!otherWs) return null;
        const rawCell = otherWs[XLSX.utils.encode_cell({ r: absR, c: absC })];
        if (!rawCell) return null;
        const isErr =
          rawCell.t === "e" ||
          (typeof rawCell.v === "string" && EXCEL_ERROR_RE.test(rawCell.v.trim()));
        const isEmp = rawCell.t === "z" || isEmptyCellVal(rawCell.v);
        const val = isErr
          ? rawCell.w || rawCell.v
          : typeof rawCell.v === "string"
            ? normalizeWhitespace(rawCell.v)
            : rawCell.v;
        return {
          v: val,
          f: rawCell.f || null,
          isError: isErr,
          isEmpty: isEmp,
          needsEval: Boolean(rawCell.f && (isEmp || isErr)),
        };
      },
    });

    for (let ri = sliceStart; ri <= sliceEnd; ri++) {
      for (let ci = 0; ci < numCols; ci++) {
        const cell = grid[ri][ci];
        if (!cell || !cell.hasFormula) continue;
        if (!cell.isEmptyVal && !cell.isError) {
          formulasCached += 1;
          continue;
        }
        const absR = range.s.r + ri;
        const absC = range.s.c + ci;
        const res = formulaEvaluator.evaluateCell(absR, absC, sheetName);
        if (res.ok) {
          const isDataLookupNa =
            dataRowSet.has(ri) && res.isError && (res.lookupNotFound || res.value === "#N/A");

          if (res.invalidInput || isDataLookupNa) {
            // Dejar sin calcular y marcado para revisión (NUNCA convertir #N/A ni datos inválidos en 0)
            const reason = isDataLookupNa
              ? res.lookupValue
                ? `Código no encontrado en catálogo ("${res.lookupValue}") (#N/A)`
                : "Código no encontrado en catálogo (#N/A)"
              : res.reason;

            cell.v = "";
            cell.w = "";
            cell.t = "z";
            cell.isError = false;
            cell.isEmptyVal = true;
            cell.skippedInvalidInput = true;
            cell.isInvalidInput = true;
            cell.lookupNotFound = Boolean(isDataLookupNa || res.lookupNotFound);
            cell.lookupValue = res.lookupValue ?? null;
            cell.invalidReason = reason;
            formulasSkippedInvalid += 1;

            const cName = colNameByCi.get(ci);
            if (cName) {
              if (!skippedFormulaColsByRow.has(ri)) skippedFormulaColsByRow.set(ri, new Set());
              skippedFormulaColsByRow.get(ri).add(cName);
            }
            if (isDataLookupNa) {
              addInvalidCell(ri, null, "Código", res.lookupValue || "#N/A", reason);
            }
          } else if (res.isError) {
            if (!cell.isError) totalExcelErrors += 1;
            cell.v = res.value;
            cell.w = res.value;
            cell.t = "e";
            cell.isError = true;
            cell.isEmptyVal = false;
            cell.evaluatedLocally = true;
            formulasEvaluated += 1;
            formulaErrorsList.push({
              excelRow: absR + 1,
              col: XLSX.utils.encode_col(absC),
              formula: `=${cell.f}`,
              error: res.value,
            });
          } else {
            cell.v = res.value;
            cell.t =
              typeof res.value === "number"
                ? "n"
                : typeof res.value === "boolean"
                  ? "b"
                  : "s";
            cell.w = null;
            cell.isError = false;
            cell.isEmptyVal = isEmptyCellVal(res.value);
            cell.evaluatedLocally = true;
            formulasEvaluated += 1;
          }
        } else {
          cell.formulaFailed = true;
          cell.failedFn = res.fn || null;
          unresolvedFormulas += 1;
          const cName = colNameByCi.get(ci);
          if (cName) {
            if (!failedFormulaDiagByCol.has(cName)) {
              failedFormulaDiagByCol.set(cName, { fns: new Set(), sampleFormula: `=${cell.f}` });
            }
            if (res.fn) failedFormulaDiagByCol.get(cName).fns.add(res.fn);
          }
        }
      }
    }
  }

  // 10. Normalización de nombres y catálogos en columnas de texto (Paso 4)
  if (cleanValues && dataRowIndices.length > 0) {
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      if (colIntent[colName] !== "text") continue;

      // Paso 4a: recortar espacios sobrantes
      const rawCountsByFold = new Map(); // foldKey -> { variants: Map<trimmed, count>, total }
      let nonEmptyStrs = 0;

      for (const ri of dataRowIndices) {
        const cell = grid[ri][ci];
        if (!cell || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
        const orig = cell.v;
        const trimmed = normalizeWhitespace(orig);
        if (!trimmed) {
          cell.v = "";
          cell.isEmptyVal = true;
          continue;
        }
        if (trimmed !== orig) {
          cell.v = trimmed;
          cleaningStats.whitespaceTrimmed += 1;
        }
        nonEmptyStrs += 1;
        const fk = foldKey(trimmed);
        if (!rawCountsByFold.has(fk)) {
          rawCountsByFold.set(fk, { fold: fk, variants: new Map(), total: 0 });
        }
        const entry = rawCountsByFold.get(fk);
        entry.total += 1;
        entry.variants.set(trimmed, (entry.variants.get(trimmed) || 0) + 1);
      }

      if (nonEmptyStrs < 3) continue;
      const isPersonNameCol =
        PERSON_NAME_COL_RE.test(colName.trim()) && !NON_PERSON_NAME_COL_RE.test(colName.trim());
      const isHighCard = rawCountsByFold.size > 30 && rawCountsByFold.size / nonEmptyStrs > 0.65;

      const ruleCounts = new Map();
      const recordNorm = (fromVal, toVal, reason) => {
        cleaningStats.catalogValuesNormalized += 1;
        const rKey = `${fromVal}|||${toVal}`;
        const prev = ruleCounts.get(rKey) || {
          col: colName,
          from: fromVal,
          to: toVal,
          count: 0,
          reason,
        };
        prev.count += 1;
        ruleCounts.set(rKey, prev);
      };

      if (!isHighCard) {
        // Paso 4b: elegir forma canónica por grupo (mayúsculas/minúsculas + acentos)
        const foldCanonical = new Map();
        const canonicalList = [];
        for (const [fk, entry] of rawCountsByFold.entries()) {
          let bestVariant = "";
          let bestScore = -1;
          for (const [variant, cnt] of entry.variants.entries()) {
            const sc = scoreCanonicalVariant(variant, cnt);
            if (sc > bestScore) {
              bestScore = sc;
              bestVariant = variant;
            }
          }
          foldCanonical.set(fk, bestVariant);
          canonicalList.push({
            fold: fk,
            canonical: bestVariant,
            count: entry.total,
            isPlaceholder: DUBIOUS_PLACEHOLDER_RE.test(bestVariant),
          });
        }

        // Paso 4c: agrupar abreviaturas ("Occ.", "Pend.", "nte") y typos de 1 letra ("laptp") contra valores frecuentes
        const minEstablished = Math.max(3, Math.floor(nonEmptyStrs * 0.02));
        const established = canonicalList.filter((c) => !c.isPlaceholder && c.count >= minEstablished);

        const fuzzyTargetByFold = new Map();
        if (established.length >= 2) {
          for (const item of canonicalList) {
            if (item.isPlaceholder) continue;
            const stem = item.fold.replace(/\.+$/, "").trim();
            if (!stem) continue;

            // Candidatos establecidos significativamente más frecuentes que el valor raro
            const strongTargets = established.filter(
              (t) => t.fold !== item.fold && t.count >= Math.max(5, item.count * 3)
            );
            if (strongTargets.length === 0) continue;

            // Regla 1: Abreviatura con punto ("Occ." -> "Occidente", "Pend." -> "Pendiente")
            if (item.canonical.endsWith(".") && stem.length >= 2) {
              const prefMatches = strongTargets.filter((t) => t.fold.startsWith(stem));
              if (prefMatches.length === 1) {
                fuzzyTargetByFold.set(item.fold, {
                  to: prefMatches[0].canonical,
                  reason: "abreviatura",
                });
                continue;
              }
            }

            // Regla 2: Abreviatura corta por subsecuencia consonántica ("nte" -> "Norte")
            if (!stem.includes(" ") && stem.length >= 3 && stem.length <= 5) {
              const subseqMatches = strongTargets.filter((t) => {
                if (t.fold.includes(" ") || t.fold.length <= stem.length) return false;
                if (t.fold[0] !== stem[0]) return false;
                const sameEnd = t.fold[t.fold.length - 1] === stem[stem.length - 1];
                const isPrefix = t.fold.startsWith(stem);
                return (sameEnd || isPrefix) && isOrderedSubsequence(stem, t.fold);
              });
              if (subseqMatches.length === 1) {
                fuzzyTargetByFold.set(item.fold, {
                  to: subseqMatches[0].canonical,
                  reason: "abreviatura",
                });
                continue;
              }
            }

            // Regla 3: Typo de 1 edición (Damerau-Levenshtein = 1) en palabras >= 4 letras ("laptp" -> "Laptop")
            if (!stem.includes(" ") && stem.length >= 4) {
              const typoMatches = strongTargets.filter(
                (t) => !t.fold.includes(" ") && damerauLevenshtein(stem, t.fold) === 1
              );
              if (typoMatches.length === 1) {
                fuzzyTargetByFold.set(item.fold, {
                  to: typoMatches[0].canonical,
                  reason: "error tipográfico",
                });
                continue;
              }
            }

            // Regla 4: Variante extendida rara sobre catálogo de 1 sola palabra (ej. "Mouse inalambrico" -> "Mouse")
            if (
              stem.includes(" ") &&
              item.count <= 2 &&
              established.every((t) => !t.fold.includes(" "))
            ) {
              const firstWord = stem.split(" ")[0];
              const baseMatches = strongTargets.filter(
                (t) => t.fold === firstWord && t.count >= Math.max(10, item.count * 10)
              );
              if (baseMatches.length === 1) {
                fuzzyTargetByFold.set(item.fold, {
                  to: baseMatches[0].canonical,
                  reason: "variante extendida",
                });
                continue;
              }
            }
          }
        }

        // Aplicar mapeo canónico + fuzzy y registrar cambios exactos para auditoría
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
          const cur = cell.v;
          const fk = foldKey(cur);
          const fuzzy = fuzzyTargetByFold.get(fk);
          const target = fuzzy ? fuzzy.to : foldCanonical.get(fk);
          if (target && target !== cur) {
            cell.v = target;
            recordNorm(cur, target, fuzzy ? fuzzy.reason : "mayúsculas/acentos");
          }
        }
      }

      // Paso 4d: normalizar nombres propios en MAYÚSCULAS o minúsculas a Título (ej. "LUIS PÉREZ 5" -> "Luis Pérez 5")
      if (isPersonNameCol) {
        for (const ri of dataRowIndices) {
          const cell = grid[ri][ci];
          if (!cell || cell.isEmptyVal || cell.isError || typeof cell.v !== "string") continue;
          const cur = cell.v;
          if (!shouldNormalizeNameCase(cur)) continue;
          const titled = toSpanishTitleCase(cur);
          if (titled && titled !== cur) {
            cell.v = titled;
            recordNorm(cur, titled, "mayúsculas/minúsculas");
          }
        }
      }

      for (const rec of ruleCounts.values()) {
        cleaningStats.catalogNormalizations.push(rec);
      }
    }
  }

  // 11. Construir rows, displayRows, colMeta y detectedTotals (ya con fórmulas evaluadas!)
  const rows = [];
  const displayRows = [];
  const rowExcelNumbers = [];

  const colMeta = {};
  for (const col of columns) {
    colMeta[col] = {
      numCells: 0,
      strCells: 0,
      boolCells: 0,
      excelDateCells: 0,
      excelDateFmt: null,
      excelCurrencyCells: 0,
      excelPercentCells: 0,
      excelNumFmt: null,
      excelErrors: 0,
      uncachedFormulas: 0,
      unresolvedFormulas: 0,
      formulas: 0,
      formulasEvaluated: 0,
      formulasSkippedInvalid: 0,
    };
  }

  const rowQuarantineFlags = []; // Por cada fila en rows: { invalidCols: Set, skippedCols: Set, reasons: string[] }

  for (const ri of dataRowIndices) {
    const rowObj = {};
    const displayObj = {};
    const qFlags = { invalidCols: new Set(), skippedCols: new Set(), reasons: [] };

    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const cell = grid[ri][ci];
      const m = colMeta[colName];

      if (cell?.isInvalidInput) {
        qFlags.invalidCols.add(colName);
        if (cell.invalidReason && !qFlags.reasons.includes(cell.invalidReason)) {
          qFlags.reasons.push(cell.invalidReason);
        }
      }
      if (cell?.skippedInvalidInput) {
        qFlags.skippedCols.add(colName);
      }

      if (!cell || cell.isEmptyVal) {
        rowObj[colName] = "";
        displayObj[colName] = cell?.skippedInvalidInput ? "⚠ Revisar" : "";
        if (cell?.hasFormula && !cell.isError) {
          m.formulas += 1;
          if (cell.skippedInvalidInput) {
            m.formulasSkippedInvalid += 1;
          } else {
            m.uncachedFormulas += 1;
            if (cell.formulaFailed) m.unresolvedFormulas += 1;
          }
        }
        continue;
      }

      rowObj[colName] = cell.v;
      if (cell.hasFormula) {
        m.formulas += 1;
        if (cell.evaluatedLocally) m.formulasEvaluated += 1;
      }

      if (cell.isError) {
        m.excelErrors += 1;
        displayObj[colName] = cell.v;
      } else if (cell.t === "n") {
        m.numCells += 1;
        if (cell.z && cell.z !== "General" && !m.excelNumFmt) {
          m.excelNumFmt = cell.z;
        }
        if (cell.z && isExcelDateFormat(cell.z)) {
          m.excelDateCells += 1;
          if (!m.excelDateFmt) {
            const lower = cell.z.toLowerCase();
            if (/yyyy[-/]mm[-/]dd/.test(lower)) m.excelDateFmt = "YYYY-MM-DD";
            else if (/dd[-/]mm[-/]yy/.test(lower)) m.excelDateFmt = "DD/MM/YYYY";
            else if (/mm[-/]dd[-/]yy/.test(lower)) m.excelDateFmt = "MM/DD/YYYY";
            else m.excelDateFmt = "fecha Excel";
          }
          displayObj[colName] = formatExcelDateDisplay(cell.v);
        } else if (cell.z && /[\$\€\£]|MXN|USD/i.test(cell.z)) {
          m.excelCurrencyCells += 1;
          displayObj[colName] = cell.w || formatNumberDisplay(cell.v, cell.z);
        } else if (cell.z && cell.z.includes("%")) {
          m.excelPercentCells += 1;
          displayObj[colName] = cell.w || formatNumberDisplay(cell.v, cell.z);
        } else {
          displayObj[colName] = cell.w || cell.v;
        }
      } else if (cell.t === "d") {
        m.excelDateCells += 1;
        if (!m.excelDateFmt) m.excelDateFmt = "YYYY-MM-DD";
        displayObj[colName] = cell.v;
      } else if (cell.t === "b") {
        m.boolCells += 1;
        displayObj[colName] = cell.v;
      } else if (cell.t === "s") {
        m.strCells += 1;
        displayObj[colName] = cell.v;
      } else {
        displayObj[colName] = cell.v;
      }
    }
    rows.push(rowObj);
    displayRows.push(displayObj);
    rowExcelNumbers.push(range.s.r + ri + 1);
    rowQuarantineFlags.push(qFlags);
  }

  // Inferir formatos numéricos faltantes (ej. columnas de moneda/porcentaje guardadas como General)
  for (const col of columns) {
    const m = colMeta[col];
    if (m.excelDateCells > 0) {
      if (!m.excelNumFmt) m.excelNumFmt = "dd/mm/yyyy";
      continue;
    }
    if (m.numCells === 0) continue;
    if (!m.excelNumFmt) {
      if (
        colIntent[col] === "percent" ||
        m.excelPercentCells > 0 ||
        PERCENT_COL_NAME_RE.test(col)
      ) {
        m.excelNumFmt = "0.0%";
        if (m.excelPercentCells === 0) m.excelPercentCells = m.numCells;
      } else if (
        colIntent[col] === "currency" ||
        (CURRENCY_COL_NAME_RE.test(col) && !NON_CURRENCY_COL_NAME_RE.test(col))
      ) {
        m.excelNumFmt = "$#,##0.00";
        if (m.excelCurrencyCells === 0) m.excelCurrencyCells = m.numCells;
      }
    }
    // Refrescar displayRows con formato inferido para vista previa limpia
    if (m.excelNumFmt && m.excelNumFmt !== "General") {
      for (let i = 0; i < rows.length; i++) {
        const v = rows[i][col];
        if (typeof v === "number" && Number.isFinite(v)) {
          displayRows[i][col] = formatNumberDisplay(v, m.excelNumFmt);
        }
      }
    }
  }

  // 11b. Calcular columna "Monto MXN" cuando existe tipo de cambio a nivel de hoja (ej. C2)
  //      en tablas de gastos / importes multimoneda que aún no tienen Monto MXN calculado.
  const computedColumns = [];
  if (effectiveExchangeRate?.rate > 0 && rows.length > 0) {
    const existingMxnCol = columns.find((c) =>
      /(monto|importe|total|valor|gasto|egreso)\s*mxn\b|\ben\s*mxn\b/i.test(c.trim())
    );
    const existingMxnPopulated =
      existingMxnCol &&
      rows.some((r) => typeof r[existingMxnCol] === "number" && Number.isFinite(r[existingMxnCol]));

    if (!existingMxnPopulated) {
      const amtCol = columns.find(
        (c) =>
          c !== existingMxnCol &&
          /^(monto|importe|gasto|egreso|costo\s+total|total|valor)(\s+(usd|mxn|orig(inal)?|bruto|neto))?$/i.test(
            c.trim()
          ) &&
          !NON_CURRENCY_COL_NAME_RE.test(c) &&
          (colMeta[c]?.numCells || 0) > 0
      );
      const currCol = columns.find((c) => /^(moneda|divisa|currency|tipo\s*moneda)$/i.test(c.trim()));

      if (amtCol) {
        const amtColIdx = columns.indexOf(amtCol);
        const amtCi = amtColIdx >= 0 ? activeColIndices[amtColIdx] : -1;
        let hasEmbeddedUsd = false;
        let hasAnyEmbeddedCurr = false;
        if (amtCi >= 0) {
          for (const ri of dataRowIndices) {
            const ec = grid[ri]?.[amtCi]?.embeddedCurrency;
            if (ec) {
              hasAnyEmbeddedCurr = true;
              if (ec === "USD") hasEmbeddedUsd = true;
            }
          }
        }
        const hasUsdInCurrCol =
          Boolean(currCol) &&
          rows.some((r) => /^(usd|us\$|d[oó]lar(es)?|dlls?)$/i.test(String(r[currCol] ?? "").trim()));
        const headerIsUsd = /\busd\b|d[oó]lar/i.test(amtCol);
        const tableCtx = `${sheetName || ""} ${tableSectionTitle || ""} ${(titleBanners || []).join(" ")}`;
        const isGastosCtx =
          /(gasto|egreso|expense)/i.test(tableCtx) ||
          (columns.some((c) => /^concepto$/i.test(c.trim())) &&
            columns.some((c) => /^categor[ií]a$/i.test(c.trim())));

        const shouldComputeMxn =
          hasUsdInCurrCol ||
          hasEmbeddedUsd ||
          headerIsUsd ||
          (isGastosCtx && (Boolean(currCol) || hasAnyEmbeddedCurr));

        if (shouldComputeMxn) {
          const targetCol = existingMxnCol || "Monto MXN";
          if (!existingMxnCol) {
            columns.push(targetCol);
            colIntent[targetCol] = "currency";
            colMeta[targetCol] = {
              numCells: 0,
              strCells: 0,
              boolCells: 0,
              excelDateCells: 0,
              excelDateFmt: null,
              excelCurrencyCells: 0,
              excelPercentCells: 0,
              excelNumFmt: "$#,##0.00",
              excelErrors: 0,
              uncachedFormulas: 0,
              unresolvedFormulas: 0,
              formulas: 0,
              formulasEvaluated: 0,
              formulasSkippedInvalid: 0,
            };
          } else {
            colIntent[targetCol] = "currency";
            colMeta[targetCol].excelNumFmt = "$#,##0.00";
          }

          let rowsCalculated = 0;
          let rowsConvertedUsd = 0;
          const rate = effectiveExchangeRate.rate;

          for (let i = 0; i < rows.length; i++) {
            const ri = dataRowIndices[i];
            const amtVal = rows[i][amtCol];
            const qFlags = rowQuarantineFlags[i];

            if (
              typeof amtVal !== "number" ||
              !Number.isFinite(amtVal) ||
              qFlags?.invalidCols?.has(amtCol)
            ) {
              rows[i][targetCol] = "";
              displayRows[i][targetCol] = "";
              qFlags?.skippedCols?.add(targetCol);
              if (!skippedFormulaColsByRow.has(ri)) skippedFormulaColsByRow.set(ri, new Set());
              skippedFormulaColsByRow.get(ri).add(targetCol);
              colMeta[targetCol].formulasSkippedInvalid += 1;
              continue;
            }

            let rowCurr = null;
            if (currCol) {
              const rawCurr = normalizeWhitespace(rows[i][currCol]);
              if (/^(usd|us\$|d[oó]lar(es)?|dlls?)$/i.test(rawCurr)) rowCurr = "USD";
              else if (/^(mxn|mn|mx\$|pesos?)$/i.test(rawCurr)) rowCurr = "MXN";
              else if (!rawCurr || DUBIOUS_PLACEHOLDER_RE.test(rawCurr)) rowCurr = "INVALID";
              else rowCurr = "UNKNOWN";
            } else {
              const emb = amtCi >= 0 ? grid[ri]?.[amtCi]?.embeddedCurrency : null;
              if (emb === "USD" || (!emb && headerIsUsd)) rowCurr = "USD";
              else rowCurr = "MXN";
            }

            if (rowCurr === "INVALID" || rowCurr === "UNKNOWN") {
              rows[i][targetCol] = "";
              displayRows[i][targetCol] = "";
              qFlags?.skippedCols?.add(targetCol);
              if (!skippedFormulaColsByRow.has(ri)) skippedFormulaColsByRow.set(ri, new Set());
              skippedFormulaColsByRow.get(ri).add(targetCol);
              colMeta[targetCol].formulasSkippedInvalid += 1;
              const badCurr = currCol ? normalizeWhitespace(rows[i][currCol]) || "(vacío)" : "(vacío)";
              addInvalidCell(
                ri,
                null,
                currCol || "Moneda",
                badCurr,
                `Moneda no reconocida o faltante ("${badCurr}") para convertir a MXN`
              );
              continue;
            }

            const mxnVal =
              rowCurr === "USD"
                ? Number((amtVal * rate).toFixed(2))
                : Number(amtVal.toFixed(2));
            if (rowCurr === "USD") rowsConvertedUsd += 1;
            rows[i][targetCol] = mxnVal;
            displayRows[i][targetCol] = formatNumberDisplay(mxnVal, "$#,##0.00");
            colMeta[targetCol].numCells += 1;
            colMeta[targetCol].excelCurrencyCells += 1;
            rowsCalculated += 1;
          }

          computedColumns.push({
            col: targetCol,
            sourceCol: amtCol,
            currencyCol: currCol || null,
            exchangeRate: rate,
            cellAddr: effectiveExchangeRate.cellAddr,
            rowsCalculated,
            rowsConvertedUsd,
          });
        }
      }
    }
  }

  // Construir detectedTotals ya con valores evaluados + detección de rangos SUM
  const detectedTotals = summaryRowMeta.map((sm) => {
    const numericValues = {};
    const sumFormulas = {};
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const cell = grid[sm.ri][ci];
      if (!cell || cell.isEmptyVal || cell.isError) continue;
      const parsed = parseNumericValue(cell.v);
      if (parsed !== null) {
        numericValues[columns[k]] = parsed;
      }
      if (cell.isSumFormula && cell.f) {
        sumFormulas[columns[k]] = cell.f;
      }
    }
    return {
      excelRow: sm.excelRow,
      label: sm.label,
      byFormula: sm.byFormula,
      isSumTotalRow: sm.isSumTotalRow,
      isGrandTotal: sm.isGrandTotal,
      numericValues,
      sumFormulas,
    };
  });

  // 12. Cuadre automático inteligente (detecta doble conteo en GRAN TOTAL y totales parciales por rango SUM)
  let reconciliation = null;
  if (excludeTotals && detectedTotals.length > 0 && rows.length > 0) {
    const sumTotals = detectedTotals.filter(
      (t) => t.isSumTotalRow && Object.keys(t.numericValues).length > 0
    );
    const grandTotal =
      [...sumTotals].reverse().find((t) => t.isGrandTotal) ||
      sumTotals[sumTotals.length - 1] ||
      null;
    const blockSubtotals = sumTotals.filter((t) => t !== grandTotal && /sub\s*-?\s*total/i.test(t.label));

    if (grandTotal) {
      // Verificar si la fórmula SUM del Gran Total incluye filas de subtotales intermedios (doble conteo en origen)
      const subtotalExcelRows = new Set(blockSubtotals.map((s) => s.excelRow));
      let grandTotalIncludesSubtotals = false;
      const overlappedSubtotals = [];
      for (const fStr of Object.values(grandTotal.sumFormulas || {})) {
        const ranges = extractSumFormulaRanges(fStr);
        for (const rg of ranges) {
          for (const subRow of subtotalExcelRows) {
            const subR0 = subRow - 1;
            if (subR0 >= rg.r1 && subR0 <= rg.r2 && !overlappedSubtotals.includes(subRow)) {
              overlappedSubtotals.push(subRow);
              grandTotalIncludesSubtotals = true;
            }
          }
        }
      }

      // Si el Gran Total original doble-cuenta subtotales, cuadrar contra la suma de los subtotales de bloque!
      let targetLabel = grandTotal.label;
      let targetRow = grandTotal.excelRow;
      let expectedMap = grandTotal.numericValues;
      let formulaMapByCol = {};
      for (const [c, f] of Object.entries(grandTotal.sumFormulas || {})) {
        formulaMapByCol[c] = [f];
      }
      let doubleCountNote = null;

      if (grandTotalIncludesSubtotals && blockSubtotals.length > 0) {
        const subSums = {};
        formulaMapByCol = {};
        for (const st of blockSubtotals) {
          for (const [col, val] of Object.entries(st.numericValues)) {
            subSums[col] = Number(((subSums[col] || 0) + val).toFixed(4));
          }
          for (const [col, f] of Object.entries(st.sumFormulas || {})) {
            if (!formulaMapByCol[col]) formulaMapByCol[col] = [];
            formulaMapByCol[col].push(f);
          }
        }
        expectedMap = subSums;
        targetLabel = `${blockSubtotals.length} subtotales de bloque`;
        doubleCountNote = `La fila "${grandTotal.label}" (fila ${grandTotal.excelRow}) suma un rango que incluye ${overlappedSubtotals.length} subtotales intermedios (filas ${overlappedSubtotals.join(", ")}), duplicando el monto en el archivo original. El cuadre se verificó contra la suma real de los ${blockSubtotals.length} bloques.`;
      }

      const checkedCols = [];
      let anyPartialRange = false;
      let partialRangeSummary = null;

      for (const [colName, expected] of Object.entries(expectedMap)) {
        // Determinar exactamente qué filas limpias abarca la fórmula SUM de este total (para evitar falsas DIFERENCIAS con totales parciales)
        const formulasForCol = formulaMapByCol[colName] || [];
        const allRanges = [];
        for (const fStr of formulasForCol) {
          allRanges.push(...extractSumFormulaRanges(fStr));
        }

        let targetIndices = null;
        let isPartialRange = false;
        let rangeDesc = null;

        if (allRanges.length > 0) {
          const covered = [];
          for (let i = 0; i < rows.length; i++) {
            const r0 = rowExcelNumbers[i] - 1;
            if (allRanges.some((rg) => r0 >= rg.r1 && r0 <= rg.r2)) {
              covered.push(i);
            }
          }
          if (covered.length > 0 && covered.length < rows.length) {
            targetIndices = covered;
            isPartialRange = true;
            const firstEx = Math.min(...allRanges.map((rg) => rg.r1 + 1));
            const lastEx = Math.max(...allRanges.map((rg) => rg.r2 + 1));
            rangeDesc = `filas ${firstEx}–${lastEx} (${covered.length} de ${rows.length} registros)`;
          }
        } else if (
          !grandTotalIncludesSubtotals &&
          /parcial|sub\s*-?\s*total/i.test(grandTotal.label) &&
          grandTotal.excelRow < rowExcelNumbers[rows.length - 1]
        ) {
          const covered = [];
          for (let i = 0; i < rows.length; i++) {
            if (rowExcelNumbers[i] < grandTotal.excelRow) covered.push(i);
          }
          if (covered.length > 0 && covered.length < rows.length) {
            targetIndices = covered;
            isPartialRange = true;
            const firstEx = rowExcelNumbers[covered[0]];
            const lastEx = rowExcelNumbers[covered[covered.length - 1]];
            rangeDesc = `filas ${firstEx}–${lastEx} (${covered.length} de ${rows.length} registros)`;
          }
        }

        const indicesToSum = targetIndices || rows.map((_, i) => i);
        let actual = 0;
        let validNums = 0;
        for (const idx of indicesToSum) {
          const n = parseNumericValue(rows[idx][colName]);
          if (n !== null) {
            actual += n;
            validNums += 1;
          }
        }
        if (validNums === 0) continue;

        if (isPartialRange) {
          anyPartialRange = true;
          if (!partialRangeSummary) partialRangeSummary = rangeDesc;
        }

        const diff = Number((actual - expected).toFixed(4));
        const tol = Math.max(0.02, Math.abs(expected) * 1e-6);
        checkedCols.push({
          col: colName,
          expected: Number(expected.toFixed(2)),
          actual: Number(actual.toFixed(2)),
          diff: Number(diff.toFixed(2)),
          ok: Math.abs(diff) <= tol,
          isPartialRange,
          rangeDesc,
          coveredRows: indicesToSum.length,
          totalSheetRows: rows.length,
        });
      }
      if (checkedCols.length > 0) {
        const displayLabel =
          anyPartialRange && partialRangeSummary
            ? `${targetLabel} (${partialRangeSummary})`
            : targetLabel;
        reconciliation = {
          checked: true,
          matched: checkedCols.every((c) => c.ok),
          label: displayLabel,
          totalRowExcel: targetRow,
          isPartialRange: anyPartialRange,
          partialRangeNote:
            anyPartialRange && partialRangeSummary
              ? `La referencia "${targetLabel}" (fila ${targetRow}) es un total parcial que solo abarca ${partialRangeSummary}; el cuadre se verificó únicamente contra esas filas y no contra la hoja completa.`
              : null,
          grandTotalIncludesSubtotals,
          doubleCountNote,
          columns: checkedCols,
        };
      }
    }
  }

  // 13. Detección de hallazgos de auditoría SIN borrar filas (Paso 5)
  const auditFindings = {
    quarantinedRows: [],
    duplicateIds: [],
    dubiousValues: [],
    hardcodedOverrides: [],
    catalogMismatches: [],
    formulaErrors: formulaErrorsList,
    emptyAfterCleanCols: [],
    unresolvedFormulaCols: [],
  };

  // 13a. Verificar fórmulas no soportadas (bloqueo de exportación); no bloquear por filas inválidas ya marcadas
  for (const col of columns) {
    const m = colMeta[col];
    let nonEmptyOut = 0;
    for (const r of rows) {
      if (!isEmptyCellVal(r[col])) nonEmptyOut += 1;
    }
    const unexplainedEmpty =
      sourceColHadData[col] > 0 &&
      nonEmptyOut === 0 &&
      (m.formulasSkippedInvalid || 0) === 0;
    if (unexplainedEmpty) {
      auditFindings.emptyAfterCleanCols.push({
        col,
        sourceCells: sourceColHadData[col],
        sourceFormulas: sourceColFormulaCount[col],
      });
    }
    if (m.unresolvedFormulas > 0) {
      const diag = failedFormulaDiagByCol.get(col);
      auditFindings.unresolvedFormulaCols.push({
        col,
        count: m.unresolvedFormulas,
        failedFns: diag ? Array.from(diag.fns) : [],
        sampleFormula: diag?.sampleFormula || null,
      });
    }
  }

  // 13b. Identificar columna ID principal y detectar IDs repetidos (sin borrar; nunca marcar Concepto o Categoría como ID)
  let primaryIdCol =
    columns.find((c) => PRIMARY_ID_COL_RE.test(c.trim()) && !NON_ID_COL_RE.test(c.trim())) || null;
  if (!primaryIdCol && columns.length > 0 && rows.length >= 3) {
    const c0 = columns[0];
    if (!NON_ID_COL_RE.test(c0.trim()) && (colIntent[c0] === "id" || ID_COL_NAME_RE.test(c0.trim()))) {
      const seen0 = new Set();
      let nonEmpty0 = 0;
      for (const r of rows) {
        const v = String(r[c0] ?? "").trim();
        if (v) {
          nonEmpty0 += 1;
          seen0.add(v);
        }
      }
      if (nonEmpty0 > 0 && seen0.size / nonEmpty0 >= 0.7) {
        primaryIdCol = c0;
      }
    }
  }

  // 13b-bis. Registrar filas con datos inválidos cuyas fórmulas (Subtotal/Total) se dejaron sin calcular para revisión
  for (let i = 0; i < dataRowIndices.length; i++) {
    const ri = dataRowIndices[i];
    const invList = invalidCellsByRow.get(ri);
    const skippedSet = skippedFormulaColsByRow.get(ri);
    if ((invList && invList.length > 0) || (skippedSet && skippedSet.size > 0)) {
      const invalidSummary = (invList || [])
        .map((x) => `${x.col}=${x.value}`)
        .join(", ");
      const reasons = Array.from(new Set((invList || []).map((x) => x.reason))).join("; ");
      const skippedCols = skippedSet ? Array.from(skippedSet) : [];
      auditFindings.quarantinedRows.push({
        excelRow: rowExcelNumbers[i],
        id: primaryIdCol ? String(rows[i][primaryIdCol] ?? "") : "",
        invalidFields: invalidSummary || "Dato inválido",
        skippedCols,
        detail: `${reasons || "Dato inválido"}${
          skippedCols.length ? ` → ${skippedCols.join(", ")} sin calcular para revisión` : ""
        }`,
      });
    }
  }

  if (primaryIdCol) {
    const byId = new Map();
    for (let i = 0; i < rows.length; i++) {
      const idVal = String(rows[i][primaryIdCol] ?? "").trim();
      if (!idVal) continue;
      if (!byId.has(idVal)) byId.set(idVal, []);
      byId.get(idVal).push({ rowIdx: i, excelRow: rowExcelNumbers[i], row: rows[i] });
    }
    for (const [idVal, items] of byId.entries()) {
      if (items.length <= 1) continue;
      const firstJson = JSON.stringify(items[0].row);
      const hasDifferences = items.slice(1).some((it) => JSON.stringify(it.row) !== firstJson);
      auditFindings.duplicateIds.push({
        col: primaryIdCol,
        id: idVal,
        count: items.length,
        excelRows: items.map((it) => it.excelRow),
        hasDifferences,
      });
    }
  }

  // 13c. Sobreescrituras manuales en columnas con fórmulas (ej. 8 subtotales escritos a mano) con valor esperado y diferencia
  const dataRowIdxByRi = new Map();
  dataRowIndices.forEach((ri, idx) => dataRowIdxByRi.set(ri, idx));

  if (manualOverrideSpecs.length > 0) {
    for (const spec of manualOverrideSpecs) {
      const i = dataRowIdxByRi.get(spec.ri);
      if (i === undefined) continue;
      let expectedValue = null;
      if (recalculateManualOverrides) {
        const curVal = rows[i]?.[spec.colName];
        if (typeof curVal === "number" && Number.isFinite(curVal)) expectedValue = Number(curVal.toFixed(2));
      } else if (formulaEvaluator) {
        const evalRes = formulaEvaluator.evaluateExpression(spec.expectedFormula, sheetName);
        if (evalRes.ok && !evalRes.isError && !evalRes.invalidInput && typeof evalRes.value === "number") {
          expectedValue = Number(evalRes.value.toFixed(2));
        }
      }
      const diff = expectedValue !== null ? Number((spec.manualValue - expectedValue).toFixed(2)) : null;
      const diffTxt =
        expectedValue !== null
          ? ` (fórmula daría ${formatNumberDisplay(expectedValue, "$#,##0.00")}; dif ${
              diff >= 0 ? "+" : ""
            }${formatNumberDisplay(diff, "$#,##0.00")})`
          : "";
      auditFindings.hardcodedOverrides.push({
        excelRow: rowExcelNumbers[i],
        id: primaryIdCol ? String(rows[i][primaryIdCol] ?? "") : "",
        col: spec.colName,
        value: spec.manualValue,
        expectedValue,
        diff,
        recalculated: Boolean(recalculateManualOverrides),
        detail: recalculateManualOverrides
          ? `Recalculado con fórmula =${spec.expectedFormula} (antes manual ${formatNumberDisplay(
              spec.manualValue,
              "$#,##0.00"
            )})${diffTxt}`
          : `Valor escrito manualmente en columna con fórmula${diffTxt}`,
      });
    }
  } else {
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const fCnt = sourceColFormulaCount[colName] || 0;
      if (rows.length >= 5 && fCnt / rows.length >= 0.7 && fCnt < rows.length) {
        for (let i = 0; i < dataRowIndices.length; i++) {
          const ri = dataRowIndices[i];
          const cell = grid[ri][ci];
          if (cell && !cell.hasFormula && !cell.isEmptyVal && typeof cell.v === "number") {
            auditFindings.hardcodedOverrides.push({
              excelRow: rowExcelNumbers[i],
              id: primaryIdCol ? String(rows[i][primaryIdCol] ?? "") : "",
              col: colName,
              value: cell.v,
              expectedValue: null,
              diff: null,
              recalculated: false,
              detail: "Valor escrito manualmente en una columna calculada con fórmula",
            });
          }
        }
      }
    }
  }

  // 13d. Valores dudosos: texto no numérico en col. numérica, descuentos > 100%, cantidades/existencias <= 0, días fuera de periodo o en cero, montos negativos, placeholders, vacíos críticos
  const sheetContextText = `${sheetName || ""} ${(titleBanners || []).join(" ")}`;
  for (let k = 0; k < activeColIndices.length; k++) {
    const colName = columns[k];
    const m = colMeta[colName];
    const intent = colIntent[colName];
    let nonEmptyCol = 0;
    for (const r of rows) {
      if (!isEmptyCellVal(r[colName])) nonEmptyCol += 1;
    }
    const mostlyPopulated = rows.length >= 5 && nonEmptyCol / rows.length >= 0.9 && nonEmptyCol < rows.length;
    const isQty = QTY_COL_NAME_RE.test(colName);
    const isDays = DAYS_COL_NAME_RE.test(colName.trim());
    const isPct = m.excelPercentCells > 0 || PERCENT_COL_NAME_RE.test(colName);
    const isNumericIntent = intent === "number" || intent === "currency" || intent === "percent";
    const isCurrency =
      (m.excelCurrencyCells > 0 || (CURRENCY_COL_NAME_RE.test(colName) && !NON_CURRENCY_COL_NAME_RE.test(colName))) &&
      !ALLOW_NEG_COL_RE.test(colName);

    // Días por periodo (quincenal <=15, semanal <=7, catorcenal <=14, mensual <=31) inferido por contexto y distribución
    let maxPeriodDays = null;
    let periodDaysLabel = null;
    if (isDays) {
      if (/quincen/i.test(sheetContextText)) {
        maxPeriodDays = 15;
        periodDaysLabel = "quincenal (máx. 15 días)";
      } else if (/catorcen/i.test(sheetContextText)) {
        maxPeriodDays = 14;
        periodDaysLabel = "catorcenal (máx. 14 días)";
      } else if (/seman/i.test(sheetContextText)) {
        maxPeriodDays = 7;
        periodDaysLabel = "semanal (máx. 7 días)";
      } else if (/mensual/i.test(sheetContextText)) {
        maxPeriodDays = 31;
        periodDaysLabel = "mensual (máx. 31 días)";
      } else {
        const posDays = rows
          .map((r) => r[colName])
          .filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0);
        if (posDays.length >= 5) {
          const le7 = posDays.filter((v) => v <= 7).length / posDays.length;
          const le15 = posDays.filter((v) => v <= 15).length / posDays.length;
          if (le7 >= 0.75) {
            maxPeriodDays = 7;
            periodDaysLabel = "de hasta 7 días";
          } else if (le15 >= 0.75) {
            maxPeriodDays = 15;
            periodDaysLabel = "quincenal (máx. 15 días)";
          } else {
            maxPeriodDays = 31;
            periodDaysLabel = "mensual (máx. 31 días)";
          }
        } else {
          maxPeriodDays = 31;
          periodDaysLabel = "de 31 días";
        }
      }
    }

    // Umbral de valor atípico extremo (outlier) para columnas de cantidad/precio (ej. 9999 vs mediana 10)
    let outlierThreshold = null;
    if ((isQty || /^(precio|costo)/i.test(colName.trim())) && rows.length >= 20) {
      const posNums = rows
        .map((r) => r[colName])
        .filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0)
        .sort((a, b) => a - b);
      if (posNums.length >= 20) {
        const median = posNums[Math.floor(posNums.length * 0.5)];
        const p95 = posNums[Math.floor(posNums.length * 0.95)];
        if (median > 0 && p95 > 0) {
          outlierThreshold = Math.max(median * 20, p95 * 10);
        }
      }
    }

    for (let i = 0; i < rows.length; i++) {
      const val = rows[i][colName];
      const excelRow = rowExcelNumbers[i];
      const rowId = primaryIdCol ? String(rows[i][primaryIdCol] ?? "") : "";
      const qFlags = rowQuarantineFlags[i];

      if (isEmptyCellVal(val)) {
        // Si esta celda quedó vacía a propósito por cuarentena de fórmula, ya está reportada en quarantinedRows
        if (qFlags?.skippedCols?.has(colName)) continue;
        if (mostlyPopulated) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: "(vacío)",
            kind: "missing",
            detail: `Dato faltante en columna ${colName}`,
          });
        }
        continue;
      }

      if (typeof val === "string" && isNumericIntent) {
        auditFindings.dubiousValues.push({
          excelRow,
          id: rowId,
          col: colName,
          value: val.trim(),
          kind: "non_numeric_text",
          detail: `Texto no numérico ("${val.trim()}") en columna numérica ${colName} (no se calculó automáticamente)`,
        });
        continue;
      }

      if (typeof val === "string" && DUBIOUS_PLACEHOLDER_RE.test(val.trim())) {
        auditFindings.dubiousValues.push({
          excelRow,
          id: rowId,
          col: colName,
          value: val.trim(),
          kind: "placeholder",
          detail: `Valor dudoso o sin clasificar ("${val.trim()}")`,
        });
        continue;
      }

      if (typeof val === "number" && Number.isFinite(val)) {
        if (isPct && (val > 1 || val < 0)) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "out_of_range_percent",
            detail:
              val > 1 && val <= 100
                ? `Descuento/tasa ${val} (>100%); posiblemente se capturó ${val}% sin dividir entre 100`
                : `Descuento/tasa fuera de rango (${val})`,
          });
        } else if (isDays && val < 0) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "invalid_qty",
            detail: `${colName} negativos (${val})`,
          });
        } else if (isDays && maxPeriodDays !== null && val > maxPeriodDays) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "out_of_period_days",
            detail: `${colName} = ${val} supera el periodo ${periodDaysLabel}; revisar captura`,
          });
        } else if (isDays && val === 0) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "zero_days",
            detail: `${colName} en cero (0); revisar falta, incapacidad o baja`,
          });
        } else if (isQty && val <= 0) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "invalid_qty",
            detail: val < 0 ? `${colName} negativa (${val})` : `${colName} en cero (0)`,
          });
        } else if (outlierThreshold !== null && val > outlierThreshold) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: val,
            kind: "extreme_outlier",
            detail: `Valor atípico extremo (${val.toLocaleString("en-US")}) muy por encima del rango habitual de ${colName}`,
          });
        } else if (isCurrency && val < 0) {
          auditFindings.dubiousValues.push({
            excelRow,
            id: rowId,
            col: colName,
            value: Number(val.toFixed(2)),
            kind: "negative_amount",
            detail: `Importe negativo (${formatNumberDisplay(val, "$#,##0.00")})`,
          });
        }
      }
    }
  }

  // 13e. Inconsistencia cruzada SKU <-> Producto (solo reporta en auditoría, sin sobreescribir)
  const skuCol = columns.find((c) => SKU_COL_RE.test(c.trim()));
  const prodCol = columns.find((c) => PRODUCT_COL_RE.test(c.trim()));
  if (skuCol && prodCol && rows.length >= 10) {
    const skuProdCounts = new Map();
    for (const r of rows) {
      const sku = String(r[skuCol] ?? "").trim();
      const prod = String(r[prodCol] ?? "").trim();
      if (!sku || !prod) continue;
      if (!skuProdCounts.has(sku)) skuProdCounts.set(sku, new Map());
      const pm = skuProdCounts.get(sku);
      pm.set(prod, (pm.get(prod) || 0) + 1);
    }
    const dominantBySku = new Map();
    for (const [sku, pm] of skuProdCounts.entries()) {
      let total = 0;
      let bestProd = "";
      let bestCnt = 0;
      for (const [p, c] of pm.entries()) {
        total += c;
        if (c > bestCnt) {
          bestCnt = c;
          bestProd = p;
        }
      }
      if (total >= 5 && bestCnt / total >= 0.8) {
        dominantBySku.set(sku, bestProd);
      }
    }
    if (dominantBySku.size > 0) {
      for (let i = 0; i < rows.length; i++) {
        const sku = String(rows[i][skuCol] ?? "").trim();
        const prod = String(rows[i][prodCol] ?? "").trim();
        const expected = dominantBySku.get(sku);
        if (expected && prod && prod !== expected) {
          auditFindings.catalogMismatches.push({
            excelRow: rowExcelNumbers[i],
            id: primaryIdCol ? String(rows[i][primaryIdCol] ?? "") : "",
            col: `${prodCol} vs ${skuCol}`,
            value: `${prod} (${sku})`,
            detail: `SKU "${sku}" suele corresponder a "${expected}", pero esta fila dice "${prod}"`,
          });
        }
      }
    }
  }

  if (reconciliation && reconciliation.checked) {
    const hasOutliersOrDays = auditFindings.dubiousValues.some(
      (d) =>
        d.kind === "extreme_outlier" ||
        d.kind === "out_of_period_days" ||
        d.kind === "zero_days"
    );
    const hasCriticalFindings =
      auditFindings.quarantinedRows.length > 0 ||
      hasOutliersOrDays ||
      auditFindings.duplicateIds.length > 0 ||
      auditFindings.hardcodedOverrides.length > 0;
    reconciliation.hasCriticalFindings = hasCriticalFindings;
    reconciliation.statusLabel = !reconciliation.matched
      ? "DIFERENCIA"
      : hasCriticalFindings
        ? "CUADRA CON REFERENCIA (REVISAR HALLAZGOS)"
        : "CUADRA";
    reconciliation.disclaimer = hasCriticalFindings
      ? "El cuadre matemático confirma que la suma coincide con la referencia del archivo origen; no certifica que los datos capturados (atípicos, días fuera de periodo, duplicados, valores manuales o filas inválidas) sean correctos de negocio."
      : null;
  }

  const headerRowExcel = range.s.r + headerStartIdx + 1;
  const headerRowEndExcel = range.s.r + headerEndIdx + 1;
  const totalsExcludedCount = excludeTotals ? detectedTotals.length : 0;
  const repeatedHeadersExcludedCount = excludeTotals ? detectedRepeatedHeaders.length : 0;

  const wasNormalized =
    headerRowExcel > 1 ||
    multiLevelHeader ||
    isSplitTable ||
    mergesResolved > 0 ||
    totalsExcludedCount > 0 ||
    repeatedHeadersExcludedCount > 0 ||
    blankRowsSkipped > 0 ||
    emptyColsTrimmed > 0 ||
    footnotes.length > 0 ||
    formulasEvaluated > 0 ||
    computedColumns.length > 0 ||
    cleaningStats.textDatesConverted > 0 ||
    cleaningStats.textNumbersConverted > 0 ||
    cleaningStats.percentTextsConverted > 0 ||
    cleaningStats.catalogValuesNormalized > 0;

  return {
    columns,
    rows,
    displayRows,
    rowExcelNumbers,
    rowQuarantineFlags,
    rawRows,
    rawRowsIndexed,
    colMeta,
    stats: {
      merges: sliceMergesCount,
      formulas: totalFormulas,
      formulasEvaluated,
      formulasCached,
      formulasSkippedInvalid,
      uncachedFormulas: unresolvedFormulas,
      initialUncachedFormulas,
      unresolvedFormulas,
      excelErrors: totalExcelErrors,
    },
    normMeta: {
      headerRow: headerRowExcel,
      headerRowEnd: headerRowEndExcel,
      multiLevelHeader,
      wasNormalized,
      titleBanners,
      mergesResolved,
      totalsExcluded: totalsExcludedCount,
      repeatedHeadersExcluded: repeatedHeadersExcludedCount,
      blankRowsSkipped,
      emptyColsTrimmed,
      footnotes,
      computedColumns,
      sheetExchangeRate: effectiveExchangeRate || null,
      reconciliation,
      detectedTotals,
      detectedRepeatedHeaders,
      cleaningStats,
      auditFindings,
    },
  };
}

function summarizeSheetActions(sheetName, normMeta, stats, columns, colProfiles = []) {
  const actions = [];
  const nm = normMeta || {};
  const cs = nm.cleaningStats || {};
  const af = nm.auditFindings || {};
  const colCount = (columns || []).length;

  const splitTag =
    nm.tableCount > 1 && nm.sourceSheetName
      ? ` (tabla ${nm.tableIndex + 1} de ${nm.tableCount} separada de la hoja "${nm.sourceSheetName}")`
      : "";

  if (nm.multiLevelHeader && nm.headerRowEnd > nm.headerRow) {
    actions.push(
      `Tabla "${sheetName}"${splitTag}: encabezados multi-nivel en filas ${nm.headerRow}–${nm.headerRowEnd} aplanados a ${colCount} columnas limpias.`
    );
  } else if ((nm.headerRow || 1) > 1) {
    actions.push(
      `Tabla "${sheetName}"${splitTag}: encabezado detectado en fila ${nm.headerRow} (${colCount} columnas).`
    );
  } else {
    actions.push(`Tabla "${sheetName}"${splitTag}: tabla estructurada desde fila 1 (${colCount} columnas).`);
  }

  for (const cc of nm.computedColumns || []) {
    actions.push(
      `Tabla "${sheetName}": columna "${cc.col}" calculada a partir de "${cc.sourceCol}" usando tipo de cambio de ${cc.cellAddr} ($${cc.exchangeRate}) en ${cc.rowsCalculated} fila(s)${
        cc.rowsConvertedUsd > 0 ? ` (${cc.rowsConvertedUsd} convertidas desde USD)` : ""
      }.`
    );
  }

  if ((nm.titleBanners?.length || 0) > 0) {
    actions.push(
      `Hoja "${sheetName}": ${nm.titleBanners.length} fila(s) de título/banner eliminadas arriba de la tabla.`
    );
  }
  if ((stats?.merges || 0) > 0) {
    actions.push(
      `Hoja "${sheetName}": ${stats.merges} celda(s) combinada(s) eliminadas${
        nm.mergesResolved > 0 ? ` (${nm.mergesResolved} propagadas en encabezados/jerarquías)` : ""
      }.`
    );
  }

  // Fórmulas: distinguir entre calculadas localmente, en caché, omitidas por datos inválidos y no resueltas
  if ((stats?.formulas || 0) > 0) {
    const preservedFmts = Array.from(
      new Set(
        (colProfiles || [])
          .filter((cp) => cp.type === "moneda" || cp.type === "fecha" || cp.type === "porcentaje")
          .map((cp) =>
            cp.type === "moneda"
              ? "moneda ($#,##0.00)"
              : cp.type === "fecha"
                ? "fecha (dd/mm/yyyy)"
                : "porcentaje (%)"
          )
      )
    );
    const evalCount = stats.formulasEvaluated || 0;
    const cachedCount = stats.formulasCached || 0;
    const skippedCount = stats.formulasSkippedInvalid || 0;
    const failedCount = stats.unresolvedFormulas || 0;
    const detailParts = [];
    if (evalCount > 0) detailParts.push(`${evalCount.toLocaleString()} calculadas localmente (sin caché previo)`);
    if (cachedCount > 0) detailParts.push(`${cachedCount.toLocaleString()} con valor en caché`);
    if (skippedCount > 0)
      detailParts.push(
        `${skippedCount.toLocaleString()} sin calcular en ${af.quarantinedRows?.length || 0} fila(s) con datos inválidos para revisión`
      );
    if (failedCount > 0) detailParts.push(`${failedCount.toLocaleString()} NO pudieron calcularse`);
    actions.push(
      `Hoja "${sheetName}": ${stats.formulas.toLocaleString()} fórmula(s) procesadas (${detailParts.join(", ")})${
        preservedFmts.length ? ` conservando formato de ${preservedFmts.join(", ")}` : ""
      }.`
    );
  }

  // Filas no-registro eliminadas (subtotales, totales, encabezados repetidos)
  const totalNonOrder = (nm.totalsExcluded || 0) + (nm.repeatedHeadersExcluded || 0);
  if (totalNonOrder > 0) {
    const parts = [];
    if ((nm.totalsExcluded || 0) > 0) {
      const labels = (nm.detectedTotals || [])
        .map((t) => t.label)
        .filter(Boolean)
        .slice(0, 6)
        .join(", ");
      parts.push(`${nm.totalsExcluded} fila(s) resumen (${labels || "Totales"})`);
    }
    if ((nm.repeatedHeadersExcluded || 0) > 0) {
      const rRows = (nm.detectedRepeatedHeaders || []).map((h) => h.excelRow).join(", ");
      parts.push(`${nm.repeatedHeadersExcluded} encabezado(s) repetido(s) (filas ${rRows})`);
    }
    const recText = nm.reconciliation?.checked
      ? nm.reconciliation.matched
        ? ` · Cuadre exacto verificado contra "${nm.reconciliation.label}".`
        : ` · Revisar diferencia contra "${nm.reconciliation.label}".`
      : "";
    actions.push(`Hoja "${sheetName}": ${totalNonOrder} fila(s) no-registro separadas: ${parts.join(" y ")}${recText}`);
  }

  // Conversión de texto a fechas y números
  const convParts = [];
  if ((cs.textDatesConverted || 0) > 0) convParts.push(`${cs.textDatesConverted} fecha(s) en texto`);
  if ((cs.percentTextsConverted || 0) > 0) convParts.push(`${cs.percentTextsConverted} porcentaje(s) en texto`);
  if ((cs.textNumbersConverted || 0) > 0) {
    const sub = [];
    if ((cs.currencyTextsConverted || 0) > 0) sub.push(`${cs.currencyTextsConverted} con moneda`);
    if ((cs.writtenNumbersConverted || 0) > 0) sub.push(`${cs.writtenNumbersConverted} en palabras`);
    convParts.push(
      `${cs.textNumbersConverted} número(s) en texto${sub.length ? ` (${sub.join(", ")})` : ""}`
    );
  }
  if (convParts.length > 0) {
    actions.push(`Hoja "${sheetName}": texto convertido a valores nativos: ${convParts.join(", ")}.`);
  }

  // Normalización de catálogos y nombres
  if ((cs.catalogValuesNormalized || 0) > 0 || (cs.whitespaceTrimmed || 0) > 0) {
    const examples = (cs.catalogNormalizations || [])
      .slice(0, 6)
      .map((n) => `"${n.from}" → "${n.to}" (${n.count})`)
      .join(", ");
    actions.push(
      `Hoja "${sheetName}": catálogos y nombres normalizados (${cs.catalogValuesNormalized || 0} valores unificados, ${
        cs.whitespaceTrimmed || 0
      } espacios corregidos${examples ? `: ${examples}` : ""}).`
    );
  }

  // Hallazgos marcados en auditoría SIN borrar
  const flagParts = [];
  if ((af.duplicateIds?.length || 0) > 0) flagParts.push(`${af.duplicateIds.length} ID(s) repetido(s)`);
  if ((af.hardcodedOverrides?.length || 0) > 0)
    flagParts.push(`${af.hardcodedOverrides.length} celda(s) sobreescritas a mano en columna con fórmula`);
  if ((af.dubiousValues?.length || 0) > 0) flagParts.push(`${af.dubiousValues.length} valor(es) dudoso(s)/vacío(s)`);
  if ((af.catalogMismatches?.length || 0) > 0)
    flagParts.push(`${af.catalogMismatches.length} cruce(s) Producto/SKU atípico(s)`);
  if (flagParts.length > 0) {
    actions.push(
      `Hoja "${sheetName}": marcados en Auditoría (sin borrar filas): ${flagParts.join(", ")}.`
    );
  }

  const extra = [];
  if ((nm.blankRowsSkipped || 0) > 0) extra.push(`${nm.blankRowsSkipped} fila(s) en blanco`);
  if ((nm.emptyColsTrimmed || 0) > 0) extra.push(`${nm.emptyColsTrimmed} columna(s) vacía(s)`);
  if ((nm.footnotes?.length || 0) > 0) extra.push(`${nm.footnotes.length} nota(s) al pie`);
  if (extra.length > 0) {
    actions.push(`Hoja "${sheetName}": se recortaron ${extra.join(", ")}.`);
  }

  return actions;
}

/**
 * Construye un plan determinístico 100% local (0 llamadas a la IA) usando el archivo COMPLETO
 * para que los conteos, alertas y gráficas anunciadas coincidan 100% con el Excel exportado.
 */
export function buildLocalCleanPlan(
  activeFile,
  {
    includeAuditSheet = true,
    includeCharts = true,
    recalculateManualOverrides = false,
    chartOptions = { excludeOutliers: true, excludeCancelled: true, dedupeIdentical: false },
  } = {}
) {
  if (!activeFile?.schema?.sheets?.length) return null;
  const baseName = String(activeFile.name || "reporte").replace(/\.(xlsx|xls|csv)$/i, "");
  const outFilename = `${baseName}_limpio.xlsx`;

  let fullSheetsForCharts = null;
  const blockingIssues = [];
  if (activeFile.bytes && activeFile.bytes.length > 0) {
    try {
      const srcWb = XLSX.read(activeFile.bytes, {
        type: "array",
        cellFormula: true,
        cellNF: true,
        sheetStubs: true,
      });
      const usedPlanNames = new Set();
      fullSheetsForCharts = [];
      for (const sheetName of srcWb.SheetNames) {
        const wsSrc = srcWb.Sheets[sheetName];
        const ov = activeFile.sheetOverrides?.[sheetName] || {};
        const tables = normalizeWorksheetTables(wsSrc, {
          headerRowOverride:
            typeof ov.headerRowOverride === "number" && ov.headerRowOverride >= 1
              ? ov.headerRowOverride
              : null,
          excludeTotals: ov.excludeTotals !== undefined ? Boolean(ov.excludeTotals) : true,
          recalculateManualOverrides: Boolean(recalculateManualOverrides),
          workbook: srcWb,
          sheetName,
        });
        for (const t of tables) {
          const { norm } = t;
          let tName = t.tableName;
          if (usedPlanNames.has(tName.toLowerCase())) {
            let n = 2;
            while (usedPlanNames.has(`${tName.slice(0, 23)}_${n}`.toLowerCase())) n += 1;
            tName = `${tName.slice(0, 23)}_${n}`;
          }
          usedPlanNames.add(tName.toLowerCase());
          const af = norm.normMeta.auditFindings || {};
          if (af.emptyAfterCleanCols?.length > 0) {
            blockingIssues.push(
              `Hoja "${tName}": columna(s) vacía(s) tras procesar [${af.emptyAfterCleanCols
                .map((x) => x.col)
                .join(", ")}].`
            );
          }
          if (af.unresolvedFormulaCols?.length > 0) {
            blockingIssues.push(
              `Hoja "${tName}": fórmulas no soportadas sin valor en caché en [${af.unresolvedFormulaCols
                .map((x) => {
                  const detail = x.failedFns?.length
                    ? ` — no soportado: ${x.failedFns.join(", ")}`
                    : x.sampleFormula
                      ? ` — ej. ${x.sampleFormula}`
                      : "";
                  return `${x.col} (${x.count}${detail})`;
                })
                .join(", ")}].`
            );
          }
          fullSheetsForCharts.push({
            sheetName: tName,
            sourceSheetName: sheetName,
            columns: norm.columns,
            rows: norm.rows,
            colMeta: norm.colMeta,
            normMeta: norm.normMeta,
            rowExcelNumbers: norm.rowExcelNumbers,
            auditFindings: norm.normMeta.auditFindings,
            stats: norm.stats,
          });
        }
      }
    } catch {
      fullSheetsForCharts = null;
    }
  }

  const joins = [];
  const sheets = [];
  const previewSheetsForCharts = [];
  let totalCleanRows = 0;
  let totalFormulas = 0;
  let totalFormulasEvaluated = 0;
  let totalMerges = 0;
  let totalNonOrderRows = 0;
  let overrideCount = 0;
  let overrideTotalDiff = 0;

  const planEntries = fullSheetsForCharts
    ? fullSheetsForCharts.map((full, idx) => ({
        s: activeFile.schema.sheets[idx] || null,
        full,
      }))
    : activeFile.schema.sheets.map((s) => ({ s, full: null }));

  for (const { s, full } of planEntries) {
    const entryName = full ? full.sheetName : s.sheetName;
    const rowCount = full ? full.rows.length : s.profile?.totalRows ?? s.totalRowsReal ?? 0;
    const stats = full
      ? full.stats
      : {
          merges: s.merges,
          formulas: s.formulas,
          formulasEvaluated: s.formulasEvaluated,
          formulasCached: s.formulasCached,
          unresolvedFormulas: s.unresolvedFormulas,
        };
    const normMeta = full ? full.normMeta : s.normMeta;
    const cols = full ? full.columns : s.columns;

    totalCleanRows += rowCount;
    totalFormulas += stats.formulas || 0;
    totalFormulasEvaluated += stats.formulasEvaluated || 0;
    totalMerges += stats.merges || 0;
    totalNonOrderRows += (normMeta?.totalsExcluded || 0) + (normMeta?.repeatedHeadersExcluded || 0);

    for (const h of normMeta?.auditFindings?.hardcodedOverrides || []) {
      overrideCount += 1;
      if (typeof h.diff === "number") overrideTotalDiff += h.diff;
    }

    const sheetActions = summarizeSheetActions(
      entryName,
      normMeta,
      stats,
      cols,
      s?.profile?.colProfiles || []
    );
    joins.push(...sheetActions);

    const cleanBase = String(entryName || "Datos").replace(/[\*\?\:\/\\\[\]]/g, "_").slice(0, 28) || "Datos";
    sheets.push({
      name: `${cleanBase}_v4`,
      description: `${rowCount.toLocaleString()} filas limpias · ${cols.length} columnas · fechas, números, catálogos y fórmulas normalizados`,
    });

    if (full) {
      previewSheetsForCharts.push({
        sheetName: full.sheetName,
        columns: full.columns,
        rows: full.rows,
        colMeta: full.colMeta,
        auditFindings: full.auditFindings,
        rowExcelNumbers: full.rowExcelNumbers,
      });
    } else if (s) {
      const colMeta = {};
      const sampleLen = s.previewRows?.length || 1;
      for (const cp of s.profile?.colProfiles || []) {
        colMeta[cp.name] = {
          excelDateCells: cp.type === "fecha" ? sampleLen : 0,
          excelCurrencyCells: cp.type === "moneda" ? sampleLen : 0,
          excelPercentCells: cp.type === "porcentaje" ? sampleLen : 0,
          excelNumFmt: cp.type === "moneda" ? "$#,##0.00" : cp.type === "porcentaje" ? "0.0%" : null,
        };
      }
      previewSheetsForCharts.push({
        sheetName: s.sheetName,
        columns: s.columns || [],
        rows: s.previewRows || [],
        colMeta,
      });
    }
  }

  let planCharts = [];
  let chartScopeSummary = null;
  if (includeCharts) {
    const { charts: autoCharts, scopeSummary } = buildAutoChartsWithMeta(
      previewSheetsForCharts,
      3,
      chartOptions
    );
    chartScopeSummary = scopeSummary;
    if (autoCharts.length > 0) {
      planCharts = autoCharts.map((c) => ({
        type: c.type === "line" ? "Líneas" : "Barras",
        title: c.title,
        sheet: "Graficas",
        sourceSheet: c.sourceSheet || null,
      }));
      const scopeDesc = scopeSummary?.isMultiSheet
        ? `${scopeSummary.bySheet.map((b) => `${b.sheetName} (${b.metricCol})`).join(" + ")}`
        : scopeSummary
          ? `${scopeSummary.includedRows.toLocaleString()} filas activas (${scopeSummary.metricCol})`
          : "datos limpios";
      sheets.push({
        name: "Graficas",
        description: `${autoCharts.length} gráfica(s) sobre ${scopeDesc} + tablas resumen con =SUM(...)`,
      });
    }
  }

  if (includeAuditSheet) {
    sheets.push({
      name: "Auditoria",
      description:
        "Huellas SHA-256, cuadre contra referencia (con contexto), filas inválidas, duplicados, overrides y normalizaciones",
    });
  }

  const parts = [];
  if (totalFormulas > 0) {
    parts.push(
      totalFormulasEvaluated > 0
        ? `${totalFormulasEvaluated.toLocaleString()} fórmulas calculadas localmente`
        : `${totalFormulas.toLocaleString()} fórmulas convertidas a valores`
    );
  }
  if (totalNonOrderRows > 0) parts.push(`${totalNonOrderRows} filas no-registro separadas`);
  if (totalMerges > 0) parts.push(`${totalMerges} celdas combinadas`);

  const summary = `Limpieza integral 100% local (sin IA) de "${activeFile.name}": ${totalCleanRows.toLocaleString()} registros limpios en ${planEntries.length} tabla(s)${
    parts.length ? ` (${parts.join(", ")})` : ""
  }, con auditoría completa de duplicados y valores dudosos.`;

  return {
    isLocalClean: true,
    sourceFileName: activeFile.name,
    summary,
    joins,
    mappings: [],
    sheets,
    charts: planCharts,
    chartScopeSummary,
    overrideSummary: {
      count: overrideCount,
      totalDiff: Number(overrideTotalDiff.toFixed(2)),
      recalculated: Boolean(recalculateManualOverrides),
    },
    blockingIssues,
    filename: outFilename,
  };
}

/**
 * Exporta todas las hojas (y tablas separadas dentro de una misma hoja) ya normalizadas a un .xlsx limpio:
 * - Detecta múltiples tablas en una hoja y crea una hoja independiente para cada tabla.
 * - Calcula fórmulas sin valor en caché en coordenadas originales y BLOQUEA la exportación
 *   solo por fórmulas no soportadas (no por datos inválidos ya marcados).
 * - Elimina encabezados repetidos, subtotales, totales, banners y celdas combinadas.
 * - Convierte fechas y números en texto (incluidos montos con divisa y %) y normaliza códigos/catálogos.
 * - Adjunta hoja Graficas (100% consistente con el Plan) y hoja Auditoria con duplicados y valores dudosos.
 */
export async function exportCleanWorkbookXlsx(
  fileName,
  buffer,
  sheetOverrides = {},
  {
    includeAuditSheet = false,
    includeCharts = false,
    isAnonymized = false,
    recalculateManualOverrides = false,
    chartOptions = { excludeOutliers: true, excludeCancelled: true, dedupeIdentical: false },
  } = {}
) {
  const mod = await import("exceljs");
  const ExcelJS = mod.default || mod;

  const inputSha256 = await computeSha256Hex(buffer);
  const executedAt = new Date().toISOString();

  const srcWb = XLSX.read(buffer, {
    type: "array",
    cellFormula: true,
    cellNF: true,
    sheetStubs: true,
  });

  // Paso previo: normalizar todas las hojas/tablas y verificar bloqueos ANTES de generar el archivo final
  const normBySheet = [];
  const blockingErrors = [];
  const usedTableNames = new Set();

  for (const srcSheetName of srcWb.SheetNames) {
    const wsSrc = srcWb.Sheets[srcSheetName];
    const override = sheetOverrides?.[srcSheetName] || {};
    const excludeTotals = override.excludeTotals !== undefined ? Boolean(override.excludeTotals) : true;
    const headerRowOverride =
      typeof override.headerRowOverride === "number" && override.headerRowOverride >= 1
        ? override.headerRowOverride
        : null;

    const tables = normalizeWorksheetTables(wsSrc, {
      headerRowOverride,
      excludeTotals,
      recalculateManualOverrides: Boolean(recalculateManualOverrides),
      workbook: srcWb,
      sheetName: srcSheetName,
    });

    for (const t of tables) {
      let tableName = t.tableName;
      if (usedTableNames.has(tableName.toLowerCase())) {
        let n = 2;
        while (usedTableNames.has(`${tableName.slice(0, 23)}_${n}`.toLowerCase())) n += 1;
        tableName = `${tableName.slice(0, 23)}_${n}`;
      }
      usedTableNames.add(tableName.toLowerCase());
      const { norm } = t;
      normBySheet.push({ sheetName: tableName, sourceSheetName: srcSheetName, norm });

      const af = norm.normMeta.auditFindings || {};
      if (af.emptyAfterCleanCols?.length > 0) {
        const colsStr = af.emptyAfterCleanCols
          .map((c) => `"${c.col}" (${c.sourceCells} celdas origen${c.sourceFormulas ? `, ${c.sourceFormulas} fórmulas` : ""})`)
          .join(", ");
        blockingErrors.push(
          `Hoja "${tableName}": columna(s) quedaron completamente vacías tras el procesamiento: ${colsStr}.`
        );
      }
      if (af.unresolvedFormulaCols?.length > 0) {
        const colsStr = af.unresolvedFormulaCols
          .map((c) => {
            const detail = c.failedFns?.length
              ? ` — no soportado: ${c.failedFns.join(", ")}`
              : c.sampleFormula
                ? ` — ej. ${c.sampleFormula}`
                : "";
            return `"${c.col}" (${c.count}${detail})`;
          })
          .join(", ");
        blockingErrors.push(
          `Hoja "${tableName}": hay fórmulas no soportadas sin valor en caché en ${colsStr}.`
        );
      }
    }
  }

  if (blockingErrors.length > 0) {
    throw new Error(
      `Exportación bloqueada para evitar pérdida de datos: ${blockingErrors.join(" ")}`
    );
  }

  const outWb = new ExcelJS.Workbook();
  outWb.created = new Date();
  let totalRows = 0;

  const normalizedSheets = [];
  const auditInputs = [];
  const auditOutputs = [];
  const auditChecksums = [];
  const auditNotes = [];
  const auditWarnings = [];
  let reconciliationDisclaimer = null;
  const aggregatedFindings = {
    quarantinedRows: [],
    duplicateIds: [],
    dubiousValues: [],
    hardcodedOverrides: [],
    catalogMismatches: [],
    formulaErrors: [],
    catalogNormalizations: [],
  };

  for (const { sheetName, norm } of normBySheet) {
    const cleanBase = String(sheetName || "Datos").replace(/[\*\?\:\/\\\[\]]/g, "_").slice(0, 28) || "Datos";
    const safeName = `${cleanBase}_v4`;
    const wsOut = outWb.addWorksheet(safeName);

    const colProfilesLike = norm.columns.map((col) => {
      const m = norm.colMeta?.[col] || {};
      const type =
        m.excelDateCells > 0
          ? "fecha"
          : m.excelCurrencyCells > 0
            ? "moneda"
            : m.excelPercentCells > 0
              ? "porcentaje"
              : "texto";
      return { name: col, type };
    });
    auditNotes.push(...summarizeSheetActions(sheetName, norm.normMeta, norm.stats, norm.columns, colProfilesLike));

    const af = norm.normMeta.auditFindings || {};
    const cs = norm.normMeta.cleaningStats || {};
    for (const d of af.quarantinedRows || []) aggregatedFindings.quarantinedRows.push({ sheet: sheetName, ...d });
    for (const d of af.duplicateIds || []) aggregatedFindings.duplicateIds.push({ sheet: sheetName, ...d });
    for (const d of af.dubiousValues || []) aggregatedFindings.dubiousValues.push({ sheet: sheetName, ...d });
    for (const d of af.hardcodedOverrides || []) aggregatedFindings.hardcodedOverrides.push({ sheet: sheetName, ...d });
    for (const d of af.catalogMismatches || []) aggregatedFindings.catalogMismatches.push({ sheet: sheetName, ...d });
    for (const d of af.formulaErrors || []) aggregatedFindings.formulaErrors.push({ sheet: sheetName, ...d });
    for (const d of cs.catalogNormalizations || []) aggregatedFindings.catalogNormalizations.push({ sheet: sheetName, ...d });

    if (af.quarantinedRows?.length > 0) {
      auditWarnings.push(
        `Hoja "${sheetName}": ${af.quarantinedRows.length} fila(s) tienen datos inválidos (ej. texto no numérico, cantidad/existencia negativa o vacía, precio vacío o descuento >100%); sus importes se dejaron sin calcular y resaltados para revisión.`
      );
    }
    if (af.duplicateIds?.length > 0) {
      auditWarnings.push(
        `Hoja "${sheetName}": ${af.duplicateIds.length} ID(s) repetido(s) detectados (conservados sin borrar; revisa pestaña Auditoría).`
      );
    }
    if (af.dubiousValues?.length > 0) {
      auditWarnings.push(
        `Hoja "${sheetName}": ${af.dubiousValues.length} valor(es) dudoso(s) o faltante(s) marcados en Auditoría sin modificar ni borrar filas.`
      );
    }
    if (af.hardcodedOverrides?.length > 0) {
      auditWarnings.push(
        recalculateManualOverrides
          ? `Hoja "${sheetName}": ${af.hardcodedOverrides.length} celda(s) manuales fueron recalculadas con la fórmula de la columna por elección del usuario.`
          : `Hoja "${sheetName}": ${af.hardcodedOverrides.length} celda(s) tienen valores escritos a mano dentro de una columna con fórmula (conservados; puedes activar recalcular en el plan).`
      );
    }
    if (af.catalogMismatches?.length > 0) {
      auditWarnings.push(
        `Hoja "${sheetName}": ${af.catalogMismatches.length} fila(s) con combinación atípica Producto/SKU (revisar en Auditoría).`
      );
    }
    if (norm.normMeta.reconciliation?.doubleCountNote) {
      auditWarnings.push(`Hoja "${sheetName}": ${norm.normMeta.reconciliation.doubleCountNote}`);
    }
    if (norm.normMeta.reconciliation?.partialRangeNote) {
      auditNotes.push(`Hoja "${sheetName}": ${norm.normMeta.reconciliation.partialRangeNote}`);
    }
    if (norm.normMeta.reconciliation?.disclaimer && !reconciliationDisclaimer) {
      reconciliationDisclaimer = norm.normMeta.reconciliation.disclaimer;
    }

    // Sumas numéricas por columna para auditoría
    const numericSums = {};
    for (const col of norm.columns) {
      const m = norm.colMeta?.[col] || {};
      if (m.excelDateCells > 0) continue;
      let sum = 0;
      let count = 0;
      for (const r of norm.rows) {
        const v = r[col];
        if (typeof v === "number" && Number.isFinite(v)) {
          sum += v;
          count += 1;
        }
      }
      if (count > 0) numericSums[col] = Number(sum.toFixed(2));
    }

    auditInputs.push({
      file: fileName,
      sheet: sheetName,
      rows: norm.rows.length,
      columns: norm.columns,
      numericSums,
      sha256: inputSha256,
      sizeBytes: buffer?.length || 0,
      isAnonymized: Boolean(isAnonymized),
    });
    auditOutputs.push({
      sheetName: safeName,
      rows: norm.rows.length,
      columns: norm.columns,
      numericSums,
      formulaCells: 0,
    });

    if (norm.normMeta.reconciliation?.checked) {
      const rec = norm.normMeta.reconciliation;
      for (const c of rec.columns) {
        const rangeTag = c.isPartialRange && c.rangeDesc ? ` — ${c.rangeDesc}` : "";
        auditChecksums.push({
          column: `${sheetName}: ${c.col}${rangeTag}`,
          inputSum: c.expected,
          outputSum: c.actual,
          diff: c.diff,
          matched: c.ok,
          isPartialRange: Boolean(c.isPartialRange),
          hasCriticalFindings: Boolean(rec.hasCriticalFindings),
          statusLabel: !c.ok
            ? "DIFERENCIA"
            : rec.hasCriticalFindings
              ? "CUADRA CON REFERENCIA (REVISAR HALLAZGOS)"
              : "CUADRA",
        });
      }
      if (!rec.matched) {
        auditWarnings.push(`Hoja "${sheetName}": revisa diferencia contra "${rec.label}" (fila ${rec.totalRowExcel}).`);
      }
    }

    if (norm.columns.length === 0) continue;

    // Mapear celdas atípicas extremas, días fuera de periodo, ceros y placeholders para resaltado visual en la hoja de datos
    const idxByExcelRow = new Map();
    (norm.rowExcelNumbers || []).forEach((er, idx) => idxByExcelRow.set(er, idx));
    const outlierCellKeys = new Set();
    const placeholderCellKeys = new Set();
    for (const d of af.dubiousValues || []) {
      const rIdx = idxByExcelRow.get(d.excelRow);
      if (rIdx === undefined) continue;
      if (d.kind === "extreme_outlier" || d.kind === "out_of_period_days") {
        outlierCellKeys.add(`${rIdx}|${d.col}`);
      } else if (d.kind === "placeholder" || d.kind === "zero_days") {
        placeholderCellKeys.add(`${rIdx}|${d.col}`);
      }
    }

    // Fila 1: encabezados limpios
    const headerRow = wsOut.addRow(norm.columns);
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });

    const colWidths = norm.columns.map((c) => Math.max(12, Math.min(38, String(c).length + 4)));
    const reviewFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    const outlierFill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };

    // Filas de datos (valores puros + formato preservado + resaltado visual en inválidos/atípicos/dudosos)
    for (let rIdx = 0; rIdx < norm.rows.length; rIdx++) {
      const rowObj = norm.rows[rIdx];
      const dispObj = norm.displayRows?.[rIdx] || rowObj;
      const qFlags = norm.rowQuarantineFlags?.[rIdx];
      const values = norm.columns.map((col) => {
        const val = rowObj[col];
        const meta = norm.colMeta?.[col];
        if (val === "" || val === null || val === undefined) return null;
        if (meta?.excelDateCells > 0 && typeof val === "number") {
          return excelSerialToUtcDate(val) || val;
        }
        return val;
      });
      const addedRow = wsOut.addRow(values);
      totalRows += 1;

      norm.columns.forEach((col, cIdx) => {
        const val = rowObj[col];
        const disp = dispObj[col];
        const meta = norm.colMeta?.[col];
        const cell = addedRow.getCell(cIdx + 1);

        const dispLen = String(disp ?? val ?? "").length;
        if (dispLen + 3 > colWidths[cIdx]) {
          colWidths[cIdx] = Math.min(40, dispLen + 3);
        }

        const key = `${rIdx}|${col}`;
        if (outlierCellKeys.has(key)) {
          cell.fill = outlierFill;
        } else if (
          (qFlags && (qFlags.invalidCols?.has(col) || qFlags.skippedCols?.has(col))) ||
          placeholderCellKeys.has(key)
        ) {
          cell.fill = reviewFill;
        }

        if (val === "" || val === null || val === undefined) return;

        if (meta?.excelDateCells > 0 && (cell.value instanceof Date || typeof val === "number")) {
          cell.numFmt = meta.excelNumFmt || "dd/mm/yyyy";
        } else if (typeof val === "number" && meta?.excelNumFmt) {
          cell.numFmt = meta.excelNumFmt;
        } else if (typeof val === "string" && /^0\d{2,}$/.test(val.trim())) {
          cell.numFmt = "@";
        }
      });
    }

    normalizedSheets.push({
      sheetName: safeName,
      columns: norm.columns,
      rows: norm.rows,
      colMeta: norm.colMeta,
      auditFindings: norm.normMeta.auditFindings,
      rowExcelNumbers: norm.rowExcelNumbers,
    });

    wsOut.views = [{ state: "frozen", ySplit: 1 }];
    wsOut.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: Math.max(1, norm.rows.length + 1), column: norm.columns.length },
    };
    colWidths.forEach((w, idx) => {
      wsOut.getColumn(idx + 1).width = w;
    });
  }

  const baseName = String(fileName || "tabla").replace(/\.(xlsx|xls|csv)$/i, "");
  const outName = `${baseName}_limpio.xlsx`;
  const primaryInRows = auditInputs[0]?.rows ?? totalRows;
  const primaryOutRows = auditOutputs[0]?.rows ?? totalRows;

  // Adjuntar hoja Graficas con alcance/exclusiones por hoja, tablas resumen (=SUM) y gráficas PNG embebidas
  let generatedCharts = [];
  let chartScopeSummary = null;
  let chartFormulaCells = 0;
  if (includeCharts) {
    const built = buildAutoChartsWithMeta(normalizedSheets, 3, chartOptions);
    generatedCharts = built.charts;
    chartScopeSummary = built.scopeSummary;
    if (generatedCharts.length > 0) {
      appendChartsWorksheet(outWb, generatedCharts, chartScopeSummary);
      chartFormulaCells = generatedCharts.length;
      const scopeDesc = chartScopeSummary?.isMultiSheet
        ? ` (${chartScopeSummary.bySheet
            .map(
              (b) =>
                `${b.sheetName}: ${b.metricCol} ${formatNumberDisplay(b.includedTotal, b.numFmt)} en ${b.includedRows} filas`
            )
            .join(" · ")})`
        : chartScopeSummary
          ? ` sobre ${chartScopeSummary.includedRows} filas activas (${formatNumberDisplay(
              chartScopeSummary.includedTotal,
              chartScopeSummary.numFmt
            )})`
          : "";
      auditNotes.push(
        `Hoja "Graficas": ${generatedCharts.length} gráfica(s) generadas automáticamente${scopeDesc} [${generatedCharts
          .map((c) => c.title)
          .join(", ")}].`
      );
      const scopeItems = chartScopeSummary?.isMultiSheet
        ? chartScopeSummary.bySheet
        : chartScopeSummary
          ? [chartScopeSummary]
          : [];
      for (const sc of scopeItems) {
        const sPrefix = chartScopeSummary?.isMultiSheet && sc.sheetName ? `${sc.sheetName} — ` : "";
        if ((sc.excludedOutliers?.count || 0) > 0) {
          auditNotes.push(
            `Gráficas (${sPrefix}atípicos extremos excluidos para revisión): ${sc.excludedOutliers.count} fila(s) (${sc.excludedOutliers.ids.join(
              ", "
            )}) por ${formatNumberDisplay(sc.excludedOutliers.total, sc.numFmt)}.`
          );
        }
        if ((sc.excludedCancelled?.count || 0) > 0) {
          auditNotes.push(
            `Gráficas (${sPrefix}cancelados mostrados aparte): ${sc.excludedCancelled.count} fila(s) por ${formatNumberDisplay(
              sc.excludedCancelled.total,
              sc.numFmt
            )}.`
          );
        }
        if ((sc.excludedIdenticalDups?.count || 0) > 0) {
          auditNotes.push(
            `Gráficas (${sPrefix}duplicados idénticos contados una sola vez): ${sc.excludedIdenticalDups.count} fila(s) repetida(s) excluidas por ${formatNumberDisplay(
              sc.excludedIdenticalDups.total,
              sc.numFmt
            )}.`
          );
        }
      }
      auditOutputs.push({
        sheetName: "Graficas",
        rows: generatedCharts.reduce((acc, c) => acc + (c.data?.length || 0), 0),
        columns: ["Categoría", "Valor", "% del total"],
        numericSums: {},
        formulaCells: chartFormulaCells,
      });
    }
  }

  // Adjuntar hoja Auditoria completa
  if (includeAuditSheet && !outWb.getWorksheet("Auditoria")) {
    const wsAud = outWb.addWorksheet("Auditoria");
    wsAud.mergeCells("A1:F1");
    const titleCell = wsAud.getCell("A1");
    titleCell.value = "CERTIFICADO DE AUDITORIA — LIMPIEZA LOCAL v4 (0 LLAMADAS IA)";
    titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    wsAud.getRow(1).height = 24;

    const addSection = (label) => {
      const r = wsAud.addRow([label]);
      const rNum = r.number;
      wsAud.mergeCells(`A${rNum}:F${rNum}`);
      r.getCell(1).font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      r.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    };
    const addTableHeader = (cols) => {
      const th = wsAud.addRow(cols);
      th.eachCell((c) => {
        c.font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      });
    };

    wsAud.addRow([]);
    const meta = [
      ["Fecha de ejecucion (UTC)", executedAt],
      ["Modo de ejecucion", "Limpieza determinística 100% local v4 (0 llamadas IA)"],
      ["Privacidad", "0 bytes enviados fuera del navegador"],
      ["Archivo origen", fileName],
      ["SHA-256 origen", inputSha256],
      ["Archivo generado", outName],
      ["Filas totales limpias", totalRows],
      ["Filas con datos inválidos (sin calcular)", aggregatedFindings.quarantinedRows.length],
      ["IDs repetidos marcados (sin borrar)", aggregatedFindings.duplicateIds.length],
      ["Valores dudosos / faltantes marcados", aggregatedFindings.dubiousValues.length],
      [
        "Valores manuales en cols. con fórmula",
        `${aggregatedFindings.hardcodedOverrides.length} (${recalculateManualOverrides ? "recalculados" : "conservados"})`,
      ],
    ];
    for (const [k, v] of meta) {
      const r = wsAud.addRow([k, v]);
      r.getCell(1).font = { bold: true, size: 9 };
    }

    wsAud.addRow([]);
    addSection("1. ACCIONES DE LIMPIEZA APLICADAS");
    for (const note of auditNotes) {
      wsAud.addRow(["•", note]);
    }

    if (auditChecksums.length > 0) {
      wsAud.addRow([]);
      addSection("2. CUADRE MATEMATICO CONTRA REFERENCIA DEL ARCHIVO ORIGEN");
      addTableHeader(["Columna", "Total referencia", "Suma limpia", "Diferencia", "Estado", ""]);
      for (const cs of auditChecksums) {
        const label = cs.statusLabel || (cs.matched ? "CUADRA" : "DIFERENCIA");
        const r = wsAud.addRow([cs.column, cs.inputSum, cs.outputSum, cs.diff, label]);
        r.getCell(5).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: {
            argb: !cs.matched ? "FFFEF3C7" : cs.hasCriticalFindings ? "FFFEF3C7" : "FFDCFCE7",
          },
        };
      }
      if (reconciliationDisclaimer) {
        const noteRow = wsAud.addRow(["Nota importante", reconciliationDisclaimer]);
        wsAud.mergeCells(`B${noteRow.number}:F${noteRow.number}`);
        noteRow.getCell(1).font = { bold: true, size: 9, color: { argb: "FF92400E" } };
        noteRow.getCell(2).font = { italic: true, size: 9, color: { argb: "FF92400E" } };
      }
    }

    if (aggregatedFindings.quarantinedRows.length > 0) {
      wsAud.addRow([]);
      addSection("3. FILAS CON DATOS INVALIDOS (SIN CALCULAR — MARCADAS PARA REVISION)");
      addTableHeader(["Hoja", "Fila origen", "ID", "Dato(s) inválido(s)", "Columnas sin calcular", "Motivo"]);
      for (const q of aggregatedFindings.quarantinedRows) {
        const r = wsAud.addRow([
          q.sheet,
          q.excelRow,
          q.id || "—",
          q.invalidFields,
          (q.skippedCols || []).join(", ") || "—",
          q.detail,
        ]);
        r.getCell(4).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFEF3C7" },
        };
      }
    }

    if (aggregatedFindings.catalogNormalizations.length > 0) {
      wsAud.addRow([]);
      addSection("4. NORMALIZACION DE NOMBRES Y CATALOGOS");
      addTableHeader(["Hoja", "Columna", "Original", "Normalizado", "Ocurrencias", "Criterio"]);
      for (const n of aggregatedFindings.catalogNormalizations) {
        wsAud.addRow([n.sheet, n.col, n.from, n.to, n.count, n.reason]);
      }
    }

    if (aggregatedFindings.duplicateIds.length > 0) {
      wsAud.addRow([]);
      addSection("5. IDS REPETIDOS (MARCADOS SIN BORRAR AUTOMATICAMENTE)");
      addTableHeader(["Hoja", "Columna", "ID repetido", "Repeticiones", "Filas Excel origen", "Consistencia"]);
      for (const d of aggregatedFindings.duplicateIds) {
        const r = wsAud.addRow([
          d.sheet,
          d.col,
          d.id,
          d.count,
          d.excelRows.join(", "),
          d.hasDifferences ? "Difieren entre sí" : "Filas idénticas",
        ]);
        r.getCell(6).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFFEF3C7" },
        };
      }
    }

    if (
      aggregatedFindings.dubiousValues.length > 0 ||
      aggregatedFindings.hardcodedOverrides.length > 0 ||
      aggregatedFindings.catalogMismatches.length > 0 ||
      aggregatedFindings.formulaErrors.length > 0
    ) {
      wsAud.addRow([]);
      addSection("6. VALORES DUDOSOS, FALTANTES Y EXCEPCIONES (SIN BORRAR FILAS)");
      addTableHeader(["Hoja", "Fila origen", "ID", "Columna", "Valor", "Observación"]);
      for (const d of aggregatedFindings.dubiousValues) {
        wsAud.addRow([d.sheet, d.excelRow, d.id || "—", d.col, d.value, d.detail]);
      }
      for (const h of aggregatedFindings.hardcodedOverrides) {
        wsAud.addRow([h.sheet, h.excelRow, h.id || "—", h.col, h.value, h.detail]);
      }
      for (const c of aggregatedFindings.catalogMismatches) {
        wsAud.addRow([c.sheet, c.excelRow, c.id || "—", c.col, c.value, c.detail]);
      }
      for (const e of aggregatedFindings.formulaErrors) {
        wsAud.addRow([e.sheet, e.excelRow, "—", e.col, e.error, `Error al evaluar ${e.formula}`]);
      }
    }

    [30, 22, 18, 22, 24, 52].forEach((w, idx) => {
      wsAud.getColumn(idx + 1).width = w;
    });
  }

  const outBuf = await outWb.xlsx.writeBuffer();
  const bytes = outBuf instanceof Uint8Array ? outBuf : new Uint8Array(outBuf);
  const outputSha256 = await computeSha256Hex(bytes);

  const audit = {
    executedAt,
    executionMode: "clean",
    privacyMode: "100% local sin IA (0 bytes enviados)",
    recipeName: null,
    outputFilename: outName,
    outputSha256,
    inputs: auditInputs,
    outputs: auditOutputs,
    primaryInputRows: primaryInRows,
    primaryOutputRows: primaryOutRows,
    joinType: null,
    unmatchedRows: 0,
    filtersApplied: [],
    notes: auditNotes,
    checksums: auditChecksums,
    reconciliationDisclaimer,
    chartScopeSummary,
    warnings: auditWarnings,
    findings: aggregatedFindings,
    formulaCellsOut: chartFormulaCells,
    auditSheetIncluded: Boolean(includeAuditSheet),
    code: "",
  };

  return {
    filename: outName,
    bytes,
    blob: new Blob([bytes], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    sheetCount: outWb.worksheets.length,
    totalRows,
    audit,
    chartScopeSummary,
    charts: generatedCharts.map((c) => ({
      title: c.title,
      type: c.type,
      sourceSheet: c.sourceSheet || null,
      metricCol: c.metricCol,
      isCurrency: Boolean(c.isCurrency),
      numFmt: c.numFmt || null,
      data: c.data,
    })),
  };
}
