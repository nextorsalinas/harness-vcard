import { loadPyodideInstance } from "./pyodideEngine";

let packagesReady = false;

export async function runExcelReportPython({ code, filesMap, onStatus }) {
  const pyodide = await loadPyodideInstance(onStatus);

  if (!packagesReady) {
    onStatus?.("loading", "Cargando pandas y openpyxl en el navegador...");
    await pyodide.loadPackage(["micropip", "pandas", "numpy"]);
    await pyodide.runPythonAsync('import micropip; await micropip.install("openpyxl")');
    packagesReady = true;
  }

  onStatus?.("running", "Procesando archivos y armando gráficas en Excel...");

  const logs = [];
  pyodide.setStdout({ batched: (msg) => logs.push(msg) });
  pyodide.setStderr({ batched: (msg) => logs.push(msg) });

  // Inyectar archivos binarios en Python
  const archivosPy = pyodide.globals.get("dict")();
  for (const [name, uint8] of Object.entries(filesMap || {})) {
    const pyBytes = pyodide.toPy(uint8);
    archivosPy.set(name, pyBytes);
    pyBytes.destroy?.();
  }
  pyodide.globals.set("archivos_bytes", archivosPy);

  let exported = null;
  let exportedCharts = [];
  const exportFn = (wbOrBytes, filename = "reporte.xlsx") => {
    let bytes;
    if (wbOrBytes && typeof wbOrBytes.save === "function") {
      // Es un openpyxl.Workbook: lo guardamos a BytesIO vía Python
      throw new Error("Usa el helper exportar_xlsx(wb, filename) integrado.");
    }
    bytes = wbOrBytes instanceof Uint8Array ? wbOrBytes : new Uint8Array(wbOrBytes);
    exported = {
      filename: String(filename || "reporte.xlsx"),
      bytes,
      blob: new Blob([bytes], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    };
  };
  pyodide.globals.set("_js_exportar_xlsx", exportFn);
  pyodide.globals.set("_js_exportar_graficas", (jsonStr) => {
    try {
      const parsed = JSON.parse(String(jsonStr || "[]"));
      if (Array.isArray(parsed)) exportedCharts = parsed;
    } catch { /* ignore */ }
  });

  await pyodide.runPythonAsync(`
import io, json
def exportar_xlsx(wb_or_bytes, filename="reporte.xlsx"):
    if hasattr(wb_or_bytes, "save"):
        buf = io.BytesIO()
        wb_or_bytes.save(buf)
        data = buf.getvalue()
    elif isinstance(wb_or_bytes, io.BytesIO):
        data = wb_or_bytes.getvalue()
    else:
        data = bytes(wb_or_bytes)
    _js_exportar_xlsx(data, filename)

def exportar_graficas(lista):
    _js_exportar_graficas(json.dumps(lista or [], default=str))
`);

  try {
    await pyodide.runPythonAsync(code);
    if (!exported) {
      throw new Error("El script terminó pero no llamó a exportar_xlsx(wb, filename).");
    }
    return { ok: true, logs, file: exported, charts: exportedCharts };
  } catch (err) {
    return { ok: false, logs, error: err?.message || String(err) };
  } finally {
    archivosPy.destroy?.();
  }
}
