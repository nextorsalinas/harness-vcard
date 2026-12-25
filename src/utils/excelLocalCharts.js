/**
 * Generación determinística local (0 IA) de gráficas ejecutivas para Build Report:
 * - Detecta automáticamente métricas principales (moneda/numéricas), dimensiones categóricas y series de tiempo.
 * - Devuelve datos listos para Recharts en UI.
 * - Renderiza gráficas PNG en canvas (navegador) y construye la hoja `Graficas` en ExcelJS con tablas resumen + `=SUM(...)`.
 */

// Reglas basadas en el papel de cada columna:
// - Se suman columnas de importe/total agregado (Total, Neto, Valor, Subtotal, Importe, Monto...)
// - Nunca se suman precios unitarios, costos unitarios, sueldos diarios/base, tarifas ni tasas como métrica principal
const AGGREGATE_AMOUNT_COL_RE =
  /(total|neto|bruto|valor(\s+(total|inventario|neto|bruto|comercial|venta))?|importe|monto|subtotal|ventas?|ingreso|facturaci[oó]n|pago|utilidad|ganancia|gasto|egreso|presupuesto|costo\s+total|precio\s+total|saldo)/i;
const UNIT_RATE_COL_RE =
  /(unitario|unit\.?|\bprecio(\s+unit(ario)?)?\b|\bcosto\s+(unit(ario)?|promedio|por\s+unidad)\b|\bsueldo\s+(diario|base|mensual|quincenal|semanal|por\s+hora|unitario)\b|\bsalario\s+(diario|base|mensual|quincenal|semanal|por\s+hora)\b|\btipo\s+de\s+cambio\b|\bexchange\s*rate\b|\bparidad\b|\btarifa\b|\bcuota\b|\btasa\b|\bdescuento\b|\bdesc\.?\b|\bporcentaje\b|%|\biva\s*%\b)/i;
const COUNT_OR_PERIOD_COL_RE =
  /^(d[ií]as(\s+(trabajados|laborados|pagados|h[aá]biles))?|dias|horas|meses|a[ñn]os|edad|antig[uü]edad|cantidad|existencia(s)?|stock|unidades|piezas|qty|cant\.?)$/i;
const CURRENCY_HINT_COL_RE =
  /(total|neto|bruto|valor|importe|monto|subtotal|ventas?|ingreso|facturaci[oó]n|pago|utilidad|ganancia|gasto|egreso|presupuesto|costo|precio|sueldo|salario|saldo|iva)/i;

const ID_LIKE_COL_RE =
  /^(folio|id|id[_\s-]?pedido|sku|clave|c[oó]digo|codigo|n[oó]mina|nomina|no\.?\s*empleado|num\.?\s*empleado|rfc|curp|tel[eé]fono|correo|email)$/i;
const DIM_TIER1_RE = /(vendedor|ejecutivo|agente|asesor|gerente|representante)/i;
const DIM_TIER2_RE = /(regi[oó]n|region|zona|sucursal|tienda|ciudad|estado|pa[ií]s|pais|[aá]rea|area|departamento|depto\.?|divisi[oó]n)/i;
const DIM_TIER3_RE = /(producto|categor[ií]a|categoria|l[ií]nea|linea|marca|puesto)/i;
const DIM_TIER4_RE = /(cliente|empresa|cuenta|canal)/i;
const DIM_TIER5_RE = /(estatus|status|nivel)/i;
const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

function scoreDimensionColumn(col, uniqueCount) {
  let score = 10;
  if (DIM_TIER1_RE.test(col)) score = 50;
  else if (DIM_TIER2_RE.test(col)) score = 44;
  else if (DIM_TIER3_RE.test(col)) score = 38;
  else if (DIM_TIER4_RE.test(col)) score = 30;
  else if (DIM_TIER5_RE.test(col)) score = 20;
  if (uniqueCount >= 2 && uniqueCount <= 12) score += 10;
  return score;
}

function isUnitRateColumn(col) {
  const trimmed = String(col || "").trim();
  if (!trimmed) return false;
  if (!UNIT_RATE_COL_RE.test(trimmed)) return false;
  // Si explícitamente dice "costo total" o "precio total", es un importe agregado, no unitario
  if (/(costo|precio)\s+total\b/i.test(trimmed)) return false;
  return true;
}

function cleanSheetDisplayName(sheetName) {
  return String(sheetName || "Hoja").replace(/_v\d+$/i, "").trim() || "Hoja";
}

function parseDateToYearMonth(val, isExcelDateCol) {
  if (val === null || val === undefined || val === "") return null;
  if (val instanceof Date && !Number.isNaN(val.getTime())) {
    const y = val.getUTCFullYear();
    const m = val.getUTCMonth() + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  }
  if (isExcelDateCol && typeof val === "number" && val > 20000 && val < 90000) {
    const d = new Date(Math.round((val - 25569) * 86400 * 1000));
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    }
  }
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})[./-](\d{2})[./-]\d{2}/);
  if (iso) return `${iso[1]}-${iso[2]}`;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (dmy) {
    const m = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += 2000;
    if (m >= 1 && m <= 12) return `${y}-${String(m).padStart(2, "0")}`;
  }
  return null;
}

function formatYearMonth(ym) {
  const [y, m] = ym.split("-");
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTH_LABELS[idx]} ${y}` : ym;
}

function parseNumeric(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const clean = val.replace(/[\$\€\£,\s%]/g, "");
    if (!clean) return null;
    const n = Number(clean);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

const STATUS_COL_RE = /(estatus|status|estado[_\s-]?pedido|situaci[oó]n)/i;
const CANCELLED_VAL_RE = /^(cancelad[oa]s?|anulad[oa]s?|void|cancelled|canceled|rechazad[oa]s?)$/i;

/**
 * Construye las gráficas y el resumen de alcance para UNA sola hoja normalizada.
 */
function buildChartsForSingleSheet(sheet, maxChartsForSheet, chartOptions, multiSheetMode) {
  const {
    excludeOutliers = true,
    excludeCancelled = true,
    dedupeIdentical = false,
  } = chartOptions || {};

  const { columns, rows, colMeta = {}, auditFindings = null, rowExcelNumbers = null } = sheet;
  const sourceSheet = cleanSheetDisplayName(sheet.sheetName);

  // Clasificar columnas numéricas (por rol de columna), fechas y dimensiones categóricas
  const numericCols = [];
  const dateCols = [];
  const catCols = [];
  const fallbackHighCardCols = [];

  for (let colIdx = 0; colIdx < columns.length; colIdx++) {
    const col = columns[colIdx];
    const trimmedCol = String(col || "").trim();
    const m = colMeta[col] || {};
    const isDateCol = (m.excelDateCells || 0) > rows.length * 0.5;
    if (isDateCol) {
      dateCols.push({ col, isExcelDate: true });
      continue;
    }

    let numCount = 0;
    let nonEmpty = 0;
    let dateStrCount = 0;
    const uniq = new Set();

    for (const r of rows) {
      const v = r[col];
      if (v === "" || v === null || v === undefined) continue;
      nonEmpty += 1;
      const num = parseNumeric(v);
      if (num !== null) {
        numCount += 1;
      } else {
        const s = String(v).trim();
        if (parseDateToYearMonth(s, false)) dateStrCount += 1;
        uniq.add(s);
      }
    }

    if (nonEmpty === 0) continue;
    if (dateStrCount / nonEmpty > 0.7) {
      dateCols.push({ col, isExcelDate: false });
      continue;
    }
    if (numCount / nonEmpty > 0.7 && !ID_LIKE_COL_RE.test(trimmedCol)) {
      const unitRate = isUnitRateColumn(trimmedCol);
      const isCountOrPeriod = COUNT_OR_PERIOD_COL_RE.test(trimmedCol);
      const isAggregateAmount = !unitRate && AGGREGATE_AMOUNT_COL_RE.test(trimmedCol);
      const isCurrency =
        !isCountOrPeriod &&
        ((m.excelCurrencyCells || 0) > 0 ||
          /[\$\€\£]/.test(String(m.excelNumFmt || "")) ||
          CURRENCY_HINT_COL_RE.test(trimmedCol));

      let score = 0;
      if (unitRate) {
        score -= 100;
      } else {
        if (isAggregateAmount) score += 65;
        if (/^(total|neto|valor|importe|monto)\b/i.test(trimmedCol)) score += 20;
        if (/\bmxn\b/i.test(trimmedCol) && isAggregateAmount) score += 12;
        if (isCurrency) score += 25;
        if (isCountOrPeriod) score -= 20;
      }
      score += Math.round((nonEmpty / rows.length) * 15);
      numericCols.push({
        col,
        isCurrency,
        isUnitRate: unitRate,
        isAggregateAmount,
        numFmt: m.excelNumFmt || (isCurrency ? "$#,##0.00" : "#,##0.##"),
        score,
        colIdx,
      });
      continue;
    }

    if (!ID_LIKE_COL_RE.test(trimmedCol)) {
      if (uniq.size >= 2 && uniq.size <= 20) {
        const score = scoreDimensionColumn(trimmedCol, uniq.size);
        catCols.push({ col, uniqueCount: uniq.size, score, colIdx });
      } else if (uniq.size > 20 && uniq.size <= 200) {
        const score = scoreDimensionColumn(trimmedCol, uniq.size);
        fallbackHighCardCols.push({ col, uniqueCount: uniq.size, score, colIdx });
      }
    }
  }

  // Nunca sumar precios/costos/sueldos unitarios ni tasas como métrica de gráfica
  const summableMetrics = numericCols.filter((c) => !c.isUnitRate);
  if (summableMetrics.length === 0) return { charts: [], scopeSummary: null };

  summableMetrics.sort((a, b) => b.score - a.score || b.colIdx - a.colIdx);
  catCols.sort((a, b) => b.score - a.score || a.colIdx - b.colIdx);
  fallbackHighCardCols.sort((a, b) => b.score - a.score || a.colIdx - b.colIdx);

  const metric = summableMetrics[0];

  // Mapear excelRow -> índice en rows para ubicar hallazgos exactos
  const idxByExcelRow = new Map();
  if (Array.isArray(rowExcelNumbers)) {
    rowExcelNumbers.forEach((er, idx) => idxByExcelRow.set(er, idx));
  }

  const outlierIdxSet = new Set();
  const outlierIds = [];
  for (const d of auditFindings?.dubiousValues || []) {
    if (d.kind === "extreme_outlier") {
      const idx = idxByExcelRow.get(d.excelRow);
      if (idx !== undefined) {
        outlierIdxSet.add(idx);
        if (d.id && !outlierIds.includes(d.id)) outlierIds.push(d.id);
      }
    }
  }

  const statusCol = columns.find((c) => STATUS_COL_RE.test(c.trim())) || null;
  const cancelledIdxSet = new Set();
  if (statusCol) {
    for (let i = 0; i < rows.length; i++) {
      const sv = String(rows[i][statusCol] ?? "").trim();
      if (sv && CANCELLED_VAL_RE.test(sv)) {
        cancelledIdxSet.add(i);
      }
    }
  }

  const identicalDupIdxSet = new Set();
  const identicalDupIdByIdx = new Map();
  const identicalDupIds = [];
  for (const d of auditFindings?.duplicateIds || []) {
    if (!d.hasDifferences && Array.isArray(d.excelRows) && d.excelRows.length > 1) {
      if (d.id && !identicalDupIds.includes(d.id)) identicalDupIds.push(d.id);
      for (const dupEr of d.excelRows.slice(1)) {
        const idx = idxByExcelRow.get(dupEr);
        if (idx !== undefined) {
          identicalDupIdxSet.add(idx);
          if (d.id) identicalDupIdByIdx.set(idx, d.id);
        }
      }
    }
  }

  // Clasificar cada fila en un solo bucket no traslapado para que el resumen cuadre 100%
  const includedRows = [];
  let includedTotal = 0;
  let totalBeforeExclusions = 0;

  const excludedOutliers = { count: 0, total: 0, ids: [], availableCount: 0, availableTotal: 0 };
  const excludedCancelled = { count: 0, total: 0, availableCount: 0, availableTotal: 0 };
  const excludedIdenticalDups = {
    count: 0,
    total: 0,
    ids: [],
    availableCount: 0,
    availableTotal: 0,
    availableIds: identicalDupIds,
  };
  const uncalculatedInvalid = { count: 0 };

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const val = parseNumeric(r[metric.col]);
    if (val === null) {
      uncalculatedInvalid.count += 1;
      continue;
    }
    totalBeforeExclusions += val;

    const isOut = outlierIdxSet.has(i);
    const isCan = cancelledIdxSet.has(i);
    const isDup = identicalDupIdxSet.has(i);

    if (isOut) {
      excludedOutliers.availableCount += 1;
      excludedOutliers.availableTotal += val;
    }
    if (isCan && !isOut) {
      excludedCancelled.availableCount += 1;
      excludedCancelled.availableTotal += val;
    }
    if (isDup && !isOut && (!excludeCancelled || !isCan)) {
      excludedIdenticalDups.availableCount += 1;
      excludedIdenticalDups.availableTotal += val;
    }

    if (excludeOutliers && isOut) {
      excludedOutliers.count += 1;
      excludedOutliers.total += val;
      continue;
    }
    if (excludeCancelled && isCan) {
      excludedCancelled.count += 1;
      excludedCancelled.total += val;
      continue;
    }
    if (dedupeIdentical && isDup) {
      excludedIdenticalDups.count += 1;
      excludedIdenticalDups.total += val;
      const dupId = identicalDupIdByIdx.get(i);
      if (dupId && !excludedIdenticalDups.ids.includes(dupId)) {
        excludedIdenticalDups.ids.push(dupId);
      }
      continue;
    }

    includedRows.push(r);
    includedTotal += val;
  }

  excludedOutliers.ids = outlierIds;
  excludedOutliers.total = Number(excludedOutliers.total.toFixed(2));
  excludedOutliers.availableTotal = Number(excludedOutliers.availableTotal.toFixed(2));
  excludedCancelled.total = Number(excludedCancelled.total.toFixed(2));
  excludedCancelled.availableTotal = Number(excludedCancelled.availableTotal.toFixed(2));
  excludedIdenticalDups.total = Number(excludedIdenticalDups.total.toFixed(2));
  excludedIdenticalDups.availableTotal = Number(excludedIdenticalDups.availableTotal.toFixed(2));
  includedTotal = Number(includedTotal.toFixed(2));
  totalBeforeExclusions = Number(totalBeforeExclusions.toFixed(2));

  const scopeSummary = {
    sheetName: sourceSheet,
    metricCol: metric.col,
    isCurrency: metric.isCurrency,
    numFmt: metric.numFmt,
    statusCol,
    totalRows: rows.length,
    includedRows: includedRows.length,
    includedTotal,
    totalBeforeExclusions,
    options: {
      excludeOutliers: Boolean(excludeOutliers),
      excludeCancelled: Boolean(excludeCancelled),
      dedupeIdentical: Boolean(dedupeIdentical),
    },
    excludedOutliers,
    excludedCancelled,
    excludedIdenticalDups,
    uncalculatedInvalid,
  };

  const rowsForCharts = includedRows.length >= 2 ? includedRows : rows;
  const titlePrefix = multiSheetMode ? `${sourceSheet} — ` : "";
  const charts = [];

  // 1 y 2. Hasta 2 gráficas de barras por dimensiones categóricas principales de esta hoja
  const dimsToUse = catCols.length > 0 ? catCols.slice(0, 2) : fallbackHighCardCols.slice(0, 1);
  for (const dim of dimsToUse) {
    const agg = new Map();
    for (const r of rowsForCharts) {
      const key = String(r[dim.col] ?? "").trim();
      const val = parseNumeric(r[metric.col]);
      if (!key || val === null) continue;
      agg.set(key, (agg.get(key) || 0) + val);
    }
    const sorted = Array.from(agg.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value);
    const isTopTruncated = sorted.length > 10;
    const data = sorted.slice(0, isTopTruncated ? 10 : 12);

    if (data.length >= 2) {
      charts.push({
        title: `${titlePrefix}${metric.col} por ${dim.col}${isTopTruncated ? " (Top 10)" : ""}`,
        type: "bar",
        sheet: "Graficas",
        sourceSheet,
        metricCol: metric.col,
        dimensionCol: dim.col,
        isCurrency: metric.isCurrency,
        numFmt: metric.numFmt,
        data,
      });
    }
    if (charts.length >= maxChartsForSheet) break;
  }

  // 3. Serie temporal por mes si existe columna fecha con >= 2 meses
  if (charts.length < maxChartsForSheet && dateCols.length > 0) {
    const dc = dateCols[0];
    const agg = new Map();
    for (const r of rowsForCharts) {
      const ym = parseDateToYearMonth(r[dc.col], dc.isExcelDate);
      const val = parseNumeric(r[metric.col]);
      if (!ym || val === null) continue;
      agg.set(ym, (agg.get(ym) || 0) + val);
    }
    const data = Array.from(agg.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([ym, value]) => ({ name: formatYearMonth(ym), value: Number(value.toFixed(2)) }));

    if (data.length >= 2) {
      charts.push({
        title: `${titlePrefix}${metric.col} por Mes`,
        type: "line",
        sheet: "Graficas",
        sourceSheet,
        metricCol: metric.col,
        dimensionCol: "Mes",
        isCurrency: metric.isCurrency,
        numFmt: metric.numFmt,
        data,
      });
    }
  }

  return { charts, scopeSummary };
}

/**
 * Detecta gráficas automáticas POR HOJA a partir de todas las hojas elegibles ya normalizadas,
 * respetando el papel de cada columna (importes/totales sí; precios/sueldos unitarios no)
 * y aplicando filtros analíticos configurables.
 * Devuelve `{ charts, scopeSummary, scopeSummaries }`.
 */
export function buildAutoChartsWithMeta(sheetsList = [], maxChartsPerSheet = 3, chartOptions = {}) {
  const candidates = (sheetsList || []).filter(
    (s) => s && Array.isArray(s.rows) && s.rows.length >= 2 && Array.isArray(s.columns) && s.columns.length >= 2
  );
  if (candidates.length === 0) return { charts: [], scopeSummary: null, scopeSummaries: [] };

  const multiSheetMode = candidates.length >= 2;
  const perSheetCap = multiSheetMode
    ? Math.min(maxChartsPerSheet, candidates.length <= 2 ? 3 : 2)
    : maxChartsPerSheet;

  const allCharts = [];
  const scopeSummaries = [];

  for (const sheet of candidates) {
    const built = buildChartsForSingleSheet(sheet, perSheetCap, chartOptions, multiSheetMode);
    if (built.charts.length > 0) {
      allCharts.push(...built.charts);
      if (built.scopeSummary) scopeSummaries.push(built.scopeSummary);
    }
  }

  if (allCharts.length === 0) {
    return { charts: [], scopeSummary: null, scopeSummaries: [] };
  }

  // Resumen consolidado compatible con UI de 1 hoja y de múltiples hojas
  const first = scopeSummaries[0];
  let scopeSummary = first;
  if (scopeSummaries.length > 1) {
    const aggOutIds = [];
    const aggDupIds = [];
    const aggAvailDupIds = [];
    for (const s of scopeSummaries) {
      for (const id of s.excludedOutliers?.ids || []) {
        const tag = `${s.sheetName}:${id}`;
        if (!aggOutIds.includes(tag)) aggOutIds.push(tag);
      }
      for (const id of s.excludedIdenticalDups?.ids || []) {
        const tag = `${s.sheetName}:${id}`;
        if (!aggDupIds.includes(tag)) aggDupIds.push(tag);
      }
      for (const id of s.excludedIdenticalDups?.availableIds || []) {
        const tag = `${s.sheetName}:${id}`;
        if (!aggAvailDupIds.includes(tag)) aggAvailDupIds.push(tag);
      }
    }
    scopeSummary = {
      isMultiSheet: true,
      bySheet: scopeSummaries,
      sheetName: scopeSummaries.map((s) => s.sheetName).join(" + "),
      metricCol: scopeSummaries.map((s) => `${s.sheetName}: ${s.metricCol}`).join(" · "),
      isCurrency: scopeSummaries.every((s) => s.isCurrency),
      numFmt: first.numFmt,
      statusCol: scopeSummaries.find((s) => s.statusCol)?.statusCol || null,
      totalRows: scopeSummaries.reduce((a, s) => a + s.totalRows, 0),
      includedRows: scopeSummaries.reduce((a, s) => a + s.includedRows, 0),
      includedTotal: Number(scopeSummaries.reduce((a, s) => a + s.includedTotal, 0).toFixed(2)),
      totalBeforeExclusions: Number(
        scopeSummaries.reduce((a, s) => a + s.totalBeforeExclusions, 0).toFixed(2)
      ),
      options: first.options,
      excludedOutliers: {
        count: scopeSummaries.reduce((a, s) => a + (s.excludedOutliers?.count || 0), 0),
        total: Number(scopeSummaries.reduce((a, s) => a + (s.excludedOutliers?.total || 0), 0).toFixed(2)),
        ids: aggOutIds,
        availableCount: scopeSummaries.reduce((a, s) => a + (s.excludedOutliers?.availableCount || 0), 0),
        availableTotal: Number(
          scopeSummaries.reduce((a, s) => a + (s.excludedOutliers?.availableTotal || 0), 0).toFixed(2)
        ),
      },
      excludedCancelled: {
        count: scopeSummaries.reduce((a, s) => a + (s.excludedCancelled?.count || 0), 0),
        total: Number(scopeSummaries.reduce((a, s) => a + (s.excludedCancelled?.total || 0), 0).toFixed(2)),
        availableCount: scopeSummaries.reduce((a, s) => a + (s.excludedCancelled?.availableCount || 0), 0),
        availableTotal: Number(
          scopeSummaries.reduce((a, s) => a + (s.excludedCancelled?.availableTotal || 0), 0).toFixed(2)
        ),
      },
      excludedIdenticalDups: {
        count: scopeSummaries.reduce((a, s) => a + (s.excludedIdenticalDups?.count || 0), 0),
        total: Number(scopeSummaries.reduce((a, s) => a + (s.excludedIdenticalDups?.total || 0), 0).toFixed(2)),
        ids: aggDupIds,
        availableCount: scopeSummaries.reduce((a, s) => a + (s.excludedIdenticalDups?.availableCount || 0), 0),
        availableTotal: Number(
          scopeSummaries.reduce((a, s) => a + (s.excludedIdenticalDups?.availableTotal || 0), 0).toFixed(2)
        ),
        availableIds: aggAvailDupIds,
      },
      uncalculatedInvalid: {
        count: scopeSummaries.reduce((a, s) => a + (s.uncalculatedInvalid?.count || 0), 0),
      },
    };
  }

  return { charts: allCharts, scopeSummary, scopeSummaries };
}

export function buildAutoChartsFromSheets(sheetsList = [], maxCharts = 3, chartOptions = {}) {
  return buildAutoChartsWithMeta(sheetsList, maxCharts, chartOptions).charts;
}

function formatCompactValue(v, isCurrency) {
  const abs = Math.abs(v);
  const prefix = isCurrency ? "$" : "";
  if (abs >= 1_000_000) return `${prefix}${(v / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${prefix}${(v / 1_000).toFixed(1)}k`;
  return `${prefix}${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

/**
 * Renderiza una gráfica (barras o líneas) en un <canvas> fuera de pantalla
 * y devuelve base64 PNG listo para incrustar en ExcelJS.
 */
export function renderChartToPngBase64(chart) {
  if (typeof document === "undefined" || !chart?.data?.length) return null;
  try {
    const W = 760;
    const H = 360;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Fondo blanco limpio estilo ejecutivo
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, W - 1, H - 1);

    // Título
    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 16px Inter, Arial, sans-serif";
    ctx.fillText(String(chart.title || "Gráfica"), 24, 32);

    const padL = 78;
    const padR = 24;
    const padT = 56;
    const padB = 64;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const vals = chart.data.map((d) => Number(d.value) || 0);
    const maxVal = Math.max(...vals, 1) * 1.12;
    const minVal = Math.min(...vals, 0);
    const range = Math.max(maxVal - minVal, 1);

    // Cuadrícula horizontal y eje Y
    ctx.font = "11px Inter, Arial, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const ticks = 4;
    for (let i = 0; i <= ticks; i++) {
      const ratio = i / ticks;
      const val = minVal + range * (1 - ratio);
      const y = padT + plotH * ratio;
      ctx.strokeStyle = "#E2E8F0";
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(W - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#64748B";
      ctx.fillText(formatCompactValue(val, chart.isCurrency), padL - 8, y);
    }

    const n = chart.data.length;
    const stepX = plotW / Math.max(n, 1);

    if (chart.type === "line") {
      // Línea + área suave + puntos
      ctx.strokeStyle = "#059669";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      const pts = chart.data.map((d, i) => {
        const x = padL + stepX * i + stepX / 2;
        const y = padT + plotH * (1 - ((Number(d.value) || 0) - minVal) / range);
        return { x, y, label: d.name, val: Number(d.value) || 0 };
      });
      pts.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();

      for (const p of pts) {
        ctx.fillStyle = "#10B981";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#334155";
        ctx.font = "10px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(formatCompactValue(p.val, chart.isCurrency), p.x, p.y - 6);
      }

      // Etiquetas X
      ctx.fillStyle = "#475569";
      ctx.font = "10px Inter, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      pts.forEach((p) => {
        ctx.fillText(String(p.label).slice(0, 12), p.x, padT + plotH + 10);
      });
    } else {
      // Barras
      const barW = Math.min(48, Math.max(14, stepX * 0.62));
      chart.data.forEach((d, i) => {
        const val = Number(d.value) || 0;
        const xCenter = padL + stepX * i + stepX / 2;
        const yVal = padT + plotH * (1 - (val - minVal) / range);
        const yZero = padT + plotH * (1 - (0 - minVal) / range);
        const top = Math.min(yVal, yZero);
        const h = Math.max(2, Math.abs(yZero - yVal));

        ctx.fillStyle = i === 0 ? "#059669" : "#10B981";
        ctx.fillRect(xCenter - barW / 2, top, barW, h);

        // Valor arriba de la barra
        ctx.fillStyle = "#334155";
        ctx.font = "10px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        ctx.fillText(formatCompactValue(val, chart.isCurrency), xCenter, top - 4);

        // Etiqueta X
        ctx.fillStyle = "#475569";
        ctx.font = "10px Inter, Arial, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        const lbl = String(d.name || "").slice(0, 14);
        ctx.fillText(lbl, xCenter, padT + plotH + 10);
      });
    }

    const dataUrl = canvas.toDataURL("image/png");
    return dataUrl.replace(/^data:image\/png;base64,/, "");
  } catch {
    return null;
  }
}

/**
 * Agrega la hoja `Graficas` al libro ExcelJS con tablas resumen (fórmula =SUM)
 * e imágenes PNG de alta resolución de cada gráfica (cuando corre en navegador).
 */
export function appendChartsWorksheet(outWb, charts = [], scopeSummary = null) {
  if (!outWb || !charts.length || outWb.getWorksheet("Graficas")) return;
  const ws = outWb.addWorksheet("Graficas");

  ws.mergeCells("A1:K1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "GRAFICAS Y RESUMEN VISUAL (GENERADO LOCALMENTE)";
  titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  ws.getRow(1).height = 24;

  let curRow = 3;

  // Bloques de alcance y exclusiones por hoja cuando existen filas separadas (atípicos, cancelados, duplicados, inválidos)
  const scopeList = scopeSummary
    ? Array.isArray(scopeSummary.bySheet) && scopeSummary.bySheet.length > 0
      ? scopeSummary.bySheet
      : [scopeSummary]
    : [];
  const isMultiSheetScope = scopeList.length > 1;

  for (const sc of scopeList) {
    const hasScopeExclusions =
      sc &&
      ((sc.excludedOutliers?.count || 0) > 0 ||
        (sc.excludedCancelled?.count || 0) > 0 ||
        (sc.excludedIdenticalDups?.count || 0) > 0 ||
        (sc.uncalculatedInvalid?.count || 0) > 0);
    if (!hasScopeExclusions) continue;

    const numFmt = sc.numFmt || (sc.isCurrency ? "$#,##0.00" : "#,##0.##");
    const sheetTag = isMultiSheetScope && sc.sheetName ? `${sc.sheetName} · ` : "";
    ws.mergeCells(`A${curRow}:D${curRow}`);
    const secCell = ws.getCell(`A${curRow}`);
    secCell.value = `ALCANCE DE GRAFICAS (${sheetTag}${sc.metricCol}) — EXCLUSIONES Y CONCEPTOS APARTE`;
    secCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    secCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    curRow += 1;

    const th = ws.getRow(curRow);
    ["Concepto", "Filas", sc.metricCol || "Importe", "Nota"].forEach((lbl, idx) => {
      th.getCell(idx + 1).value = lbl;
      th.getCell(idx + 1).font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
      th.getCell(idx + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    });
    curRow += 1;

    const firstScopeRow = curRow;
    const scopeLines = [
      {
        label: "Incluido en gráficas (registros activos)",
        rows: sc.includedRows,
        val: sc.includedTotal,
        note: "Base utilizada en las gráficas y tablas siguientes",
        fill: "FFDCFCE7",
      },
    ];
    if ((sc.excludedCancelled?.count || 0) > 0) {
      scopeLines.push({
        label: "Registros cancelados (aparte)",
        rows: sc.excludedCancelled.count,
        val: sc.excludedCancelled.total,
        note: "Excluidos de registros activos; conservados en la hoja de datos",
        fill: "FFFEF3C7",
      });
    }
    if ((sc.excludedOutliers?.count || 0) > 0) {
      const idStr = sc.excludedOutliers.ids?.length
        ? ` (${sc.excludedOutliers.ids.join(", ")})`
        : "";
      scopeLines.push({
        label: `Atípicos extremos excluidos${idStr}`,
        rows: sc.excludedOutliers.count,
        val: sc.excludedOutliers.total,
        note: "Excluidos de gráficas para evitar distorsión hasta revisión",
        fill: "FFFEE2E2",
      });
    }
    if ((sc.excludedIdenticalDups?.count || 0) > 0) {
      const idStr = sc.excludedIdenticalDups.ids?.length
        ? ` (${sc.excludedIdenticalDups.ids.join(", ")})`
        : "";
      scopeLines.push({
        label: `Duplicados idénticos excluidos${idStr}`,
        rows: sc.excludedIdenticalDups.count,
        val: sc.excludedIdenticalDups.total,
        note: "Contados una sola vez en gráficas por confirmación",
        fill: "FFFEF3C7",
      });
    }
    for (const ln of scopeLines) {
      const r = ws.getRow(curRow);
      r.getCell(1).value = ln.label;
      r.getCell(2).value = ln.rows;
      r.getCell(2).numFmt = "#,##0";
      r.getCell(3).value = ln.val;
      r.getCell(3).numFmt = numFmt;
      r.getCell(4).value = ln.note;
      if (ln.fill) {
        r.getCell(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ln.fill } };
      }
      curRow += 1;
    }
    const lastScopeRow = curRow - 1;

    const totScopeRow = ws.getRow(curRow);
    totScopeRow.getCell(1).value = "Total filas válidas (referencia)";
    totScopeRow.getCell(1).font = { bold: true, size: 9 };
    totScopeRow.getCell(2).value = {
      formula: `SUM(B${firstScopeRow}:B${lastScopeRow})`,
      result: scopeLines.reduce((a, b) => a + b.rows, 0),
    };
    totScopeRow.getCell(2).font = { bold: true, size: 9 };
    totScopeRow.getCell(2).numFmt = "#,##0";
    totScopeRow.getCell(3).value = {
      formula: `SUM(C${firstScopeRow}:C${lastScopeRow})`,
      result: sc.totalBeforeExclusions,
    };
    totScopeRow.getCell(3).font = { bold: true, size: 9 };
    totScopeRow.getCell(3).numFmt = numFmt;
    totScopeRow.getCell(4).value =
      (sc.uncalculatedInvalid?.count || 0) > 0
        ? `Más ${sc.uncalculatedInvalid.count} fila(s) con datos inválidos sin importe`
        : "100% de filas válidas conciliadas";
    curRow += 2;
  }

  for (const ch of charts) {
    const startBlock = curRow;
    ws.mergeCells(`A${curRow}:C${curRow}`);
    const secCell = ws.getCell(`A${curRow}`);
    secCell.value = ch.title;
    secCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    secCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
    curRow += 1;

    const th = ws.getRow(curRow);
    th.getCell(1).value = ch.dimensionCol || "Categoría";
    th.getCell(2).value = ch.metricCol || "Valor";
    th.getCell(3).value = "% del total";
    for (let c = 1; c <= 3; c++) {
      th.getCell(c).font = { bold: true, size: 9, color: { argb: "FF0F172A" } };
      th.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
    }
    curRow += 1;

    const firstDataRow = curRow;
    const totalSum = ch.data.reduce((acc, d) => acc + (Number(d.value) || 0), 0);
    for (const d of ch.data) {
      const row = ws.getRow(curRow);
      row.getCell(1).value = d.name;
      row.getCell(2).value = Number(d.value) || 0;
      row.getCell(2).numFmt = ch.numFmt || (ch.isCurrency ? "$#,##0.00" : "#,##0.##");
      row.getCell(3).value = totalSum > 0 ? (Number(d.value) || 0) / totalSum : 0;
      row.getCell(3).numFmt = "0.0%";
      curRow += 1;
    }
    const lastDataRow = curRow - 1;

    // Fila Total con fórmula nativa =SUM(...)
    const totRow = ws.getRow(curRow);
    totRow.getCell(1).value = "Total";
    totRow.getCell(1).font = { bold: true, size: 9 };
    totRow.getCell(2).value = { formula: `SUM(B${firstDataRow}:B${lastDataRow})`, result: Number(totalSum.toFixed(2)) };
    totRow.getCell(2).font = { bold: true, size: 9 };
    totRow.getCell(2).numFmt = ch.numFmt || (ch.isCurrency ? "$#,##0.00" : "#,##0.##");
    totRow.getCell(3).value = 1;
    totRow.getCell(3).font = { bold: true, size: 9 };
    totRow.getCell(3).numFmt = "0.0%";
    for (let c = 1; c <= 3; c++) {
      totRow.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDCFCE7" } };
    }
    curRow += 1;

    // Incrustar gráfica PNG a la derecha de la tabla (columna E)
    const pngBase64 = renderChartToPngBase64(ch);
    if (pngBase64) {
      const imgId = outWb.addImage({ base64: pngBase64, extension: "png" });
      ws.addImage(imgId, {
        tl: { col: 4, row: startBlock - 1 },
        ext: { width: 520, height: 245 },
      });
    }

    // Dejar espacio mínimo para que no se encimen las imágenes de gráficas
    curRow = Math.max(curRow + 2, startBlock + 15);
  }

  ws.getColumn(1).width = 34;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 18;
  ws.getColumn(4).width = 42;
}
