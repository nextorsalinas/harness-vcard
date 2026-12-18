import React, { useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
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
} from "lucide-react";

const STORAGE_KEY = "arnes_python_notebook_v2";

const NOTEBOOK_RUNNER_PY = `import io, sys, ast
__ns = {
    "ctx": ctx,
    "datos": ctx["payload"].get("datos", []),
    "columnas": ctx["payload"].get("columnas", []),
    "archivos": ctx["payload"].get("archivos", {}),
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
}`;

const createEmptyCodeCell = () => ({
  id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
  type: "code",
  source: "",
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
  const fileInputRef = useRef(null);
  const dataInputRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ title, cells }));
    } catch {
      // Ignore storage quota errors
    }
  }, [title, cells]);

  const activeDataset = datasets[datasets.length - 1] || null;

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

      setDatasets((prev) => {
        const filtered = prev.filter((d) => d.name !== file.name);
        return [...filtered, { name: file.name, rows, columns }];
      });
    } catch (err) {
      setDataError(`No se pudo cargar ${file.name}: ${err.message}`);
    } finally {
      e.target.value = "";
    }
  };

  const removeDataset = (name) => {
    setDatasets((prev) => prev.filter((d) => d.name !== name));
  };

  const addCell = (type, afterIndex = null) => {
    const newCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      type,
      source: type === "markdown" ? "## Nueva sección\nEscribe notas aquí." : "",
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
            error: data?.error || "No se pudo ejecutar la celda.",
          }
        : data.status !== "success" || data.error
        ? {
            stdout: data.result?.stdout || "",
            repr: data.result?.repr ?? null,
            error: data.error || "Error durante la ejecución.",
          }
        : {
            stdout: data.result?.stdout || "",
            repr: data.result?.repr ?? null,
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
    <div className="max-w-5xl mx-auto text-[#F4F4F5] space-y-5 pb-12">
      {/* Barra superior estilo Colab oscuro */}
      <header className="sticky top-0 z-20 bg-[#141416]/95 backdrop-blur border border-[#232326] rounded-xl px-4 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
            <BookOpen className="w-4 h-4" />
          </div>
          <div className="min-w-0 flex-1">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="bg-transparent text-sm md:text-base font-medium text-[#F4F4F5] focus:outline-none border-b border-transparent focus:border-[#3F3F46] w-full truncate"
              aria-label="Nombre del notebook"
            />
            <div className="text-[11px] text-[#71717A]">
              Python 3 · NesCode OCI Sandbox · Shift + Enter para ejecutar
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600/15 hover:bg-emerald-600/25 border border-emerald-500/30 text-xs font-medium text-emerald-300 transition-colors"
            title="Cargar CSV, Excel o JSON como variable datos"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Cargar datos</span>
          </button>

          <button
            type="button"
            onClick={() => addCell("code")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs font-medium text-[#E4E4E7] transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-blue-400" />
            <span>Código</span>
          </button>

          <button
            type="button"
            onClick={() => addCell("markdown")}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs font-medium text-[#E4E4E7] transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-amber-400" />
            <span>Texto</span>
          </button>

          <button
            type="button"
            onClick={runAllCells}
            disabled={runningAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-xs font-medium text-white transition-colors"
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
            title="Limpiar salidas"
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={resetNotebook}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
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
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
            title="Importar .ipynb"
          >
            <Upload className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Importar</span>
          </button>

          <button
            type="button"
            onClick={handleExportIpynb}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
            title="Exportar .ipynb"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">.ipynb</span>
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

      {/* Barra de datos cargados */}
      {datasets.length > 0 && (
        <div className="bg-[#141416] border border-[#232326] rounded-xl p-3.5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#E4E4E7] flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-emerald-400" />
              Datos disponibles en Python
            </span>
            <span className="text-[11px] text-[#A1A1AA] font-mono">
              Variables: <code className="text-emerald-300">datos</code>,{" "}
              <code className="text-emerald-300">columnas</code>,{" "}
              <code className="text-emerald-300">archivos</code>
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {datasets.map((ds) => (
              <div
                key={ds.name}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-xs"
              >
                <span className="font-medium text-white">{ds.name}</span>
                <span className="text-[#71717A]">
                  {ds.rows.length} fila{ds.rows.length === 1 ? "" : "s"}
                </span>
                {ds.columns.length > 0 && (
                  <span className="text-[#A1A1AA] font-mono truncate max-w-[220px]">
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
                    onChange={(e) => updateCellSource(cell.id, e.target.value)}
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
                {/* Gutter izquierdo estilo Colab */}
                <div className="w-14 shrink-0 bg-[#141416] border-r border-[#232326] py-3 flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => runCell(cell.id)}
                    disabled={isRunning || runningAll}
                    title="Ejecutar celda (Shift + Enter)"
                    className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors ${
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
                    onChange={(e) => updateCellSource(cell.id, e.target.value)}
                    onKeyDown={(e) => handleCodeKeyDown(e, cell)}
                    spellCheck={false}
                    placeholder={
                      activeDataset
                        ? "# Usa datos, columnas o archivos[...] · Shift + Enter para ejecutar"
                        : "# Escribe Python aquí o sube un CSV/Excel con 'Cargar datos' · Shift + Enter para ejecutar"
                    }
                    className="w-full bg-[#121214] p-3.5 text-xs md:text-sm font-mono text-[#F4F4F5] placeholder-[#52525B] focus:outline-none leading-relaxed resize-y"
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
                      {cell.output.error && (
                        <pre className="text-xs font-mono text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 whitespace-pre-wrap break-words">
                          {cell.output.error}
                        </pre>
                      )}
                      {!cell.output.stdout &&
                        !cell.output.repr &&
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

      {/* Botón rápido al final */}
      <div className="flex justify-center gap-2 pt-2">
        <button
          type="button"
          onClick={() => addCell("code")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-dashed border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Agregar celda de código</span>
        </button>
        <button
          type="button"
          onClick={() => addCell("markdown")}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#141416] hover:bg-[#1C1C1F] border border-dashed border-[#2E2E32] text-xs text-[#A1A1AA] hover:text-white transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Agregar celda de texto</span>
        </button>
      </div>
    </div>
  );
};

export default PythonNotebook;
