import React, { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  loadNotebookDataState,
  saveNotebookDataState,
  clearNotebookDataState,
} from "../utils/notebookStorage";
import {
  BookOpen,
  Play,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Download,
  Upload,
  Eraser,
  Loader2,
  Pencil,
  Check,
  FileCode2,
  Type,
  PlayCircle,
  FileSpreadsheet,
  X,
  RotateCcw,
  Sparkles,
  Send,
  RefreshCw,
} from "lucide-react";

const STORAGE_KEY = "arnes_python_notebook_v2";

const NOTEBOOK_RUNNER_PY = `import io, sys, ast, csv, json
__exports = []

def exportar_csv(filas, filename="resultado.csv"):
    if not filas:
        return "Sin filas para exportar"
    cols = []
    seen = set()
    for row in filas:
        if isinstance(row, dict):
            for k in row.keys():
                if k not in seen:
                    seen.add(k)
                    cols.append(k)
    buf = io.StringIO()
    if cols:
        writer = csv.DictWriter(buf, fieldnames=cols, extrasaction="ignore")
        writer.writeheader()
        for row in filas:
            if isinstance(row, dict):
                writer.writerow({c: row.get(c, "") for c in cols})
    else:
        writer = csv.writer(buf)
        for row in filas:
            writer.writerow(row if isinstance(row, (list, tuple)) else [row])
    __exports.append({
        "filename": filename if filename.endswith(".csv") else f"{filename}.csv",
        "mime": "text/csv;charset=utf-8",
        "content": buf.getvalue(),
    })
    return f"CSV listo: {filename} ({len(filas)} filas)"

def exportar_json(obj, filename="resultado.json"):
    __exports.append({
        "filename": filename if filename.endswith(".json") else f"{filename}.json",
        "mime": "application/json;charset=utf-8",
        "content": json.dumps(obj, ensure_ascii=False, indent=2),
    })
    return f"JSON listo: {filename}"

__ns = {
    "ctx": ctx,
    "datos": ctx["payload"].get("datos", []),
    "columnas": ctx["payload"].get("columnas", []),
    "archivos": ctx["payload"].get("archivos", {}),
    "exportar_csv": exportar_csv,
    "exportar_json": exportar_json,
}
__prev_cells = ctx["payload"].get("prev_cells", [])
__target_code = ctx["payload"].get("target_code", "")
for __c in __prev_cells:
    if __c.strip():
        __old = sys.stdout
        sys.stdout = io.StringIO()
        try:
            exec(__c, __ns)
        finally:
            sys.stdout = __old
__exports.clear()
__buf = io.StringIO()
__old = sys.stdout
sys.stdout = __buf
__last_val = None
try:
    __tree = ast.parse(__target_code, mode="exec")
    if __tree.body and isinstance(__tree.body[-1], ast.Expr):
        __last_expr = ast.Expression(__tree.body.pop().value)
        exec(compile(__tree, "<cell>", "exec"), __ns)
        __last_val = eval(compile(__last_expr, "<cell>", "eval"), __ns)
    else:
        exec(compile(__tree, "<cell>", "exec"), __ns)
finally:
    sys.stdout = __old
return {
    "stdout": __buf.getvalue(),
    "repr": repr(__last_val) if __last_val is not None else None,
    "exports": __exports,
}`;

const createEmptyCodeCell = (source = "") => ({
  id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  type: "code",
  source,
  output: null,
  execCount: null,
  durationMs: null,
  status: null,
});

function loadNotebook() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { title: "Notebook_Arnes.ipynb", cells: [createEmptyCodeCell()] };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.cells) && parsed.cells.length > 0) {
      return {
        title: parsed.title || "Notebook_Arnes.ipynb",
        cells: parsed.cells,
      };
    }
  } catch {
    // Ignore corrupt localStorage
  }
  return { title: "Notebook_Arnes.ipynb", cells: [createEmptyCodeCell()] };
}

function renderMarkdownBlocks(source) {
  const lines = String(source || "").split(/\r?\n/);
  return lines.map((line, i) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={i} className="h-2" />;
    if (trimmed.startsWith("### ")) {
      return (
        <h3 key={i} className="text-sm font-semibold text-white mt-1">
          {trimmed.slice(4)}
        </h3>
      );
    }
    if (trimmed.startsWith("## ")) {
      return (
        <h2 key={i} className="text-base font-semibold text-white mt-1">
          {trimmed.slice(3)}
        </h2>
      );
    }
    if (trimmed.startsWith("# ")) {
      return (
        <h1 key={i} className="text-lg font-semibold text-white">
          {trimmed.slice(2)}
        </h1>
      );
    }
    if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
      return (
        <div key={i} className="flex items-start gap-2 text-sm text-[#D4D4D8] pl-2">
          <span className="text-blue-400">•</span>
          <span>{trimmed.slice(2)}</span>
        </div>
      );
    }
    return (
      <p key={i} className="text-sm text-[#D4D4D8] leading-relaxed">
        {line}
      </p>
    );
  });
}

function downloadExportFile(exp) {
  const blob = new Blob([exp.content || ""], {
    type: exp.mime || "text/plain;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = exp.filename || "resultado.csv";
  a.click();
  URL.revokeObjectURL(url);
}

const PythonNotebook = () => {
  const initial = loadNotebook();
  const [title, setTitle] = useState(initial.title);
  const [cells, setCells] = useState(initial.cells);
  const [datasets, setDatasets] = useState([]);
  const [dataError, setDataError] = useState("");
  const [runningIds, setRunningIds] = useState({});
  const [runningAll, setRunningAll] = useState(false);
  const [editingMdId, setEditingMdId] = useState(null);
  const [globalCounter, setGlobalCounter] = useState(1);

  // Copiloto IA de Datos (inicia oculto hasta oprimir nextor-analitics)
  const [showCopilot, setShowCopilot] = useState(false);
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotSummary, setCopilotSummary] = useState("");
  const [copilotSuggestions, setCopilotSuggestions] = useState([]);
  const [copilotPrompt, setCopilotPrompt] = useState("");
  const [copilotResult, setCopilotResult] = useState(null);
  const [copilotError, setCopilotError] = useState("");
  const [hydrated, setHydrated] = useState(false);

  const fileInputRef = useRef(null);
  const dataInputRef = useRef(null);

  useEffect(() => {
    let active = true;
    loadNotebookDataState().then((saved) => {
      if (!active) return;
      if (saved.datasets.length > 0) {
        setDatasets(saved.datasets);
        setCopilotSummary(saved.copilotSummary || "");
        setCopilotSuggestions(saved.copilotSuggestions || []);
      }
      setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveNotebookDataState({
      datasets,
      copilotSummary,
      copilotSuggestions,
    });
  }, [hydrated, datasets, copilotSummary, copilotSuggestions]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, cells }));
    } catch {
      // Ignore storage quota errors
    }
  }, [title, cells]);

  const activeDataset = datasets[datasets.length - 1] || null;

  const commonColumns = useMemo(() => {
    if (datasets.length < 2) return [];
    const firstCols = new Set(datasets[0].columns || []);
    return [...firstCols].filter((col) =>
      datasets.slice(1).every((d) => (d.columns || []).includes(col))
    );
  }, [datasets]);

  const buildSchemasPayload = (list) =>
    list.map((d) => ({
      name: d.name,
      rowCount: d.rows.length,
      columns: d.columns,
      sample: d.rows.slice(0, 3),
    }));

  const analyzeSchemas = async (list, sharedCols) => {
    if (!list || list.length === 0) {
      setCopilotSummary("");
      setCopilotSuggestions([]);
      return;
    }

    setCopilotLoading(true);
    setCopilotError("");
    try {
      const res = await fetch("/api/notebook-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "suggest",
          schemas: buildSchemasPayload(list),
          commonColumns: sharedCols,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCopilotError(data?.error || "No se pudo analizar el archivo.");
      } else {
        setCopilotSummary(data.summary || "");
        setCopilotSuggestions(
          Array.isArray(data.suggestions) ? data.suggestions : []
        );
      }
    } catch (err) {
      setCopilotError(`Error de conexión: ${err.message}`);
    } finally {
      setCopilotLoading(false);
    }
  };

  const generateScriptWithCopilot = async (instructionText) => {
    const promptText = String(instructionText ?? copilotPrompt).trim();
    if (!promptText || datasets.length === 0 || copilotLoading) return;

    setCopilotLoading(true);
    setCopilotError("");
    try {
      const res = await fetch("/api/notebook-ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "generate",
          prompt: promptText,
          schemas: buildSchemasPayload(datasets),
          commonColumns,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCopilotError(data?.error || "No se pudo generar el script.");
      } else {
        setCopilotResult({
          explanation: data.explanation || "",
          code: data.code || "",
        });
      }
    } catch (err) {
      setCopilotError(`Error de conexión: ${err.message}`);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleLoadDataFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDataError("");

    try {
      let rows = [];
      if (/\.json$/i.test(file.name)) {
        const text = await file.text();
        const parsed = JSON.parse(text);
        rows = Array.isArray(parsed) ? parsed : [parsed];
      } else {
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: "array" });
        const sheet = wb.Sheets[wb.SheetNames[0]];
        rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });
      }

      const columns =
        rows.length > 0 && typeof rows[0] === "object" && rows[0] !== null
          ? Object.keys(rows[0])
          : [];

      const nextDatasets = [
        ...datasets.filter((d) => d.name !== file.name),
        { name: file.name, rows, columns },
      ];
      setDatasets(nextDatasets);

      const nextCommon =
        nextDatasets.length >= 2
          ? nextDatasets[0].columns.filter((col) =>
              nextDatasets.slice(1).every((d) => d.columns.includes(col))
            )
          : [];
      analyzeSchemas(nextDatasets, nextCommon);
    } catch (err) {
      setDataError(`No se pudo cargar ${file.name}: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  const removeDataset = (name) => {
    const next = datasets.filter((d) => d.name !== name);
    setDatasets(next);
    if (next.length === 0) {
      setCopilotSummary("");
      setCopilotSuggestions([]);
      setCopilotResult(null);
    }
  };

  const clearAllDatasets = () => {
    setDatasets([]);
    setCopilotSummary("");
    setCopilotSuggestions([]);
    setCopilotResult(null);
    clearNotebookDataState();
  };

  const addCell = (type, afterIndex = null, initialSource = "") => {
    const newCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      source:
        initialSource ||
        (type === "markdown" ? "## Nueva sección\nEscribe notas aquí." : ""),
      output: null,
      execCount: null,
      durationMs: null,
      status: null,
    };
    setCells((prev) => {
      if (afterIndex === null || afterIndex < 0 || afterIndex >= prev.length) {
        return [...prev, newCell];
      }
      const next = [...prev];
      next.splice(afterIndex + 1, 0, newCell);
      return next;
    });
    if (type === "markdown") {
      setEditingMdId(newCell.id);
    }
    return newCell;
  };

  const updateCellSource = (id, source) => {
    setCells((prev) =>
      prev.map((c) => (c.id === id ? { ...c, source } : c))
    );
  };

  const deleteCell = (id) => {
    setCells((prev) => {
      const next = prev.filter((c) => c.id !== id);
      return next.length > 0 ? next : [createEmptyCodeCell()];
    });
  };

  const moveCell = (idx, dir) => {
    setCells((prev) => {
      const target = idx + dir;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
  };

  const clearAllOutputs = () => {
    setCells((prev) =>
      prev.map((c) => ({
        ...c,
        output: null,
        execCount: null,
        durationMs: null,
        status: null,
      }))
    );
    setGlobalCounter(1);
  };

  const resetNotebook = () => {
    setCells([createEmptyCodeCell()]);
    setGlobalCounter(1);
  };

  const executeSingleCell = async (cellId, currentCells, countNumber) => {
    const idx = currentCells.findIndex((c) => c.id === cellId);
    if (idx === -1) return;
    const cell = currentCells[idx];
    if (cell.type !== "code") return;

    const prevCells = currentCells
      .slice(0, idx)
      .filter((c) => c.type === "code")
      .map((c) => c.source || "");

    const archivosMap = Object.fromEntries(
      datasets.map((d) => [d.name, d.rows])
    );

    setRunningIds((prev) => ({ ...prev, [cellId]: true }));

    try {
      const res = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runtime: "python",
          code: NOTEBOOK_RUNNER_PY,
          payload: {
            prev_cells: prevCells,
            target_code: cell.source || "",
            datos: activeDataset?.rows || [],
            columnas: activeDataset?.columns || [],
            archivos: archivosMap,
          },
          timeout_ms: 5000,
        }),
      });
      const data = await res.json();

      const cellOutput = !res.ok
        ? {
            stdout: "",
            repr: null,
            exports: [],
            error: data?.error || "No se pudo ejecutar la celda.",
          }
        : data.status !== "success" || data.error
        ? {
            stdout: data.result?.stdout || "",
            repr: data.result?.repr ?? null,
            exports: Array.isArray(data.result?.exports) ? data.result.exports : [],
            error: data.error || "Error durante la ejecución.",
          }
        : {
            stdout: data.result?.stdout || "",
            repr: data.result?.repr ?? null,
            exports: Array.isArray(data.result?.exports) ? data.result.exports : [],
            error: null,
          };

      const durationMs =
        typeof data?.metrics?.duration_ms === "number"
          ? data.metrics.duration_ms
          : null;

      setCells((prev) =>
        prev.map((c) =>
          c.id === cellId
            ? {
                ...c,
                output: cellOutput,
                execCount: countNumber,
                durationMs,
                status: cellOutput.error ? "error" : "success",
              }
            : c
        )
      );
    } catch (err) {
      setCells((prev) =>
        prev.map((c) =>
          c.id === cellId
            ? {
                ...c,
                output: {
                  stdout: "",
                  repr: null,
                  exports: [],
                  error: `Error de conexión: ${err.message}`,
                },
                execCount: countNumber,
                durationMs: null,
                status: "error",
              }
            : c
        )
      );
    } finally {
      setRunningIds((prev) => {
        const next = { ...prev };
        delete next[cellId];
        return next;
      });
    }
  };

  const runCell = async (cellId) => {
    if (runningIds[cellId] || runningAll) return;
    const count = globalCounter;
    setGlobalCounter((n) => n + 1);
    await executeSingleCell(cellId, cells, count);
  };

  const runAllCells = async () => {
    if (runningAll) return;
    setRunningAll(true);
    let count = globalCounter;
    const snapshot = [...cells];
    try {
      for (const c of snapshot) {
        if (c.type === "code") {
          await executeSingleCell(c.id, snapshot, count);
          count += 1;
        }
      }
      setGlobalCounter(count);
    } finally {
      setRunningAll(false);
    }
  };

  const handleInsertGenerated = async (runNow) => {
    if (!copilotResult?.code) return;

    let targetCellId;
    let updatedCells;

    if (
      cells.length === 1 &&
      cells[0].type === "code" &&
      !cells[0].source.trim()
    ) {
      targetCellId = cells[0].id;
      updatedCells = cells.map((c) =>
        c.id === targetCellId ? { ...c, source: copilotResult.code } : c
      );
      setCells(updatedCells);
    } else {
      const created = createEmptyCodeCell(copilotResult.code);
      targetCellId = created.id;
      updatedCells = [...cells, created];
      setCells(updatedCells);
    }

    if (runNow) {
      const count = globalCounter;
      setGlobalCounter((n) => n + 1);
      await executeSingleCell(targetCellId, updatedCells, count);
    }
  };

  const handleExportIpynb = () => {
    const nb = {
      nbformat: 4,
      nbformat_minor: 5,
      metadata: {
        kernelspec: {
          display_name: "Python 3 (NesCode OCI)",
          language: "python",
          name: "python3",
        },
        language_info: {
          name: "python",
        },
      },
      cells: cells.map((c) => {
        const lines = String(c.source || "")
          .split(/\r?\n/)
          .map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l));
        if (c.type === "markdown") {
          return {
            cell_type: "markdown",
            metadata: {},
            source: lines,
          };
        }
        const outputs = [];
        if (c.output?.stdout) {
          outputs.push({
            output_type: "stream",
            name: "stdout",
            text: c.output.stdout
              .split(/\r?\n/)
              .map((l, idx, arr) => (idx < arr.length - 1 ? `${l}\n` : l)),
          });
        }
        if (c.output?.repr) {
          outputs.push({
            output_type: "execute_result",
            execution_count: c.execCount || 1,
            metadata: {},
            data: { "text/plain": [c.output.repr] },
          });
        }
        return {
          cell_type: "code",
          execution_count: c.execCount || null,
          metadata: {},
          outputs,
          source: lines,
        };
      }),
    };

    const blob = new Blob([JSON.stringify(nb, null, 2)], {
      type: "application/x-ipynb+json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = title.endsWith(".ipynb") ? title : `${title}.ipynb`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportIpynb = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed?.cells)) return;
      const imported = parsed.cells
        .filter((c) => c.cell_type === "code" || c.cell_type === "markdown")
        .map((c, idx) => ({
          id: `cell_${Date.now()}_${idx}`,
          type: c.cell_type,
          source: Array.isArray(c.source)
            ? c.source.join("")
            : String(c.source || ""),
          output: null,
          execCount: null,
          durationMs: null,
          status: null,
        }));
      if (imported.length > 0) {
        setTitle(file.name);
        setCells(imported);
        setGlobalCounter(1);
      }
    } catch {
      // Ignore malformed ipynb
    } finally {
      e.target.value = "";
    }
  };

  const handleCodeKeyDown = (e, cell) => {
    if (e.shiftKey && e.key === "Enter") {
      e.preventDefault();
      runCell(cell.id);
      return;
    }
    if (e.key === "Tab") {
      e.preventDefault();
      const start = e.target.selectionStart;
      const end = e.target.selectionEnd;
      const val = cell.source || "";
      const nextVal = `${val.slice(0, start)}    ${val.slice(end)}`;
      updateCellSource(cell.id, nextVal);
      requestAnimationFrame(() => {
        e.target.selectionStart = e.target.selectionEnd = start + 4;
      });
    }
  };

  return (
    <div className="w-full max-w-[1600px] mx-auto text-[#F4F4F5] space-y-4 pb-10">
      {/* Barra superior compacta en una sola línea */}
      <header className="sticky top-0 z-20 bg-[#141416]/95 backdrop-blur border border-[#232326] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 overflow-x-auto shadow-lg">
        <div className="flex items-center gap-2.5 min-w-0 shrink">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-transparent text-sm font-medium text-[#F4F4F5] focus:outline-none border-b border-transparent focus:border-[#3F3F46] w-36 sm:w-44 truncate"
              aria-label="Nombre del notebook"
            />
            <div className="text-[10px] text-[#71717A] whitespace-nowrap">
              Python 3 · NesCode OCI
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <input
            ref={dataInputRef}
            type="file"
            accept=".csv,.xlsx,.xls,.json"
            onChange={handleLoadDataFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => dataInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-xs font-medium text-emerald-300 whitespace-nowrap transition-colors"
            title="Cargar CSV, Excel o JSON"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Cargar datos</span>
          </button>

          <button
            type="button"
            onClick={() => addCell("code")}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs font-medium text-[#E4E4E7] whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-blue-400" />
            <span>Código</span>
          </button>

          <button
            type="button"
            onClick={() => addCell("markdown")}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs font-medium text-[#E4E4E7] whitespace-nowrap transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Texto</span>
          </button>

          <button
            type="button"
            onClick={runAllCells}
            disabled={runningAll}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white whitespace-nowrap transition-colors"
          >
            {runningAll ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <PlayCircle className="w-3.5 h-3.5" />
            )}
            <span>{runningAll ? "Ejecutando..." : "Ejecutar todo"}</span>
          </button>

          <button
            type="button"
            onClick={clearAllOutputs}
            className="p-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
            title="Limpiar salidas"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={resetNotebook}
            className="p-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
            title="Limpiar notebook"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".ipynb,application/json"
            onChange={handleImportIpynb}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white whitespace-nowrap transition-colors"
            title="Importar .ipynb"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Importar</span>
          </button>

          <button
            type="button"
            onClick={handleExportIpynb}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white whitespace-nowrap transition-colors"
            title="Exportar .ipynb"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">.ipynb</span>
          </button>

          <button
            type="button"
            onClick={() => setShowCopilot((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-colors ${
              showCopilot
                ? "bg-blue-600/20 border-blue-500/40 text-blue-300"
                : "bg-[#1C1C1F] border-[#2E2E32] text-[#A1A1AA] hover:text-white"
            }`}
            title={
              showCopilot
                ? "Ocultar panel para editar scripts manualmente"
                : "Mostrar análisis y sugerencias de nextor-analitics"
            }
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{showCopilot ? "Tomar el control" : "nextor-analitics"}</span>
            {!showCopilot &&
              (copilotLoading ||
                copilotSuggestions.length > 0 ||
                copilotSummary) && (
                <span
                  className={`w-2 h-2 rounded-full ${
                    copilotLoading
                      ? "bg-amber-400 animate-pulse"
                      : "bg-emerald-400"
                  }`}
                />
              )}
          </button>
        </div>
      </header>

      {dataError && (
        <div className="bg-red-500/10 border border-red-500/20 rounded-xl px-4 py-2.5 text-xs text-red-400 flex items-center justify-between">
          <span>{dataError}</span>
          <button
            type="button"
            onClick={() => setDataError("")}
            className="text-red-400 hover:text-red-300"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Workspace principal: Notebook + Copiloto */}
      <div
        className={
          showCopilot
            ? "grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
            : "space-y-4"
        }
      >
        {/* Columna Notebook */}
        <div className={showCopilot ? "lg:col-span-8 space-y-4" : "space-y-4"}>
          {datasets.length > 0 && (
            <div className="bg-[#141416] border border-[#232326] rounded-xl p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-[#E4E4E7] flex items-center gap-2">
                  <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
                  Datos disponibles en Python
                </span>
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                  <span className="text-[#A1A1AA]">
                    <code className="text-emerald-300">datos</code>,{" "}
                    <code className="text-emerald-300">columnas</code>,{" "}
                    <code className="text-emerald-300">archivos</code>,{" "}
                    <code className="text-blue-300">exportar_csv()</code>
                  </span>
                  {commonColumns.length > 0 && (
                    <span className="px-2 py-0.5 rounded bg-blue-500/10 border border-blue-500/30 text-blue-300">
                      En común: {commonColumns.join(", ")}
                    </span>
                  )}
                  {datasets.length > 1 && (
                    <button
                      type="button"
                      onClick={clearAllDatasets}
                      className="px-2 py-0.5 rounded bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-red-400 font-sans transition-colors"
                      title="Quitar todos los archivos guardados"
                    >
                      Limpiar todos
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {datasets.map((ds) => (
                  <div
                    key={ds.name}
                    className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-xs"
                  >
                    <span className="font-medium text-white">{ds.name}</span>
                    <span className="text-[#71717A]">
                      {ds.rows.length} fila{ds.rows.length === 1 ? "" : "s"}
                    </span>
                    {ds.columns.length > 0 && (
                      <span className="text-[#A1A1AA] font-mono truncate max-w-[200px]">
                        [{ds.columns.slice(0, 4).join(", ")}
                        {ds.columns.length > 4 ? ", ..." : ""}]
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => removeDataset(ds.name)}
                      className="text-[#71717A] hover:text-red-400"
                      title="Quitar archivo"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lista de celdas */}
          <div className="space-y-3">
            {cells.map((cell, idx) => {
              const isRunning = Boolean(runningIds[cell.id]);
              const lineCount = Math.max(
                2,
                String(cell.source || "").split(/\r?\n/).length
              );

              if (cell.type === "markdown") {
                const isEditing = editingMdId === cell.id;
                return (
                  <div
                    key={cell.id}
                    onDoubleClick={() => setEditingMdId(cell.id)}
                    className="group relative bg-[#141416] border border-[#232326] hover:border-[#2E2E32] rounded-xl p-4 transition-colors"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[#71717A]">
                        <Type className="w-3 h-3" />
                        Texto
                      </span>
                      <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() =>
                            setEditingMdId(isEditing ? null : cell.id)
                          }
                          className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white"
                          title={isEditing ? "Terminar edición" : "Editar texto"}
                        >
                          {isEditing ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Pencil className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCell(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white disabled:opacity-30"
                          title="Subir"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => moveCell(idx, 1)}
                          disabled={idx === cells.length - 1}
                          className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white disabled:opacity-30"
                          title="Bajar"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteCell(cell.id)}
                          className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-red-400"
                          title="Eliminar celda"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={Math.max(3, lineCount)}
                        value={cell.source}
                        onChange={(e) =>
                          updateCellSource(cell.id, e.target.value)
                        }
                        autoFocus
                        className="w-full bg-[#121214] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-lg p-3 text-sm text-[#E4E4E7] resize-y"
                      />
                    ) : (
                      <div className="space-y-1 cursor-text">
                        {renderMarkdownBlocks(cell.source)}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div
                  key={cell.id}
                  className="group bg-[#1C1C1F] border border-[#2E2E32] focus-within:border-blue-500/60 rounded-xl overflow-hidden transition-colors"
                >
                  <div className="flex items-stretch">
                    {/* Gutter izquierdo */}
                    <div className="w-12 shrink-0 bg-[#141416] border-r border-[#232326] py-3 flex flex-col items-center gap-2">
                      <button
                        type="button"
                        onClick={() => runCell(cell.id)}
                        disabled={isRunning || runningAll}
                        title="Ejecutar celda (Shift + Enter)"
                        className={`w-7 h-7 rounded-full flex items-center justify-center border transition-colors ${
                          isRunning
                            ? "bg-blue-600/20 border-blue-500/40 text-blue-400"
                            : "bg-[#1C1C1F] hover:bg-blue-600 border-[#2E2E32] hover:border-blue-500 text-[#E4E4E7] hover:text-white"
                        }`}
                      >
                        {isRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Play className="w-3.5 h-3.5 ml-0.5" />
                        )}
                      </button>
                      <span className="text-[11px] font-mono text-[#71717A]">
                        [{cell.execCount ?? " "}]
                      </span>
                    </div>

                    {/* Editor de código */}
                    <div className="flex-1 min-w-0 flex flex-col">
                      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[#232326] bg-[#18181B]">
                        <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-[#71717A]">
                          <FileCode2 className="w-3 h-3 text-blue-400" />
                          Python
                        </span>
                        <div className="flex items-center gap-1.5">
                          {typeof cell.durationMs === "number" && (
                            <span className="text-[10px] font-mono text-[#71717A] mr-1">
                              {cell.durationMs.toFixed(0)} ms
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => addCell("code", idx)}
                            className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white"
                            title="Insertar celda debajo"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveCell(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white disabled:opacity-30"
                            title="Subir"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveCell(idx, 1)}
                            disabled={idx === cells.length - 1}
                            className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-white disabled:opacity-30"
                            title="Bajar"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCell(cell.id)}
                            className="p-1 rounded hover:bg-[#27272A] text-[#A1A1AA] hover:text-red-400"
                            title="Eliminar celda"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <textarea
                        rows={Math.min(18, Math.max(3, lineCount))}
                        value={cell.source}
                        onChange={(e) =>
                          updateCellSource(cell.id, e.target.value)
                        }
                        onKeyDown={(e) => handleCodeKeyDown(e, cell)}
                        spellCheck={false}
                        placeholder={
                          activeDataset
                            ? "# Usa datos, columnas, archivos[...] o exportar_csv(filas, 'salida.csv') · Shift + Enter"
                            : "# Escribe Python aquí o sube un CSV/Excel con 'Cargar datos' · Shift + Enter"
                        }
                        className="w-full bg-[#121214] p-3 text-xs md:text-sm font-mono text-[#F4F4F5] placeholder-[#52525B] focus:outline-none leading-relaxed resize-y"
                      />

                      {/* Salida de la celda */}
                      {cell.output && (
                        <div className="border-t border-[#232326] bg-[#141416] px-3.5 py-3 space-y-2">
                          {cell.output.stdout && (
                            <pre className="text-xs font-mono text-[#E4E4E7] whitespace-pre-wrap break-words">
                              {cell.output.stdout}
                            </pre>
                          )}
                          {cell.output.repr !== null &&
                            cell.output.repr !== undefined && (
                              <div className="flex items-start gap-2 text-xs font-mono">
                                <span className="text-[#71717A] shrink-0">
                                  Out[{cell.execCount ?? " "}]:
                                </span>
                                <pre className="text-emerald-300 whitespace-pre-wrap break-words">
                                  {cell.output.repr}
                                </pre>
                              </div>
                            )}
                          {cell.output.exports &&
                            cell.output.exports.length > 0 && (
                              <div className="flex flex-wrap gap-2 pt-1">
                                {cell.output.exports.map((exp, eIdx) => (
                                  <button
                                    key={eIdx}
                                    type="button"
                                    onClick={() => downloadExportFile(exp)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Descargar {exp.filename}</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          {cell.output.error && (
                            <pre className="text-xs font-mono text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 whitespace-pre-wrap break-words">
                              {cell.output.error}
                            </pre>
                          )}
                          {!cell.output.stdout &&
                            !cell.output.repr &&
                            (!cell.output.exports ||
                              cell.output.exports.length === 0) &&
                            !cell.output.error && (
                              <span className="text-[11px] font-mono text-[#71717A]">
                                (Ejecución completada sin salida)
                              </span>
                            )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Botones rápidos al final */}
          <div className="flex justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => addCell("code")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-dashed border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Celda de código</span>
            </button>
            <button
              type="button"
              onClick={() => addCell("markdown")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-dashed border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Celda de texto</span>
            </button>
          </div>
        </div>

        {/* Panel derecho: Asistente IA de Datos */}
        {showCopilot && (
          <aside className="lg:col-span-4 bg-[#141416] border border-[#232326] rounded-xl p-4 space-y-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-2 border-b border-[#232326] pb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-blue-400" />
                <div>
                  <h2 className="text-xs font-semibold text-[#F4F4F5]">
                    nextor-analitics
                  </h2>
                  <p className="text-[11px] text-[#71717A]">
                    Analiza columnas y genera scripts Python
                  </p>
                </div>
              </div>
              {datasets.length > 0 && (
                <button
                  type="button"
                  onClick={() => analyzeSchemas(datasets, commonColumns)}
                  disabled={copilotLoading}
                  className="p-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white disabled:opacity-40"
                  title="Reanalizar archivos"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${
                      copilotLoading ? "animate-spin" : ""
                    }`}
                  />
                </button>
              )}
            </div>

            {datasets.length === 0 ? (
              <div className="bg-[#1C1C1F] border border-dashed border-[#2E2E32] rounded-xl p-5 text-center space-y-2">
                <FileSpreadsheet className="w-7 h-7 text-[#71717A] mx-auto" />
                <p className="text-xs text-[#A1A1AA]">
                  Sube uno o más archivos con{" "}
                  <strong className="text-emerald-300">Cargar datos</strong> para
                  que el asistente analice sus columnas y te proponga scripts.
                </p>
              </div>
            ) : (
              <>
                {copilotSummary && (
                  <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3 text-xs text-[#D4D4D8] leading-relaxed">
                    {copilotSummary}
                  </div>
                )}

                {copilotSuggestions.length > 0 && (
                  <div className="space-y-2">
                    <span className="block text-[11px] uppercase tracking-wider text-[#71717A]">
                      Sugerencias para tus tablas
                    </span>
                    <div className="flex flex-col gap-1.5">
                      {copilotSuggestions.map((sug, i) => (
                        <button
                          key={i}
                          type="button"
                          disabled={copilotLoading}
                          onClick={() => {
                            setCopilotPrompt(sug.prompt);
                            generateScriptWithCopilot(sug.prompt);
                          }}
                          className="text-left px-3 py-2 rounded-lg bg-[#1C1C1F] hover:bg-[#232326] border border-[#2E2E32] hover:border-blue-500/40 transition-colors disabled:opacity-50"
                        >
                          <div className="text-xs font-medium text-[#F4F4F5]">
                            {sug.title}
                          </div>
                          <div className="text-[11px] text-[#71717A] line-clamp-2 mt-0.5">
                            {sug.prompt}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    generateScriptWithCopilot();
                  }}
                  className="space-y-2"
                >
                  <label className="block text-[11px] uppercase tracking-wider text-[#71717A]">
                    Pídele un script
                  </label>
                  <textarea
                    rows={3}
                    value={copilotPrompt}
                    onChange={(e) => setCopilotPrompt(e.target.value)}
                    placeholder="Ej. Crea un CSV unificando las 2 tablas por el campo folio..."
                    className="w-full bg-[#121214] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-xl p-2.5 text-xs text-[#F4F4F5] placeholder-[#52525B] resize-y"
                  />
                  <button
                    type="submit"
                    disabled={copilotLoading || !copilotPrompt.trim()}
                    className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-[#27272A] disabled:text-[#71717A] text-white text-xs font-medium flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {copilotLoading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copilotLoading ? "Analizando..." : "Generar script"}
                    </span>
                  </button>
                </form>

                {copilotError && (
                  <div className="text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5">
                    {copilotError}
                  </div>
                )}

                {copilotResult?.code && (
                  <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3 space-y-2.5">
                    {copilotResult.explanation && (
                      <p className="text-xs text-[#D4D4D8]">
                        {copilotResult.explanation}
                      </p>
                    )}
                    <pre className="bg-[#121214] border border-[#232326] rounded-lg p-2.5 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48 whitespace-pre-wrap">
                      {copilotResult.code}
                    </pre>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleInsertGenerated(true)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Insertar y ejecutar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleInsertGenerated(false)}
                        className="py-2 px-2.5 rounded-lg bg-[#141416] hover:bg-[#232326] border border-[#2E2E32] text-[#E4E4E7] text-xs transition-colors"
                      >
                        Solo insertar
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </aside>
        )}
      </div>
    </div>
  );
};

export default PythonNotebook;
