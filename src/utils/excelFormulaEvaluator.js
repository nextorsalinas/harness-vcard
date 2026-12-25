/**
 * Evaluador determinístico local de fórmulas de Excel (100% en el navegador, 0 IA).
 * Resuelve fórmulas sin valor en caché (<f> sin <v>) respetando coordenadas originales
 * (incluidas referencias absolutas con $, rangos entre hojas, rangos de columna completa A:D,
 * nombres definidos, dependencias en cadena, VLOOKUP/HLOOKUP/XLOOKUP/INDEX/MATCH,
 * IF/IFS/IFERROR/IFNA con evaluación perezosa y funciones comunes en inglés y español).
 */

const EXCEL_ERRORS = new Set([
  "#DIV/0!",
  "#VALUE!",
  "#REF!",
  "#NAME?",
  "#N/A",
  "#NUM!",
  "#NULL!",
  "#CALC!",
  "#SPILL!",
]);

function makeError(code, meta = null) {
  const err = { __excelError: EXCEL_ERRORS.has(code) ? code : "#VALUE!" };
  if (meta && typeof meta === "object") {
    Object.assign(err, meta);
  }
  return err;
}

export function isExcelErrorValue(val) {
  return Boolean(val && typeof val === "object" && typeof val.__excelError === "string");
}

function isRangeValue(val) {
  return Boolean(val && typeof val === "object" && val.__range);
}

export function colLettersToIndex(letters) {
  let idx = 0;
  const up = String(letters || "").toUpperCase();
  for (let i = 0; i < up.length; i++) {
    idx = idx * 26 + (up.charCodeAt(i) - 64);
  }
  return idx - 1;
}

export function parseCellRef(refStr) {
  const m = String(refStr || "").match(/^\$?([A-Za-z]{1,3})\$?(\d+)$/);
  if (!m) return null;
  return {
    col: colLettersToIndex(m[1]),
    row: parseInt(m[2], 10) - 1, // 0-indexed
  };
}

function parseColRef(colStr) {
  const m = String(colStr || "").match(/^\$?([A-Za-z]{1,3})$/);
  return m ? colLettersToIndex(m[1]) : null;
}

function parseRowRef(rowStr) {
  const m = String(rowStr || "").match(/^\$?(\d+)$/);
  return m ? parseInt(m[1], 10) - 1 : null;
}

function normalizeLookupText(val) {
  return String(val ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("es-MX");
}

function lookupValuesEqualExact(a, b, { allowWildcards = false } = {}) {
  if (a === null || a === undefined || a === "") {
    return b === null || b === undefined || b === "";
  }
  if (b === null || b === undefined || b === "") return false;
  if (typeof a === "boolean" || typeof b === "boolean") {
    return typeof a === "boolean" && typeof b === "boolean" && a === b;
  }
  if (typeof a === "number" && typeof b === "number") {
    return Math.abs(a - b) <= 1e-12;
  }
  const sa = normalizeLookupText(a);
  const sb = normalizeLookupText(b);
  if (allowWildcards && typeof a === "string" && (sa.includes("*") || sa.includes("?"))) {
    const esc = sa
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/~\\\*/g, "\\*")
      .replace(/~\\\?/g, "\\?")
      .replace(/(?<!\\)\*/g, ".*")
      .replace(/(?<!\\)\?/g, ".");
    return new RegExp(`^${esc}$`, "i").test(sb);
  }
  return sa === sb;
}

function compareLookupValues(a, b) {
  if (typeof a === "number" && typeof b === "number") {
    if (Math.abs(a - b) <= 1e-12) return 0;
    return a < b ? -1 : 1;
  }
  if (typeof a === "string" && typeof b === "string") {
    const sa = normalizeLookupText(a);
    const sb = normalizeLookupText(b);
    if (sa === sb) return 0;
    return sa < sb ? -1 : 1;
  }
  if (typeof a === "boolean" && typeof b === "boolean") {
    return a === b ? 0 : a ? 1 : -1;
  }
  return null; // tipos incompatibles
}

function tokenizeFormula(formula) {
  const src = String(formula || "").trim().replace(/^=+/, "");
  const tokens = [];
  let i = 0;
  const n = src.length;

  const isAfterColColon = () =>
    tokens.length >= 2 &&
    tokens[tokens.length - 1].type === "COLON" &&
    tokens[tokens.length - 2].type === "COL";

  const isAfterRowColon = () =>
    tokens.length >= 2 &&
    tokens[tokens.length - 1].type === "COLON" &&
    tokens[tokens.length - 2].type === "ROW";

  while (i < n) {
    const ch = src[i];

    // Espacios
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    // Operador de intersección implícita de Excel 365 (@)
    if (ch === "@") {
      i += 1;
      continue;
    }

    // Cadena entre comillas dobles ("...")
    if (ch === '"') {
      let str = "";
      i += 1;
      while (i < n) {
        if (src[i] === '"') {
          if (src[i + 1] === '"') {
            str += '"';
            i += 2;
          } else {
            i += 1;
            break;
          }
        } else {
          str += src[i];
          i += 1;
        }
      }
      tokens.push({ type: "STRING", value: str });
      continue;
    }

    // Referencia con nombre de hoja entre comillas simples ('Hoja 1'!A1, 'Hoja 1'!$A:$D, 'Hoja 1'!$1:$5)
    if (ch === "'") {
      let sheet = "";
      let j = i + 1;
      while (j < n) {
        if (src[j] === "'") {
          if (src[j + 1] === "'") {
            sheet += "'";
            j += 2;
          } else {
            j += 1;
            break;
          }
        } else {
          sheet += src[j];
          j += 1;
        }
      }
      if (src[j] === "!") {
        j += 1;
        const rest = src.slice(j);
        const refMatch = rest.match(/^(\$?[A-Za-z]{1,3}\$?\d+)/);
        if (refMatch) {
          tokens.push({ type: "CELL", sheet, ref: refMatch[1] });
          i = j + refMatch[1].length;
          continue;
        }
        const colRangeMatch = rest.match(/^(\$?[A-Za-z]{1,3})(?=\s*:)/);
        if (colRangeMatch) {
          tokens.push({ type: "COL", sheet, col: colRangeMatch[1] });
          i = j + colRangeMatch[1].length;
          continue;
        }
        const rowRangeMatch = rest.match(/^(\$?\d+)(?=\s*:)/);
        if (rowRangeMatch) {
          tokens.push({ type: "ROW", sheet, row: rowRangeMatch[1] });
          i = j + rowRangeMatch[1].length;
          continue;
        }
      }
      throw new Error(`Referencia de hoja inválida cerca de '${sheet}'`);
    }

    // Error literal (#DIV/0!, #N/A, etc.)
    if (ch === "#") {
      const rest = src.slice(i);
      const errMatch = rest.match(/^#(?:DIV\/0!|VALUE!|REF!|NAME\?|N\/A|NUM!|NULL!|CALC!|SPILL!)/i);
      if (errMatch) {
        tokens.push({ type: "ERROR", value: errMatch[0].toUpperCase() });
        i += errMatch[0].length;
        continue;
      }
    }

    // Rango de fila completa ($1:$5 o 1:5)
    if (ch === "$" && /\d/.test(src[i + 1] || "")) {
      const rest = src.slice(i);
      const rowMatch = rest.match(/^(\$\d+)/);
      if (rowMatch && (isAfterRowColon() || /^\s*:\s*\$?\d+/.test(rest.slice(rowMatch[0].length)))) {
        tokens.push({ type: "ROW", sheet: null, row: rowMatch[1] });
        i += rowMatch[0].length;
        continue;
      }
    }

    // Número literal (o inicio/fin de rango de fila 1:5)
    if (/\d/.test(ch) || (ch === "." && /\d/.test(src[i + 1] || ""))) {
      const rest = src.slice(i);
      const intRowMatch = rest.match(/^(\d+)/);
      if (
        intRowMatch &&
        (isAfterRowColon() || /^\s*:\s*\$?\d+(?![.\d])/.test(rest.slice(intRowMatch[0].length))) &&
        !/^[.\d]/.test(rest.slice(intRowMatch[0].length, intRowMatch[0].length + 1))
      ) {
        tokens.push({ type: "ROW", sheet: null, row: intRowMatch[1] });
        i += intRowMatch[0].length;
        continue;
      }
      const numMatch = rest.match(/^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/);
      if (numMatch) {
        tokens.push({ type: "NUMBER", value: parseFloat(numMatch[0]) });
        i += numMatch[0].length;
        continue;
      }
    }

    // Operadores de 2 caracteres
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      tokens.push({ type: "OP", value: two });
      i += 2;
      continue;
    }

    // Operadores y puntuación de 1 carácter
    if ("+-*/^&=<>%(),;:".includes(ch)) {
      if (ch === "(") tokens.push({ type: "LPAREN", value: ch });
      else if (ch === ")") tokens.push({ type: "RPAREN", value: ch });
      else if (ch === "," || ch === ";") tokens.push({ type: "COMMA", value: ch });
      else if (ch === ":") tokens.push({ type: "COLON", value: ch });
      else tokens.push({ type: "OP", value: ch });
      i += 1;
      continue;
    }

    // Referencia de celda absoluta/relativa, rango de columna, nombre de hoja sin comillas o función
    if (/[A-Za-z_$\u00C0-\u024F]/.test(ch)) {
      const rest = src.slice(i);

      // Hoja sin comillas seguida de ! y celda (ej. Hoja1!$A$1)
      const sheetRefMatch = rest.match(/^([A-Za-z0-9_.\u00C0-\u024F]+)!(\$?[A-Za-z]{1,3}\$?\d+)/);
      if (sheetRefMatch) {
        tokens.push({ type: "CELL", sheet: sheetRefMatch[1], ref: sheetRefMatch[2] });
        i += sheetRefMatch[0].length;
        continue;
      }

      // Hoja sin comillas seguida de ! y columna completa (ej. Catalogo!$A:$D)
      const sheetColMatch = rest.match(/^([A-Za-z0-9_.\u00C0-\u024F]+)!(\$?[A-Za-z]{1,3})(?=\s*:)/);
      if (sheetColMatch) {
        tokens.push({ type: "COL", sheet: sheetColMatch[1], col: sheetColMatch[2] });
        i += sheetColMatch[0].length;
        continue;
      }

      // Hoja sin comillas seguida de ! y fila completa (ej. Catalogo!$1:$5)
      const sheetRowMatch = rest.match(/^([A-Za-z0-9_.\u00C0-\u024F]+)!(\$?\d+)(?=\s*:)/);
      if (sheetRowMatch) {
        tokens.push({ type: "ROW", sheet: sheetRowMatch[1], row: sheetRowMatch[2] });
        i += sheetRowMatch[0].length;
        continue;
      }

      // Celda pura ($L$3, H6, AA120) siempre que NO vaya seguida de '('
      const cellMatch = rest.match(/^(\$?[A-Za-z]{1,3}\$?\d+)(?!\s*\()/);
      if (cellMatch && !/^[A-Za-z0-9_.]/.test(rest.slice(cellMatch[0].length, cellMatch[0].length + 1))) {
        tokens.push({ type: "CELL", sheet: null, ref: cellMatch[1] });
        i += cellMatch[0].length;
        continue;
      }

      // Rango de columna completa en hoja activa ($A:$D, A:B) o extremo derecho después de ':'
      const colMatch = rest.match(/^(\$?[A-Za-z]{1,3})/);
      if (
        colMatch &&
        !/^[A-Za-z0-9_.]/.test(rest.slice(colMatch[0].length, colMatch[0].length + 1)) &&
        (isAfterColColon() ||
          /^\s*:\s*\$?[A-Za-z]{1,3}(?![A-Za-z0-9_.(])/.test(rest.slice(colMatch[0].length)))
      ) {
        tokens.push({ type: "COL", sheet: null, col: colMatch[1] });
        i += colMatch[0].length;
        continue;
      }

      // Identificador / Función (incluye _xlfn., puntos como SI.ERROR, SUMAR.SI.CONJUNTO)
      const identMatch = rest.match(/^[A-Za-z_\u00C0-\u024F][A-Za-z0-9_.\u00C0-\u024F]*/);
      if (identMatch) {
        const raw = identMatch[0];
        const up = raw.toUpperCase();
        if (up === "TRUE" || up === "VERDADERO") {
          tokens.push({ type: "BOOL", value: true });
        } else if (up === "FALSE" || up === "FALSO") {
          tokens.push({ type: "BOOL", value: false });
        } else {
          tokens.push({ type: "IDENT", value: up });
        }
        i += raw.length;
        continue;
      }
    }

    throw new Error(`Token no reconocido '${ch}' en fórmula: ${formula}`);
  }

  return tokens;
}

function toNumberStrict(val) {
  if (isExcelErrorValue(val)) return val;
  if (val === null || val === undefined || val === "") return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : makeError("#NUM!");
  if (typeof val === "boolean") return val ? 1 : 0;
  if (typeof val === "string") {
    let s = val.trim();
    if (!s) return 0;
    const isPct = s.endsWith("%");
    if (isPct) s = s.slice(0, -1).trim();
    s = s.replace(/\s*(mxn|usd|eur|pesos?)\s*$/i, "").replace(/^[\$\€\£]\s*/, "");
    const cleaned = s.replace(/,/g, "");
    if (!cleaned) return makeError("#VALUE!");
    const n = Number(cleaned);
    if (Number.isFinite(n)) return isPct ? n / 100 : n;
    return makeError("#VALUE!");
  }
  return makeError("#VALUE!");
}

function toBool(val) {
  if (isExcelErrorValue(val)) return val;
  if (typeof val === "boolean") return val;
  if (typeof val === "number") return val !== 0;
  if (val === null || val === undefined || val === "") return false;
  if (typeof val === "string") {
    const up = val.trim().toUpperCase();
    if (up === "TRUE" || up === "VERDADERO") return true;
    if (up === "FALSE" || up === "FALSO") return false;
    return makeError("#VALUE!");
  }
  return makeError("#VALUE!");
}

function toStr(val) {
  if (isExcelErrorValue(val)) return val;
  if (val === null || val === undefined) return "";
  if (typeof val === "boolean") return val ? "TRUE" : "FALSE";
  return String(val);
}

function matchesCriteria(val, criteria) {
  if (isExcelErrorValue(val)) return false;
  if (typeof criteria === "number" || typeof criteria === "boolean") {
    return val === criteria;
  }
  const cStr = String(criteria ?? "").trim();
  const opMatch = cStr.match(/^(<>|<=|>=|<|>|=)(.*)$/);
  if (opMatch) {
    const op = opMatch[1];
    const rhsRaw = opMatch[2].trim();
    const rhsNum = rhsRaw !== "" && Number.isFinite(Number(rhsRaw)) ? Number(rhsRaw) : null;
    if (rhsNum !== null && typeof val === "number") {
      if (op === "=") return val === rhsNum;
      if (op === "<>") return val !== rhsNum;
      if (op === "<") return val < rhsNum;
      if (op === "<=") return val <= rhsNum;
      if (op === ">") return val > rhsNum;
      if (op === ">=") return val >= rhsNum;
    }
    const lv = normalizeLookupText(val);
    const rv = normalizeLookupText(rhsRaw);
    if (op === "=") return lv === rv;
    if (op === "<>") return lv !== rv;
    if (op === "<") return lv < rv;
    if (op === "<=") return lv <= rv;
    if (op === ">") return lv > rv;
    if (op === ">=") return lv >= rv;
  }
  if (cStr.includes("*") || cStr.includes("?")) {
    const esc = cStr
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*/g, ".*")
      .replace(/\?/g, ".");
    return new RegExp(`^${esc}$`, "i").test(String(val ?? ""));
  }
  if (typeof val === "number" && cStr !== "" && Number.isFinite(Number(cStr))) {
    return val === Number(cStr);
  }
  return normalizeLookupText(val) === normalizeLookupText(cStr);
}

function excelSerialFromYMD(y, m, d) {
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (Number.isNaN(dt.getTime())) return makeError("#NUM!");
  return Math.round(dt.getTime() / 86400000 + 25569);
}

function ymdFromExcelSerial(serial) {
  const n = toNumberStrict(serial);
  if (isExcelErrorValue(n)) return n;
  const dt = new Date(Math.round((Math.floor(n) - 25569) * 86400 * 1000));
  if (Number.isNaN(dt.getTime())) return makeError("#VALUE!");
  return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), dow: dt.getUTCDay() };
}

/**
 * Crea un evaluador con memoización, resolución por dependencias y detección de ciclos
 * para una hoja (y cualquier otra hoja del libro).
 *
 * @param {object} ctx
 * @param {function(string|null, number, number): {v: any, f: string|null, isError?: boolean, isEmpty?: boolean, isInvalidInput?: boolean, invalidReason?: string, needsEval?: boolean}} ctx.getCell
 * @param {function(string|null): {minRow: number, maxRow: number, minCol: number, maxCol: number}|null} [ctx.getSheetBounds]
 * @param {Map<string, {ref: string, sheet?: string|null}>|Object} [ctx.definedNames]
 * @param {string} ctx.defaultSheet
 */
export function createFormulaEvaluator({
  getCell,
  getSheetBounds = null,
  definedNames = null,
  defaultSheet = "__active__",
}) {
  const cache = new Map();
  const visiting = new Set();
  const visitingNames = new Set();

  const namesMap = new Map();
  if (definedNames instanceof Map) {
    for (const [k, v] of definedNames.entries()) {
      namesMap.set(String(k).toUpperCase(), v);
    }
  } else if (definedNames && typeof definedNames === "object") {
    for (const [k, v] of Object.entries(definedNames)) {
      namesMap.set(String(k).toUpperCase(), v);
    }
  }

  function cellKey(sheet, r, c) {
    return `${String(sheet || defaultSheet).toLowerCase()}!${r},${c}`;
  }

  function resolveCellValue(sheet, r, c) {
    const targetSheet = sheet || defaultSheet;
    const key = cellKey(targetSheet, r, c);
    if (cache.has(key)) return cache.get(key);
    if (visiting.has(key)) return makeError("#REF!");

    const cell = getCell(targetSheet, r, c);
    if (!cell) {
      cache.set(key, null);
      return null;
    }

    // Celda marcada como dato inválido (ej. texto "diez", cantidad negativa, precio vacío, descuento 15, o código no encontrado)
    if (cell.isInvalidInput) {
      const inv = {
        __invalidInput: true,
        reason: cell.invalidReason || "Dato inválido",
        lookupNotFound: Boolean(cell.lookupNotFound),
        lookupValue: cell.lookupValue ?? null,
      };
      cache.set(key, inv);
      return inv;
    }

    // Fórmula que necesita evaluación local (resuelve dependencias recursivamente)
    if (cell.f && (cell.needsEval || cell.isEmpty)) {
      visiting.add(key);
      let res;
      try {
        res = evalFormulaString(cell.f, targetSheet, r, c);
      } catch {
        res = { __unsupported: true };
      } finally {
        visiting.delete(key);
      }
      cache.set(key, res);
      return res;
    }

    if (cell.isError) {
      const errVal = makeError(String(cell.v || "#VALUE!").toUpperCase());
      cache.set(key, errVal);
      return errVal;
    }

    const val = cell.isEmpty ? null : cell.v;
    cache.set(key, val);
    return val;
  }

  function expandRange(rangeObj) {
    const { sheet, r1, c1, r2, c2 } = rangeObj.__range;
    const minR = Math.min(r1, r2);
    const maxR = Math.max(r1, r2);
    const minC = Math.min(c1, c2);
    const maxC = Math.max(c1, c2);
    const out = [];
    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        out.push(resolveCellValue(sheet, r, c));
      }
    }
    return out;
  }

  function getRangeBounds(rangeObj) {
    const { sheet, r1, c1, r2, c2 } = rangeObj.__range;
    return {
      sheet,
      minR: Math.min(r1, r2),
      maxR: Math.max(r1, r2),
      minC: Math.min(c1, c2),
      maxC: Math.max(c1, c2),
      rowCount: Math.abs(r2 - r1) + 1,
      colCount: Math.abs(c2 - c1) + 1,
    };
  }

  function collectNumericArgs(args, { ignoreStringsInRanges = true } = {}) {
    const nums = [];
    for (const arg of args) {
      if (isRangeValue(arg)) {
        for (const v of expandRange(arg)) {
          if (v && v.__unsupported) return v;
          if (v && v.__invalidInput) continue; // En rangos (ej. SUM(K6:K60)), omitir filas en cuarentena
          if (isExcelErrorValue(v)) {
            if (v.__lookupNotFound) continue; // En rangos SUM, omitir filas con código no encontrado
            return v;
          }
          if (typeof v === "number" && Number.isFinite(v)) {
            nums.push(v);
          } else if (!ignoreStringsInRanges && typeof v === "string" && v.trim() !== "") {
            const n = Number(v.trim());
            if (Number.isFinite(n)) nums.push(n);
          }
        }
      } else {
        if (arg && arg.__unsupported) return arg;
        if (arg && arg.__invalidInput) return arg;
        if (isExcelErrorValue(arg)) return arg;
        if (arg === null || arg === undefined || arg === "") continue;
        const n = toNumberStrict(arg);
        if (isExcelErrorValue(n)) return n;
        nums.push(n);
      }
    }
    return nums;
  }

  function normalizeFuncName(rawName) {
    return String(rawName || "")
      .toUpperCase()
      .replace(/^(?:_XLFN\.|_XLWS\.|_XLPM\.)+/g, "");
  }

  function callFunction(rawName, args, ctxRow = 0, ctxCol = 0) {
    const name = normalizeFuncName(rawName);

    // Funciones de inspección de errores/tipos
    if (name === "IFERROR" || name === "SI.ERROR") {
      if (args.length < 2) return makeError("#VALUE!");
      const v = args[0];
      if (v && v.__unsupported) return v;
      if (v && v.__invalidInput) return v;
      return isExcelErrorValue(v) ? args[1] : v;
    }
    if (name === "IFNA" || name === "SI.ND") {
      if (args.length < 2) return makeError("#VALUE!");
      const v = args[0];
      if (v && v.__unsupported) return v;
      if (v && v.__invalidInput) return v;
      return isExcelErrorValue(v) && v.__excelError === "#N/A" ? args[1] : v;
    }
    if (name === "ISERROR" || name === "ESERROR") {
      return isExcelErrorValue(args[0]);
    }
    if (name === "ISERR" || name === "ESERR") {
      return isExcelErrorValue(args[0]) && args[0].__excelError !== "#N/A";
    }
    if (name === "ISNA" || name === "ESNOD") {
      return isExcelErrorValue(args[0]) && args[0].__excelError === "#N/A";
    }
    if (name === "NA" || name === "NOD") {
      return makeError("#N/A");
    }
    if (name === "ISBLANK" || name === "ESBLANCO") {
      const v = args[0];
      return v === null || v === undefined || v === "";
    }
    if (name === "ISNUMBER" || name === "ESNUMERO") {
      return typeof args[0] === "number" && Number.isFinite(args[0]);
    }
    if (name === "ISTEXT" || name === "ESTEXTO") {
      return typeof args[0] === "string";
    }
    if (name === "ISLOGICAL" || name === "ESLOGICO") {
      return typeof args[0] === "boolean";
    }

    // IF / SI
    if (name === "IF" || name === "SI") {
      if (args.length < 2) return makeError("#VALUE!");
      if (args[0] && (args[0].__unsupported || args[0].__invalidInput)) return args[0];
      const cond = toBool(args[0]);
      if (isExcelErrorValue(cond)) return cond;
      return cond ? args[1] : args.length >= 3 ? args[2] : false;
    }

    // IFS / SI.CONJUNTO
    if (name === "IFS" || name === "SI.CONJUNTO") {
      if (args.length < 2 || args.length % 2 !== 0) return makeError("#VALUE!");
      for (let i = 0; i < args.length; i += 2) {
        const cRaw = args[i];
        if (cRaw && (cRaw.__unsupported || cRaw.__invalidInput)) return cRaw;
        const c = toBool(cRaw);
        if (isExcelErrorValue(c)) return c;
        if (c) return args[i + 1];
      }
      return makeError("#N/A");
    }

    // SWITCH / CAMBIAR
    if (name === "SWITCH" || name === "CAMBIAR") {
      if (args.length < 3) return makeError("#VALUE!");
      const expr = args[0];
      if (expr && (expr.__unsupported || expr.__invalidInput)) return expr;
      if (isExcelErrorValue(expr)) return expr;
      const hasDefault = args.length % 2 === 0;
      const pairEnd = hasDefault ? args.length - 1 : args.length;
      for (let i = 1; i < pairEnd; i += 2) {
        if (lookupValuesEqualExact(expr, args[i])) {
          return args[i + 1];
        }
      }
      return hasDefault ? args[args.length - 1] : makeError("#N/A");
    }

    // CHOOSE / ELEGIR
    if (name === "CHOOSE" || name === "ELEGIR") {
      if (args.length < 2) return makeError("#VALUE!");
      if (args[0] && (args[0].__unsupported || args[0].__invalidInput)) return args[0];
      const idx = toNumberStrict(args[0]);
      if (isExcelErrorValue(idx)) return idx;
      const k = Math.trunc(idx);
      if (k < 1 || k >= args.length) return makeError("#VALUE!");
      return args[k];
    }

    // VLOOKUP / BUSCARV (coincidencia exacta con trim + ignore-case y coincidencia aproximada)
    if (name === "VLOOKUP" || name === "BUSCARV") {
      if (args.length < 3 || !isRangeValue(args[1])) return makeError("#VALUE!");
      const lookupVal = args[0];
      if (lookupVal && (lookupVal.__unsupported || lookupVal.__invalidInput)) return lookupVal;
      if (isExcelErrorValue(lookupVal)) return lookupVal;

      const colIdxRaw = args[2];
      if (colIdxRaw && (colIdxRaw.__unsupported || colIdxRaw.__invalidInput)) return colIdxRaw;
      const colIdxNum = toNumberStrict(colIdxRaw);
      if (isExcelErrorValue(colIdxNum)) return colIdxNum;
      const colIndex = Math.trunc(colIdxNum);
      const { sheet, minR, maxR, minC, colCount } = getRangeBounds(args[1]);
      if (colIndex < 1) return makeError("#VALUE!");
      if (colIndex > colCount) return makeError("#REF!");

      // Por defecto en Excel, range_lookup = TRUE si se omite; FALSE o 0 = coincidencia exacta
      let approx = true;
      if (args.length >= 4 && args[3] !== null && args[3] !== undefined) {
        const rl = toBool(args[3]);
        if (isExcelErrorValue(rl)) return rl;
        approx = rl;
      }

      if (lookupVal === null || lookupVal === undefined || lookupVal === "") {
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: "(vacío)" });
      }

      const targetCol = minC + colIndex - 1;

      if (!approx) {
        for (let r = minR; r <= maxR; r++) {
          const keyCell = resolveCellValue(sheet, r, minC);
          if (keyCell && keyCell.__unsupported) return keyCell;
          if (keyCell && keyCell.__invalidInput) continue;
          if (isExcelErrorValue(keyCell)) continue;
          if (lookupValuesEqualExact(lookupVal, keyCell, { allowWildcards: true })) {
            return resolveCellValue(sheet, r, targetCol);
          }
        }
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal) });
      }

      // Coincidencia aproximada (tabla ordenada ascendente)
      let matchedRow = -1;
      for (let r = minR; r <= maxR; r++) {
        const keyCell = resolveCellValue(sheet, r, minC);
        if (keyCell && keyCell.__unsupported) return keyCell;
        if (keyCell === null || keyCell === undefined || keyCell === "" || isExcelErrorValue(keyCell)) continue;
        const cmp = compareLookupValues(keyCell, lookupVal);
        if (cmp === null) continue;
        if (cmp <= 0) matchedRow = r;
        else break;
      }
      if (matchedRow === -1) {
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal) });
      }
      return resolveCellValue(sheet, matchedRow, targetCol);
    }

    // HLOOKUP / BUSCARH
    if (name === "HLOOKUP" || name === "BUSCARH") {
      if (args.length < 3 || !isRangeValue(args[1])) return makeError("#VALUE!");
      const lookupVal = args[0];
      if (lookupVal && (lookupVal.__unsupported || lookupVal.__invalidInput)) return lookupVal;
      if (isExcelErrorValue(lookupVal)) return lookupVal;

      const rowIdxNum = toNumberStrict(args[2]);
      if (isExcelErrorValue(rowIdxNum)) return rowIdxNum;
      const rowIndex = Math.trunc(rowIdxNum);
      const { sheet, minR, minC, maxC, rowCount } = getRangeBounds(args[1]);
      if (rowIndex < 1) return makeError("#VALUE!");
      if (rowIndex > rowCount) return makeError("#REF!");

      let approx = true;
      if (args.length >= 4 && args[3] !== null && args[3] !== undefined) {
        const rl = toBool(args[3]);
        if (isExcelErrorValue(rl)) return rl;
        approx = rl;
      }

      if (lookupVal === null || lookupVal === undefined || lookupVal === "") {
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: "(vacío)" });
      }

      const targetRow = minR + rowIndex - 1;

      if (!approx) {
        for (let c = minC; c <= maxC; c++) {
          const keyCell = resolveCellValue(sheet, minR, c);
          if (keyCell && keyCell.__unsupported) return keyCell;
          if (isExcelErrorValue(keyCell)) continue;
          if (lookupValuesEqualExact(lookupVal, keyCell, { allowWildcards: true })) {
            return resolveCellValue(sheet, targetRow, c);
          }
        }
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal) });
      }

      let matchedCol = -1;
      for (let c = minC; c <= maxC; c++) {
        const keyCell = resolveCellValue(sheet, minR, c);
        if (keyCell && keyCell.__unsupported) return keyCell;
        if (keyCell === null || keyCell === undefined || keyCell === "" || isExcelErrorValue(keyCell)) continue;
        const cmp = compareLookupValues(keyCell, lookupVal);
        if (cmp === null) continue;
        if (cmp <= 0) matchedCol = c;
        else break;
      }
      if (matchedCol === -1) {
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal) });
      }
      return resolveCellValue(sheet, targetRow, matchedCol);
    }

    // MATCH / COINCIDIR
    if (name === "MATCH" || name === "COINCIDIR") {
      if (args.length < 2 || !isRangeValue(args[1])) return makeError("#VALUE!");
      const lookupVal = args[0];
      if (lookupVal && (lookupVal.__unsupported || lookupVal.__invalidInput)) return lookupVal;
      if (isExcelErrorValue(lookupVal)) return lookupVal;

      const { minR, maxR, minC, maxC, rowCount, colCount } = getRangeBounds(args[1]);
      if (rowCount > 1 && colCount > 1) return makeError("#N/A");

      let matchType = 1;
      if (args.length >= 3 && args[2] !== null && args[2] !== undefined) {
        const mt = toNumberStrict(args[2]);
        if (isExcelErrorValue(mt)) return mt;
        matchType = mt === 0 ? 0 : mt < 0 ? -1 : 1;
      }

      const vals = expandRange(args[1]);
      if (matchType === 0) {
        for (let idx = 0; idx < vals.length; idx++) {
          const v = vals[idx];
          if (v && v.__unsupported) return v;
          if (isExcelErrorValue(v)) continue;
          if (lookupValuesEqualExact(lookupVal, v, { allowWildcards: true })) {
            return idx + 1;
          }
        }
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal ?? "(vacío)") });
      }

      let matched = -1;
      for (let idx = 0; idx < vals.length; idx++) {
        const v = vals[idx];
        if (v && v.__unsupported) return v;
        if (v === null || v === undefined || v === "" || isExcelErrorValue(v)) continue;
        const cmp = compareLookupValues(v, lookupVal);
        if (cmp === null) continue;
        if (matchType === 1) {
          if (cmp <= 0) matched = idx;
          else break;
        } else {
          if (cmp >= 0) matched = idx;
          else break;
        }
      }
      return matched >= 0
        ? matched + 1
        : makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal ?? "(vacío)") });
    }

    // INDEX / INDICE
    if (name === "INDEX" || name === "INDICE") {
      if (args.length < 2 || !isRangeValue(args[0])) return makeError("#VALUE!");
      const { sheet, minR, maxR, minC, maxC, rowCount, colCount } = getRangeBounds(args[0]);
      const rArg = args[1];
      const cArg = args.length >= 3 ? args[2] : null;
      if (rArg && (rArg.__unsupported || rArg.__invalidInput)) return rArg;
      if (cArg && (cArg.__unsupported || cArg.__invalidInput)) return cArg;
      if (isExcelErrorValue(rArg)) return rArg;
      if (isExcelErrorValue(cArg)) return cArg;

      let rowNum = rArg === null || rArg === undefined ? 0 : Math.trunc(toNumberStrict(rArg));
      let colNum = cArg === null || cArg === undefined ? null : Math.trunc(toNumberStrict(cArg));
      if (isExcelErrorValue(rowNum)) return rowNum;
      if (colNum !== null && isExcelErrorValue(colNum)) return colNum;

      // Vector de 1 fila con solo row_num indicado: indexar por columna
      if (rowCount === 1 && colCount > 1 && colNum === null) {
        colNum = rowNum;
        rowNum = 1;
      } else if (colNum === null) {
        colNum = colCount === 1 ? 1 : 0;
      }

      if (rowNum < 0 || rowNum > rowCount || colNum < 0 || colNum > colCount) {
        return makeError("#REF!");
      }
      if (rowNum === 0 && colNum === 0) {
        return args[0];
      }
      if (rowNum === 0) {
        return { __range: { sheet, r1: minR, r2: maxR, c1: minC + colNum - 1, c2: minC + colNum - 1 } };
      }
      if (colNum === 0) {
        return { __range: { sheet, r1: minR + rowNum - 1, r2: minR + rowNum - 1, c1: minC, c2: maxC } };
      }
      return resolveCellValue(sheet, minR + rowNum - 1, minC + colNum - 1);
    }

    // XLOOKUP / BUSCARX
    if (name === "XLOOKUP" || name === "BUSCARX") {
      if (args.length < 3 || !isRangeValue(args[1]) || !isRangeValue(args[2])) {
        return makeError("#VALUE!");
      }
      const lookupVal = args[0];
      if (lookupVal && (lookupVal.__unsupported || lookupVal.__invalidInput)) return lookupVal;
      if (isExcelErrorValue(lookupVal)) return lookupVal;

      const hasIfNotFound = args.length >= 4 && args[3] !== undefined && args[3] !== null;
      const ifNotFound = hasIfNotFound ? args[3] : null;
      let matchMode = 0;
      if (args.length >= 5 && args[4] !== null && args[4] !== undefined) {
        const mm = toNumberStrict(args[4]);
        if (isExcelErrorValue(mm)) return mm;
        matchMode = Math.trunc(mm);
      }
      let searchMode = 1;
      if (args.length >= 6 && args[5] !== null && args[5] !== undefined) {
        const sm = toNumberStrict(args[5]);
        if (isExcelErrorValue(sm)) return sm;
        searchMode = Math.trunc(sm);
      }

      const lVals = expandRange(args[1]);
      const rVals = expandRange(args[2]);
      const indices = [];
      if (searchMode === -1) {
        for (let i = lVals.length - 1; i >= 0; i--) indices.push(i);
      } else {
        for (let i = 0; i < lVals.length; i++) indices.push(i);
      }

      let foundIdx = -1;
      if (matchMode === 0 || matchMode === 2) {
        for (const i of indices) {
          const v = lVals[i];
          if (v && v.__unsupported) return v;
          if (isExcelErrorValue(v)) continue;
          if (lookupValuesEqualExact(lookupVal, v, { allowWildcards: matchMode === 2 })) {
            foundIdx = i;
            break;
          }
        }
      } else if (matchMode === -1 || matchMode === 1) {
        let bestVal = null;
        for (const i of indices) {
          const v = lVals[i];
          if (v && v.__unsupported) return v;
          if (v === null || v === undefined || v === "" || isExcelErrorValue(v)) continue;
          const cmp = compareLookupValues(v, lookupVal);
          if (cmp === null) continue;
          if (cmp === 0) {
            foundIdx = i;
            break;
          }
          if (matchMode === -1 && cmp < 0) {
            if (bestVal === null || compareLookupValues(v, bestVal) > 0) {
              bestVal = v;
              foundIdx = i;
            }
          } else if (matchMode === 1 && cmp > 0) {
            if (bestVal === null || compareLookupValues(v, bestVal) < 0) {
              bestVal = v;
              foundIdx = i;
            }
          }
        }
      }

      if (foundIdx === -1) {
        return hasIfNotFound
          ? ifNotFound
          : makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal ?? "(vacío)") });
      }
      if (foundIdx >= rVals.length) return makeError("#REF!");
      return rVals[foundIdx];
    }

    // LOOKUP / BUSCAR
    if (name === "LOOKUP" || name === "BUSCAR") {
      if (args.length < 2 || !isRangeValue(args[1])) return makeError("#VALUE!");
      const lookupVal = args[0];
      if (lookupVal && (lookupVal.__unsupported || lookupVal.__invalidInput)) return lookupVal;
      if (isExcelErrorValue(lookupVal)) return lookupVal;
      const lVals = expandRange(args[1]);
      const rVals = args[2] && isRangeValue(args[2]) ? expandRange(args[2]) : lVals;
      let matched = -1;
      for (let i = 0; i < lVals.length; i++) {
        const v = lVals[i];
        if (v === null || v === undefined || v === "" || isExcelErrorValue(v)) continue;
        const cmp = compareLookupValues(v, lookupVal);
        if (cmp === null) continue;
        if (cmp <= 0) matched = i;
        else break;
      }
      if (matched === -1) {
        return makeError("#N/A", { __lookupNotFound: true, lookupValue: String(lookupVal ?? "(vacío)") });
      }
      return matched < rVals.length ? rVals[matched] : makeError("#N/A");
    }

    // ROW / FILA, COLUMN / COLUMNA, ROWS / FILAS, COLUMNS / COLUMNAS
    if (name === "ROW" || name === "FILA") {
      if (args.length === 0) return ctxRow + 1;
      if (isRangeValue(args[0])) return getRangeBounds(args[0]).minR + 1;
      return ctxRow + 1;
    }
    if (name === "COLUMN" || name === "COLUMNA") {
      if (args.length === 0) return ctxCol + 1;
      if (isRangeValue(args[0])) return getRangeBounds(args[0]).minC + 1;
      return ctxCol + 1;
    }
    if (name === "ROWS" || name === "FILAS") {
      if (!isRangeValue(args[0])) return 1;
      return getRangeBounds(args[0]).rowCount;
    }
    if (name === "COLUMNS" || name === "COLUMNAS") {
      if (!isRangeValue(args[0])) return 1;
      return getRangeBounds(args[0]).colCount;
    }

    // SUM / SUMA
    if (name === "SUM" || name === "SUMA") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      return nums.reduce((acc, x) => acc + x, 0);
    }

    // SUMPRODUCT / SUMAPRODUCTO
    if (name === "SUMPRODUCT" || name === "SUMAPRODUCTO") {
      if (args.length === 0) return makeError("#VALUE!");
      const arrays = args.map((a) => (isRangeValue(a) ? expandRange(a) : [a]));
      const len = arrays[0].length;
      if (arrays.some((a) => a.length !== len)) return makeError("#VALUE!");
      let sum = 0;
      for (let i = 0; i < len; i++) {
        let prod = 1;
        let skipRow = false;
        for (const arr of arrays) {
          const v = arr[i];
          if (v && v.__unsupported) return v;
          if (v && v.__invalidInput) {
            skipRow = true;
            break;
          }
          if (isExcelErrorValue(v)) return v;
          const n = typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : 0;
          prod *= n;
        }
        if (!skipRow) sum += prod;
      }
      return sum;
    }

    // AVERAGE / PROMEDIO
    if (name === "AVERAGE" || name === "PROMEDIO") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      if (nums.length === 0) return makeError("#DIV/0!");
      return nums.reduce((acc, x) => acc + x, 0) / nums.length;
    }

    // MIN / MAX
    if (name === "MIN") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      return nums.length === 0 ? 0 : Math.min(...nums);
    }
    if (name === "MAX") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      return nums.length === 0 ? 0 : Math.max(...nums);
    }

    // MEDIAN / MEDIANA
    if (name === "MEDIAN" || name === "MEDIANA") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      if (nums.length === 0) return makeError("#NUM!");
      const sorted = [...nums].sort((a, b) => a - b);
      const mid = Math.floor(sorted.length / 2);
      return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
    }

    // PRODUCT / PRODUCTO
    if (name === "PRODUCT" || name === "PRODUCTO") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      return nums.length === 0 ? 0 : nums.reduce((acc, x) => acc * x, 1);
    }

    // COUNT / CONTAR
    if (name === "COUNT" || name === "CONTAR") {
      const nums = collectNumericArgs(args);
      if (!Array.isArray(nums)) return nums;
      return nums.length;
    }

    // COUNTA / CONTARA
    if (name === "COUNTA" || name === "CONTARA") {
      let cnt = 0;
      for (const arg of args) {
        if (isRangeValue(arg)) {
          for (const v of expandRange(arg)) {
            if (v !== null && v !== undefined && v !== "") cnt += 1;
          }
        } else if (arg !== null && arg !== undefined && arg !== "") {
          cnt += 1;
        }
      }
      return cnt;
    }

    // SUBTOTAL / SUBTOTALES
    if (name === "SUBTOTAL" || name === "SUBTOTALES") {
      if (args.length < 2) return makeError("#VALUE!");
      const code = toNumberStrict(args[0]);
      if (isExcelErrorValue(code)) return code;
      const fnCode = code > 100 ? code - 100 : code;
      const rest = args.slice(1);
      if (fnCode === 1) return callFunction("AVERAGE", rest, ctxRow, ctxCol);
      if (fnCode === 2) return callFunction("COUNT", rest, ctxRow, ctxCol);
      if (fnCode === 3) return callFunction("COUNTA", rest, ctxRow, ctxCol);
      if (fnCode === 4) return callFunction("MAX", rest, ctxRow, ctxCol);
      if (fnCode === 5) return callFunction("MIN", rest, ctxRow, ctxCol);
      if (fnCode === 6) return callFunction("PRODUCT", rest, ctxRow, ctxCol);
      if (fnCode === 9) return callFunction("SUM", rest, ctxRow, ctxCol);
      return { __unsupported: true, fn: name };
    }

    // Propagar invalidInput / unsupported en funciones escalares matemáticas/texto/fecha
    for (const a of args) {
      if (!isRangeValue(a) && a && (a.__unsupported || a.__invalidInput)) return a;
    }

    // ROUND / REDONDEAR / ROUNDUP / ROUNDDOWN / ABS / INT / MOD / TRUNC / POWER / SQRT / SIGN / CEILING / FLOOR / MROUND
    if (name === "ROUND" || name === "REDONDEAR") {
      const x = toNumberStrict(args[0]);
      const d = args.length >= 2 ? toNumberStrict(args[1]) : 0;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(d)) return d;
      const f = Math.pow(10, Math.trunc(d));
      return Math.round((x + Number.EPSILON) * f) / f;
    }
    if (name === "ROUNDUP" || name === "REDONDEAR.MAS") {
      const x = toNumberStrict(args[0]);
      const d = args.length >= 2 ? toNumberStrict(args[1]) : 0;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(d)) return d;
      const f = Math.pow(10, Math.trunc(d));
      return (x >= 0 ? Math.ceil(x * f) : Math.floor(x * f)) / f;
    }
    if (name === "ROUNDDOWN" || name === "REDONDEAR.MENOS" || name === "TRUNC" || name === "TRUNCAR") {
      const x = toNumberStrict(args[0]);
      const d = args.length >= 2 ? toNumberStrict(args[1]) : 0;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(d)) return d;
      const f = Math.pow(10, Math.trunc(d));
      return Math.trunc(x * f) / f;
    }
    if (name === "ABS") {
      const x = toNumberStrict(args[0]);
      return isExcelErrorValue(x) ? x : Math.abs(x);
    }
    if (name === "INT" || name === "ENTERO") {
      const x = toNumberStrict(args[0]);
      return isExcelErrorValue(x) ? x : Math.floor(x);
    }
    if (name === "SIGN" || name === "SIGNO") {
      const x = toNumberStrict(args[0]);
      return isExcelErrorValue(x) ? x : x > 0 ? 1 : x < 0 ? -1 : 0;
    }
    if (name === "POWER" || name === "POTENCIA") {
      const a = toNumberStrict(args[0]);
      const b = toNumberStrict(args[1]);
      if (isExcelErrorValue(a)) return a;
      if (isExcelErrorValue(b)) return b;
      const res = Math.pow(a, b);
      return Number.isFinite(res) ? res : makeError("#NUM!");
    }
    if (name === "SQRT" || name === "RAIZ") {
      const x = toNumberStrict(args[0]);
      if (isExcelErrorValue(x)) return x;
      return x < 0 ? makeError("#NUM!") : Math.sqrt(x);
    }
    if (name === "MOD" || name === "RESIDUO") {
      const a = toNumberStrict(args[0]);
      const b = toNumberStrict(args[1]);
      if (isExcelErrorValue(a)) return a;
      if (isExcelErrorValue(b)) return b;
      if (b === 0) return makeError("#DIV/0!");
      return a - b * Math.floor(a / b);
    }
    if (name === "CEILING" || name === "MULTIPLO.SUPERIOR") {
      const x = toNumberStrict(args[0]);
      const s = args.length >= 2 ? toNumberStrict(args[1]) : 1;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(s)) return s;
      if (s === 0) return 0;
      return Math.ceil(x / s) * s;
    }
    if (name === "FLOOR" || name === "MULTIPLO.INFERIOR") {
      const x = toNumberStrict(args[0]);
      const s = args.length >= 2 ? toNumberStrict(args[1]) : 1;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(s)) return s;
      if (s === 0) return makeError("#DIV/0!");
      return Math.floor(x / s) * s;
    }
    if (name === "MROUND" || name === "REDOND.MULT") {
      const x = toNumberStrict(args[0]);
      const s = toNumberStrict(args[1]);
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(s)) return s;
      if (s === 0) return 0;
      return Math.round(x / s) * s;
    }
    if (name === "PI") return Math.PI;
    if (name === "EXP") {
      const x = toNumberStrict(args[0]);
      return isExcelErrorValue(x) ? x : Math.exp(x);
    }
    if (name === "LN") {
      const x = toNumberStrict(args[0]);
      if (isExcelErrorValue(x)) return x;
      return x <= 0 ? makeError("#NUM!") : Math.log(x);
    }
    if (name === "LOG10") {
      const x = toNumberStrict(args[0]);
      if (isExcelErrorValue(x)) return x;
      return x <= 0 ? makeError("#NUM!") : Math.log10(x);
    }
    if (name === "LOG") {
      const x = toNumberStrict(args[0]);
      const base = args.length >= 2 ? toNumberStrict(args[1]) : 10;
      if (isExcelErrorValue(x)) return x;
      if (isExcelErrorValue(base)) return base;
      if (x <= 0 || base <= 0 || base === 1) return makeError("#NUM!");
      return Math.log(x) / Math.log(base);
    }

    // AND / Y, OR / O, NOT / NO
    if (name === "AND" || name === "Y") {
      for (const arg of args) {
        const list = isRangeValue(arg) ? expandRange(arg) : [arg];
        for (const v of list) {
          if (v === null || v === undefined || v === "") continue;
          const b = toBool(v);
          if (isExcelErrorValue(b)) return b;
          if (!b) return false;
        }
      }
      return true;
    }
    if (name === "OR" || name === "O") {
      for (const arg of args) {
        const list = isRangeValue(arg) ? expandRange(arg) : [arg];
        for (const v of list) {
          if (v === null || v === undefined || v === "") continue;
          const b = toBool(v);
          if (isExcelErrorValue(b)) return b;
          if (b) return true;
        }
      }
      return false;
    }
    if (name === "NOT" || name === "NO") {
      const b = toBool(args[0]);
      return isExcelErrorValue(b) ? b : !b;
    }

    // SUMIF / COUNTIF / AVERAGEIF / SUMIFS / COUNTIFS / AVERAGEIFS / MAXIFS / MINIFS
    if (name === "SUMIF" || name === "SUMAR.SI") {
      if (args.length < 2 || !isRangeValue(args[0])) return makeError("#VALUE!");
      const critVals = expandRange(args[0]);
      const sumVals = args[2] && isRangeValue(args[2]) ? expandRange(args[2]) : critVals;
      const crit = args[1];
      let total = 0;
      for (let i = 0; i < critVals.length; i++) {
        if (matchesCriteria(critVals[i], crit)) {
          const sv = sumVals[i];
          if (typeof sv === "number" && Number.isFinite(sv)) total += sv;
        }
      }
      return total;
    }
    if (name === "AVERAGEIF" || name === "PROMEDIO.SI") {
      if (args.length < 2 || !isRangeValue(args[0])) return makeError("#VALUE!");
      const critVals = expandRange(args[0]);
      const sumVals = args[2] && isRangeValue(args[2]) ? expandRange(args[2]) : critVals;
      const crit = args[1];
      let total = 0;
      let cnt = 0;
      for (let i = 0; i < critVals.length; i++) {
        if (matchesCriteria(critVals[i], crit)) {
          const sv = sumVals[i];
          if (typeof sv === "number" && Number.isFinite(sv)) {
            total += sv;
            cnt += 1;
          }
        }
      }
      return cnt === 0 ? makeError("#DIV/0!") : total / cnt;
    }
    if (name === "COUNTIF" || name === "CONTAR.SI") {
      if (args.length < 2 || !isRangeValue(args[0])) return makeError("#VALUE!");
      const critVals = expandRange(args[0]);
      const crit = args[1];
      let cnt = 0;
      for (const v of critVals) {
        if (matchesCriteria(v, crit)) cnt += 1;
      }
      return cnt;
    }
    if (
      name === "SUMIFS" ||
      name === "SUMAR.SI.CONJUNTO" ||
      name === "AVERAGEIFS" ||
      name === "PROMEDIO.SI.CONJUNTO" ||
      name === "MAXIFS" ||
      name === "MAX.SI.CONJUNTO" ||
      name === "MINIFS" ||
      name === "MIN.SI.CONJUNTO"
    ) {
      if (args.length < 3 || !isRangeValue(args[0]) || (args.length - 1) % 2 !== 0) {
        return makeError("#VALUE!");
      }
      const targetVals = expandRange(args[0]);
      const pairs = [];
      for (let i = 1; i < args.length; i += 2) {
        if (!isRangeValue(args[i])) return makeError("#VALUE!");
        pairs.push([expandRange(args[i]), args[i + 1]]);
      }
      const matched = [];
      for (let idx = 0; idx < targetVals.length; idx++) {
        if (pairs.every(([vals, crit]) => matchesCriteria(vals[idx], crit))) {
          const sv = targetVals[idx];
          if (typeof sv === "number" && Number.isFinite(sv)) matched.push(sv);
        }
      }
      if (name === "SUMIFS" || name === "SUMAR.SI.CONJUNTO") {
        return matched.reduce((a, b) => a + b, 0);
      }
      if (name === "AVERAGEIFS" || name === "PROMEDIO.SI.CONJUNTO") {
        return matched.length === 0 ? makeError("#DIV/0!") : matched.reduce((a, b) => a + b, 0) / matched.length;
      }
      if (name === "MAXIFS" || name === "MAX.SI.CONJUNTO") {
        return matched.length === 0 ? 0 : Math.max(...matched);
      }
      return matched.length === 0 ? 0 : Math.min(...matched);
    }
    if (name === "COUNTIFS" || name === "CONTAR.SI.CONJUNTO") {
      if (args.length < 2 || args.length % 2 !== 0) return makeError("#VALUE!");
      const pairs = [];
      for (let i = 0; i < args.length; i += 2) {
        if (!isRangeValue(args[i])) return makeError("#VALUE!");
        pairs.push([expandRange(args[i]), args[i + 1]]);
      }
      const len = pairs[0][0].length;
      let cnt = 0;
      for (let idx = 0; idx < len; idx++) {
        if (pairs.every(([vals, crit]) => matchesCriteria(vals[idx], crit))) cnt += 1;
      }
      return cnt;
    }

    // Fechas: DATE, YEAR, MONTH, DAY, TODAY, EDATE, EOMONTH, WEEKDAY
    if (name === "DATE" || name === "FECHA") {
      const y = toNumberStrict(args[0]);
      const m = toNumberStrict(args[1]);
      const d = toNumberStrict(args[2]);
      if (isExcelErrorValue(y)) return y;
      if (isExcelErrorValue(m)) return m;
      if (isExcelErrorValue(d)) return d;
      return excelSerialFromYMD(Math.trunc(y), Math.trunc(m), Math.trunc(d));
    }
    if (name === "YEAR" || name === "AÑO") {
      const p = ymdFromExcelSerial(args[0]);
      return isExcelErrorValue(p) ? p : p.y;
    }
    if (name === "MONTH" || name === "MES") {
      const p = ymdFromExcelSerial(args[0]);
      return isExcelErrorValue(p) ? p : p.m;
    }
    if (name === "DAY" || name === "DIA") {
      const p = ymdFromExcelSerial(args[0]);
      return isExcelErrorValue(p) ? p : p.d;
    }
    if (name === "TODAY" || name === "HOY") {
      const now = new Date();
      return excelSerialFromYMD(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate());
    }
    if (name === "EDATE" || name === "FECHA.MES") {
      const p = ymdFromExcelSerial(args[0]);
      const months = toNumberStrict(args[1]);
      if (isExcelErrorValue(p)) return p;
      if (isExcelErrorValue(months)) return months;
      return excelSerialFromYMD(p.y, p.m + Math.trunc(months), p.d);
    }
    if (name === "EOMONTH" || name === "FIN.MES") {
      const p = ymdFromExcelSerial(args[0]);
      const months = toNumberStrict(args[1]);
      if (isExcelErrorValue(p)) return p;
      if (isExcelErrorValue(months)) return months;
      return excelSerialFromYMD(p.y, p.m + Math.trunc(months) + 1, 0);
    }
    if (name === "WEEKDAY" || name === "DIASEM") {
      const p = ymdFromExcelSerial(args[0]);
      if (isExcelErrorValue(p)) return p;
      const mode = args.length >= 2 ? Math.trunc(toNumberStrict(args[1])) : 1;
      if (mode === 2) return p.dow === 0 ? 7 : p.dow;
      if (mode === 3) return p.dow === 0 ? 6 : p.dow - 1;
      return p.dow + 1;
    }

    // Texto: LEN, TRIM, UPPER, LOWER, PROPER, LEFT, RIGHT, MID, CONCAT, TEXTJOIN, FIND, SEARCH, SUBSTITUTE, VALUE, EXACT, REPT
    if (name === "LEN" || name === "LARGO") {
      const s = toStr(args[0]);
      return isExcelErrorValue(s) ? s : s.length;
    }
    if (name === "TRIM" || name === "ESPACIOS") {
      const s = toStr(args[0]);
      return isExcelErrorValue(s) ? s : s.trim().replace(/\s+/g, " ");
    }
    if (name === "UPPER" || name === "MAYUSC") {
      const s = toStr(args[0]);
      return isExcelErrorValue(s) ? s : s.toLocaleUpperCase("es-MX");
    }
    if (name === "LOWER" || name === "MINUSC") {
      const s = toStr(args[0]);
      return isExcelErrorValue(s) ? s : s.toLocaleLowerCase("es-MX");
    }
    if (name === "PROPER" || name === "NOMPROPIO") {
      const s = toStr(args[0]);
      if (isExcelErrorValue(s)) return s;
      return s.replace(
        /[A-Za-zÁÉÍÓÚÑÜáéíóúñü]+/g,
        (w) => w.charAt(0).toLocaleUpperCase("es-MX") + w.slice(1).toLocaleLowerCase("es-MX")
      );
    }
    if (name === "LEFT" || name === "IZQUIERDA") {
      const s = toStr(args[0]);
      const n = args.length >= 2 ? toNumberStrict(args[1]) : 1;
      if (isExcelErrorValue(s)) return s;
      if (isExcelErrorValue(n)) return n;
      return s.slice(0, Math.max(0, Math.trunc(n)));
    }
    if (name === "RIGHT" || name === "DERECHA") {
      const s = toStr(args[0]);
      const n = args.length >= 2 ? toNumberStrict(args[1]) : 1;
      if (isExcelErrorValue(s)) return s;
      if (isExcelErrorValue(n)) return n;
      const k = Math.max(0, Math.trunc(n));
      return k === 0 ? "" : s.slice(-k);
    }
    if (name === "MID" || name === "EXTRAE") {
      const s = toStr(args[0]);
      const start = toNumberStrict(args[1]);
      const count = toNumberStrict(args[2]);
      if (isExcelErrorValue(s)) return s;
      if (isExcelErrorValue(start)) return start;
      if (isExcelErrorValue(count)) return count;
      return s.slice(
        Math.max(0, Math.trunc(start) - 1),
        Math.max(0, Math.trunc(start) - 1) + Math.max(0, Math.trunc(count))
      );
    }
    if (name === "FIND" || name === "ENCONTRAR" || name === "SEARCH" || name === "HALLAR") {
      const needle = toStr(args[0]);
      const hay = toStr(args[1]);
      const start = args.length >= 3 ? toNumberStrict(args[2]) : 1;
      if (isExcelErrorValue(needle)) return needle;
      if (isExcelErrorValue(hay)) return hay;
      if (isExcelErrorValue(start)) return start;
      const sIdx = Math.trunc(start) - 1;
      if (sIdx < 0 || sIdx > hay.length) return makeError("#VALUE!");
      const posIdx =
        name === "SEARCH" || name === "HALLAR"
          ? hay.toLowerCase().indexOf(needle.toLowerCase(), sIdx)
          : hay.indexOf(needle, sIdx);
      return posIdx === -1 ? makeError("#VALUE!") : posIdx + 1;
    }
    if (name === "SUBSTITUTE" || name === "SUSTITUIR") {
      const text = toStr(args[0]);
      const oldTxt = toStr(args[1]);
      const newTxt = toStr(args[2]);
      if (isExcelErrorValue(text)) return text;
      if (isExcelErrorValue(oldTxt)) return oldTxt;
      if (isExcelErrorValue(newTxt)) return newTxt;
      if (!oldTxt) return text;
      if (args.length >= 4 && args[3] !== null && args[3] !== undefined) {
        const inst = Math.trunc(toNumberStrict(args[3]));
        if (isExcelErrorValue(inst) || inst < 1) return makeError("#VALUE!");
        let cnt = 0;
        return text.replace(new RegExp(oldTxt.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"), (m) => {
          cnt += 1;
          return cnt === inst ? newTxt : m;
        });
      }
      return text.split(oldTxt).join(newTxt);
    }
    if (name === "VALUE" || name === "VALOR") {
      return toNumberStrict(args[0]);
    }
    if (name === "EXACT" || name === "IGUAL") {
      const a = toStr(args[0]);
      const b = toStr(args[1]);
      if (isExcelErrorValue(a)) return a;
      if (isExcelErrorValue(b)) return b;
      return a === b;
    }
    if (name === "REPT" || name === "REPETIR") {
      const s = toStr(args[0]);
      const k = toNumberStrict(args[1]);
      if (isExcelErrorValue(s)) return s;
      if (isExcelErrorValue(k)) return k;
      return k < 0 ? makeError("#VALUE!") : s.repeat(Math.trunc(k));
    }
    if (name === "CONCAT" || name === "CONCATENATE" || name === "CONCATENAR") {
      let out = "";
      for (const arg of args) {
        const list = isRangeValue(arg) ? expandRange(arg) : [arg];
        for (const v of list) {
          const s = toStr(v);
          if (isExcelErrorValue(s)) return s;
          out += s;
        }
      }
      return out;
    }
    if (name === "TEXTJOIN" || name === "UNIRCADENAS") {
      if (args.length < 3) return makeError("#VALUE!");
      const delim = toStr(args[0]);
      const ignoreEmpty = toBool(args[1]);
      if (isExcelErrorValue(delim)) return delim;
      if (isExcelErrorValue(ignoreEmpty)) return ignoreEmpty;
      const parts = [];
      for (const arg of args.slice(2)) {
        const list = isRangeValue(arg) ? expandRange(arg) : [arg];
        for (const v of list) {
          const s = toStr(v);
          if (isExcelErrorValue(s)) return s;
          if (ignoreEmpty && s === "") continue;
          parts.push(s);
        }
      }
      return parts.join(delim);
    }

    // Función no soportada: marcar explícitamente para que nunca se exporte vacío silenciosamente
    return { __unsupported: true, fn: name };
  }

  function evalFormulaString(formula, activeSheet, ctxRow = 0, ctxCol = 0) {
    const tokens = tokenizeFormula(formula);
    let pos = 0;

    function peek(offset = 0) {
      return tokens[pos + offset] || null;
    }
    function consume() {
      return tokens[pos++] || null;
    }

    // Omitir un argumento completo de función sin evaluarlo (para evaluación perezosa en IF / IFERROR / IFNA / IFS)
    function skipExpression() {
      let depth = 0;
      while (pos < tokens.length) {
        const t = tokens[pos];
        if (t.type === "LPAREN") {
          depth += 1;
          pos += 1;
        } else if (t.type === "RPAREN") {
          if (depth === 0) break;
          depth -= 1;
          pos += 1;
        } else if (t.type === "COMMA" && depth === 0) {
          break;
        } else {
          pos += 1;
        }
      }
    }

    function parseComparison() {
      let left = parseConcat();
      while (peek() && peek().type === "OP" && ["=", "<>", "<", "<=", ">", ">="].includes(peek().value)) {
        const op = consume().value;
        const right = parseConcat();
        if (left && (left.__unsupported || left.__invalidInput)) continue;
        if (right && (right.__unsupported || right.__invalidInput)) {
          left = right;
          continue;
        }
        if (isExcelErrorValue(left)) continue;
        if (isExcelErrorValue(right)) {
          left = right;
          continue;
        }
        const lv = left ?? "";
        const rv = right ?? "";
        if (typeof lv === "string" && typeof rv === "string") {
          const a = normalizeLookupText(lv);
          const b = normalizeLookupText(rv);
          if (op === "=") left = a === b;
          else if (op === "<>") left = a !== b;
          else if (op === "<") left = a < b;
          else if (op === "<=") left = a <= b;
          else if (op === ">") left = a > b;
          else if (op === ">=") left = a >= b;
        } else {
          const a = lv === "" ? 0 : lv;
          const b = rv === "" ? 0 : rv;
          if (op === "=") left = a === b;
          else if (op === "<>") left = a !== b;
          else if (op === "<") left = a < b;
          else if (op === "<=") left = a <= b;
          else if (op === ">") left = a > b;
          else if (op === ">=") left = a >= b;
        }
      }
      return left;
    }

    function parseConcat() {
      let left = parseAddSub();
      while (peek() && peek().type === "OP" && peek().value === "&") {
        consume();
        const right = parseAddSub();
        if (left && (left.__unsupported || left.__invalidInput)) continue;
        if (right && (right.__unsupported || right.__invalidInput)) {
          left = right;
          continue;
        }
        const ls = toStr(left);
        if (isExcelErrorValue(ls)) {
          left = ls;
          continue;
        }
        const rs = toStr(right);
        if (isExcelErrorValue(rs)) {
          left = rs;
          continue;
        }
        left = ls + rs;
      }
      return left;
    }

    function parseAddSub() {
      let left = parseMulDiv();
      while (peek() && peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
        const op = consume().value;
        const right = parseMulDiv();
        if (left && (left.__unsupported || left.__invalidInput)) continue;
        if (right && (right.__unsupported || right.__invalidInput)) {
          left = right;
          continue;
        }
        const a = toNumberStrict(left);
        if (isExcelErrorValue(a)) {
          left = a;
          continue;
        }
        const b = toNumberStrict(right);
        if (isExcelErrorValue(b)) {
          left = b;
          continue;
        }
        left = op === "+" ? a + b : a - b;
      }
      return left;
    }

    function parseMulDiv() {
      let left = parsePower();
      while (peek() && peek().type === "OP" && (peek().value === "*" || peek().value === "/")) {
        const op = consume().value;
        const right = parsePower();
        if (left && (left.__unsupported || left.__invalidInput)) continue;
        if (right && (right.__unsupported || right.__invalidInput)) {
          left = right;
          continue;
        }
        const a = toNumberStrict(left);
        if (isExcelErrorValue(a)) {
          left = a;
          continue;
        }
        const b = toNumberStrict(right);
        if (isExcelErrorValue(b)) {
          left = b;
          continue;
        }
        if (op === "/") {
          if (b === 0) left = makeError("#DIV/0!");
          else left = a / b;
        } else {
          left = a * b;
        }
      }
      return left;
    }

    function parsePower() {
      let left = parsePercent();
      while (peek() && peek().type === "OP" && peek().value === "^") {
        consume();
        const right = parsePercent();
        if (left && (left.__unsupported || left.__invalidInput)) continue;
        if (right && (right.__unsupported || right.__invalidInput)) {
          left = right;
          continue;
        }
        const a = toNumberStrict(left);
        if (isExcelErrorValue(a)) {
          left = a;
          continue;
        }
        const b = toNumberStrict(right);
        if (isExcelErrorValue(b)) {
          left = b;
          continue;
        }
        const res = Math.pow(a, b);
        left = Number.isFinite(res) ? res : makeError("#NUM!");
      }
      return left;
    }

    function parsePercent() {
      let val = parseUnary();
      while (peek() && peek().type === "OP" && peek().value === "%") {
        consume();
        if (val && (val.__unsupported || val.__invalidInput)) continue;
        const a = toNumberStrict(val);
        if (isExcelErrorValue(a)) {
          val = a;
          continue;
        }
        val = a / 100;
      }
      return val;
    }

    function parseUnary() {
      if (peek() && peek().type === "OP" && (peek().value === "+" || peek().value === "-")) {
        const op = consume().value;
        const v = parseUnary();
        if (v && (v.__unsupported || v.__invalidInput)) return v;
        const n = toNumberStrict(v);
        if (isExcelErrorValue(n)) return n;
        return op === "-" ? -n : n;
      }
      return parsePrimary();
    }

    function parseLazyIf() {
      const condRaw = peek() && peek().type !== "COMMA" && peek().type !== "RPAREN" ? parseComparison() : null;
      if (peek() && peek().type === "COMMA") consume();

      // Si la condición tiene error / dato inválido / no soportado, saltar ramas y devolverla
      if (condRaw && (condRaw.__unsupported || condRaw.__invalidInput)) {
        skipExpression();
        if (peek() && peek().type === "COMMA") {
          consume();
          skipExpression();
        }
        if (peek() && peek().type === "RPAREN") consume();
        return condRaw;
      }
      const cond = toBool(condRaw);
      if (isExcelErrorValue(cond)) {
        skipExpression();
        if (peek() && peek().type === "COMMA") {
          consume();
          skipExpression();
        }
        if (peek() && peek().type === "RPAREN") consume();
        return cond;
      }

      if (cond) {
        const trueVal = peek() && peek().type !== "COMMA" && peek().type !== "RPAREN" ? parseComparison() : null;
        if (peek() && peek().type === "COMMA") {
          consume();
          skipExpression();
        }
        if (peek() && peek().type === "RPAREN") consume();
        return trueVal;
      }

      skipExpression();
      let falseVal = false;
      if (peek() && peek().type === "COMMA") {
        consume();
        falseVal = peek() && peek().type !== "RPAREN" ? parseComparison() : null;
      }
      if (peek() && peek().type === "RPAREN") consume();
      return falseVal;
    }

    function parseLazyIfErrorOrNa(onlyNa) {
      const firstVal = peek() && peek().type !== "COMMA" && peek().type !== "RPAREN" ? parseComparison() : null;
      if (peek() && peek().type === "COMMA") consume();
      const shouldFallback =
        isExcelErrorValue(firstVal) && (!onlyNa || firstVal.__excelError === "#N/A");
      if (shouldFallback) {
        const fbVal = peek() && peek().type !== "RPAREN" ? parseComparison() : null;
        if (peek() && peek().type === "RPAREN") consume();
        return fbVal;
      }
      skipExpression();
      if (peek() && peek().type === "RPAREN") consume();
      return firstVal;
    }

    function parsePrimary() {
      const tok = peek();
      if (!tok) return null;

      if (tok.type === "NUMBER" || tok.type === "STRING" || tok.type === "BOOL") {
        consume();
        return tok.value;
      }
      if (tok.type === "ERROR") {
        consume();
        return makeError(tok.value);
      }
      if (tok.type === "LPAREN") {
        consume();
        const val = parseComparison();
        if (peek() && peek().type === "RPAREN") consume();
        return val;
      }
      if (tok.type === "CELL") {
        consume();
        const start = parseCellRef(tok.ref);
        if (!start) return makeError("#REF!");
        const targetSheet = tok.sheet || activeSheet;
        if (peek() && peek().type === "COLON") {
          consume();
          const endTok = consume();
          if (!endTok || endTok.type !== "CELL") return makeError("#REF!");
          const end = parseCellRef(endTok.ref);
          if (!end) return makeError("#REF!");
          return {
            __range: {
              sheet: targetSheet,
              r1: start.row,
              c1: start.col,
              r2: end.row,
              c2: end.col,
            },
          };
        }
        return resolveCellValue(targetSheet, start.row, start.col);
      }
      if (tok.type === "COL") {
        consume();
        const c1 = parseColRef(tok.col);
        if (c1 === null || !peek() || peek().type !== "COLON") return makeError("#REF!");
        consume();
        const endTok = consume();
        if (!endTok || endTok.type !== "COL") return makeError("#REF!");
        const c2 = parseColRef(endTok.col);
        if (c2 === null) return makeError("#REF!");
        const targetSheet = tok.sheet || activeSheet;
        const bounds = typeof getSheetBounds === "function" ? getSheetBounds(targetSheet) : null;
        return {
          __range: {
            sheet: targetSheet,
            r1: bounds ? bounds.minRow : 0,
            r2: bounds ? bounds.maxRow : 999,
            c1,
            c2,
          },
        };
      }
      if (tok.type === "ROW") {
        consume();
        const r1 = parseRowRef(tok.row);
        if (r1 === null || !peek() || peek().type !== "COLON") return makeError("#REF!");
        consume();
        const endTok = consume();
        if (!endTok || endTok.type !== "ROW") return makeError("#REF!");
        const r2 = parseRowRef(endTok.row);
        if (r2 === null) return makeError("#REF!");
        const targetSheet = tok.sheet || activeSheet;
        const bounds = typeof getSheetBounds === "function" ? getSheetBounds(targetSheet) : null;
        return {
          __range: {
            sheet: targetSheet,
            r1,
            r2,
            c1: bounds ? bounds.minCol : 0,
            c2: bounds ? bounds.maxCol : 63,
          },
        };
      }
      if (tok.type === "IDENT") {
        consume();
        if (peek() && peek().type === "LPAREN") {
          consume(); // '('
          const fnNorm = normalizeFuncName(tok.value);
          // Evaluación perezosa para IF / IFERROR / IFNA para no disparar errores en la rama no elegida
          if (fnNorm === "IF" || fnNorm === "SI") {
            return parseLazyIf();
          }
          if (fnNorm === "IFERROR" || fnNorm === "SI.ERROR") {
            return parseLazyIfErrorOrNa(false);
          }
          if (fnNorm === "IFNA" || fnNorm === "SI.ND") {
            return parseLazyIfErrorOrNa(true);
          }
          const args = [];
          if (peek() && peek().type !== "RPAREN") {
            while (true) {
              if (peek() && peek().type === "COMMA") {
                args.push(null);
              } else {
                args.push(parseComparison());
              }
              if (peek() && peek().type === "COMMA") {
                consume();
              } else {
                break;
              }
            }
          }
          if (peek() && peek().type === "RPAREN") consume();
          return callFunction(tok.value, args, ctxRow, ctxCol);
        }

        // Rango o constante con nombre definido en el libro (Defined Names)
        const defEntry = namesMap.get(tok.value);
        if (defEntry && defEntry.ref && !visitingNames.has(tok.value)) {
          visitingNames.add(tok.value);
          try {
            return evalFormulaString(defEntry.ref, defEntry.sheet || activeSheet, ctxRow, ctxCol);
          } finally {
            visitingNames.delete(tok.value);
          }
        }
        return { __unsupported: true, ident: tok.value };
      }

      return { __unsupported: true };
    }

    const result = parseComparison();
    if (result && (result.__invalidInput || result.__unsupported)) {
      return result;
    }
    if (pos < tokens.length) {
      return { __unsupported: true };
    }
    return result;
  }

  function wrapEvalResult(val) {
    if (val && val.__invalidInput) {
      return {
        ok: true,
        invalidInput: true,
        lookupNotFound: Boolean(val.lookupNotFound),
        lookupValue: val.lookupValue ?? null,
        reason: val.reason || "Dato inválido en la fila",
      };
    }
    if (val && val.__unsupported) {
      return { ok: false, unsupported: true, fn: val.fn || val.ident || null };
    }
    if (isRangeValue(val)) {
      return { ok: false, unsupported: true };
    }
    if (isExcelErrorValue(val)) {
      return {
        ok: true,
        isError: true,
        value: val.__excelError,
        lookupNotFound: Boolean(val.__lookupNotFound),
        lookupValue: val.lookupValue ?? null,
      };
    }
    return { ok: true, isError: false, value: val };
  }

  return {
    evaluateCell(r, c, sheet = defaultSheet) {
      return wrapEvalResult(resolveCellValue(sheet, r, c));
    },
    evaluateExpression(formulaStr, sheet = defaultSheet) {
      try {
        return wrapEvalResult(evalFormulaString(formulaStr, sheet));
      } catch {
        return { ok: false, unsupported: true };
      }
    },
    clearCache() {
      cache.clear();
    },
  };
}

/**
 * Extrae todos los rangos referenciados por una fórmula SUM/SUBTOTAL (ej. SUM(L6:L235))
 * para detectar si un Gran Total suma rangos que incluyen filas de subtotales intermedios
 * o si un Total parcial solo cubre un subconjunto de filas.
 */
export function extractSumFormulaRanges(formula) {
  if (!formula || typeof formula !== "string") return [];
  const ranges = [];
  const re = /\$?([A-Za-z]{1,3})\$?(\d+)\s*:\s*\$?([A-Za-z]{1,3})\$?(\d+)/g;
  let m;
  while ((m = re.exec(formula)) !== null) {
    const c1 = colLettersToIndex(m[1]);
    const r1 = parseInt(m[2], 10) - 1;
    const c2 = colLettersToIndex(m[3]);
    const r2 = parseInt(m[4], 10) - 1;
    ranges.push({
      r1: Math.min(r1, r2),
      r2: Math.max(r1, r2),
      c1: Math.min(c1, c2),
      c2: Math.max(c1, c2),
    });
  }
  return ranges;
}
