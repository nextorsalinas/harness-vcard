import * as XLSX from "xlsx";
import { computeSha256Hex } from "./excelAudit";
import { buildAutoChartsFromSheets, appendChartsWorksheet } from "./excelLocalCharts";

const EXCEL_ERROR_RE = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|CALC!|SPILL!)$/i;
const SUM_FORMULA_RE = /\b(SUM|SUBTOTAL|SUMA|SUBTOTALES)\s*\(/i;
const SUMMARY_FORMULA_RE = /\b(SUM|SUBTOTAL|SUMA|SUBTOTALES|AVERAGE|PROMEDIO|MAX|MIN|MEDIAN|MEDIANA|COUNT|COUNTA|CONTAR|CONTARA)\s*\(/i;
const TOTAL_LABEL_RE =
  /^(gran\s+)?(sub\s*-?\s*)?total(es)?(\s+general|\s+global|\s+final|\s+acumulado|\s+neto|\s+por\b|\s+de\b|\s*:)?$|^total(es)?\s+[a-záéíóúñ0-9\s-]{1,40}$|^suma(\s+total|\s+general)?$/i;
const SUMMARY_LABEL_RE =
  /^(gran\s+)?(sub\s*-?\s*)?total(es)?(\s+general|\s+global|\s+final|\s+acumulado|\s+neto|\s+por\b|\s+de\b|\s*:)?$|^total(es)?\s+[a-záéíóúñ0-9\s-]{1,40}$|^suma(\s+total|\s+general)?$|^promedio(s)?(\s+general)?$|^m[aá]ximo(s)?$|^m[ií]nimo(s)?$|^mediana$|^conteo$|^desviaci[oó]n(\s+est[aá]ndar)?$/i;
const DATE_STR_RE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})/;
const CURRENCY_OR_NUM_STR_RE = /^[\$\€\£]?\s*-?\d[\d.,]*\s*%?$/;

function isEmptyCellVal(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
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

function parseNumericValue(val) {
  if (typeof val === "number" && !Number.isNaN(val)) return val;
  if (typeof val !== "string") return null;
  let s = val.trim();
  if (!s || DATE_STR_RE.test(s) || EXCEL_ERROR_RE.test(s)) return null;
  s = s.replace(/[\$\€\£%\s]/g, "");
  if (!s) return null;
  // Formato europeo 1.234,56 vs US/MX 1,234.56
  if (/^-?\d{1,3}(\.\d{3})+,\d+$/.test(s)) {
    s = s.replace(/\./g, "").replace(",", ".");
  } else {
    s = s.replace(/,/g, "");
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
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
      if (!cell || cell.t === "z") rowVals.push("");
      else if (cell.t === "e") rowVals.push(cell.w || "#ERROR!");
      else if (cell.t === "n" && cell.w && cell.z && cell.z !== "General") rowVals.push(cell.w);
      else rowVals.push(cell.v ?? "");
    }
    out.push({ excelRow: r + 1, cells: rowVals });
  }
  return out;
}

/**
 * Normaliza una hoja de Excel/CSV localmente (Capa 0):
 * - Detecta fila de encabezado real (saltando títulos/espacios arriba) o respeta headerRowOverride (1-indexed).
 * - Resuelve celdas combinadas en encabezados (multi-nivel) y cuerpo vertical (solo dentro del rango combinado).
 * - Recorta columnas vacías/separadoras y filas vacías/notas al pie.
 * - Detecta y separa filas de resumen (Totales/Subtotales/Promedio/Máximo/Mínimo) para evitar doble conteo.
 * - Ejecuta cuadre automático sumando la tabla limpia contra el Total original detectado.
 */
export function normalizeWorksheet(ws, options = {}) {
  const { headerRowOverride = null, excludeTotals = true } = options;

  if (!ws || !ws["!ref"]) {
    return {
      columns: [],
      rows: [],
      displayRows: [],
      rawRows: [],
      rawRowsIndexed: [],
      colMeta: {},
      stats: { merges: 0, formulas: 0, uncachedFormulas: 0, excelErrors: 0 },
      normMeta: {
        headerRow: 1,
        headerRowEnd: 1,
        multiLevelHeader: false,
        wasNormalized: false,
        titleBanners: [],
        mergesResolved: 0,
        totalsExcluded: 0,
        blankRowsSkipped: 0,
        emptyColsTrimmed: 0,
        footnotes: [],
        reconciliation: null,
        detectedTotals: [],
      },
    };
  }

  const range = XLSX.utils.decode_range(ws["!ref"]);
  const numRows = range.e.r - range.s.r + 1;
  const numCols = range.e.c - range.s.c + 1;
  const merges = Array.isArray(ws["!merges"]) ? ws["!merges"] : [];

  const rawRowsIndexed = buildRowRawMatrix(ws, 50);
  const rawRows = rawRowsIndexed.map((r) => r.cells);

  // 1. Construir matriz densa de celdas + conteos globales
  let totalFormulas = 0;
  let totalUncachedFormulas = 0;
  let totalExcelErrors = 0;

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

      if (hasFormula) {
        totalFormulas += 1;
        if (isEmptyVal && !isError) totalUncachedFormulas += 1;
      }
      if (isError) totalExcelErrors += 1;

      const fStr = String(cell.f || "");
      grid[ri][ci] = {
        v: isStub ? "" : isError ? (cell.w || String(cell.v || "#ERROR!")) : cell.v,
        w: isStub ? "" : cell.w ?? null,
        t: cell.t,
        z: cell.z || null,
        hasFormula,
        isStub,
        isError,
        isEmptyVal,
        isSumFormula: Boolean(hasFormula && SUM_FORMULA_RE.test(fStr)),
        isSummaryFormula: Boolean(hasFormula && SUMMARY_FORMULA_RE.test(fStr)),
        fromMerge: false,
      };
    }
  }

  // Mapa rápido de merges por fila de inicio para detectar banners
  const mergesByTopRow = new Map();
  for (const m of merges) {
    const r1 = m.s.r - range.s.r;
    if (!mergesByTopRow.has(r1)) mergesByTopRow.set(r1, []);
    mergesByTopRow.get(r1).push(m);
  }

  // 2. Detectar fila de encabezado (en índices relativos ri = 0..numRows-1)
  const scanEnd = Math.min(numRows - 1, 30);

  // Calcular ancho típico de fila de datos (excluyendo banners de 1 sola celda)
  const rowCounts = [];
  for (let ri = 0; ri <= scanEnd; ri++) {
    let nonEmpty = 0;
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[ri][ci];
      if (cell && !cell.isEmptyVal) nonEmpty += 1;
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
      if (cell && !cell.isEmptyVal) nonEmpty += 1;
    }
    if (nonEmpty === 0) return false;
    if (nonEmpty === 1 && typicalWidth >= 3) return true;
    const rowMerges = mergesByTopRow.get(ri) || [];
    const hasWideMerge = rowMerges.some(
      (m) => m.e.r === m.s.r && m.e.c - m.s.c + 1 >= Math.max(3, Math.floor(typicalWidth * 0.6))
    );
    return hasWideMerge && nonEmpty <= 2;
  };

  let headerRowIdx = 0;
  if (
    typeof headerRowOverride === "number" &&
    Number.isInteger(headerRowOverride) &&
    headerRowOverride >= 1
  ) {
    headerRowIdx = Math.max(0, Math.min(numRows - 1, headerRowOverride - 1 - range.s.r));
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
        } else if (cell.t === "n" || cell.t === "d" || isNumericLike(cell.v) || DATE_STR_RE.test(String(cell.v).trim())) {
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

      // Buscar siguiente fila no vacía para evaluar transición encabezado -> datos
      let nextRi = ri + 1;
      while (nextRi < numRows) {
        let cnt = 0;
        for (let ci = 0; ci < numCols; ci++) {
          if (grid[nextRi][ci] && !grid[nextRi][ci].isEmptyVal) cnt += 1;
        }
        if (cnt > 0) break;
        nextRi += 1;
      }
      if (nextRi < numRows) {
        let nextNonEmpty = 0;
        let nextDataLike = 0;
        for (let ci = 0; ci < numCols; ci++) {
          const nc = grid[nextRi][ci];
          if (!nc || nc.isEmptyVal) continue;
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

      // Ligera preferencia por filas superiores en empate
      score -= ri * 0.4;

      if (score > bestScore) {
        bestScore = score;
        headerRowIdx = ri;
      }
    }
  }

  // 3. Detectar encabezado multi-nivel (2 pisos: fila inmediatamente arriba con merges de grupo)
  let headerStartIdx = headerRowIdx;
  const headerEndIdx = headerRowIdx;
  let multiLevelHeader = false;

  if (headerRowOverride === null && headerRowIdx >= 1) {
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

  // 4. Extraer títulos / banners arriba del encabezado
  const titleBanners = [];
  for (let ri = 0; ri < headerStartIdx; ri++) {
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

  // 5. Resolver merges en banda de encabezados y merges verticales en cuerpo (NUNCA banners ni horizontales en cuerpo)
  let mergesResolved = 0;
  for (const m of merges) {
    const r1 = m.s.r - range.s.r;
    const r2 = Math.min(numRows - 1, m.e.r - range.s.r);
    const c1 = m.s.c - range.s.c;
    const c2 = Math.min(numCols - 1, m.e.c - range.s.c);
    if (r2 < headerStartIdx) continue; // Banner arriba del encabezado: no propagar
    const src = grid[r1]?.[c1];
    if (!src || src.isEmptyVal) continue;

    const inHeader = r1 <= headerEndIdx;
    const inBody = r1 > headerEndIdx;
    // En el cuerpo, un merge horizontal de 1 sola fila (ej. A206:E206 = "TOTALES") es etiqueta resumen, NO dato para columnas vecinas
    if (inBody && r1 === r2) continue;
    if (!inHeader && !inBody) continue;

    let changed = false;
    for (let r = Math.max(r1, headerStartIdx); r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        if (r === r1 && c === c1) continue;
        if (!grid[r][c] || grid[r][c].isEmptyVal) {
          grid[r][c] = {
            ...src,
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

  // 6. Construir encabezados limpios y recortar columnas completamente vacías
  // Solo usar formato "Grupo > Subcol" cuando los subencabezados se repiten o faltan; si ya son únicos, dejarlos limpios.
  const activeColIndices = [];
  const colHeaderInfo = [];
  let emptyColsTrimmed = 0;

  for (let ci = 0; ci < numCols; ci++) {
    const headerParts = [];
    for (let r = headerStartIdx; r <= headerEndIdx; r++) {
      const cell = grid[r][ci];
      if (cell && !cell.isEmptyVal) {
        const s = String(cell.v).trim();
        if (s && headerParts[headerParts.length - 1] !== s) {
          headerParts.push(s);
        }
      }
    }
    const bottomCell = grid[headerEndIdx][ci];
    const bottomLabel =
      bottomCell && !bottomCell.isEmptyVal ? String(bottomCell.v).trim() : "";

    let hasBodyData = false;
    for (let r = headerEndIdx + 1; r < numRows; r++) {
      const cell = grid[r][ci];
      if (cell && !cell.isEmptyVal) {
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
    // La fila superior solo era agrupador visual decorativo (ej. "DATOS DE LA VENTA", "PRODUCTO", "IMPORTES")
    const groupTexts = [];
    for (let ci = 0; ci < numCols; ci++) {
      const cell = grid[headerStartIdx][ci];
      if (cell && !cell.isEmptyVal && !cell.isError) {
        const txt = String(cell.v).trim();
        if (txt && !groupTexts.includes(txt)) groupTexts.push(txt);
      }
    }
    if (groupTexts.length > 0) titleBanners.push(groupTexts.join(" — "));
    headerStartIdx = headerEndIdx;
    multiLevelHeader = false;
  }

  // Deduplicar nombres de columnas
  const nameCounts = {};
  const columns = rawColNames.map((name) => {
    const count = (nameCounts[name] || 0) + 1;
    nameCounts[name] = count;
    return count === 1 ? name : `${name}_${count}`;
  });

  // 7. Recorrer cuerpo: detectar filas vacías, notas al pie y filas resumen (Totales/Promedio/Máximo/Mínimo)
  const bodyIndices = [];
  for (let ri = headerEndIdx + 1; ri < numRows; ri++) {
    bodyIndices.push(ri);
  }

  // Recortar filas vacías al final y detectar notas al pie (bloques de 1 sola celda tras fila vacía al final)
  const footnotes = [];
  let endBodyPtr = bodyIndices.length - 1;
  let sawTrailingBlank = false;
  while (endBodyPtr >= 0) {
    const ri = bodyIndices[endBodyPtr];
    let nonEmpty = 0;
    let firstText = "";
    let hasNum = false;
    for (const ci of activeColIndices) {
      const cell = grid[ri][ci];
      if (cell && !cell.isEmptyVal) {
        nonEmpty += 1;
        if (!firstText) firstText = String(cell.v).trim();
        if (isNumericLike(cell.v) || cell.isSummaryFormula) hasNum = true;
      }
    }
    if (nonEmpty === 0) {
      sawTrailingBlank = true;
      endBodyPtr -= 1;
      continue;
    }
    const looksLikeFootnote =
      nonEmpty === 1 &&
      !hasNum &&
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

  const rows = [];
  const displayRows = [];
  const detectedTotals = [];
  let blankRowsSkipped = 0;

  // Inicializar colMeta por columna limpia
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
      formulas: 0,
    };
  }

  for (const ri of effectiveBodyIndices) {
    let nonEmpty = 0;
    let sumFormulaCount = 0;
    let summaryFormulaCount = 0;
    let firstTextLabel = "";
    let firstTextColIdx = -1;
    let numericCount = 0;

    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const cell = grid[ri][ci];
      if (!cell || cell.isEmptyVal) continue;
      nonEmpty += 1;
      if (cell.isSumFormula) sumFormulaCount += 1;
      if (cell.isSummaryFormula) summaryFormulaCount += 1;
      if (firstTextColIdx === -1 && !isNumericLike(cell.v) && !cell.isError) {
        firstTextLabel = String(cell.v).trim();
        firstTextColIdx = k;
      }
      if (isNumericLike(cell.v) || cell.t === "n") numericCount += 1;
    }

    if (nonEmpty === 0) {
      blankRowsSkipped += 1;
      continue;
    }

    const labelMatchesSummary =
      firstTextColIdx >= 0 && firstTextColIdx <= 2 && SUMMARY_LABEL_RE.test(firstTextLabel);
    const labelMatchesSumTotal =
      firstTextColIdx >= 0 && firstTextColIdx <= 2 && TOTAL_LABEL_RE.test(firstTextLabel);
    const isSummaryRow =
      (summaryFormulaCount > 0 && (labelMatchesSummary || nonEmpty <= Math.max(activeColIndices.length - 1, 2))) ||
      (labelMatchesSummary && numericCount >= 1);

    if (isSummaryRow) {
      const numericValues = {};
      for (let k = 0; k < activeColIndices.length; k++) {
        const ci = activeColIndices[k];
        const cell = grid[ri][ci];
        if (!cell || cell.isEmptyVal || cell.isError) continue;
        const parsed = parseNumericValue(cell.v);
        if (parsed !== null) {
          numericValues[columns[k]] = parsed;
        }
      }
      const isSumTotalRow =
        sumFormulaCount > 0 || (summaryFormulaCount === 0 && labelMatchesSumTotal);
      detectedTotals.push({
        excelRow: range.s.r + ri + 1,
        label: firstTextLabel || "Total (fórmula)",
        byFormula: summaryFormulaCount > 0,
        isSumTotalRow,
        isGrandTotal:
          isSumTotalRow &&
          (/gran\s+total|total(es)?(\s+general|\s+global)?$|suma\s+total/i.test(firstTextLabel) ||
            ri === effectiveBodyIndices[effectiveBodyIndices.length - 1]),
        numericValues,
      });
      if (excludeTotals) continue;
    }

    const rowObj = {};
    const displayObj = {};
    for (let k = 0; k < activeColIndices.length; k++) {
      const ci = activeColIndices[k];
      const colName = columns[k];
      const cell = grid[ri][ci];
      const m = colMeta[colName];

      if (!cell || cell.isEmptyVal) {
        rowObj[colName] = "";
        displayObj[colName] = "";
        if (cell?.hasFormula && !cell.isError) {
          m.formulas += 1;
          m.uncachedFormulas += 1;
        }
        continue;
      }

      rowObj[colName] = cell.v;
      displayObj[colName] =
        cell.t === "n" && cell.w && cell.z && cell.z !== "General" ? cell.w : cell.v;

      if (cell.hasFormula) {
        m.formulas += 1;
      }
      if (cell.isError) {
        m.excelErrors += 1;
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
        } else if (cell.z && /[\$\€\£]|MXN|USD/i.test(cell.z)) {
          m.excelCurrencyCells += 1;
        } else if (cell.z && cell.z.includes("%")) {
          m.excelPercentCells += 1;
        }
      } else if (cell.t === "d") {
        m.excelDateCells += 1;
        if (!m.excelDateFmt) m.excelDateFmt = "YYYY-MM-DD";
      } else if (cell.t === "b") {
        m.boolCells += 1;
      } else if (cell.t === "s") {
        m.strCells += 1;
      }
    }
    rows.push(rowObj);
    displayRows.push(displayObj);
  }

  // 8. Cuadre automático contra el Total de suma original (nunca contra Promedio/Máximo/Mínimo)
  let reconciliation = null;
  if (excludeTotals && detectedTotals.length > 0 && rows.length > 0) {
    const sumTotals = detectedTotals.filter(
      (t) => t.isSumTotalRow && Object.keys(t.numericValues).length > 0
    );
    const targetTotal =
      [...sumTotals].reverse().find((t) => t.isGrandTotal) ||
      sumTotals[sumTotals.length - 1] ||
      null;

    if (targetTotal) {
      const checkedCols = [];
      for (const [colName, expected] of Object.entries(targetTotal.numericValues)) {
        let actual = 0;
        let validNums = 0;
        for (const r of rows) {
          const n = parseNumericValue(r[colName]);
          if (n !== null) {
            actual += n;
            validNums += 1;
          }
        }
        if (validNums === 0) continue;
        const diff = Number((actual - expected).toFixed(4));
        const tol = Math.max(0.02, Math.abs(expected) * 1e-6);
        checkedCols.push({
          col: colName,
          expected: Number(expected.toFixed(2)),
          actual: Number(actual.toFixed(2)),
          diff: Number(diff.toFixed(2)),
          ok: Math.abs(diff) <= tol,
        });
      }
      if (checkedCols.length > 0) {
        reconciliation = {
          checked: true,
          matched: checkedCols.every((c) => c.ok),
          label: targetTotal.label,
          totalRowExcel: targetTotal.excelRow,
          columns: checkedCols,
        };
      }
    }
  }

  const headerRowExcel = range.s.r + headerStartIdx + 1;
  const headerRowEndExcel = range.s.r + headerEndIdx + 1;
  const totalsExcludedCount = excludeTotals ? detectedTotals.length : 0;

  const wasNormalized =
    headerRowExcel > 1 ||
    multiLevelHeader ||
    mergesResolved > 0 ||
    totalsExcludedCount > 0 ||
    blankRowsSkipped > 0 ||
    emptyColsTrimmed > 0 ||
    footnotes.length > 0;

  return {
    columns,
    rows,
    displayRows,
    rawRows,
    rawRowsIndexed,
    colMeta,
    stats: {
      merges: merges.length,
      formulas: totalFormulas,
      uncachedFormulas: totalUncachedFormulas,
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
      blankRowsSkipped,
      emptyColsTrimmed,
      footnotes,
      reconciliation,
      detectedTotals,
    },
  };
}

function excelSerialToUtcDate(serial) {
  if (typeof serial !== "number" || !Number.isFinite(serial)) return null;
  const ms = Math.round((serial - 25569) * 86400 * 1000);
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d;
}

function summarizeSheetActions(sheetName, normMeta, stats, columns, colProfiles = []) {
  const actions = [];
  const nm = normMeta || {};
  const colCount = (columns || []).length;

  if (nm.multiLevelHeader && nm.headerRowEnd > nm.headerRow) {
    actions.push(
      `Hoja "${sheetName}": encabezados multi-nivel en filas ${nm.headerRow}–${nm.headerRowEnd} aplanados a ${colCount} columnas limpias.`
    );
  } else if ((nm.headerRow || 1) > 1) {
    actions.push(
      `Hoja "${sheetName}": encabezado detectado en fila ${nm.headerRow} (${colCount} columnas); se eliminaron ${nm.headerRow - 1} fila(s) superiores.`
    );
  } else {
    actions.push(`Hoja "${sheetName}": tabla estructurada desde fila 1 (${colCount} columnas).`);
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
  if ((nm.totalsExcluded || 0) > 0) {
    const labels = (nm.detectedTotals || [])
      .map((t) => t.label)
      .filter(Boolean)
      .slice(0, 6)
      .join(", ");
    const recText = nm.reconciliation?.checked
      ? nm.reconciliation.matched
        ? ` · Cuadre exacto verificado contra "${nm.reconciliation.label}".`
        : ` · Revisar diferencia contra "${nm.reconciliation.label}".`
      : "";
    actions.push(
      `Hoja "${sheetName}": ${nm.totalsExcluded} fila(s) resumen separadas (${labels || "Totales"})${recText}`
    );
  }
  if ((stats?.formulas || 0) > 0) {
    const preservedFmts = Array.from(
      new Set(
        (colProfiles || [])
          .filter((cp) => cp.type === "moneda" || cp.type === "fecha" || cp.type === "porcentaje")
          .map((cp) => (cp.type === "moneda" ? "moneda ($#,##0.00)" : cp.type === "fecha" ? "fecha (dd/mm/yyyy)" : "porcentaje (%)"))
      )
    );
    actions.push(
      `Hoja "${sheetName}": ${stats.formulas.toLocaleString()} fórmula(s) convertidas a valores puros${
        preservedFmts.length ? ` conservando formato de ${preservedFmts.join(", ")}` : ""
      }.`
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
 * Construye un plan determinístico 100% local (0 llamadas a la IA) que resume
 * exactamente qué limpieza y gráficas automáticas se aplicarán al archivo activo.
 */
export function buildLocalCleanPlan(activeFile, { includeAuditSheet = true, includeCharts = true } = {}) {
  if (!activeFile?.schema?.sheets?.length) return null;
  const baseName = String(activeFile.name || "reporte").replace(/\.(xlsx|xls|csv)$/i, "");
  const outFilename = `${baseName}_limpio.xlsx`;

  const joins = [];
  const sheets = [];
  const previewSheetsForCharts = [];
  let totalCleanRows = 0;
  let totalFormulas = 0;
  let totalMerges = 0;
  let totalSummaries = 0;

  for (const s of activeFile.schema.sheets) {
    const rowCount = s.profile?.totalRows ?? s.totalRowsReal ?? 0;
    totalCleanRows += rowCount;
    totalFormulas += s.formulas || 0;
    totalMerges += s.merges || 0;
    totalSummaries += s.normMeta?.totalsExcluded || 0;

    const sheetActions = summarizeSheetActions(
      s.sheetName,
      s.normMeta,
      { merges: s.merges, formulas: s.formulas },
      s.columns,
      s.profile?.colProfiles || []
    );
    joins.push(...sheetActions);

    sheets.push({
      name: s.sheetName,
      description: `${rowCount.toLocaleString()} filas limpias · ${s.columns.length} columnas · valores puros con formato moneda/fecha conservado`,
    });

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

  let planCharts = [];
  if (includeCharts) {
    const autoCharts = buildAutoChartsFromSheets(previewSheetsForCharts, 3);
    if (autoCharts.length > 0) {
      planCharts = autoCharts.map((c) => ({
        type: c.type === "line" ? "Líneas" : "Barras",
        title: c.title,
        sheet: "Graficas",
      }));
      sheets.push({
        name: "Graficas",
        description: `${autoCharts.length} gráfica(s) automáticas y tablas resumen con fórmula =SUM(...)`,
      });
    }
  }

  if (includeAuditSheet) {
    sheets.push({
      name: "Auditoria",
      description: "Huellas SHA-256, conciliación de filas/totales y bitácora exacta de limpieza",
    });
  }

  const parts = [];
  if (totalMerges > 0) parts.push(`${totalMerges} celdas combinadas`);
  if (totalFormulas > 0) parts.push(`${totalFormulas.toLocaleString()} fórmulas convertidas a valores`);
  if (totalSummaries > 0) parts.push(`${totalSummaries} filas resumen separadas`);

  const summary = `Limpieza estructural 100% local (sin IA) de "${activeFile.name}": ${totalCleanRows.toLocaleString()} registros limpios en ${activeFile.schema.sheets.length} hoja(s)${
    parts.length ? ` (${parts.join(", ")})` : ""
  }, listos para usar o cruzar con otras tablas.`;

  return {
    isLocalClean: true,
    sourceFileName: activeFile.name,
    summary,
    joins,
    mappings: [],
    sheets,
    charts: planCharts,
    filename: outFilename,
  };
}

/**
 * Exporta todas las hojas del archivo ya normalizadas a un .xlsx limpio:
 * - Sin títulos/banners arriba, sin celdas combinadas, sin filas resumen duplicadas y sin fórmulas (solo valores puros).
 * - Conserva formato original de moneda ($#,##0.00), fecha (dd/mm/yyyy), porcentaje (0.0%) y ceros a la izquierda (@).
 * - Procesa el archivo completo (sin límite de muestreo de vista previa), 100% local en el navegador.
 * - Opcionalmente adjunta hoja Graficas (tablas resumen + =SUM + gráficas PNG) y hoja Auditoria con SHA-256.
 */
export async function exportCleanWorkbookXlsx(
  fileName,
  buffer,
  sheetOverrides = {},
  { includeAuditSheet = false, includeCharts = false, isAnonymized = false } = {}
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

  const outWb = new ExcelJS.Workbook();
  outWb.created = new Date();
  let totalRows = 0;

  const normalizedSheets = [];
  const auditInputs = [];
  const auditOutputs = [];
  const auditChecksums = [];
  const auditNotes = [];
  const auditWarnings = [];

  for (const sheetName of srcWb.SheetNames) {
    const wsSrc = srcWb.Sheets[sheetName];
    const override = sheetOverrides?.[sheetName] || {};
    const excludeTotals = override.excludeTotals !== undefined ? Boolean(override.excludeTotals) : true;
    const headerRowOverride =
      typeof override.headerRowOverride === "number" && override.headerRowOverride >= 1
        ? override.headerRowOverride
        : null;

    const norm = normalizeWorksheet(wsSrc, { headerRowOverride, excludeTotals });
    const safeName = String(sheetName || "Datos").replace(/[\*\?\:\/\\\[\]]/g, "_").slice(0, 31) || "Datos";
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
        auditChecksums.push({
          column: `${sheetName}: ${c.col}`,
          inputSum: c.expected,
          outputSum: c.actual,
          diff: c.diff,
          matched: c.ok,
        });
      }
      if (!rec.matched) {
        auditWarnings.push(`Hoja "${sheetName}": revisa diferencia contra "${rec.label}" (fila ${rec.totalRowExcel}).`);
      }
    }

    if (norm.columns.length === 0) continue;

    // Fila 1: encabezados limpios
    const headerRow = wsOut.addRow(norm.columns);
    headerRow.height = 22;
    headerRow.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
      cell.alignment = { vertical: "middle", horizontal: "left" };
    });

    const colWidths = norm.columns.map((c) => Math.max(12, Math.min(38, String(c).length + 4)));

    // Filas de datos (valores puros + formato preservado)
    for (let rIdx = 0; rIdx < norm.rows.length; rIdx++) {
      const rowObj = norm.rows[rIdx];
      const dispObj = norm.displayRows?.[rIdx] || rowObj;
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

  // Adjuntar hoja Graficas con tablas resumen (=SUM) y gráficas PNG embebidas
  let generatedCharts = [];
  let chartFormulaCells = 0;
  if (includeCharts) {
    generatedCharts = buildAutoChartsFromSheets(normalizedSheets, 3);
    if (generatedCharts.length > 0) {
      appendChartsWorksheet(outWb, generatedCharts);
      chartFormulaCells = generatedCharts.length;
      auditNotes.push(
        `Hoja "Graficas": ${generatedCharts.length} gráfica(s) generadas automáticamente (${generatedCharts
          .map((c) => c.title)
          .join(", ")}).`
      );
      auditOutputs.push({
        sheetName: "Graficas",
        rows: generatedCharts.reduce((acc, c) => acc + (c.data?.length || 0), 0),
        columns: ["Categoría", "Valor", "% del total"],
        numericSums: {},
        formulaCells: chartFormulaCells,
      });
    }
  }

  // Adjuntar hoja Auditoria cuando se solicita
  if (includeAuditSheet && !outWb.getWorksheet("Auditoria")) {
    const wsAud = outWb.addWorksheet("Auditoria");
    wsAud.mergeCells("A1:E1");
    const titleCell = wsAud.getCell("A1");
    titleCell.value = "CERTIFICADO DE AUDITORIA — LIMPIEZA LOCAL (0 LLAMADAS IA)";
    titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
    wsAud.getRow(1).height = 24;

    const addSection = (label) => {
      const r = wsAud.addRow([label]);
      const rNum = r.number;
      wsAud.mergeCells(`A${rNum}:E${rNum}`);
      r.getCell(1).font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
      r.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    };

    wsAud.addRow([]);
    const meta = [
      ["Fecha de ejecucion (UTC)", executedAt],
      ["Modo de ejecucion", "Limpieza estructural 100% local (0 llamadas IA)"],
      ["Privacidad", "0 bytes enviados fuera del navegador"],
      ["Archivo origen", fileName],
      ["SHA-256 origen", inputSha256],
      ["Archivo generado", outName],
      ["Filas totales limpias", totalRows],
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
      addSection("2. CUADRE CONTRA TOTALES ORIGINALES");
      const th = wsAud.addRow(["Columna", "Total original", "Suma limpia", "Diferencia", "Estado"]);
      th.eachCell((c) => {
        c.font = { bold: true, size: 9 };
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      });
      for (const cs of auditChecksums) {
        const r = wsAud.addRow([cs.column, cs.inputSum, cs.outputSum, cs.diff, cs.matched ? "CUADRA" : "DIFERENCIA"]);
        r.getCell(5).fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: cs.matched ? "FFDCFCE7" : "FFFEF3C7" },
        };
      }
    }

    [28, 48, 16, 16, 16].forEach((w, idx) => {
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
    warnings: auditWarnings,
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
    charts: generatedCharts.map((c) => ({
      title: c.title,
      type: c.type,
      metricCol: c.metricCol,
      isCurrency: Boolean(c.isCurrency),
      numFmt: c.numFmt || null,
      data: c.data,
    })),
  };
}


