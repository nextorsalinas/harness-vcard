import * as XLSX from "xlsx";

const EXCEL_ERROR_RE = /^#(N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|CALC!|SPILL!)$/i;
const CURRENCY_TEXT_RE = /^[\$\€\£]\s*-?\d[\d.,]*$|^-?\d[\d.,]*\s*(mxn|usd|eur|pesos?)$/i;
const PERCENT_TEXT_RE = /^-?\d[\d.,]*\s*%$/;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]\d{2}:\d{2}(?::\d{2})?)?$/;
const SLASH_DATE_RE = /^(\d{1,2})([\/\-])(\d{1,2})\2(\d{2,4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/;
const LEADING_ZERO_CODE_RE = /^0\d{2,}$/;
const BOOL_TEXT_RE = /^(true|false|s[ií]|no|verdadero|falso)$/i;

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

function isExcelCurrencyFormat(fmt) {
  if (!fmt || typeof fmt !== "string") return false;
  return /[\$\€\£]|MXN|USD/i.test(fmt);
}

function isExcelPercentFormat(fmt) {
  if (!fmt || typeof fmt !== "string") return false;
  return fmt.includes("%");
}

function normalizeExcelDatePattern(fmt) {
  if (!fmt || typeof fmt !== "string") return "fecha Excel";
  const lower = fmt.toLowerCase();
  if (/yyyy[-/]mm[-/]dd/.test(lower)) return "YYYY-MM-DD";
  if (/dd[-/]mm[-/]yy/.test(lower)) return "DD/MM/YYYY";
  if (/mm[-/]dd[-/]yy/.test(lower)) return "MM/DD/YYYY";
  if (/dd[-/]mmm/.test(lower)) return "DD-MMM-YYYY";
  return "fecha Excel";
}

function makeSyntheticExample({ type, format, storage, codeLen }) {
  switch (type) {
    case "fecha": {
      if (format?.startsWith("YYYY-MM-DD")) return "2025-03-15";
      if (format?.startsWith("MM/DD/YYYY")) return "03/15/2025";
      if (format?.startsWith("DD-MM-YYYY")) return "15-03-2025";
      return "15/03/2025";
    }
    case "moneda": {
      if (storage === "numérico") return 1250.5;
      if (format?.includes("€")) return "€1,250.50";
      if (format?.includes("#.###,##")) return "$1.250,50";
      return "$1,250.50";
    }
    case "porcentaje":
      return storage === "numérico" ? 0.125 : "12.5%";
    case "entero":
      return 120;
    case "decimal":
      return 1250.5;
    case "codigo": {
      const len = Math.max(4, Math.min(codeLen || 7, 12));
      return "00" + "1234567890".slice(0, len - 2);
    }
    case "booleano":
      return "Sí";
    default:
      return format?.includes("categoría") ? "Categoria_A" : "Texto_Ejemplo";
  }
}

export function countCsvLines(uint8) {
  let lines = 0;
  for (let i = 0; i < uint8.length; i++) {
    if (uint8[i] === 10) lines += 1;
  }
  return Math.max(lines - 1, 0);
}

function collectWorksheetMeta(ws) {
  const colMeta = {};
  let totalFormulas = 0;
  let totalUncachedFormulas = 0;
  let totalExcelErrors = 0;

  if (!ws || !ws["!ref"]) {
    return { colMeta, totalFormulas, totalUncachedFormulas, totalExcelErrors };
  }

  const range = XLSX.utils.decode_range(ws["!ref"]);
  const headerByColIdx = {};
  for (let c = range.s.c; c <= range.e.c; c++) {
    const hCell = ws[XLSX.utils.encode_cell({ r: range.s.r, c })];
    const rawName = hCell && hCell.v !== undefined && hCell.v !== null ? String(hCell.v) : "";
    if (rawName) {
      headerByColIdx[c] = rawName;
      if (!colMeta[rawName]) {
        colMeta[rawName] = {
          numCells: 0,
          strCells: 0,
          boolCells: 0,
          excelDateCells: 0,
          excelDateFmt: null,
          excelCurrencyCells: 0,
          excelPercentCells: 0,
          excelErrors: 0,
          uncachedFormulas: 0,
          formulas: 0,
        };
      }
    }
  }

  for (let r = range.s.r; r <= range.e.r; r++) {
    for (let c = range.s.c; c <= range.e.c; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const cell = ws[addr];
      if (!cell) continue;

      const hasFormula = Boolean(cell.f);
      const isStub = cell.t === "z";
      const isEmptyVal = isStub || cell.v === undefined || cell.v === null || cell.v === "";
      const isError =
        cell.t === "e" ||
        (typeof cell.v === "string" && EXCEL_ERROR_RE.test(cell.v.trim()));

      if (hasFormula) {
        totalFormulas += 1;
        if (isEmptyVal && cell.t !== "e") totalUncachedFormulas += 1;
      }
      if (isError) totalExcelErrors += 1;

      if (r === range.s.r) continue;
      const colName = headerByColIdx[c];
      if (colName && colMeta[colName]) {
        const m = colMeta[colName];

        if (hasFormula) {
          m.formulas += 1;
          if (isEmptyVal && cell.t !== "e") m.uncachedFormulas += 1;
        }
        if (isError) {
          m.excelErrors += 1;
        } else if (!isEmptyVal) {
          if (cell.t === "n") {
            m.numCells += 1;
            if (cell.z && isExcelDateFormat(cell.z)) {
              m.excelDateCells += 1;
              if (!m.excelDateFmt) m.excelDateFmt = normalizeExcelDatePattern(cell.z);
            } else if (cell.z && isExcelCurrencyFormat(cell.z)) {
              m.excelCurrencyCells += 1;
            } else if (cell.z && isExcelPercentFormat(cell.z)) {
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
      }

      if (isStub) {
        delete ws[addr];
      }
    }
  }

  return { colMeta, totalFormulas, totalUncachedFormulas, totalExcelErrors };
}

export function profileSheet(rows, columns, colMetaMap = {}) {
  const total = rows.length;
  let totalNulls = 0;
  let alertsCount = 0;

  const colProfiles = columns.map((col) => {
    const meta = colMetaMap[col] || {};
    let nulls = 0;
    let pureInts = 0;
    let pureFloats = 0;
    let dirtyNums = 0;
    let currencyTexts = 0;
    let euroCurrency = 0;
    let euDecimalStyle = 0;
    let percentTexts = 0;
    let negatives = 0;
    let isoDates = 0;
    let slashDates = 0;
    let dashDates = 0;
    let dayFirstProof = 0;
    let monthFirstProof = 0;
    let invalidDates = 0;
    let leadingZeroCodes = 0;
    let codeLengths = {};
    let boolValues = 0;
    let errorTexts = 0;
    const seen = new Set();
    let dups = 0;

    for (const r of rows) {
      const v = r[col];
      if (v === "" || v === null || v === undefined) {
        nulls += 1;
        continue;
      }
      const s = String(v).trim();
      if (!s) {
        nulls += 1;
        continue;
      }

      if (EXCEL_ERROR_RE.test(s)) {
        errorTexts += 1;
        continue;
      }

      if (seen.has(s)) dups += 1;
      else seen.add(s);

      if (typeof v === "boolean" || BOOL_TEXT_RE.test(s)) {
        boolValues += 1;
        continue;
      }

      if (typeof v === "string" && LEADING_ZERO_CODE_RE.test(s)) {
        leadingZeroCodes += 1;
        codeLengths[s.length] = (codeLengths[s.length] || 0) + 1;
        continue;
      }

      if (typeof v === "number") {
        if (Number.isInteger(v)) pureInts += 1;
        else pureFloats += 1;
        if (v < 0) negatives += 1;
        continue;
      }

      if (PERCENT_TEXT_RE.test(s)) {
        percentTexts += 1;
        if (s.startsWith("-")) negatives += 1;
        continue;
      }

      if (CURRENCY_TEXT_RE.test(s)) {
        currencyTexts += 1;
        dirtyNums += 1;
        if (s.includes("€")) euroCurrency += 1;
        if (/\.\d{3},\d{1,2}/.test(s)) euDecimalStyle += 1;
        if (s.includes("-")) negatives += 1;
        continue;
      }

      if (ISO_DATE_RE.test(s)) {
        const m = s.match(ISO_DATE_RE);
        const mo = Number(m[2]);
        const da = Number(m[3]);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) isoDates += 1;
        else invalidDates += 1;
        continue;
      }

      const sm = s.match(SLASH_DATE_RE);
      if (sm) {
        const p1 = Number(sm[1]);
        const sep = sm[2];
        const p2 = Number(sm[3]);
        if (p1 >= 1 && p1 <= 31 && p2 >= 1 && p2 <= 31 && !(p1 > 12 && p2 > 12)) {
          if (sep === "/") slashDates += 1;
          else dashDates += 1;
          if (p1 > 12) dayFirstProof += 1;
          else if (p2 > 12) monthFirstProof += 1;
        } else {
          invalidDates += 1;
        }
        continue;
      }

      if (!Number.isNaN(Number(s))) {
        const num = Number(s);
        if (Number.isInteger(num)) pureInts += 1;
        else pureFloats += 1;
        if (num < 0) negatives += 1;
      } else if (/^[\$\€\£]?\s*-?\d[\d,.]*(\s*[a-zA-Z%]+)?$/.test(s)) {
        dirtyNums += 1;
        if (s.includes("-")) negatives += 1;
      }
    }

    totalNulls += nulls;
    const nonNull = Math.max(total - nulls, 1);
    const excelErrors = Math.max(meta.excelErrors || 0, errorTexts);
    const uncachedFormulas = meta.uncachedFormulas || 0;
    const totalNums = pureInts + pureFloats + dirtyNums;
    const textDates = isoDates + slashDates + dashDates;
    const totalDates = Math.max(textDates, meta.excelDateCells || 0);
    const totalCurrency = currencyTexts + (meta.excelCurrencyCells || 0);
    const totalPercent = percentTexts + (meta.excelPercentCells || 0);

    // Determinar tipo de almacenamiento en el archivo
    let storage = "texto";
    if (total - nulls === 0) {
      storage = "vacío";
    } else if ((meta.numCells || 0) > 0 && (meta.strCells || 0) > 0) {
      storage = meta.numCells / (meta.numCells + meta.strCells) > 0.85 ? "numérico" : "mixto";
    } else if ((meta.numCells || 0) > 0 || (pureInts + pureFloats) / nonNull > 0.85) {
      storage = "numérico";
    }

    // Determinar tipo semántico y formato exacto
    let type = "texto";
    let format = null;
    let dominantCodeLen = null;

    if (totalDates / nonNull > 0.7) {
      type = "fecha";
      if ((meta.excelDateCells || 0) >= textDates && meta.excelDateFmt) {
        format = `${meta.excelDateFmt} (serial Excel)`;
      } else if (isoDates >= slashDates + dashDates) {
        format = "YYYY-MM-DD";
      } else {
        const sep = dashDates > slashDates ? "-" : "/";
        if (dayFirstProof > 0 && monthFirstProof === 0) {
          format = `DD${sep}MM${sep}YYYY`;
        } else if (monthFirstProof > 0 && dayFirstProof === 0) {
          format = `MM${sep}DD${sep}YYYY`;
        } else {
          format = `DD${sep}MM${sep}YYYY (ambiguo)`;
        }
      }
    } else if (totalCurrency / nonNull > 0.6) {
      type = "moneda";
      const sym = euroCurrency > currencyTexts / 2 ? "€" : "$";
      format =
        storage === "numérico"
          ? `${sym}#,###.## (numérico)`
          : euDecimalStyle > 0
            ? `${sym}#.###,## (texto)`
            : `${sym}#,###.## (texto)`;
    } else if (totalPercent / nonNull > 0.6) {
      type = "porcentaje";
      format = storage === "numérico" ? "0.0% (decimal en Excel)" : "0.0% (texto con %)";
    } else if (leadingZeroCodes / nonNull > 0.5) {
      type = "codigo";
      const sortedLens = Object.entries(codeLengths).sort((a, b) => b[1] - a[1]);
      dominantCodeLen = sortedLens[0] ? Number(sortedLens[0][0]) : null;
      format = dominantCodeLen
        ? `${dominantCodeLen} dígitos con ceros a la izquierda`
        : "código con ceros a la izquierda";
    } else if (boolValues / nonNull > 0.8) {
      type = "booleano";
      format = "Sí/No o True/False";
    } else if (totalNums / nonNull > 0.7) {
      if (pureFloats === 0 && dirtyNums === 0) {
        type = "entero";
      } else {
        type = "decimal";
        if (dirtyNums > 0) format = "texto con símbolos numéricos";
      }
    } else {
      type = "texto";
      if (seen.size > 0 && seen.size <= 20 && nonNull >= 5 && seen.size / nonNull < 0.5) {
        format = `categoría (~${seen.size} valores únicos)`;
      }
    }

    const nullPct = total > 0 ? Math.round((nulls / total) * 100) : 0;
    const issues = [];
    if (excelErrors > 0) issues.push(`${excelErrors} errores Excel (#N/A, #REF!, etc.)`);
    if (uncachedFormulas > 0) issues.push(`${uncachedFormulas} fórmulas sin valor en caché`);
    if (dirtyNums > 0) issues.push(`${dirtyNums} con texto/símbolo`);
    if (invalidDates > 0) issues.push(`${invalidDates} fechas inválidas`);
    if (negatives > 0) issues.push(`${negatives} negativos`);
    if (nullPct > 30) issues.push(`${nullPct}% nulos`);

    const status =
      nullPct > 70 || invalidDates > 0 || excelErrors > 0 || uncachedFormulas > 0
        ? "error"
        : issues.length > 0
          ? "warn"
          : "ok";
    const hasAlert = status !== "ok";
    if (hasAlert) alertsCount += 1;

    const syntheticExample = makeSyntheticExample({
      type,
      format,
      storage,
      codeLen: dominantCodeLen,
    });

    return {
      name: col,
      type,
      storage,
      format,
      syntheticExample,
      nullPct,
      uniqueCount: seen.size,
      duplicates: dups,
      negatives,
      excelErrors,
      uncachedFormulas,
      status,
      issues,
      hasAlert,
    };
  });

  const avgNullPct =
    total > 0 && columns.length > 0
      ? Math.round((totalNulls / (total * columns.length)) * 100)
      : 0;
  return { totalRows: total, avgNullPct, alertsCount, colProfiles };
}

export function extractFileSchema(fileName, buffer, sampleLimit = 2000) {
  const isCsv = /\.csv$/i.test(fileName);
  const wb = XLSX.read(buffer, {
    type: "array",
    sheetRows: sampleLimit,
    cellFormula: true,
    cellNF: true,
    sheetStubs: true,
  });
  const csvTotal = isCsv ? countCsvLines(buffer) : null;

  const sheets = wb.SheetNames.map((sheetName) => {
    const ws = wb.Sheets[sheetName];
    const merges = Array.isArray(ws["!merges"]) ? ws["!merges"].length : 0;

    const { colMeta, totalFormulas, totalUncachedFormulas, totalExcelErrors } =
      collectWorksheetMeta(ws);

    const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
    const rawRows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }).slice(0, 50);
    const columns = rows.length > 0 ? Object.keys(rows[0]) : [];

    const profile = profileSheet(rows, columns, colMeta);
    const totalRowsReal = csvTotal !== null ? csvTotal : rows.length;
    const isSampled = rows.length >= sampleLimit && (csvTotal === null || csvTotal > sampleLimit);

    return {
      sheetName,
      columns,
      merges,
      formulas: totalFormulas,
      uncachedFormulas: totalUncachedFormulas,
      excelErrors: totalExcelErrors,
      profile,
      totalRowsReal,
      isSampled,
      sampleLimit,
      sampleRows: rows.slice(0, 4),
      previewRows: rows.slice(0, 50),
      rawRows,
    };
  });
  return { fileName, sheets };
}

export function buildAiSchemasPayload(effectiveFiles, { zeroDataMode = true } = {}) {
  return effectiveFiles.map((f) => ({
    fileName: f.schema.fileName,
    sheets: f.schema.sheets.map((s) => {
      const base = {
        sheetName: s.sheetName,
        totalRows: s.totalRowsReal,
        ...(s.merges > 0 ? { merges: s.merges } : {}),
        ...(s.formulas > 0 ? { formulas: s.formulas } : {}),
        ...(s.uncachedFormulas > 0 ? { uncachedFormulas: s.uncachedFormulas } : {}),
        ...(s.excelErrors > 0 ? { excelErrors: s.excelErrors } : {}),
        columns: (s.profile?.colProfiles || []).map((cp) => ({
          name: cp.name,
          type: cp.type,
          storage: cp.storage,
          ...(cp.format ? { format: cp.format } : {}),
          example: cp.syntheticExample,
          ...(cp.nullPct > 0 ? { nullPct: cp.nullPct } : {}),
          uniqueApprox: cp.uniqueCount,
          ...(cp.negatives > 0 ? { hasNegatives: true } : {}),
          ...(cp.issues?.length > 0 ? { issues: cp.issues } : {}),
        })),
      };
      if (!zeroDataMode) {
        base.sampleRows = s.sampleRows || [];
      }
      return base;
    }),
  }));
}

export function estimatePayloadTokens(obj) {
  const str = typeof obj === "string" ? obj : JSON.stringify(obj ?? {});
  return Math.ceil(str.length / 3.8);
}

export function extractFullSheetRows(buffer, sheetIdx = 0) {
  const wb = XLSX.read(buffer, { type: "array", cellFormula: false });
  const sheetName = wb.SheetNames[sheetIdx] || wb.SheetNames[0];
  if (!sheetName) return { sheetName: "Hoja1", columns: [], rows: [] };
  const ws = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  return { sheetName, columns, rows };
}
