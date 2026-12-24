/**
 * Generación determinística local (0 IA) de gráficas ejecutivas para Build Report:
 * - Detecta automáticamente métricas principales (moneda/numéricas), dimensiones categóricas y series de tiempo.
 * - Devuelve datos listos para Recharts en UI.
 * - Renderiza gráficas PNG en canvas (navegador) y construye la hoja `Graficas` en ExcelJS con tablas resumen + `=SUM(...)`.
 */

const METRIC_PRIORITY_RE = /(total|importe|monto|venta|subtotal|ingreso|facturaci[oó]n|utilidad|ganancia)/i;
const ID_LIKE_COL_RE = /^(folio|id|clave|c[oó]digo|codigo|n[oó]mina|nomina|rfc|curp|tel[eé]fono|correo|email)$/i;
const DIM_PRIORITY_RE = /(vendedor|regi[oó]n|region|producto|categor[ií]a|categoria|sucursal|zona|cliente|marca|l[ií]nea|linea|ciudad|estado|departamento|gerente)/i;
const MONTH_LABELS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];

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
  const iso = s.match(/^(\d{4})-(\d{2})-\d{2}/);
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

/**
 * Detecta hasta 3 gráficas automáticas a partir de hojas ya normalizadas.
 * Cada elemento de `sheetsList` tiene: { sheetName, columns, rows, colMeta }.
 */
export function buildAutoChartsFromSheets(sheetsList = [], maxCharts = 3) {
  const candidates = (sheetsList || []).filter(
    (s) => s && Array.isArray(s.rows) && s.rows.length >= 2 && Array.isArray(s.columns) && s.columns.length >= 2
  );
  if (candidates.length === 0) return [];

  // Elegir la hoja con más registros como fuente principal para gráficas
  const primary = [...candidates].sort((a, b) => b.rows.length - a.rows.length)[0];
  const { columns, rows, colMeta = {} } = primary;

  // Clasificar columnas numéricas (excluyendo fechas), fechas y dimensiones categóricas
  const numericCols = [];
  const dateCols = [];
  const catCols = [];

  for (const col of columns) {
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
    if (numCount / nonEmpty > 0.7 && !ID_LIKE_COL_RE.test(col.trim())) {
      const isCurrency =
        (m.excelCurrencyCells || 0) > 0 ||
        /[\$\€\£]/.test(String(m.excelNumFmt || "")) ||
        /(precio|subtotal|iva|total|importe|monto|venta|costo|sueldo|ingreso)/i.test(col);
      let score = 0;
      if (isCurrency) score += 30;
      if (METRIC_PRIORITY_RE.test(col)) score += 25;
      if (/^total/i.test(col.trim())) score += 20;
      numericCols.push({ col, isCurrency, numFmt: m.excelNumFmt || (isCurrency ? "$#,##0.00" : "#,##0.##"), score });
      continue;
    }

    if (uniq.size >= 2 && uniq.size <= 15 && !ID_LIKE_COL_RE.test(col.trim())) {
      let score = DIM_PRIORITY_RE.test(col) ? 30 : 10;
      if (uniq.size >= 3 && uniq.size <= 10) score += 10;
      catCols.push({ col, uniqueCount: uniq.size, score });
    }
  }

  numericCols.sort((a, b) => b.score - a.score);
  catCols.sort((a, b) => b.score - a.score);

  const metric = numericCols[0];
  if (!metric) return [];

  const charts = [];

  // 1 y 2. Hasta 2 gráficas de barras por dimensiones categóricas principales
  for (const dim of catCols.slice(0, 2)) {
    const agg = new Map();
    for (const r of rows) {
      const key = String(r[dim.col] ?? "").trim();
      const val = parseNumeric(r[metric.col]);
      if (!key || val === null) continue;
      agg.set(key, (agg.get(key) || 0) + val);
    }
    const data = Array.from(agg.entries())
      .map(([name, value]) => ({ name, value: Number(value.toFixed(2)) }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 12);

    if (data.length >= 2) {
      charts.push({
        title: `${metric.col} por ${dim.col}`,
        type: "bar",
        sheet: "Graficas",
        metricCol: metric.col,
        dimensionCol: dim.col,
        isCurrency: metric.isCurrency,
        numFmt: metric.numFmt,
        data,
      });
    }
    if (charts.length >= maxCharts) break;
  }

  // 3. Serie temporal por mes si existe columna fecha con >= 2 meses
  if (charts.length < maxCharts && dateCols.length > 0) {
    const dc = dateCols[0];
    const agg = new Map();
    for (const r of rows) {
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
        title: `${metric.col} por Mes`,
        type: "line",
        sheet: "Graficas",
        metricCol: metric.col,
        dimensionCol: "Mes",
        isCurrency: metric.isCurrency,
        numFmt: metric.numFmt,
        data,
      });
    }
  }

  return charts;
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
export function appendChartsWorksheet(outWb, charts = []) {
  if (!outWb || !charts.length || outWb.getWorksheet("Graficas")) return;
  const ws = outWb.addWorksheet("Graficas");

  ws.mergeCells("A1:K1");
  const titleCell = ws.getCell("A1");
  titleCell.value = "GRAFICAS Y RESUMEN VISUAL (GENERADO LOCALMENTE)";
  titleCell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 11 };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } };
  ws.getRow(1).height = 24;

  let curRow = 3;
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

  ws.getColumn(1).width = 24;
  ws.getColumn(2).width = 18;
  ws.getColumn(3).width = 13;
  ws.getColumn(4).width = 3;
}
