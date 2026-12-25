import React, { useState, useRef, useEffect } from "react";
import * as XLSX from "xlsx";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  FileSpreadsheet,
  Trash2,
  CheckCircle2,
  Play,
  Download,
  RefreshCw,
  AlertTriangle,
  BarChart3,
  Layers,
  Save,
  FolderOpen,
  ShieldCheck,
  Eye,
  X,
  Copy,
  Check,
  FileCode2,
  Zap,
  ArrowRight,
} from "lucide-react";
import { runExcelReportPython } from "../utils/excelReportEngine";
import {
  extractFileSchema,
  buildAiSchemasPayload,
  buildSheetConfigsMap,
  estimatePayloadTokens,
  extractFullSheetRows,
} from "../utils/excelProfiler";
import {
  buildInputFingerprints,
  buildRecipePayload,
  parseRecipeOrPlanJson,
  autoMatchRecipeFiles,
  validateRecipeMapping,
} from "../utils/excelAudit";
import {
  exportCleanWorkbookXlsx,
  buildLocalCleanPlan,
} from "../utils/excelNormalizer";
import { createDemoWorkbookBytes } from "../utils/demoWorkbook";

const CHART_COLORS = ["#10b981", "#3b82f6", "#f59e0b", "#ec4899", "#8b5cf6", "#06b6d4"];

function detectChartValueKind(ch) {
  if (!ch) return "number";
  if (ch.isCurrency === true || /[\$\€\£]/.test(String(ch.numFmt || ""))) return "currency";
  if (ch.isPercent === true || String(ch.numFmt || "").includes("%")) return "percent";
  const label = `${ch.metricCol || ""} ${ch.title || ""}`;
  if (/(%|porcentaje|tasa|participaci[oó]n)/i.test(label)) return "percent";
  if (
    /(total|importe|monto|venta|subtotal|iva|precio|ingreso|facturaci[oó]n|utilidad|ganancia|costo|sueldo|saldo|pago|presupuesto|gasto|mxn|usd|\$)/i.test(
      label
    ) &&
    !/^(cantidad|unidades|conteo|n[úu]mero|folios|tickets|piezas)\b/i.test(label.trim())
  ) {
    return "currency";
  }
  return "number";
}

function formatChartAxisValue(val, kind) {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val ?? "");
  if (kind === "percent") {
    const pct = Math.abs(num) <= 1 ? num * 100 : num;
    return `${pct.toFixed(0)}%`;
  }
  const abs = Math.abs(num);
  const prefix = kind === "currency" ? "$" : "";
  if (abs === 0) return `${prefix}0`;
  if (abs >= 1_000_000) {
    const m = num / 1_000_000;
    return `${prefix}${Number.isInteger(m) ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = num / 1_000;
    return `${prefix}${Number.isInteger(k) ? k.toFixed(0) : k.toFixed(0)}k`;
  }
  return `${prefix}${num.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

function formatChartTooltipValue(val, kind) {
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val ?? "");
  if (kind === "currency") {
    return `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }
  if (kind === "percent") {
    const pct = Math.abs(num) <= 1 ? num * 100 : num;
    return `${pct.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
  }
  return num.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function hashShort(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const EMAIL_COL_RE = /\b(e-?mail|correo|email_address)\b/i;
const EMAIL_VAL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_COL_RE = /(\btel[eé]fono|\btel\b|\bcel(ular)?\b|\bphone\b|\bwhatsapp\b|\bm[oó]vil\b)/i;
const NAME_COL_RE = /(\bnombre(_completo|_cliente|_m[eé]dico|_paciente|_empleado|_contacto|_titular)?\b|\bm[eé]dico\b|\bpaciente\b|\bcliente\b|\bcontacto\b|\bgerente\b|\brepresentante\b|\bempleado\b|\bvendedor\b|\bdoctor\b|\bbeneficiario\b|\btitular\b)/i;
const NON_PERSON_NAME_RE = /nombre[_\s-]*(producto|archivo|hoja|empresa|farmacia|sucursal|regi[oó]n|distrito|categor[ií]a|marca|linea|l[ií]nea|campa[ñn]a|proyecto|tabla)/i;
const ID_ADDR_COL_RE = /(\brfc\b|\bcurp\b|\bnss\b|\bdirecci[oó]n\b|\bdomicilio\b)/i;

function classifyPiiColumn(colName) {
  const k = String(colName || "").trim();
  if (!k) return null;
  if (EMAIL_COL_RE.test(k)) return "email";
  if (PHONE_COL_RE.test(k)) return "phone";
  if (ID_ADDR_COL_RE.test(k)) return "id";
  if (NAME_COL_RE.test(k) && !NON_PERSON_NAME_RE.test(k)) return "name";
  return null;
}

function maskPiiValue(colKind, rawVal) {
  if (rawVal === "" || rawVal === null || rawVal === undefined) return null;
  const s = String(rawVal).trim();
  if (!s) return null;

  if (colKind === "email" || EMAIL_VAL_RE.test(s)) {
    if (/^u_[0-9a-f]{8}@anon\.local$/i.test(s)) return null;
    return `u_${hashShort(s.toLowerCase())}@anon.local`;
  }
  if (colKind === "phone") {
    if (/^tel_[0-9a-f]{8}$/i.test(s)) return null;
    const digits = s.replace(/\D+/g, "");
    const norm = digits.length >= 10 ? digits.slice(-10) : digits || s;
    return `tel_${hashShort(norm)}`;
  }
  if (colKind === "id") {
    if (/^id_[0-9a-f]{8}$/i.test(s)) return null;
    return `id_${hashShort(s.toUpperCase().replace(/\s+/g, ""))}`;
  }
  if (colKind === "name") {
    if (/^[A-Z0-9.]+_[0-9a-f]{6}$/i.test(s)) return null;
    const norm = s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ")
      .trim();
    const init = norm
      .split(" ")
      .filter(Boolean)
      .slice(0, 4)
      .map((w) => (w[0] || "").toUpperCase())
      .join(".");
    return `${init || "X"}_${hashShort(norm).slice(0, 6)}`;
  }
  return null;
}

function anonymizeFileBuffer(fileName, rawBytes) {
  const isCsv = /\.csv$/i.test(fileName);
  const wb = XLSX.read(rawBytes, { type: "array", cellDates: true });
  const maskedColsSet = new Set();

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws["!ref"]) continue;
    const range = XLSX.utils.decode_range(ws["!ref"]);

    // Detectar fila de encabezados dentro de las primeras 10 filas
    let headerRow = range.s.r;
    let bestCount = -1;
    const maxScanRow = Math.min(range.e.r, range.s.r + 10);
    for (let r = range.s.r; r <= maxScanRow; r++) {
      let count = 0;
      for (let c = range.s.c; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell && cell.v !== undefined && cell.v !== null && String(cell.v).trim() !== "") {
          count += 1;
        }
      }
      if (count > bestCount) {
        bestCount = count;
        headerRow = r;
      }
    }

    const colKinds = {};
    const colNames = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
      const hCell = ws[XLSX.utils.encode_cell({ r: headerRow, c })];
      const hName = hCell && hCell.v !== undefined && hCell.v !== null ? String(hCell.v).trim() : "";
      colNames[c] = hName;
      colKinds[c] = classifyPiiColumn(hName);
    }

    for (let r = headerRow + 1; r <= range.e.r; r++) {
      for (let c = range.s.c; c <= range.e.c; c++) {
        const addr = XLSX.utils.encode_cell({ r, c });
        const cell = ws[addr];
        if (!cell || cell.v === undefined || cell.v === null || cell.v === "") continue;
        const masked = maskPiiValue(colKinds[c], cell.v);
        if (masked !== null) {
          cell.t = "s";
          cell.v = masked;
          delete cell.w;
          delete cell.f;
          if (colNames[c]) maskedColsSet.add(colNames[c]);
        }
      }
    }
  }

  let bytes;
  if (isCsv) {
    const firstSheet = wb.Sheets[wb.SheetNames[0]];
    const csvStr = firstSheet ? XLSX.utils.sheet_to_csv(firstSheet) : "";
    bytes = new TextEncoder().encode(csvStr);
  } else {
    const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    bytes = out instanceof Uint8Array ? out : new Uint8Array(out);
  }
  return { bytes, maskedCols: Array.from(maskedColsSet) };
}

function humanizePythonError(raw) {
  const msg = String(raw || "");
  const keyMatch = msg.match(/KeyError:\s*['"]?([^'"\n]+)['"]?/);
  if (keyMatch) return `No encontré la columna '${keyMatch[1]}'. Verifica si fue renombrada o no existe en el archivo.`;
  if (/MemoryError/i.test(msg)) return "El archivo supera la memoria disponible en el navegador. Intenta filtrar o dividir el archivo.";
  if (/ValueError/i.test(msg)) return `Formato de dato o fecha inválido al procesar: ${msg.split("\n").pop()}`;
  return msg || "Error procesando el reporte.";
}

function toWinAnsi(str) {
  return String(str ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

export default function ExcelReportBuilder({ autoLoadDemo = false, demoTrigger = 0 } = {}) {
  const [files, setFiles] = useState([]);
  const [selectedFile, setSelectedFile] = useState(null);
  const [selectedSheetIdx, setSelectedSheetIdx] = useState(0);
  const [prompt, setPrompt] = useState("");
  const [step, setStep] = useState("input"); // input | planning | confirm | running | done
  const [plan, setPlan] = useState(null);
  const [code, setCode] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [logs, setLogs] = useState([]);
  const [errorMsg, setErrorMsg] = useState("");
  const [resultFile, setResultFile] = useState(null);
  const [resultCharts, setResultCharts] = useState([]);
  const [resultAudit, setResultAudit] = useState(null);
  const [resultTab, setResultTab] = useState("table"); // table | charts | audit
  const [resultSheetIdx, setResultSheetIdx] = useState(0);
  const [exportFormat, setExportFormat] = useState("xlsx");
  const [previewMode, setPreviewMode] = useState("clean"); // clean | raw
  const [exportingClean, setExportingClean] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const [zeroDataMode, setZeroDataMode] = useState(true);
  const [includeAuditSheet, setIncludeAuditSheet] = useState(true);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [copiedAuditCode, setCopiedAuditCode] = useState(false);
  const [loadedRecipe, setLoadedRecipe] = useState(null);
  const [recipeFileMapping, setRecipeFileMapping] = useState({});
  const [anonymizePii, setAnonymizePii] = useState(false);
  const [autoClean, setAutoClean] = useState(true);
  const [cleanOpts, setCleanOpts] = useState({
    excludeOutliers: true,
    excludeCancelled: true,
    dedupeIdentical: false,
    recalculateManualOverrides: false,
  });
  const [pivotCfg, setPivotCfg] = useState({ rows: "", cols: "", metric: "", agg: "sum" });
  const [periodCfg, setPeriodCfg] = useState({ periodCol: "", metricCol: "" });
  const [filters, setFilters] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem("arqueo_excel_filters") ||
          localStorage.getItem("arnes_excel_filters") ||
          "[]"
      );
    } catch {
      return [];
    }
  });
  const inputRef = useRef(null);
  const demoAutoLoadedRef = useRef(false);

  useEffect(() => {
    localStorage.setItem("arqueo_excel_filters", JSON.stringify(filters));
  }, [filters]);
  const planInputRef = useRef(null);

  const loadDemoFile = async () => {
    if (loadingDemo) return;
    setLoadingDemo(true);
    setErrorMsg("");
    try {
      const demo = await createDemoWorkbookBytes();
      const rawSchema = extractFileSchema(demo.name, demo.bytes);
      const entry = {
        name: demo.name,
        size: demo.bytes.length,
        rawBytes: demo.bytes,
        rawSchema,
        anonBytes: null,
        anonSchema: null,
        maskedCols: [],
        sampleLimit: 2000,
        sheetOverrides: {},
      };
      setFiles((prev) => {
        const map = new Map(prev.map((p) => [p.name, p]));
        map.set(entry.name, entry);
        return Array.from(map.values());
      });
      setSelectedFile(entry.name);
      setSelectedSheetIdx(0);
      setPreviewMode("clean");
      setPlan(null);
      setResultFile(null);
      setResultCharts([]);
      setResultAudit(null);
      setStep("input");
    } catch (err) {
      setErrorMsg(err?.message || "No se pudo generar el archivo Excel de ejemplo.");
    } finally {
      setLoadingDemo(false);
    }
  };

  useEffect(() => {
    if (autoLoadDemo && !demoAutoLoadedRef.current) {
      demoAutoLoadedRef.current = true;
      loadDemoFile();
    }
  }, [autoLoadDemo]);

  useEffect(() => {
    if (demoTrigger > 0) {
      loadDemoFile();
    }
  }, [demoTrigger]);

  const handleFilesSelected = async (fileList) => {
    const added = [];
    for (const f of Array.from(fileList || [])) {
      if (!/\.(xlsx|xls|csv)$/i.test(f.name)) continue;
      const buf = new Uint8Array(await f.arrayBuffer());
      const rawSchema = extractFileSchema(f.name, buf);
      let anonBytes = null;
      let anonSchema = null;
      let maskedCols = [];
      if (anonymizePii) {
        const anon = anonymizeFileBuffer(f.name, buf);
        anonBytes = anon.bytes;
        anonSchema = extractFileSchema(f.name, anon.bytes);
        maskedCols = anon.maskedCols;
      }
      added.push({
        name: f.name,
        size: f.size,
        rawBytes: buf,
        rawSchema,
        anonBytes,
        anonSchema,
        maskedCols,
        sampleLimit: 2000,
        sheetOverrides: {},
      });
    }
    if (added.length > 0) {
      setFiles((prev) => {
        const map = new Map(prev.map((p) => [p.name, p]));
        for (const a of added) map.set(a.name, a);
        return Array.from(map.values());
      });
      setSelectedFile((prev) => prev || added[0].name);
      setSelectedSheetIdx(0);
      setPlan(null);
      setResultFile(null);
      setErrorMsg("");
      setStep("input");
    }
  };

  const removeFile = (name) => {
    setFiles((prev) => {
      const next = prev.filter((f) => f.name !== name);
      if (selectedFile === name) {
        setSelectedFile(next[0]?.name || null);
        setSelectedSheetIdx(0);
      }
      return next;
    });
    setPlan(null);
    setResultFile(null);
  };

  // Transformación real sobre los datasets en cuanto se activa Modo anónimo
  useEffect(() => {
    if (!anonymizePii) return;
    if (!files.some((f) => !f.anonBytes || !f.anonSchema)) return;
    setFiles((prev) =>
      prev.map((f) => {
        if (f.anonBytes && f.anonSchema) return f;
        const anon = anonymizeFileBuffer(f.name, f.rawBytes);
        return {
          ...f,
          anonBytes: anon.bytes,
          anonSchema: extractFileSchema(f.name, anon.bytes, f.sampleLimit || 2000, f.sheetOverrides || {}),
          maskedCols: anon.maskedCols,
        };
      })
    );
  }, [anonymizePii, files]);

  const materializeEffectiveFiles = () =>
    files.map((f) => {
      if (!anonymizePii) {
        return { ...f, bytes: f.rawBytes, schema: f.rawSchema, isAnonymized: Boolean(f.isPreAnonymized) };
      }
      if (f.anonBytes && f.anonSchema) {
        return { ...f, bytes: f.anonBytes, schema: f.anonSchema, isAnonymized: true };
      }
      const anon = anonymizeFileBuffer(f.name, f.rawBytes);
      const anonSchema = extractFileSchema(f.name, anon.bytes, f.sampleLimit || 2000, f.sheetOverrides || {});
      return { ...f, bytes: anon.bytes, schema: anonSchema, maskedCols: anon.maskedCols, isAnonymized: true };
    });

  const effectiveFiles = files.map((f) =>
    anonymizePii && f.anonBytes && f.anonSchema
      ? { ...f, bytes: f.anonBytes, schema: f.anonSchema, isAnonymized: true }
      : { ...f, bytes: f.rawBytes, schema: f.rawSchema, isAnonymized: Boolean(f.isPreAnonymized) }
  );

  const buildCompactSchemas = (list) =>
    buildAiSchemasPayload(list, { zeroDataMode });

  const activeFile = effectiveFiles.find((f) => f.name === selectedFile) || effectiveFiles[0] || null;
  const activeSheet = activeFile?.schema?.sheets?.[selectedSheetIdx] || activeFile?.schema?.sheets?.[0] || null;

  const expandSample = (fileName) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.name !== fileName) return f;
        const overrides = f.sheetOverrides || {};
        return {
          ...f,
          sampleLimit: 10000,
          rawSchema: extractFileSchema(f.name, f.rawBytes, 10000, overrides),
          anonSchema: f.anonBytes ? extractFileSchema(f.name, f.anonBytes, 10000, overrides) : null,
        };
      })
    );
  };

  const updateSheetOverride = (fileName, sheetName, patch) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.name !== fileName) return f;
        const nextOverrides = {
          ...(f.sheetOverrides || {}),
          [sheetName]: {
            ...(f.sheetOverrides?.[sheetName] || {}),
            ...patch,
          },
        };
        const limit = f.sampleLimit || 2000;
        return {
          ...f,
          sheetOverrides: nextOverrides,
          rawSchema: extractFileSchema(f.name, f.rawBytes, limit, nextOverrides),
          anonSchema: f.anonBytes
            ? extractFileSchema(f.name, f.anonBytes, limit, nextOverrides)
            : null,
        };
      })
    );
    setPlan(null);
  };

  const requestPlan = async () => {
    if (files.length === 0 || !prompt.trim()) return;
    setErrorMsg("");
    setResultFile(null);
    setStep("planning");
    setStatusMsg("Analizando esquemas...");
    try {
      const currentFiles = materializeEffectiveFiles();
      const res = await fetch("/api/excel-report-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "plan",
          prompt: prompt.trim(),
          schemas: buildCompactSchemas(currentFiles),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "No se pudo generar el plan.");
      setPlan(data.plan);
      setStep("confirm");
    } catch (err) {
      setErrorMsg(err.message);
      setStep("input");
    }
  };

  const updateMapping = (idx, field, value) => {
    setPlan((prev) => {
      if (!prev) return prev;
      const nextMappings = [...(prev.mappings || [])];
      nextMappings[idx] = { ...nextMappings[idx], [field]: value };
      return { ...prev, mappings: nextMappings };
    });
  };

  const buildAuditContext = async (currentFiles, executionMode = "ai", recipeName = null) => {
    const inputFiles = await buildInputFingerprints(currentFiles);
    return {
      executedAt: new Date().toISOString(),
      executionMode,
      privacyMode:
        executionMode === "recipe"
          ? "100% local sin IA (0 bytes enviados)"
          : zeroDataMode
            ? "Modo Cero Datos (0 filas a la IA)"
            : "Modo con muestra (4 filas/hoja)",
      includeAuditSheet,
      hasUserFilters:
        filters.some((f) => f.col && f.val) ||
        /\b(filtr|solo\s|únicamente|exclu|sin\s+incluir|mayores?\s+a|menores?\s+a)\b/i.test(prompt),
      prompt: prompt.trim(),
      recipeName,
      inputFiles,
    };
  };

  const buildPlanWithOpts = (targetFile, opts) =>
    buildLocalCleanPlan(targetFile, {
      includeAuditSheet,
      includeCharts: true,
      recalculateManualOverrides: Boolean(opts.recalculateManualOverrides),
      chartOptions: {
        excludeOutliers: Boolean(opts.excludeOutliers),
        excludeCancelled: Boolean(opts.excludeCancelled),
        dedupeIdentical: Boolean(opts.dedupeIdentical),
      },
    });

  const proceedLocalCleanPlan = () => {
    if (!activeFile) return;
    const localPlan = buildPlanWithOpts(activeFile, cleanOpts);
    if (!localPlan) return;
    setErrorMsg("");
    setResultFile(null);
    setResultCharts([]);
    setResultAudit(null);
    setPlan(localPlan);
    setStep("confirm");
  };

  const updateCleanOpt = (patch) => {
    const next = { ...cleanOpts, ...patch };
    setCleanOpts(next);
    if (plan?.isLocalClean && activeFile) {
      const target = effectiveFiles.find((f) => f.name === plan.sourceFileName) || activeFile;
      const updated = buildPlanWithOpts(target, next);
      if (updated) setPlan(updated);
    }
  };

  const approveAndRun = async () => {
    if (!plan || files.length === 0) return;
    setErrorMsg("");
    setLogs([]);
    setResultFile(null);
    setResultCharts([]);
    setResultAudit(null);
    setResultTab("table");
    setStep("running");

    try {
      const currentFiles = materializeEffectiveFiles();

      // Flujo 100% local sin IA ni Pyodide cuando el usuario solo quiere limpiar el archivo
      if (plan.isLocalClean) {
        setStatusMsg("Generando archivo Excel limpio y gráficas localmente (0 llamadas IA)...");
        const target =
          currentFiles.find((f) => f.name === plan.sourceFileName) || currentFiles[0];
        const clean = await exportCleanWorkbookXlsx(
          target.name,
          target.bytes,
          target.sheetOverrides || {},
          {
            includeAuditSheet,
            includeCharts: true,
            isAnonymized: Boolean(target.isAnonymized),
            recalculateManualOverrides: Boolean(cleanOpts.recalculateManualOverrides),
            chartOptions: {
              excludeOutliers: Boolean(cleanOpts.excludeOutliers),
              excludeCancelled: Boolean(cleanOpts.excludeCancelled),
              dedupeIdentical: Boolean(cleanOpts.dedupeIdentical),
            },
          }
        );
        const previewSchema = extractFileSchema(clean.filename, clean.bytes);
        setCode("");
        setResultFile({
          filename: clean.filename,
          bytes: clean.bytes,
          blob: clean.blob,
          schema: previewSchema,
          isAnonymized: Boolean(target.isAnonymized),
        });
        setResultCharts(clean.charts || []);
        setResultAudit(clean.audit);
        setResultSheetIdx(0);
        setStep("done");
        return;
      }

      const compactSchemas = buildCompactSchemas(currentFiles);
      setStatusMsg("Preparando procesamiento...");
      const genRes = await fetch("/api/excel-report-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          prompt: prompt.trim(),
          plan,
          options: {
            zeroDataMode,
            anonymizePii,
            autoClean,
            includeAuditSheet,
            pivot: pivotCfg.rows && pivotCfg.metric ? pivotCfg : null,
            periodCompare: periodCfg.periodCol && periodCfg.metricCol ? periodCfg : null,
            filters: filters.filter((f) => f.col && f.val),
          },
          schemas: compactSchemas,
        }),
      });
      const genData = await genRes.json();
      if (!genRes.ok || !genData.code) {
        throw new Error(genData?.error || "No se pudo generar el código.");
      }

      let currentCode = genData.code;
      setCode(currentCode);

      const filesMap = {};
      for (const f of currentFiles) filesMap[f.name] = f.bytes;
      const sheetConfigs = buildSheetConfigsMap(currentFiles);
      const auditContext = await buildAuditContext(currentFiles, "ai");

      for (let attempt = 0; attempt < 2; attempt++) {
        const exec = await runExcelReportPython({
          code: currentCode,
          filesMap,
          sheetConfigs,
          auditContext,
          onStatus: (_st, msg) => setStatusMsg(msg),
        });
        setLogs(exec.logs || []);
        if (exec.ok) {
          const previewSchema = extractFileSchema(exec.file.filename, exec.file.bytes);
          setResultFile({ ...exec.file, schema: previewSchema, isAnonymized: anonymizePii });
          setResultCharts(exec.charts || []);
          setResultAudit(exec.audit || null);
          setResultSheetIdx(0);
          setStep("done");
          return;
        }
        if (attempt === 0) {
          setStatusMsg("Ajustando procesamiento...");
          const fixRes = await fetch("/api/excel-report-ai", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode: "fix",
              prompt: prompt.trim(),
              plan,
              schemas: compactSchemas,
              code: currentCode,
              error: exec.error,
            }),
          });
          const fixData = await fixRes.json();
          if (!fixRes.ok || !fixData.code) {
            throw new Error(exec.error || "Error ejecutando el reporte.");
          }
          currentCode = fixData.code;
          setCode(currentCode);
        } else {
          throw new Error(exec.error || "Error ejecutando el reporte.");
        }
      }
    } catch (err) {
      setErrorMsg(humanizePythonError(err.message));
      setStep("confirm");
    }
  };

  const regenerateWithFix = async () => {
    if (!code || !errorMsg) return;
    setStep("running");
    setStatusMsg("Regenerando código con corrección...");
    try {
      const currentFiles = materializeEffectiveFiles();
      const fixRes = await fetch("/api/excel-report-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "fix",
          prompt: prompt.trim(),
          plan,
          schemas: buildCompactSchemas(currentFiles),
          code,
          error: errorMsg,
        }),
      });
      const fixData = await fixRes.json();
      if (!fixRes.ok || !fixData.code) throw new Error(fixData?.error || "No se pudo corregir el código.");
      setCode(fixData.code);
      const filesMap = {};
      for (const f of currentFiles) filesMap[f.name] = f.bytes;
      const sheetConfigs = buildSheetConfigsMap(currentFiles);
      const auditContext = await buildAuditContext(currentFiles, "ai");
      const exec = await runExcelReportPython({
        code: fixData.code,
        filesMap,
        sheetConfigs,
        auditContext,
        onStatus: (_st, msg) => setStatusMsg(msg),
      });
      setLogs(exec.logs || []);
      if (!exec.ok) throw new Error(exec.error);
      const previewSchema = extractFileSchema(exec.file.filename, exec.file.bytes);
      setResultFile({ ...exec.file, schema: previewSchema, isAnonymized: anonymizePii });
      setResultCharts(exec.charts || []);
      setResultAudit(exec.audit || null);
      setResultSheetIdx(0);
      setErrorMsg("");
      setStep("done");
    } catch (err) {
      setErrorMsg(humanizePythonError(err.message));
      setStep("confirm");
    }
  };

  const runLoadedRecipeLocally = async () => {
    if (!loadedRecipe?.code || files.length === 0) return;
    setErrorMsg("");
    setLogs([]);
    setResultFile(null);
    setResultCharts([]);
    setResultAudit(null);
    setResultTab("table");
    setStep("running");
    setStatusMsg("Ejecutando receta local determinística (0 llamadas IA)...");

    try {
      const currentFiles = materializeEffectiveFiles();
      const byName = new Map(currentFiles.map((f) => [f.name, f]));
      const rawConfigs = buildSheetConfigsMap(currentFiles);

      // Mapear archivos cargados a los nombres esperados por el script de la receta
      const filesMap = {};
      const sheetConfigs = {};
      const expected = loadedRecipe.expectedInputs || [];

      for (const f of currentFiles) {
        filesMap[f.name] = f.bytes;
        sheetConfigs[f.name] = rawConfigs[f.name] || {};
      }
      for (const exp of expected) {
        const assignedName = recipeFileMapping[exp.fileName];
        const assigned = assignedName ? byName.get(assignedName) : null;
        if (assigned) {
          filesMap[exp.fileName] = assigned.bytes;
          sheetConfigs[exp.fileName] = rawConfigs[assigned.name] || loadedRecipe.sheetConfigs?.[exp.fileName] || {};
        }
      }

      const auditContext = await buildAuditContext(currentFiles, "recipe", loadedRecipe.name);
      const exec = await runExcelReportPython({
        code: loadedRecipe.code,
        filesMap,
        sheetConfigs,
        auditContext,
        onStatus: (_st, msg) => setStatusMsg(msg),
      });
      setLogs(exec.logs || []);
      if (!exec.ok) {
        throw new Error(exec.error || "Error ejecutando la receta local.");
      }
      setCode(loadedRecipe.code);
      const previewSchema = extractFileSchema(exec.file.filename, exec.file.bytes);
      setResultFile({ ...exec.file, schema: previewSchema, isAnonymized: anonymizePii });
      setResultCharts(exec.charts || []);
      setResultAudit(exec.audit || null);
      setResultSheetIdx(0);
      setStep("done");
    } catch (err) {
      setErrorMsg(humanizePythonError(err.message));
      setStep("input");
    }
  };

  const cancelResult = () => {
    setResultFile(null);
    setResultCharts([]);
    setResultAudit(null);
    setPlan(null);
    setStep("input");
  };

  const approveResult = () => {
    if (!resultFile) return;
    const preAnon = Boolean(resultFile.isAnonymized || anonymizePii);
    const newEntry = {
      name: resultFile.filename,
      size: resultFile.bytes.length,
      rawBytes: resultFile.bytes,
      rawSchema: resultFile.schema,
      anonBytes: preAnon ? resultFile.bytes : null,
      anonSchema: preAnon ? resultFile.schema : null,
      maskedCols: [],
      isPreAnonymized: preAnon,
      sampleLimit: 2000,
      sheetOverrides: {},
    };
    setFiles((prev) => {
      const map = new Map(prev.map((p) => [p.name, p]));
      map.set(newEntry.name, newEntry);
      return Array.from(map.values());
    });
    setSelectedFile(newEntry.name);
    setSelectedSheetIdx(0);
    setResultFile(null);
    setResultCharts([]);
    setResultAudit(null);
    setPlan(null);
    setPrompt("");
    setStep("input");
  };

  const downloadResult = async () => {
    if (!resultFile?.blob) return;
    const baseName = (resultFile.filename || "reporte.xlsx").replace(/\.xlsx$/i, "");
    let blob = resultFile.blob;
    let outName = `${baseName}.xlsx`;

    if (exportFormat !== "xlsx") {
      const fullSheet = extractFullSheetRows(resultFile.bytes, resultSheetIdx, {
        formatted: exportFormat === "pdf",
      });
      const rows = fullSheet.rows || [];
      const columns = fullSheet.columns || [];

      if (exportFormat === "json") {
        blob = new Blob([JSON.stringify(rows, null, 2)], { type: "application/json" });
        outName = `${baseName}.json`;
      } else if (exportFormat === "csv") {
        const ws = XLSX.utils.json_to_sheet(rows);
        const csv = XLSX.utils.sheet_to_csv(ws);
        blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
        outName = `${baseName}.csv`;
      } else if (exportFormat === "pdf") {
        const pdfDoc = await PDFDocument.create();
        const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
        const bold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
        const pageW = 792;
        const pageH = 612;
        const marginX = 36;
        const cols = columns.slice(0, 7);
        const maxPdfRows = 500;
        const rowsToPrint = rows.slice(0, maxPdfRows);
        const colW = Math.floor((pageW - marginX * 2) / Math.max(cols.length, 1));
        const maxCharsPerCol = Math.max(8, Math.floor(colW / 4.8));

        const addPageWithHeader = (pageNum) => {
          const p = pdfDoc.addPage([pageW, pageH]);
          p.drawText(toWinAnsi(`Reporte Ejecutivo: ${baseName}`).slice(0, 95), {
            x: marginX,
            y: pageH - 40,
            size: 13,
            font: bold,
            color: rgb(0.1, 0.1, 0.1),
          });
          p.drawText(
            toWinAnsi(
              `Hoja: ${fullSheet.sheetName || "Datos"} | Filas totales: ${rows.length.toLocaleString()} | Pag. ${pageNum}`
            ),
            {
              x: marginX,
              y: pageH - 58,
              size: 9,
              font,
              color: rgb(0.35, 0.35, 0.35),
            }
          );
          let x = marginX;
          for (const c of cols) {
            p.drawText(toWinAnsi(c).slice(0, maxCharsPerCol), {
              x,
              y: pageH - 82,
              size: 8.5,
              font: bold,
              color: rgb(0.1, 0.1, 0.1),
            });
            x += colW;
          }
          return { page: p, y: pageH - 98 };
        };

        let pageNum = 1;
        let { page, y } = addPageWithHeader(pageNum);

        for (const r of rowsToPrint) {
          if (y < 46) {
            pageNum += 1;
            ({ page, y } = addPageWithHeader(pageNum));
          }
          let x = marginX;
          for (const c of cols) {
            page.drawText(toWinAnsi(r[c] ?? "").slice(0, maxCharsPerCol), {
              x,
              y,
              size: 8,
              font,
              color: rgb(0.2, 0.2, 0.2),
            });
            x += colW;
          }
          y -= 13;
        }

        if (rows.length > maxPdfRows) {
          page.drawText(
            toWinAnsi(
              `Mostrando las primeras ${maxPdfRows} de ${rows.length.toLocaleString()} filas. Descarga en .xlsx o .csv para la tabla completa.`
            ),
            {
              x: marginX,
              y: 24,
              size: 8,
              font: bold,
              color: rgb(0.45, 0.25, 0.1),
            }
          );
        }

        const pdfBytes = await pdfDoc.save();
        blob = new Blob([pdfBytes], { type: "application/pdf" });
        outName = `${baseName}.pdf`;
      }
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = outName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    if (!loadedRecipe?.expectedInputs?.length) return;
    const auto = autoMatchRecipeFiles(loadedRecipe.expectedInputs, effectiveFiles);
    setRecipeFileMapping((prev) => {
      const next = { ...auto };
      const available = new Set(effectiveFiles.map((f) => f.name));
      for (const [expName, mapped] of Object.entries(prev || {})) {
        if (mapped && available.has(mapped)) next[expName] = mapped;
      }
      return next;
    });
  }, [loadedRecipe, files]);

  const exportRecipeJson = () => {
    const activeCode = resultAudit?.code || code;
    if (!activeCode && !plan && !prompt.trim()) return;
    const baseName = (resultFile?.filename || plan?.filename || loadedRecipe?.name || "receta_reporte").replace(/\.xlsx$/i, "");
    const payloadObj = activeCode
      ? buildRecipePayload({
          name: baseName,
          prompt,
          plan,
          code: activeCode,
          effectiveFiles,
          sheetConfigs: buildSheetConfigsMap(effectiveFiles),
          options: {
            autoClean,
            anonymizePii,
            includeAuditSheet,
            pivot: pivotCfg.rows && pivotCfg.metric ? pivotCfg : null,
            periodCompare: periodCfg.periodCol && periodCfg.metricCol ? periodCfg : null,
            filters: filters.filter((f) => f.col && f.val),
          },
        })
      : { prompt, plan };
    const blob = new Blob([JSON.stringify(payloadObj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = activeCode ? `${baseName}.recipe.json` : `${baseName}.plan.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const downloadAuditPython = () => {
    const src = resultAudit?.code || code;
    if (!src) return;
    const baseName = (resultFile?.filename || "reporte").replace(/\.xlsx$/i, "");
    const blob = new Blob([src], { type: "text/x-python;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${baseName}_auditoria.py`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const importPlanJson = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseRecipeOrPlanJson(text);
      setErrorMsg("");
      if (parsed.kind === "recipe") {
        const rec = parsed.recipe;
        setLoadedRecipe(rec);
        if (rec.prompt) setPrompt(rec.prompt);
        if (rec.plan) setPlan(rec.plan);
        setCode(rec.code);
        if (typeof rec.options?.includeAuditSheet === "boolean") {
          setIncludeAuditSheet(rec.options.includeAuditSheet);
        }
        if (typeof rec.options?.autoClean === "boolean") {
          setAutoClean(rec.options.autoClean);
        }
        if (typeof rec.options?.anonymizePii === "boolean") {
          setAnonymizePii(rec.options.anonymizePii);
        }
        setRecipeFileMapping(autoMatchRecipeFiles(rec.expectedInputs, effectiveFiles));
        setStep("input");
      } else {
        setLoadedRecipe(null);
        if (parsed.prompt) setPrompt(parsed.prompt);
        if (parsed.plan) {
          setPlan(parsed.plan);
          setStep("confirm");
        }
      }
    } catch (err) {
      setErrorMsg(err?.message || "El archivo JSON de la receta o plan no es válido.");
    }
  };

  return (
    <div className="h-full flex flex-col text-zinc-100 gap-4">
      <header className="flex items-center justify-between gap-2 flex-wrap border-b border-[#232326] pb-3 shrink-0">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-9 h-9 rounded-xl bg-[#1c1c20] border border-[#27272A] flex items-center justify-center text-emerald-400">
            <FileSpreadsheet className="w-4 h-4" />
          </div>
          <h1 className="text-lg font-semibold tracking-tight">Arqueo</h1>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium bg-[#1c1c20] border border-[#27272A] text-zinc-400">
            v4.3
          </span>
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
              zeroDataMode
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : "bg-amber-500/10 border-amber-500/30 text-amber-300"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            {zeroDataMode ? "Modo Cero Datos · 0 filas a la IA" : "Envía muestra (4 filas/hoja)"}
          </span>
        </div>
        {files.length > 0 && (
          <button
            type="button"
            onClick={() => setShowPrivacyModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-xs text-zinc-200 transition-colors"
            title="Inspecciona el JSON exacto que se enviará a la IA antes de ejecutar"
          >
            <Eye className="w-3.5 h-3.5 text-emerald-400" />
            Ver envío IA
          </button>
        )}
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".xlsx,.xls,.csv"
          className="hidden"
          onChange={(e) => handleFilesSelected(e.target.files)}
        />
        <input
          ref={planInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={(e) => importPlanJson(e.target.files?.[0])}
        />
      </header>

      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Columna izquierda: Archivos fuente + Indicaciones */}
        <div className="lg:col-span-3 flex flex-col gap-4 min-h-0">
          <section
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFilesSelected(e.dataTransfer.files);
            }}
            className="flex-1 bg-[#141416] border border-[#232326] rounded-xl p-4 flex flex-col min-h-0 cursor-pointer hover:border-[#3F3F46] transition-colors"
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Archivos fuente
              </h2>
              <span className="text-xs text-zinc-500">{files.length}</span>
            </div>

            {files.length === 0 ? (
              <div className="flex-1 border border-dashed border-[#27272A] rounded-lg p-6 flex items-center justify-center text-center hover:border-emerald-500/50 transition-colors">
                <p className="text-xs text-zinc-400">
                  Haz clic o arrastra archivos aquí
                </p>
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5">
                {effectiveFiles.map((f) => (
                  <div
                    key={f.name}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedFile(f.name);
                      setSelectedSheetIdx(0);
                    }}
                    className={`flex items-center justify-between border rounded-lg px-3 py-2 cursor-pointer transition-colors ${
                      activeFile?.name === f.name
                        ? "bg-[#1c1c20] border-emerald-500/50"
                        : "bg-[#121214] border-[#232326] hover:border-[#3F3F46]"
                    }`}
                  >
                    <div className="min-w-0 pr-2">
                      <p className="text-xs font-medium truncate">{f.name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {f.schema.sheets.map((s) => `${s.sheetName} · ${s.columns.length} cols`).join(" | ")}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFile(f.name);
                      }}
                      className="text-zinc-500 hover:text-red-400 p-1 shrink-0"
                      title="Quitar archivo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="bg-[#141416] border border-[#232326] rounded-xl p-4 space-y-3 shrink-0">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Indicaciones
              </h2>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => planInputRef.current?.click()}
                  title="Cargar receta o plan (.json)"
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-[#27272A]"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!code && !plan && !prompt.trim()}
                  onClick={exportRecipeJson}
                  title={code ? "Guardar receta ejecutable sin IA (.recipe.json)" : "Guardar plan (.json)"}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-[#27272A] disabled:opacity-30"
                >
                  <Save className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              rows={4}
              placeholder="Describe el reporte que necesitas generar..."
              className="w-full bg-[#121214] border border-[#27272A] rounded-lg p-3 text-sm text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-emerald-500 resize-none"
            />
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                <label
                  className="inline-flex items-center gap-1.5 text-xs text-emerald-400 cursor-pointer select-none font-medium"
                  title="Envía solo nombres de columnas, tipos, formatos detectados y ejemplos sintéticos. Ninguna fila real sale de tu navegador."
                >
                  <input
                    type="checkbox"
                    checked={zeroDataMode}
                    onChange={(e) => setZeroDataMode(e.target.checked)}
                    className="rounded border-[#27272A] bg-[#121214] accent-emerald-500"
                  />
                  Solo esquema (0 datos)
                </label>
                <label
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer select-none"
                  title="Adjunta una pestaña Auditoria en el Excel con huellas SHA-256, sumas de control y el código Python ejecutado"
                >
                  <input
                    type="checkbox"
                    checked={includeAuditSheet}
                    onChange={(e) => setIncludeAuditSheet(e.target.checked)}
                    className="rounded border-[#27272A] bg-[#121214] accent-emerald-500"
                  />
                  Hoja Auditoría
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoClean}
                    onChange={(e) => setAutoClean(e.target.checked)}
                    className="rounded border-[#27272A] bg-[#121214]"
                  />
                  Corregir al vuelo
                </label>
                <label
                  className="inline-flex items-center gap-1.5 text-xs text-zinc-400 cursor-pointer select-none"
                  title="Enmascara correos, teléfonos, RFC y nombres en los datos y en el reporte generado"
                >
                  <input
                    type="checkbox"
                    checked={anonymizePii}
                    onChange={(e) => setAnonymizePii(e.target.checked)}
                    className="rounded border-[#27272A] bg-[#121214]"
                  />
                  Anonimizar PII
                </label>
              </div>
              <div className="flex items-center justify-end">
                <button
                  type="button"
                  disabled={files.length === 0 || !prompt.trim() || step === "planning" || step === "running"}
                  onClick={requestPlan}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium"
                >
                  {step === "planning" ? "Diseñando..." : "Construir"}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Columna derecha: Vista única (Vista previa | Plan propuesto | Resultado) */}
        <section className="lg:col-span-9 flex flex-col gap-4 min-h-0">
          {errorMsg && (
            <div className="flex items-center justify-between gap-2 bg-red-500/10 border border-red-500/30 text-red-300 rounded-xl p-3 text-xs shrink-0">
              <div className="flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {code && step !== "running" && (
                <button
                  type="button"
                  onClick={regenerateWithFix}
                  className="px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200 font-medium shrink-0"
                >
                  Regenerar con corrección
                </button>
              )}
            </div>
          )}

          {loadedRecipe && step !== "done" && (() => {
            const validation = validateRecipeMapping(
              loadedRecipe.expectedInputs || [],
              effectiveFiles,
              recipeFileMapping
            );
            return (
              <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3.5 flex flex-col gap-2.5 text-xs shrink-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <p className="font-semibold text-emerald-300">
                        Receta local cargada: {loadedRecipe.name} · 0 llamadas a la IA
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Se ejecuta 100% en tu navegador con el script Python verificado (funciona incluso sin internet).
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={step === "running"}
                      onClick={() => setLoadedRecipe(null)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-zinc-300 text-xs"
                    >
                      Quitar
                    </button>
                    <button
                      type="button"
                      disabled={files.length === 0 || !validation.ready || step === "running"}
                      onClick={runLoadedRecipeLocally}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-medium text-xs"
                    >
                      <Play className="w-3.5 h-3.5" />
                      {step === "running" ? "Ejecutando..." : "Ejecutar local (sin IA)"}
                    </button>
                  </div>
                </div>

                {loadedRecipe.expectedInputs?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-emerald-500/20">
                    {loadedRecipe.expectedInputs.map((exp) => (
                      <div key={exp.fileName} className="inline-flex items-center gap-1.5 bg-[#121214] border border-[#27272A] rounded-lg px-2 py-1">
                        <span className="text-zinc-400 font-mono text-[11px]">{exp.fileName}</span>
                        <span className="text-zinc-500">←</span>
                        <select
                          value={recipeFileMapping[exp.fileName] || ""}
                          onChange={(e) =>
                            setRecipeFileMapping((prev) => ({
                              ...prev,
                              [exp.fileName]: e.target.value,
                            }))
                          }
                          className="bg-[#141416] border border-[#27272A] rounded px-1.5 py-0.5 text-[11px] text-zinc-200"
                        >
                          <option value="">Selecciona archivo...</option>
                          {effectiveFiles.map((f) => (
                            <option key={f.name} value={f.name}>
                              {f.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}

                {validation.missingColumns.length > 0 && (
                  <p className="text-[11px] text-amber-300">
                    Aviso de columnas distintas:{" "}
                    {validation.missingColumns
                      .map((m) => `${m.assignedFile} no tiene [${m.missing.slice(0, 4).join(", ")}]`)
                      .join(" · ")}
                  </p>
                )}

                {step === "running" && (
                  <p className="text-xs text-emerald-300 animate-pulse">{statusMsg}</p>
                )}
              </div>
            );
          })()}

          {step === "done" && resultFile ? (
            <div className="flex-1 min-h-0 bg-[#141416] border border-emerald-500/30 rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-3">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Resultado · {resultFile.filename}
                  </h2>
                  <span className="text-[11px] text-zinc-400">
                    {(resultFile.bytes.length / 1024).toFixed(1)} KB
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex bg-[#121214] border border-[#27272A] rounded-lg p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setResultTab("table")}
                      className={`px-2.5 py-1 rounded-md ${resultTab === "table" ? "bg-[#27272A] text-white" : "text-zinc-400"}`}
                    >
                      Tabla
                    </button>
                    {resultCharts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setResultTab("charts")}
                        className={`px-2.5 py-1 rounded-md ${resultTab === "charts" ? "bg-[#27272A] text-white" : "text-zinc-400"}`}
                      >
                        Gráficas
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setResultTab("audit")}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md ${
                        resultTab === "audit" ? "bg-[#27272A] text-white" : "text-zinc-400"
                      }`}
                    >
                      <ShieldCheck className="w-3 h-3 text-emerald-400" />
                      Auditoría
                      {resultAudit?.warnings?.length > 0 && (
                        <span className="ml-0.5 px-1 rounded-full bg-amber-500/20 text-amber-300 text-[10px]">
                          {resultAudit.warnings.length}
                        </span>
                      )}
                    </button>
                  </div>
                  {resultTab === "table" && resultFile.schema?.sheets?.length > 1 && (
                    <select
                      value={resultSheetIdx}
                      onChange={(e) => {
                        const idx = Number(e.target.value);
                        setResultSheetIdx(idx);
                        const sName = resultFile.schema.sheets[idx]?.sheetName || "";
                        if (/^gr[aá]ficas$/i.test(sName) && resultCharts.length > 0) {
                          setResultTab("charts");
                        } else if (/^auditor[ií]a$/i.test(sName) && resultAudit) {
                          setResultTab("audit");
                        }
                      }}
                      className="bg-[#121214] border border-[#27272A] rounded px-2 py-1 text-xs text-zinc-200"
                    >
                      {resultFile.schema.sheets.map((s, idx) => (
                        <option key={s.sheetName} value={idx}>{s.sheetName}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={cancelResult}
                    className="px-3 py-1.5 rounded-lg bg-[#27272A] hover:bg-zinc-700 text-xs font-medium"
                  >
                    Regresar
                  </button>
                  {(resultAudit?.code || code) && (
                    <button
                      type="button"
                      onClick={exportRecipeJson}
                      title="Guarda esta receta verificada para re-ejecutarla después 100% local y sin llamadas a la IA"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1c20] border border-emerald-500/40 hover:bg-[#27272A] text-emerald-300 text-xs font-medium"
                    >
                      <Save className="w-3.5 h-3.5" />
                      Guardar receta
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={approveResult}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium"
                  >
                    Aceptar
                  </button>
                  <select
                    value={exportFormat}
                    onChange={(e) => setExportFormat(e.target.value)}
                    className="bg-[#121214] border border-[#27272A] rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="xlsx">.xlsx</option>
                    <option value="pdf">.pdf</option>
                    <option value="csv">.csv</option>
                    <option value="json">.json</option>
                  </select>
                  <button
                    type="button"
                    onClick={downloadResult}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Descargar
                  </button>
                </div>
              </div>

              {/* Barra de conciliación rápida */}
              {resultAudit && (
                <div className="flex items-center justify-between gap-2 flex-wrap bg-[#121214] border border-[#232326] rounded-lg px-3 py-1.5 text-[11px] text-zinc-400 shrink-0">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {resultAudit.executionMode === "clean"
                        ? "Limpieza local (0 IA)"
                        : resultAudit.executionMode === "recipe"
                          ? "Receta local (0 IA)"
                          : "Procesado localmente"}
                    </span>
                    <span>
                      Conciliación:{" "}
                      <strong className="text-zinc-200">
                        {(resultAudit.primaryInputRows ?? 0).toLocaleString()} → {(resultAudit.primaryOutputRows ?? 0).toLocaleString()} filas
                      </strong>
                    </span>
                    {resultAudit.formulaCellsOut > 0 && (
                      <span>
                        Fórmulas nativas: <strong className="text-zinc-200">{resultAudit.formulaCellsOut}</strong>
                      </span>
                    )}
                    {resultAudit.outputSha256 && (
                      <span className="font-mono text-zinc-500" title={`SHA-256 salida: ${resultAudit.outputSha256}`}>
                        SHA-256: {resultAudit.outputSha256.slice(0, 10)}…
                      </span>
                    )}
                  </div>
                  {resultAudit.warnings?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setResultTab("audit")}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 font-medium"
                    >
                      <AlertTriangle className="w-3 h-3" />
                      {resultAudit.warnings.length} alerta(s) · Ver Auditoría
                    </button>
                  )}
                </div>
              )}

              {resultTab === "audit" ? (
                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-4 text-xs">
                  {resultAudit?.warnings?.length > 0 && (
                    <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 space-y-1 text-amber-300">
                      <p className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" /> Alertas de conciliación
                      </p>
                      {resultAudit.warnings.map((w, i) => (
                        <p key={i} className="text-[11px]">• {w}</p>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3">
                      <p className="text-[11px] text-zinc-500">Filas entrada → salida</p>
                      <p className="text-sm font-semibold text-zinc-100 mt-0.5">
                        {(resultAudit?.primaryInputRows ?? 0).toLocaleString()} → {(resultAudit?.primaryOutputRows ?? 0).toLocaleString()}
                      </p>
                    </div>
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3">
                      <p className="text-[11px] text-zinc-500">Ejecución</p>
                      <p className="text-sm font-semibold text-emerald-400 mt-0.5">
                        {resultAudit?.executionMode === "clean"
                          ? "Limpieza local (0 IA)"
                          : resultAudit?.executionMode === "recipe"
                            ? "Receta local (0 IA)"
                            : "IA + Pyodide local"}
                      </p>
                    </div>
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3">
                      <p className="text-[11px] text-zinc-500">Fórmulas nativas Excel</p>
                      <p className="text-sm font-semibold text-zinc-100 mt-0.5">
                        {resultAudit?.formulaCellsOut ?? 0}
                      </p>
                    </div>
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3">
                      <p className="text-[11px] text-zinc-500">Sin cruce (unmatched)</p>
                      <p className={`text-sm font-semibold mt-0.5 ${(resultAudit?.unmatchedRows || 0) > 0 ? "text-amber-400" : "text-zinc-100"}`}>
                        {resultAudit?.unmatchedRows ?? 0}
                      </p>
                    </div>
                  </div>

                  {resultAudit?.notes?.length > 0 && (
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3 space-y-1.5">
                      <p className="font-semibold text-zinc-200">Acciones aplicadas</p>
                      <ul className="space-y-1 text-[11px] text-zinc-300">
                        {resultAudit.notes.map((n, idx) => (
                          <li key={idx}>• {n}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {resultAudit?.checksums?.length > 0 && (
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-zinc-200">Sumas de control (Entrada vs. Salida)</p>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="text-zinc-400 border-b border-[#232326]">
                            <tr>
                              <th className="py-1.5 pr-3">Columna</th>
                              <th className="py-1.5 pr-3">Suma entrada</th>
                              <th className="py-1.5 pr-3">Suma salida</th>
                              <th className="py-1.5 pr-3">Diferencia</th>
                              <th className="py-1.5">Estado</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#232326]">
                            {resultAudit.checksums.map((cs) => (
                              <tr key={cs.column}>
                                <td className="py-1.5 pr-3 text-zinc-200 font-medium">{cs.column}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-300">{cs.inputSum.toLocaleString()}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-300">{cs.outputSum.toLocaleString()}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-400">{cs.diff.toLocaleString()}</td>
                                <td className="py-1.5">
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-medium ${
                                      cs.matched && !cs.hasCriticalFindings
                                        ? "bg-emerald-500/15 text-emerald-400"
                                        : "bg-amber-500/15 text-amber-300"
                                    }`}
                                  >
                                    {cs.statusLabel || (cs.matched ? "CUADRA" : "DIFERENCIA")}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {resultAudit.reconciliationDisclaimer && (
                        <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1.5">
                          {resultAudit.reconciliationDisclaimer}
                        </p>
                      )}
                    </div>
                  )}

                  {resultAudit?.findings?.quarantinedRows?.length > 0 && (
                    <div className="bg-[#121214] border border-amber-500/40 rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-amber-300">
                        Filas con datos inválidos ({resultAudit.findings.quarantinedRows.length}) — sin calcular, marcadas para revisión
                      </p>
                      <div className="overflow-x-auto max-h-56 overflow-y-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="text-zinc-400 border-b border-[#232326]">
                            <tr>
                              <th className="py-1.5 pr-3">Fila</th>
                              <th className="py-1.5 pr-3">ID</th>
                              <th className="py-1.5 pr-3">Dato(s) inválido(s)</th>
                              <th className="py-1.5 pr-3">Sin calcular</th>
                              <th className="py-1.5">Motivo</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#232326]">
                            {resultAudit.findings.quarantinedRows.map((q, i) => (
                              <tr key={`${q.sheet}-${q.excelRow}-${i}`}>
                                <td className="py-1.5 pr-3 font-mono text-zinc-400">{q.excelRow}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-200">{q.id || "—"}</td>
                                <td className="py-1.5 pr-3 font-mono text-amber-300">{q.invalidFields}</td>
                                <td className="py-1.5 pr-3 text-zinc-300">{(q.skippedCols || []).join(", ") || "—"}</td>
                                <td className="py-1.5 text-zinc-400">{q.detail}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {resultAudit?.findings?.duplicateIds?.length > 0 && (
                    <div className="bg-[#121214] border border-amber-500/30 rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-amber-300">
                        IDs repetidos ({resultAudit.findings.duplicateIds.length}) — marcados sin borrar automáticamente
                      </p>
                      <div className="overflow-x-auto max-h-56 overflow-y-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="text-zinc-400 border-b border-[#232326]">
                            <tr>
                              <th className="py-1.5 pr-3">Columna</th>
                              <th className="py-1.5 pr-3">ID repetido</th>
                              <th className="py-1.5 pr-3">Repeticiones</th>
                              <th className="py-1.5 pr-3">Filas origen</th>
                              <th className="py-1.5">Consistencia</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#232326]">
                            {resultAudit.findings.duplicateIds.map((d, i) => (
                              <tr key={`${d.sheet}-${d.id}-${i}`}>
                                <td className="py-1.5 pr-3 text-zinc-400">{d.col}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-200">{d.id}</td>
                                <td className="py-1.5 pr-3 font-mono text-amber-300">{d.count}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-400">{(d.excelRows || []).join(", ")}</td>
                                <td className="py-1.5 text-zinc-300">
                                  {d.hasDifferences ? "Difieren entre sí" : "Filas idénticas"}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {resultAudit?.findings?.catalogNormalizations?.length > 0 && (
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-zinc-200">
                        Normalización de nombres y catálogos ({resultAudit.findings.catalogNormalizations.length} reglas)
                      </p>
                      <div className="overflow-x-auto max-h-56 overflow-y-auto">
                        <table className="w-full text-left text-[11px] border-collapse">
                          <thead className="text-zinc-400 border-b border-[#232326]">
                            <tr>
                              <th className="py-1.5 pr-3">Columna</th>
                              <th className="py-1.5 pr-3">Original</th>
                              <th className="py-1.5 pr-3">Normalizado</th>
                              <th className="py-1.5 pr-3">Filas</th>
                              <th className="py-1.5">Criterio</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#232326]">
                            {resultAudit.findings.catalogNormalizations.map((n, i) => (
                              <tr key={`${n.col}-${n.from}-${i}`}>
                                <td className="py-1.5 pr-3 text-zinc-400">{n.col}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-400">{n.from}</td>
                                <td className="py-1.5 pr-3 font-medium text-emerald-400">{n.to}</td>
                                <td className="py-1.5 pr-3 font-mono text-zinc-300">{n.count}</td>
                                <td className="py-1.5 text-zinc-400">{n.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {((resultAudit?.findings?.dubiousValues?.length || 0) +
                    (resultAudit?.findings?.hardcodedOverrides?.length || 0) +
                    (resultAudit?.findings?.catalogMismatches?.length || 0) +
                    (resultAudit?.findings?.formulaErrors?.length || 0)) > 0 && (() => {
                    const combined = [
                      ...(resultAudit.findings.dubiousValues || []),
                      ...(resultAudit.findings.hardcodedOverrides || []),
                      ...(resultAudit.findings.catalogMismatches || []),
                      ...(resultAudit.findings.formulaErrors || []).map((e) => ({
                        sheet: e.sheet,
                        excelRow: e.excelRow,
                        id: "—",
                        col: e.col,
                        value: e.error,
                        detail: `Error al evaluar ${e.formula}`,
                      })),
                    ];
                    return (
                      <div className="bg-[#121214] border border-amber-500/30 rounded-xl p-3 space-y-2">
                        <p className="font-semibold text-amber-300">
                          Valores dudosos, faltantes y excepciones ({combined.length}) — conservados para revisión
                        </p>
                        <div className="overflow-x-auto max-h-64 overflow-y-auto">
                          <table className="w-full text-left text-[11px] border-collapse">
                            <thead className="text-zinc-400 border-b border-[#232326]">
                              <tr>
                                <th className="py-1.5 pr-3">Fila</th>
                                <th className="py-1.5 pr-3">ID</th>
                                <th className="py-1.5 pr-3">Columna</th>
                                <th className="py-1.5 pr-3">Valor</th>
                                <th className="py-1.5">Observación</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#232326]">
                              {combined.slice(0, 100).map((item, i) => (
                                <tr key={i}>
                                  <td className="py-1.5 pr-3 font-mono text-zinc-400">{item.excelRow}</td>
                                  <td className="py-1.5 pr-3 font-mono text-zinc-300">{item.id || "—"}</td>
                                  <td className="py-1.5 pr-3 text-zinc-300">{item.col}</td>
                                  <td className="py-1.5 pr-3 font-mono text-amber-300">{String(item.value ?? "")}</td>
                                  <td className="py-1.5 text-zinc-400">{item.detail}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="bg-[#121214] border border-[#232326] rounded-xl p-3 space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <p className="font-semibold text-zinc-200">Huellas criptográficas (SHA-256)</p>
                      <span className="text-[11px] text-zinc-500">
                        {resultAudit?.executedAt ? new Date(resultAudit.executedAt).toLocaleString() : ""} · {resultAudit?.privacyMode || ""}
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[11px]">
                      {(resultAudit?.inputs || []).map((inp, idx) => (
                        <div key={idx} className="flex items-center justify-between gap-2 flex-wrap border-b border-[#232326] pb-1.5">
                          <span className="text-zinc-300">
                            <strong>Entrada:</strong> {inp.file} ({inp.sheet} · {inp.rows} filas)
                          </span>
                          <span className="font-mono text-zinc-500 break-all">{inp.sha256 || "—"}</span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                        <span className="text-emerald-400">
                          <strong>Salida:</strong> {resultAudit?.outputFilename || resultFile.filename}
                        </span>
                        <span className="font-mono text-zinc-400 break-all">{resultAudit?.outputSha256 || "—"}</span>
                      </div>
                    </div>
                    {resultAudit?.filtersApplied?.length > 0 && (
                      <div className="pt-2 border-t border-[#232326] text-[11px] text-zinc-400 space-y-1">
                        <p><strong className="text-zinc-300">Filtros aplicados:</strong> {resultAudit.filtersApplied.join(" | ")}</p>
                      </div>
                    )}
                  </div>

                  {(resultAudit?.code || code) ? (
                    <div className="bg-[#121214] border border-[#232326] rounded-xl p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="font-semibold text-zinc-200 flex items-center gap-1.5">
                          <FileCode2 className="w-3.5 h-3.5 text-emerald-400" />
                          Código Python exacto ejecutado (auditable y reproducible)
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const src = resultAudit?.code || code || "";
                              navigator.clipboard?.writeText(src).then(() => {
                                setCopiedAuditCode(true);
                                setTimeout(() => setCopiedAuditCode(false), 1800);
                              }).catch(() => {});
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-[11px] text-zinc-200"
                          >
                            {copiedAuditCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            {copiedAuditCode ? "Copiado" : "Copiar"}
                          </button>
                          <button
                            type="button"
                            onClick={downloadAuditPython}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-[11px] text-zinc-200"
                          >
                            <Download className="w-3 h-3" />
                            Descargar .py
                          </button>
                        </div>
                      </div>
                      <pre className="max-h-72 overflow-auto bg-[#141416] border border-[#232326] rounded-lg p-3 text-[11px] font-mono text-zinc-300 leading-relaxed">
                        {resultAudit?.code || code}
                      </pre>
                    </div>
                  ) : (
                    <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-3 text-[11px] text-emerald-300">
                      Limpieza estructural 100% determinística ejecutada localmente en tu navegador (0 llamadas a IA, 0 bytes enviados fuera del equipo).
                    </div>
                  )}
                </div>
              ) : resultTab === "charts" && resultCharts.length > 0 ? (
                <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar flex flex-col gap-3">
                  {resultAudit?.chartScopeSummary && (() => {
                    const cs = resultAudit.chartScopeSummary;
                    const list = Array.isArray(cs.bySheet) && cs.bySheet.length > 0 ? cs.bySheet : [cs];
                    const multi = list.length > 1;
                    const visible = list.filter(
                      (item) =>
                        multi ||
                        (item.excludedOutliers?.count || 0) > 0 ||
                        (item.excludedCancelled?.count || 0) > 0 ||
                        (item.excludedIdenticalDups?.count || 0) > 0 ||
                        (item.uncalculatedInvalid?.count || 0) > 0
                    );
                    if (visible.length === 0) return null;
                    return (
                      <div className="flex flex-col gap-2 shrink-0">
                        {visible.map((item, sIdx) => {
                          const fmt = (v) =>
                            item.isCurrency
                              ? `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                              : Number(v || 0).toLocaleString("en-US");
                          return (
                            <div key={sIdx} className="bg-[#121214] border border-[#232326] rounded-xl p-3 flex flex-wrap items-center gap-2.5 text-[11px]">
                              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-medium">
                                {multi && item.sheetName ? `${item.sheetName} · ` : ""}
                                {item.metricCol} ({item.includedRows} filas activas): {fmt(item.includedTotal)}
                              </span>
                              {(item.excludedCancelled?.count || 0) > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                                  Cancelados aparte ({item.excludedCancelled.count}): {fmt(item.excludedCancelled.total)}
                                </span>
                              )}
                              {(item.excludedOutliers?.count || 0) > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300">
                                  Atípicos excluidos ({item.excludedOutliers.count}{item.excludedOutliers.ids?.length ? `: ${item.excludedOutliers.ids.join(", ")}` : ""}): {fmt(item.excludedOutliers.total)}
                                </span>
                              )}
                              {(item.excludedIdenticalDups?.count || 0) > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                                  Duplicados idénticos omitidos ({item.excludedIdenticalDups.count}): {fmt(item.excludedIdenticalDups.total)}
                                </span>
                              )}
                              {(item.uncalculatedInvalid?.count || 0) > 0 && (
                                <span className="px-2.5 py-1 rounded-lg bg-[#1c1c20] border border-[#27272A] text-zinc-400">
                                  Filas inválidas sin importe: {item.uncalculatedInvalid.count}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {resultCharts.map((ch, idx) => {
                    const valKind = detectChartValueKind(ch);
                    const seriesLabel = ch.metricCol || (valKind === "currency" ? "Monto" : "Valor");
                    const tooltipProps = {
                      formatter: (val) => [formatChartTooltipValue(val, valKind), seriesLabel],
                      contentStyle: {
                        backgroundColor: "#141416",
                        borderColor: "#27272A",
                        borderRadius: "8px",
                        fontSize: "12px",
                      },
                      labelStyle: { color: "#e4e4e7", fontWeight: 600, marginBottom: "2px" },
                      itemStyle: { color: "#10b981" },
                    };
                    const xInterval = (ch.data?.length || 0) <= 6 ? 0 : "preserveStartEnd";
                    return (
                      <div key={idx} className="bg-[#121214] border border-[#232326] rounded-xl p-4 h-72 flex flex-col">
                        <p className="text-xs font-medium text-zinc-200 mb-2">{ch.title || `Gráfica ${idx + 1}`}</p>
                        <div className="flex-1 min-h-0">
                          <ResponsiveContainer width="100%" height="100%">
                            {ch.type === "line" ? (
                              <LineChart data={ch.data || []} margin={{ top: 6, right: 12, left: 4, bottom: 2 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
                                <XAxis dataKey="name" stroke="#71717a" fontSize={10} interval={xInterval} />
                                <YAxis
                                  stroke="#71717a"
                                  fontSize={10}
                                  width={64}
                                  tickFormatter={(v) => formatChartAxisValue(v, valKind)}
                                />
                                <Tooltip {...tooltipProps} />
                                <Line type="monotone" dataKey="value" stroke="#10b981" strokeWidth={2} />
                              </LineChart>
                            ) : ch.type === "pie" ? (
                              <PieChart>
                                <Tooltip {...tooltipProps} />
                                <Pie data={ch.data || []} dataKey="value" nameKey="name" outerRadius={80}>
                                  {(ch.data || []).map((_, i) => (
                                    <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                  ))}
                                </Pie>
                              </PieChart>
                            ) : (
                              <BarChart data={ch.data || []} margin={{ top: 6, right: 12, left: 4, bottom: 2 }}>
                                <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
                                <XAxis dataKey="name" stroke="#71717a" fontSize={10} interval={xInterval} />
                                <YAxis
                                  stroke="#71717a"
                                  fontSize={10}
                                  width={64}
                                  tickFormatter={(v) => formatChartAxisValue(v, valKind)}
                                />
                                <Tooltip {...tooltipProps} cursor={{ fill: "rgba(255, 255, 255, 0.06)" }} />
                                <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
                              </BarChart>
                            )}
                          </ResponsiveContainer>
                        </div>
                      </div>
                    );
                  })}
                  </div>
                </div>
              ) : (() => {
                const rSheet = resultFile.schema?.sheets?.[resultSheetIdx] || resultFile.schema?.sheets?.[0];
                if (!rSheet) return null;
                if (rSheet.columns.length === 0 && rSheet.rawRows?.length > 0) {
                  return (
                    <div className="flex-1 min-h-0 overflow-x-auto border border-[#232326] rounded-lg">
                      <div className="h-full overflow-y-auto no-scrollbar min-w-max">
                        <table className="w-full text-left text-xs border-collapse">
                          <tbody className="divide-y divide-[#232326]">
                            {rSheet.rawRows.map((row, rIdx) => (
                              <tr key={rIdx} className="hover:bg-[#1c1c20]/50">
                                {row.map((cell, cIdx) => (
                                  <td key={cIdx} className="px-2.5 py-1.5 text-zinc-300 whitespace-nowrap max-w-[220px] truncate">
                                    {String(cell ?? "")}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                }
                if (rSheet.columns.length === 0) {
                  return <p className="text-xs text-zinc-500">Sin registros tabulares detectados en esta hoja.</p>;
                }
                return (
                  <div className="flex-1 min-h-0 overflow-x-auto border border-[#232326] rounded-lg">
                    <div className="h-full overflow-y-auto no-scrollbar min-w-max">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-[#1c1c20] text-zinc-300 sticky top-0">
                          <tr>
                            {rSheet.columns.map((col) => (
                              <th key={col} className="px-2.5 py-1.5 border-b border-[#232326] font-medium whitespace-nowrap">
                                {col}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#232326]">
                          {(rSheet.previewDisplayRows || rSheet.previewRows || []).map((row, rIdx) => (
                            <tr key={rIdx} className="hover:bg-[#1c1c20]/50">
                              {rSheet.columns.map((col) => (
                                <td key={col} className="px-2.5 py-1.5 text-zinc-400 whitespace-nowrap max-w-[180px] truncate">
                                  {String(row[col] ?? "")}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </div>
          ) : plan && (step === "confirm" || step === "running") ? (
            <div className="flex-1 min-h-0 bg-[#141416] border border-[#232326] rounded-xl p-4 flex flex-col gap-4 overflow-y-auto no-scrollbar">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-emerald-400 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {plan.isLocalClean ? "Plan de limpieza (sin IA)" : "Plan propuesto"}
                  </h2>
                  {plan.isLocalClean && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/10 border border-emerald-500/30 text-emerald-400">
                      <ShieldCheck className="w-3 h-3" />
                      100% local · 0 llamadas IA
                    </span>
                  )}
                </div>
                <span className="text-xs text-zinc-400 font-mono">{plan.filename || "reporte.xlsx"}</span>
              </div>

              <p className="text-sm text-zinc-200">{plan.summary}</p>
              {plan.blockingIssues?.length > 0 && (
                <div className="bg-red-500/10 border border-red-500/40 rounded-lg px-3 py-2.5 text-xs text-red-300 space-y-1">
                  <p className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    Exportación bloqueada para evitar pérdida de datos
                  </p>
                  {plan.blockingIssues.map((msg, idx) => (
                    <p key={idx} className="text-[11px]">• {msg}</p>
                  ))}
                </div>
              )}
              {effectiveFiles.some((f) => f.schema.sheets.some((s) => s.isSampled)) && (
                <p className="text-xs text-amber-300/90 bg-amber-500/10 border border-amber-500/20 rounded-lg px-3 py-1.5">
                  El plan se diseñó con una muestra parcial; el resultado procesará todas las filas completas.
                </p>
              )}

              {plan.isLocalClean && (() => {
                const cs = plan.chartScopeSummary;
                const ov = plan.overrideSummary;
                const hasOut = (cs?.excludedOutliers?.availableCount || 0) > 0;
                const hasCan = (cs?.excludedCancelled?.availableCount || 0) > 0;
                const hasDup = (cs?.excludedIdenticalDups?.availableCount || 0) > 0;
                const hasOv = (ov?.count || 0) > 0;
                if (!hasOut && !hasCan && !hasDup && !hasOv) return null;
                const fmtMoney = (v) =>
                  `$${Number(v || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                return (
                  <div className="bg-[#121214] border border-emerald-500/30 rounded-lg p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <p className="font-semibold text-emerald-300">
                        Criterios de cálculo y gráficas (ajustables antes de exportar)
                      </p>
                      {cs && (
                        <span className="text-[11px] font-mono text-zinc-300">
                          {cs.isMultiSheet && Array.isArray(cs.bySheet)
                            ? cs.bySheet
                                .map((b) => `${b.sheetName}: ${b.metricCol} ${fmtMoney(b.includedTotal)} (${b.includedRows})`)
                                .join(" · ")
                            : `Base en gráficas: ${cs.includedRows} filas · ${fmtMoney(cs.includedTotal)}`}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1.5 text-[11px] text-zinc-300">
                      {hasOut && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cleanOpts.excludeOutliers}
                            onChange={(e) => updateCleanOpt({ excludeOutliers: e.target.checked })}
                            className="rounded border-[#27272A] bg-[#141416] accent-emerald-500"
                          />
                          <span>
                            Excluir atípicos extremos de gráficas hasta revisión (
                            {cs.excludedOutliers.availableCount} fila:{" "}
                            {cs.excludedOutliers.ids?.join(", ") || "atípico"} ·{" "}
                            <strong className="text-red-300">{fmtMoney(cs.excludedOutliers.availableTotal)}</strong>)
                          </span>
                        </label>
                      )}
                      {hasCan && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cleanOpts.excludeCancelled}
                            onChange={(e) => updateCleanOpt({ excludeCancelled: e.target.checked })}
                            className="rounded border-[#27272A] bg-[#141416] accent-emerald-500"
                          />
                          <span>
                            Excluir pedidos cancelados de gráficas y mostrarlos aparte (
                            {cs.excludedCancelled.availableCount} filas ·{" "}
                            <strong className="text-amber-300">{fmtMoney(cs.excludedCancelled.availableTotal)}</strong>)
                          </span>
                        </label>
                      )}
                      {hasOv && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cleanOpts.recalculateManualOverrides}
                            onChange={(e) => updateCleanOpt({ recalculateManualOverrides: e.target.checked })}
                            className="rounded border-[#27272A] bg-[#141416] accent-emerald-500"
                          />
                          <span>
                            Recalcular valores escritos a mano con la fórmula de la columna ({ov.count} celdas · dif{" "}
                            <strong className="text-amber-300">{fmtMoney(ov.totalDiff)}</strong> en Subtotal; sin marcar se conservan)
                          </span>
                        </label>
                      )}
                      {hasDup && (
                        <label className="flex items-center gap-2 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={cleanOpts.dedupeIdentical}
                            onChange={(e) => updateCleanOpt({ dedupeIdentical: e.target.checked })}
                            className="rounded border-[#27272A] bg-[#141416] accent-emerald-500"
                          />
                          <span>
                            Contar duplicados idénticos una sola vez en gráficas (
                            {cs.excludedIdenticalDups.availableIds?.join(", ") || `${cs.excludedIdenticalDups.availableCount} fila(s)`}{" "}
                            · {fmtMoney(cs.excludedIdenticalDups.availableTotal)} activos)
                          </span>
                        </label>
                      )}
                    </div>
                  </div>
                );
              })()}

              {Array.isArray(plan.joins) && plan.joins.length > 0 && (
                <div className="bg-[#121214] border border-[#232326] rounded-lg p-3 space-y-1.5 text-xs">
                  <p className="font-semibold text-zinc-300">
                    {plan.isLocalClean ? "Qué hizo / Qué aplicará la limpieza" : "Cruces y limpieza"}
                  </p>
                  <ul className="space-y-1 text-zinc-400">
                    {plan.joins.map((item, idx) => (
                      <li key={idx} className="leading-relaxed">• {item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {(() => {
                const showChartsBox = !plan.isLocalClean || (plan.charts?.length || 0) > 0;
                return (
                  <div className={`grid grid-cols-1 ${showChartsBox ? "md:grid-cols-2" : ""} gap-3 text-xs`}>
                    <div className="bg-[#121214] border border-[#232326] rounded-lg p-3 space-y-1.5">
                      <p className="font-semibold text-zinc-300 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-emerald-400" /> Hojas de salida
                      </p>
                      {(plan.sheets || []).map((s, idx) => (
                        <div key={idx} className="text-zinc-400">
                          <span className="text-zinc-200 font-medium">{s.name}:</span> {s.description}
                        </div>
                      ))}
                    </div>
                    {showChartsBox && (
                      <div className="bg-[#121214] border border-[#232326] rounded-lg p-3 space-y-1.5">
                        <p className="font-semibold text-zinc-300 flex items-center gap-1.5">
                          <BarChart3 className="w-3.5 h-3.5 text-emerald-400" /> Gráficas
                        </p>
                        {(plan.charts || []).map((c, idx) => (
                          <div key={idx} className="text-zinc-400">
                            <span className="text-zinc-200 font-medium">{c.type}:</span> {c.title} · {c.sheet}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              {!plan.isLocalClean && files.length > 1 && Array.isArray(plan.mappings) && plan.mappings.length > 0 && (
                <div className="bg-[#121214] border border-[#232326] rounded-lg p-3 space-y-2 text-xs">
                  <p className="font-semibold text-zinc-300">Mapeo de columnas entre archivos</p>
                  {plan.mappings.map((m, idx) => (
                    <div key={idx} className="flex flex-wrap items-center gap-2 text-zinc-400">
                      <span className="text-zinc-300">{m.leftFile}:</span>
                      <input
                        value={m.leftCol || ""}
                        onChange={(e) => updateMapping(idx, "leftCol", e.target.value)}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-xs text-zinc-200 w-36"
                      />
                      <span>↔</span>
                      <span className="text-zinc-300">{m.rightFile}:</span>
                      <input
                        value={m.rightCol || ""}
                        onChange={(e) => updateMapping(idx, "rightCol", e.target.value)}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-xs text-zinc-200 w-36"
                      />
                    </div>
                  ))}
                </div>
              )}

              {!plan.isLocalClean && (
                <details className="bg-[#121214] border border-[#232326] rounded-lg p-3 text-xs">
                  <summary className="cursor-pointer font-semibold text-zinc-300">
                    Opciones avanzadas: pivote, comparativo y filtros
                  </summary>
                  <div className="mt-3 space-y-3">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      <input
                        placeholder="Pivote: filas"
                        value={pivotCfg.rows}
                        onChange={(e) => setPivotCfg({ ...pivotCfg, rows: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      />
                      <input
                        placeholder="Columnas"
                        value={pivotCfg.cols}
                        onChange={(e) => setPivotCfg({ ...pivotCfg, cols: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      />
                      <input
                        placeholder="Métrica"
                        value={pivotCfg.metric}
                        onChange={(e) => setPivotCfg({ ...pivotCfg, metric: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      />
                      <select
                        value={pivotCfg.agg}
                        onChange={(e) => setPivotCfg({ ...pivotCfg, agg: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      >
                        <option value="sum">Suma</option>
                        <option value="mean">Promedio</option>
                        <option value="count">Conteo</option>
                        <option value="median">Mediana</option>
                        <option value="pct_total">% del total</option>
                      </select>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="Comparativo: col. periodo/fecha"
                        value={periodCfg.periodCol}
                        onChange={(e) => setPeriodCfg({ ...periodCfg, periodCol: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      />
                      <input
                        placeholder="Métrica a comparar"
                        value={periodCfg.metricCol}
                        onChange={(e) => setPeriodCfg({ ...periodCfg, metricCol: e.target.value })}
                        className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">Filtros guardados</span>
                        <button
                          type="button"
                          onClick={() => setFilters([...filters, { col: "", val: "" }])}
                          className="text-emerald-400 hover:underline"
                        >
                          + Agregar filtro
                        </button>
                      </div>
                      {filters.map((flt, i) => (
                        <div key={i} className="flex gap-2">
                          <input
                            placeholder="Columna"
                            value={flt.col}
                            onChange={(e) => {
                              const next = [...filters];
                              next[i] = { ...next[i], col: e.target.value };
                              setFilters(next);
                            }}
                            className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200 flex-1"
                          />
                          <input
                            placeholder="Valor"
                            value={flt.val}
                            onChange={(e) => {
                              const next = [...filters];
                              next[i] = { ...next[i], val: e.target.value };
                              setFilters(next);
                            }}
                            className="bg-[#141416] border border-[#27272A] rounded px-2 py-1 text-zinc-200 flex-1"
                          />
                          <button
                            type="button"
                            onClick={() => setFilters(filters.filter((_, idx) => idx !== i))}
                            className="text-zinc-500 hover:text-red-400 px-1"
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </details>
              )}

              {step === "running" && (
                <p className="text-xs text-emerald-400 animate-pulse">{statusMsg}</p>
              )}

              <div className="flex items-center justify-end gap-2 mt-auto pt-2">
                <button
                  type="button"
                  disabled={step === "running"}
                  onClick={cancelResult}
                  className="px-3 py-1.5 rounded-lg bg-[#27272A] hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium"
                >
                  Regresar
                </button>
                {!plan.isLocalClean && (
                  <button
                    type="button"
                    disabled={step === "running"}
                    onClick={requestPlan}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#27272A] hover:bg-zinc-700 disabled:opacity-40 text-xs font-medium"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Regenerar plan
                  </button>
                )}
                <button
                  type="button"
                  disabled={step === "running" || (plan.isLocalClean && (plan.blockingIssues?.length || 0) > 0)}
                  onClick={approveAndRun}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-xs font-medium"
                >
                  <Play className="w-3.5 h-3.5" />
                  {step === "running"
                    ? "Generando..."
                    : plan.isLocalClean
                      ? "Generar Excel limpio"
                      : "Continuar"}
                </button>
              </div>
            </div>
          ) : activeFile && activeSheet ? (
            <div className="flex-1 min-h-0 bg-[#141416] border border-[#232326] rounded-xl p-4 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Vista previa · {activeFile.name}
                  </h2>
                  <div className="flex bg-[#121214] border border-[#27272A] rounded-lg p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPreviewMode("clean")}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        previewMode === "clean" ? "bg-[#27272A] text-white font-medium" : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Tabla limpia
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewMode("raw")}
                      className={`px-2 py-0.5 rounded-md transition-colors ${
                        previewMode === "raw" ? "bg-[#27272A] text-white font-medium" : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Hoja original
                    </button>
                  </div>
                </div>
                <div className="flex items-center gap-3 flex-wrap text-[11px] text-zinc-400">
                  {activeFile.isAnonymized && (
                    <span className="text-emerald-400 font-medium">
                      Anonimizado{activeFile.maskedCols?.length ? ` · ${activeFile.maskedCols.length} cols PII` : ""}
                    </span>
                  )}
                  <span>Filas: <strong className="text-zinc-200">{activeSheet.profile?.totalRows ?? 0}</strong></span>
                  <span>Nulos: <strong className="text-zinc-200">{activeSheet.profile?.avgNullPct ?? 0}%</strong></span>
                  {activeSheet.profile?.alertsCount > 0 && (
                    <span className="text-amber-400">Alertas: <strong>{activeSheet.profile.alertsCount}</strong></span>
                  )}
                  {activeSheet.excelErrors > 0 && (
                    <span className="text-red-400" title="Celdas con errores de Excel (#N/A, #REF!, #DIV/0!, #VALUE!)">
                      Errores Excel: <strong>{activeSheet.excelErrors}</strong>
                    </span>
                  )}
                  {activeSheet.formulasEvaluated > 0 && (
                    <span className="text-emerald-400" title="Fórmulas sin caché calculadas localmente en el navegador">
                      Fórmulas calculadas: <strong>{activeSheet.formulasEvaluated}</strong>
                    </span>
                  )}
                  {activeSheet.unresolvedFormulas > 0 && (
                    <span className="text-red-400" title="Fórmulas que no pudieron calcularse localmente">
                      Fórmulas sin resolver: <strong>{activeSheet.unresolvedFormulas}</strong>
                    </span>
                  )}
                  {activeSheet.merges > 0 && (
                    <span>Celdas combinadas: <strong className="text-zinc-200">{activeSheet.merges}</strong></span>
                  )}
                  {activeSheet.formulas > 0 && (
                    <span>Fórmulas: <strong className="text-zinc-200">{activeSheet.formulas}</strong></span>
                  )}
                  {activeFile.schema.sheets.length > 1 && (
                    <select
                      value={selectedSheetIdx}
                      onChange={(e) => setSelectedSheetIdx(Number(e.target.value))}
                      className="bg-[#121214] border border-[#27272A] rounded px-2 py-0.5 text-xs text-zinc-200"
                    >
                      {activeFile.schema.sheets.map((s, idx) => (
                        <option key={s.sheetName} value={idx}>{s.sheetName}</option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    disabled={exportingClean}
                    onClick={async () => {
                      try {
                        let blob;
                        let outName;
                        if (previewMode === "clean") {
                          setExportingClean(true);
                          const clean = await exportCleanWorkbookXlsx(
                            activeFile.name,
                            activeFile.bytes,
                            activeFile.sheetOverrides || {},
                            {
                              includeAuditSheet,
                              includeCharts: true,
                              isAnonymized: Boolean(activeFile.isAnonymized),
                              recalculateManualOverrides: Boolean(cleanOpts.recalculateManualOverrides),
                              chartOptions: {
                                excludeOutliers: Boolean(cleanOpts.excludeOutliers),
                                excludeCancelled: Boolean(cleanOpts.excludeCancelled),
                                dedupeIdentical: Boolean(cleanOpts.dedupeIdentical),
                              },
                            }
                          );
                          blob = clean.blob;
                          outName = clean.filename;
                        } else {
                          blob = new Blob([activeFile.bytes], {
                            type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                          });
                          outName = activeFile.name;
                        }
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = outName;
                        document.body.appendChild(a);
                        a.click();
                        a.remove();
                        URL.revokeObjectURL(url);
                      } catch (err) {
                        setErrorMsg(err?.message || "No se pudo exportar la tabla limpia.");
                      } finally {
                        setExportingClean(false);
                      }
                    }}
                    title={
                      previewMode === "clean"
                        ? "Descarga un Excel limpio (sin títulos, celdas combinadas ni fórmulas; solo valores con formato de moneda y fecha conservado)"
                        : "Descarga el archivo original sin modificar"
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] disabled:opacity-40 text-xs text-zinc-200"
                  >
                    <Download className="w-3 h-3" />
                    {exportingClean
                      ? "Generando..."
                      : previewMode === "clean"
                        ? "Descargar limpia"
                        : "Descargar original"}
                  </button>
                  <button
                    type="button"
                    onClick={proceedLocalCleanPlan}
                    title="Revisa el plan exacto de lo que limpió el sistema y genera el archivo final con Auditoría SHA-256 sin usar IA"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                  >
                    Siguiente (sin IA)
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              </div>

              {/* Barra de normalización estructural (Capa 0) */}
              {activeSheet.normMeta && (() => {
                const nm = activeSheet.normMeta;
                const rec = nm.reconciliation;
                const af = nm.auditFindings || {};
                const recTooltipParts = rec?.columns?.length
                  ? rec.columns.map(
                      (c) =>
                        `${c.col}: suma limpia ${c.actual.toLocaleString()} vs referencia ${c.expected.toLocaleString()}${
                          c.ok ? " (OK)" : ` (dif ${c.diff})`
                        }`
                    )
                  : [];
                if (rec?.doubleCountNote) recTooltipParts.push(rec.doubleCountNote);
                const recTooltip = recTooltipParts.join("\n");
                return (
                  <div className="flex items-center justify-between gap-2 flex-wrap bg-[#121214] border border-[#232326] rounded-lg px-3 py-1.5 text-[11px] text-zinc-400 shrink-0">
                    <div className="flex items-center gap-2.5 flex-wrap">
                      <label className="inline-flex items-center gap-1.5">
                        <span>Encabezado: fila</span>
                        <input
                          type="number"
                          min={1}
                          max={50}
                          value={nm.headerRowOverride ?? nm.headerRow ?? 1}
                          onChange={(e) => {
                            const v = parseInt(e.target.value, 10);
                            if (Number.isInteger(v) && v >= 1 && v <= 50) {
                              updateSheetOverride(activeFile.name, activeSheet.sheetName, {
                                headerRowOverride: v,
                              });
                            }
                          }}
                          className="w-12 bg-[#141416] border border-[#27272A] rounded px-1.5 py-0.5 text-center text-zinc-200"
                        />
                        {nm.headerRowOverride !== null && nm.headerRowOverride !== undefined && (
                          <button
                            type="button"
                            onClick={() =>
                              updateSheetOverride(activeFile.name, activeSheet.sheetName, {
                                headerRowOverride: null,
                              })
                            }
                            className="text-emerald-400 hover:underline"
                            title="Volver a detección automática de encabezado"
                          >
                            Auto
                          </button>
                        )}
                      </label>
                      {nm.multiLevelHeader && (
                        <span className="px-2 py-0.5 rounded bg-[#1c1c20] border border-[#27272A] text-zinc-300">
                          Encabezado multi-nivel (filas {nm.headerRow}–{nm.headerRowEnd})
                        </span>
                      )}
                      {nm.mergesResolved > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#1c1c20] border border-[#27272A] text-zinc-300">
                          {nm.mergesResolved} combinadas resueltas
                        </span>
                      )}
                      {nm.repeatedHeadersExcluded > 0 && (
                        <span className="px-2 py-0.5 rounded bg-[#1c1c20] border border-[#27272A] text-zinc-300">
                          {nm.repeatedHeadersExcluded} encabezado(s) repetido(s) quitado(s)
                        </span>
                      )}
                      {nm.footnotes?.length > 0 && (
                        <span
                          className="px-2 py-0.5 rounded bg-[#1c1c20] border border-[#27272A] text-zinc-300"
                          title={nm.footnotes.join(" | ")}
                        >
                          {nm.footnotes.length} nota(s) al pie separadas
                        </span>
                      )}
                      {nm.detectedTotals?.length > 0 && (
                        <label
                          className="inline-flex items-center gap-1.5 cursor-pointer select-none text-zinc-300"
                          title="Evita doble conteo separando filas de Total/Subtotal detectadas"
                        >
                          <input
                            type="checkbox"
                            checked={nm.excludeTotals !== false}
                            onChange={(e) =>
                              updateSheetOverride(activeFile.name, activeSheet.sheetName, {
                                excludeTotals: e.target.checked,
                              })
                            }
                            className="rounded border-[#27272A] bg-[#141416] accent-emerald-500"
                          />
                          Excluir totales ({nm.detectedTotals.length})
                        </label>
                      )}
                      {(af.duplicateIds?.length || 0) > 0 && (
                        <span
                          className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300"
                          title="Conservados sin borrar; el detalle aparece en Auditoría"
                        >
                          {af.duplicateIds.length} ID(s) repetido(s)
                        </span>
                      )}
                      {(af.dubiousValues?.length || 0) > 0 && (
                        <span
                          className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-300"
                          title="Valores dudosos o faltantes marcados en Auditoría sin borrar filas"
                        >
                          {af.dubiousValues.length} dudoso(s)
                        </span>
                      )}
                    </div>

                    {rec?.checked && (
                      <span
                        title={rec.disclaimer ? `${recTooltip}\n\n${rec.disclaimer}` : recTooltip}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-medium border ${
                          rec.matched && !rec.hasCriticalFindings
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                            : "bg-amber-500/10 border-amber-500/30 text-amber-300"
                        }`}
                      >
                        {rec.matched && !rec.hasCriticalFindings ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <AlertTriangle className="w-3 h-3" />
                        )}
                        {rec.matched
                          ? rec.hasCriticalFindings
                            ? `Cuadra con referencia · revisar hallazgos`
                            : `Cuadra vs "${rec.label}" (fila ${rec.totalRowExcel})`
                          : `Revisar cuadre vs "${rec.label}" (fila ${rec.totalRowExcel})`}
                      </span>
                    )}
                  </div>
                );
              })()}

              {activeSheet.isSampled && (
                <div
                  className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-xs border shrink-0 ${
                    activeSheet.totalRowsReal >= 50000
                      ? "bg-orange-500/10 border-orange-500/30 text-orange-300"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-300"
                  }`}
                >
                  <span>
                    Perfilado sobre las primeras {activeSheet.sampleLimit.toLocaleString()} de{" "}
                    <strong>{activeSheet.totalRowsReal.toLocaleString()}</strong> filas
                    {activeSheet.totalRowsReal >= 50000 ? ` (${(activeFile.size / (1024 * 1024)).toFixed(1)} MB) · Estimado 30–60 s` : ""}
                    {" · "}El reporte procesará todas las filas completas.
                  </span>
                  {activeSheet.sampleLimit < 10000 && (
                    <button
                      type="button"
                      onClick={() => expandSample(activeFile.name)}
                      className="underline font-medium shrink-0 hover:text-white"
                    >
                      Ampliar a 10,000
                    </button>
                  )}
                </div>
              )}

              {previewMode === "raw" ? (
                <div className="flex-1 min-h-0 flex flex-col gap-1.5">
                  <p className="text-[11px] text-zinc-400 shrink-0">
                    Vista original sin normalizar (primeras 50 filas). Haz clic en cualquier fila para fijarla como encabezado.
                  </p>
                  <div className="flex-1 min-h-0 overflow-x-auto border border-[#232326] rounded-lg">
                    <div className="h-full overflow-y-auto no-scrollbar min-w-max">
                      <table className="w-full text-left text-xs border-collapse">
                        <tbody className="divide-y divide-[#232326]">
                          {(activeSheet.rawRowsIndexed || []).map((rowItem) => {
                            const hStart = activeSheet.normMeta?.headerRow || 1;
                            const hEnd = activeSheet.normMeta?.headerRowEnd || hStart;
                            const isHeaderRow = rowItem.excelRow >= hStart && rowItem.excelRow <= hEnd;
                            return (
                              <tr
                                key={rowItem.excelRow}
                                onClick={() => {
                                  updateSheetOverride(activeFile.name, activeSheet.sheetName, {
                                    headerRowOverride: rowItem.excelRow,
                                  });
                                  setPreviewMode("clean");
                                }}
                                title="Clic para usar esta fila como encabezado"
                                className={`cursor-pointer transition-colors ${
                                  isHeaderRow
                                    ? "bg-emerald-500/15 text-emerald-300 font-medium"
                                    : "hover:bg-[#1c1c20]/70 text-zinc-400"
                                }`}
                              >
                                <td className="px-2 py-1.5 border-r border-[#232326] text-[10px] font-mono text-zinc-500 sticky left-0 bg-[#141416] select-none w-10 text-right">
                                  {rowItem.excelRow}
                                </td>
                                {rowItem.cells.map((cellVal, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="px-2.5 py-1.5 whitespace-nowrap max-w-[180px] truncate"
                                  >
                                    {String(cellVal ?? "")}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : activeSheet.columns.length === 0 ? (
                <p className="text-xs text-zinc-500">Sin registros tabulares detectados en esta hoja.</p>
              ) : (
                <div className="flex-1 min-h-0 overflow-x-auto border border-[#232326] rounded-lg">
                  <div className="h-full overflow-y-auto no-scrollbar min-w-max">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead className="bg-[#1c1c20] text-zinc-300 sticky top-0">
                        <tr>
                          {activeSheet.columns.map((col) => {
                            const cp = activeSheet.profile?.colProfiles?.find((c) => c.name === col);
                            const dotColor =
                              cp?.status === "error"
                                ? "bg-red-400"
                                : cp?.status === "warn"
                                  ? "bg-amber-400"
                                  : "bg-emerald-400";
                            const tooltipParts = cp
                              ? [
                                  cp.type,
                                  cp.format,
                                  cp.storage ? `almacenado como ${cp.storage}` : null,
                                  ...(cp.issues || []),
                                ].filter(Boolean)
                              : [];
                            return (
                              <th
                                key={col}
                                title={tooltipParts.length ? tooltipParts.join(" · ") : "OK"}
                                className="px-2.5 py-1.5 border-b border-[#232326] font-medium whitespace-nowrap"
                              >
                                <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1.5 align-middle ${dotColor}`} />
                                <span>{col}</span>
                                {cp && (
                                  <span className="ml-1.5 text-[10px] text-zinc-500 font-normal">
                                    {cp.type}{cp.nullPct > 0 ? ` · ${cp.nullPct}%` : ""}
                                  </span>
                                )}
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#232326]">
                        {(activeSheet.previewRows || []).map((row, rIdx) => {
                          const dispRow = activeSheet.previewDisplayRows?.[rIdx] || row;
                          return (
                            <tr key={rIdx} className="hover:bg-[#1c1c20]/50">
                              {activeSheet.columns.map((col) => {
                                const val = row[col];
                                const dispVal = dispRow[col];
                                const isNeg = typeof val === "number" && val < 0;
                                return (
                                  <td
                                    key={col}
                                    className={`px-2.5 py-1.5 whitespace-nowrap max-w-[180px] truncate ${
                                      isNeg ? "text-amber-400" : "text-zinc-400"
                                    }`}
                                  >
                                    {String(dispVal ?? "")}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-0 bg-[#141416] border border-[#232326] rounded-xl p-8 flex flex-col items-center justify-center text-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-[#1c1c20] border border-[#27272A] flex items-center justify-center text-emerald-400">
                <FileSpreadsheet className="w-6 h-6" />
              </div>
              <div className="max-w-md space-y-1.5">
                <h2 className="text-base font-semibold text-zinc-100">
                  Sube un Excel o prueba el archivo de ejemplo
                </h2>
                <p className="text-xs leading-relaxed text-zinc-400">
                  Arqueo limpia títulos, celdas combinadas, fórmulas y subtotales automáticamente en tu navegador,
                  cuadra los totales y genera gráficas y auditoría SHA-256 sin subir tus datos.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors"
                >
                  Subir Excel / CSV
                </button>
                <button
                  type="button"
                  disabled={loadingDemo}
                  onClick={loadDemoFile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#1c1c20] hover:bg-[#27272A] border border-[#27272A] text-xs font-medium text-zinc-200 transition-colors disabled:opacity-50"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400" />
                  {loadingDemo ? "Generando demo..." : "Cargar Excel de ejemplo"}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {showPrivacyModal && (() => {
        const previewSchemas = buildAiSchemasPayload(effectiveFiles, { zeroDataMode });
        const previewPayload = {
          mode: "plan",
          prompt: prompt.trim() || "(escribe tus indicaciones)",
          schemas: previewSchemas,
        };
        const previewJson = JSON.stringify(previewPayload, null, 2);
        const estTokens = estimatePayloadTokens(previewJson);
        const withSampleTokens = zeroDataMode
          ? estimatePayloadTokens({
              ...previewPayload,
              schemas: buildAiSchemasPayload(effectiveFiles, { zeroDataMode: false }),
            })
          : estTokens;
        const savedPct =
          zeroDataMode && withSampleTokens > estTokens
            ? Math.round(((withSampleTokens - estTokens) / withSampleTokens) * 100)
            : 0;

        return (
          <div
            onClick={() => setShowPrivacyModal(false)}
            className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-3xl bg-[#141416] border border-[#27272A] rounded-2xl p-5 flex flex-col gap-3 max-h-[85vh] shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className={`w-4 h-4 ${zeroDataMode ? "text-emerald-400" : "text-amber-400"}`} />
                  <h3 className="text-sm font-semibold text-zinc-100">
                    Inspector de Privacidad — Envío exacto a la IA
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPrivacyModal(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-[#27272A]"
                  title="Cerrar"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {zeroDataMode ? (
                <div className="rounded-lg px-3 py-2 text-xs bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                  <strong>Modo Cero Datos activo:</strong> 0 filas reales salen de tu navegador. Solo se envían nombres de columnas, tipos, formatos detectados y ejemplos sintéticos. El procesamiento completo corre localmente en tu equipo.
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 flex-wrap rounded-lg px-3 py-2 text-xs bg-amber-500/10 border border-amber-500/30 text-amber-300">
                  <span>
                    <strong>Modo con muestra:</strong> se enviarán hasta 4 filas por hoja{anonymizePii ? " (con PII anonimizado)" : ""}.
                  </span>
                  <button
                    type="button"
                    onClick={() => setZeroDataMode(true)}
                    className="px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white font-medium shrink-0"
                  >
                    Activar Modo Cero Datos
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 flex-wrap text-xs text-zinc-400">
                <div className="flex items-center gap-3 flex-wrap">
                  <span>Archivos: <strong className="text-zinc-200">{effectiveFiles.length}</strong></span>
                  <span>Tokens estimados: <strong className="text-zinc-200">~{estTokens.toLocaleString()}</strong></span>
                  {savedPct > 0 && (
                    <span className="text-emerald-400 font-medium">
                      ~{savedPct}% menos tokens vs. enviar muestra
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(previewJson).then(() => {
                      setCopiedPayload(true);
                      setTimeout(() => setCopiedPayload(false), 1800);
                    }).catch(() => {});
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1c1c20] border border-[#27272A] hover:bg-[#27272A] text-xs text-zinc-200"
                >
                  {copiedPayload ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedPayload ? "Copiado" : "Copiar JSON"}
                </button>
              </div>

              <pre className="flex-1 min-h-0 overflow-auto bg-[#121214] border border-[#232326] rounded-xl p-3 text-[11px] font-mono text-zinc-300 leading-relaxed">
                {previewJson}
              </pre>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
