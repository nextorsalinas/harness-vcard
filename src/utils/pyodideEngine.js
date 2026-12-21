const PYODIDE_VERSION = "v0.26.4";
const PYODIDE_BASE_URL = `https://cdn.jsdelivr.net/pyodide/${PYODIDE_VERSION}/full/`;
const PYODIDE_SCRIPT_URL = `${PYODIDE_BASE_URL}pyodide.js`;

let pyodidePromise = null;
let scriptPromise = null;

function loadPyodideScript() {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Pyodide solo funciona en el navegador."));
  }
  if (typeof window.loadPyodide === "function") {
    return Promise.resolve();
  }
  if (scriptPromise) {
    return scriptPromise;
  }

  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${PYODIDE_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("No se pudo cargar pyodide.js desde CDN.")),
        { once: true }
      );
      return;
    }

    const script = document.createElement("script");
    script.src = PYODIDE_SCRIPT_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("No se pudo descargar el motor Python (Pyodide CDN)."));
    };
    document.head.appendChild(script);
  });

  return scriptPromise;
}

export async function loadPyodideInstance(onStatus) {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      onStatus?.("loading", "Cargando Python WASM...");
      await loadPyodideScript();
      if (typeof window.loadPyodide !== "function") {
        throw new Error("window.loadPyodide no está disponible.");
      }
      const instance = await window.loadPyodide({
        indexURL: PYODIDE_BASE_URL,
      });
      return instance;
    })().catch((err) => {
      pyodidePromise = null;
      throw err;
    });
  }

  const pyodide = await pyodidePromise;
  return pyodide;
}

const PYODIDE_RUNNER_PY = `
import io
import sys
import ast
import csv
import json
import traceback

def __arnes_run():
    __raw = globals().pop("__arnes_payload_json", "{}")
    __payload = json.loads(__raw)
    __exports = []

    def exportar_csv(filas, filename="resultado.csv"):
        fname = filename if str(filename).endswith(".csv") else f"{filename}.csv"
        if hasattr(filas, "to_csv"):
            csv_text = filas.to_csv(index=False)
            __exports.append({
                "filename": fname,
                "mime": "text/csv;charset=utf-8",
                "content": csv_text,
            })
            return f"CSV listo: {fname} ({len(filas)} filas)"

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
            "filename": fname,
            "mime": "text/csv;charset=utf-8",
            "content": buf.getvalue(),
        })
        return f"CSV listo: {fname} ({len(filas)} filas)"

    def exportar_json(obj, filename="resultado.json"):
        fname = filename if str(filename).endswith(".json") else f"{filename}.json"
        data_obj = obj.to_dict(orient="records") if hasattr(obj, "to_dict") else obj
        __exports.append({
            "filename": fname,
            "mime": "application/json;charset=utf-8",
            "content": json.dumps(data_obj, ensure_ascii=False, indent=2, default=str),
        })
        return f"JSON listo: {fname}"

    __ns = {
        "ctx": {"payload": __payload},
        "datos": __payload.get("datos", []),
        "columnas": __payload.get("columnas", []),
        "archivos": __payload.get("archivos", {}),
        "exportar_csv": exportar_csv,
        "exportar_json": exportar_json,
    }

    __prev_cells = __payload.get("prev_cells", [])
    __target_code = __payload.get("target_code", "")

    # Gráficas: matplotlib con backend sin pantalla; se capturan como PNG.
    __plt = None
    __images = []
    if __payload.get("plots"):
        try:
            import matplotlib
            matplotlib.use("agg", force=True)
            import matplotlib.pyplot as __plt
            __plt.show = lambda *a, **k: None
        except Exception:
            __plt = None

    def __close_figs():
        if __plt is not None:
            __plt.close("all")

    def __grab_figures():
        if __plt is None:
            return
        import base64
        for __n in __plt.get_fignums()[:10]:
            __fig = __plt.figure(__n)
            __b = io.BytesIO()
            __fig.savefig(__b, format="png", dpi=110, bbox_inches="tight", facecolor="white")
            __images.append({
                "mime": "image/png",
                "data": base64.b64encode(__b.getvalue()).decode("ascii"),
            })
        __plt.close("all")

    __buf = io.StringIO()
    __err_buf = io.StringIO()
    __old_out = sys.stdout
    __old_err = sys.stderr

    try:
        for __c in __prev_cells:
            if str(__c).strip():
                sys.stdout = io.StringIO()
                sys.stderr = io.StringIO()
                exec(__c, __ns)
                __close_figs()

        __exports.clear()
        __close_figs()
        sys.stdout = __buf
        sys.stderr = __err_buf
        __last_val = None

        __tree = ast.parse(__target_code, mode="exec")
        if __tree.body and isinstance(__tree.body[-1], ast.Expr):
            __last_expr = ast.Expression(__tree.body.pop().value)
            exec(compile(__tree, "<cell>", "exec"), __ns)
            __last_val = eval(compile(__last_expr, "<cell>", "eval"), __ns)
        else:
            exec(compile(__tree, "<cell>", "exec"), __ns)

        __grab_figures()
        __stderr_text = __err_buf.getvalue()
        __stdout_text = __buf.getvalue()
        if __stderr_text:
            __stdout_text = f"{__stdout_text}\\n{__stderr_text}".strip() if __stdout_text else __stderr_text

        return json.dumps({
            "status": "success",
            "stdout": __stdout_text,
            "repr": repr(__last_val) if __last_val is not None else None,
            "exports": __exports,
            "images": __images,
            "error": None,
        }, ensure_ascii=False, default=str)
    except Exception:
        __stderr_text = __err_buf.getvalue()
        __tb = traceback.format_exc()
        __full_err = f"{__stderr_text}\\n{__tb}".strip() if __stderr_text else __tb
        return json.dumps({
            "status": "error",
            "stdout": __buf.getvalue(),
            "repr": None,
            "exports": __exports,
            "error": __full_err,
        }, ensure_ascii=False, default=str)
    finally:
        sys.stdout = __old_out
        sys.stderr = __old_err
        __close_figs()
        globals().pop("__arnes_payload_json", None)

__arnes_run()
`;

export async function runPythonInBrowser({
  prevCells = [],
  targetCode = "",
  datos = [],
  columnas = [],
  archivos = {},
  onStatus,
}) {
  const t0 = performance.now();
  try {
    const pyodide = await loadPyodideInstance(onStatus);

    const combinedCode = [...prevCells, targetCode].filter(Boolean).join("\n");
    if (/\b(import|from)\s+/.test(combinedCode)) {
      onStatus?.("loading", "Cargando librerías...");
      try {
        await pyodide.loadPackagesFromImports(combinedCode);
      } catch {
        // Ignore unknown/custom imports so Python can raise a normal traceback if missing
      }
    }

    // ¿El código grafica? (incluye df.plot() sin importar matplotlib)
    const usesPlots = /matplotlib|pyplot|seaborn|\.plot\s*\(|\.hist\s*\(|\.boxplot\s*\(/.test(
      combinedCode
    );
    if (usesPlots) {
      onStatus?.("loading", "Cargando gráficas (matplotlib)...");
      try {
        await pyodide.loadPackage("matplotlib");
      } catch {
        // Si falla, Python mostrará el ImportError normal
      }
    }

    onStatus?.("loading", "Ejecutando Python...");
    pyodide.globals.set(
      "__arnes_payload_json",
      JSON.stringify({
        plots: usesPlots,
        prev_cells: prevCells,
        target_code: targetCode,
        datos,
        columnas,
        archivos,
      })
    );

    const rawJson = await pyodide.runPythonAsync(PYODIDE_RUNNER_PY);
    const parsed = JSON.parse(rawJson || "{}");
    const duration_ms = Math.round(performance.now() - t0);

    onStatus?.("ready", "Python 3 · Local WASM");
    return {
      status: parsed.status || "success",
      stdout: parsed.stdout || "",
      repr: parsed.repr ?? null,
      exports: Array.isArray(parsed.exports) ? parsed.exports : [],
      images: Array.isArray(parsed.images) ? parsed.images : [],
      error: parsed.error || null,
      duration_ms,
    };
  } catch (err) {
    onStatus?.("error", "Error en motor Pyodide");
    return {
      status: "error",
      stdout: "",
      repr: null,
      exports: [],
      error: err?.message || "Error ejecutando Python en el navegador.",
      duration_ms: Math.round(performance.now() - t0),
    };
  }
}
