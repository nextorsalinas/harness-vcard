import { loadPyodideInstance } from "./pyodideEngine";

let packagesReady = false;

const PYTHON_HELPERS = `
import io, json, re
import pandas as pd
import openpyxl

_SUM_FORMULA_RE = re.compile(r"\\b(SUM|SUBTOTAL|SUMA|SUBTOTALES)\\s*\\(", re.IGNORECASE)
_TOTAL_LABEL_RE = re.compile(
    r"^(gran\\s+)?(sub\\s*-?\\s*)?total(\\s+general|\\s+global|\\s+final|\\s+acumulado|\\s+neto|\\s+por\\b|\\s+de\\b|\\s*:)?$|^total\\s+[a-záéíóúñ0-9\\s-]{1,40}$|^suma(\\s+total|\\s+general)?$",
    re.IGNORECASE,
)
_NUM_STR_RE = re.compile(r"^[\\$\\€\\£]?\\s*-?\\d[\\d.,]*\\s*%?$")
_DATE_STR_RE = re.compile(r"^(\\d{4}-\\d{2}-\\d{2}|\\d{1,2}[/\\-]\\d{1,2}[/\\-]\\d{2,4})")
_FOOTNOTE_RE = re.compile(r"^(\\*|nota|fuente|observaci[oó]n|elabor[oó]|cifras)", re.IGNORECASE)

def _is_empty_val(v):
    if v is None:
        return True
    if isinstance(v, str) and v.strip() == "":
        return True
    try:
        if pd.isna(v):
            return True
    except Exception:
        pass
    return False

def _is_num_like(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return True
    if isinstance(v, str):
        s = v.strip()
        if not s or _DATE_STR_RE.match(s):
            return False
        return bool(_NUM_STR_RE.match(s))
    return False

def leer_tabla_limpia(nombre_archivo, sheet_name=None, header_row=None, exclude_totals=None):
    raw = archivos_bytes[nombre_archivo]
    file_cfg = _sheet_configs.get(nombre_archivo, {}) if isinstance(_sheet_configs, dict) else {}

    if str(nombre_archivo).lower().endswith(".csv"):
        cfg = next(iter(file_cfg.values()), {}) if file_cfg else {}
        h_row = int(header_row if header_row is not None else cfg.get("headerRow", 1))
        excl = bool(exclude_totals if exclude_totals is not None else cfg.get("excludeTotals", True))
        skip = max(h_row - 1, 0)
        try:
            df = pd.read_csv(io.BytesIO(raw), skiprows=skip, encoding="utf-8-sig")
        except UnicodeDecodeError:
            df = pd.read_csv(io.BytesIO(raw), skiprows=skip, encoding="latin-1")
        df = df.dropna(how="all").dropna(axis=1, how="all")
        if excl and len(df) > 0:
            keep_mask = []
            for _, row in df.iterrows():
                vals = list(row.values)
                first_txt = ""
                first_idx = -1
                num_cnt = 0
                for idx_c, v in enumerate(vals):
                    if _is_empty_val(v):
                        continue
                    if first_idx == -1 and not _is_num_like(v):
                        first_txt = str(v).strip()
                        first_idx = idx_c
                    if _is_num_like(v):
                        num_cnt += 1
                is_tot = (0 <= first_idx <= 2 and bool(_TOTAL_LABEL_RE.match(first_txt)) and num_cnt >= 1)
                keep_mask.append(not is_tot)
            df = df[keep_mask].reset_index(drop=True)
        return df

    # Excel (.xlsx / .xlsm): usar openpyxl data_only=True + data_only=False
    try:
        wb_val = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)
        wb_f = openpyxl.load_workbook(io.BytesIO(raw), data_only=False)
    except Exception:
        # Fallback para .xls antiguo
        return pd.read_excel(io.BytesIO(raw), sheet_name=sheet_name if sheet_name is not None else 0)

    if sheet_name is None:
        ws_name = wb_val.sheetnames[0]
    elif isinstance(sheet_name, int):
        ws_name = wb_val.sheetnames[sheet_name]
    else:
        ws_name = sheet_name if sheet_name in wb_val.sheetnames else wb_val.sheetnames[0]

    ws_val = wb_val[ws_name]
    ws_f = wb_f[ws_name]
    cfg = file_cfg.get(ws_name, {})

    h_start = int(header_row if header_row is not None else cfg.get("headerRow", 1))
    h_end = int(header_row if header_row is not None else cfg.get("headerRowEnd", h_start))
    if h_end < h_start:
        h_end = h_start
    excl = bool(exclude_totals if exclude_totals is not None else cfg.get("excludeTotals", True))

    max_r = ws_val.max_row or 0
    max_c = ws_val.max_column or 0
    if max_r == 0 or max_c == 0:
        return pd.DataFrame()

    # Matriz de valores (0-indexed) y banderas de fórmula SUM/SUBTOTAL
    grid = []
    sum_flags = []
    for r in range(1, max_r + 1):
        row_vals = []
        row_sums = []
        for c in range(1, max_c + 1):
            v = ws_val.cell(row=r, column=c).value
            f_val = ws_f.cell(row=r, column=c).value
            is_sum = isinstance(f_val, str) and f_val.startswith("=") and bool(_SUM_FORMULA_RE.search(f_val))
            row_vals.append(v)
            row_sums.append(is_sum)
        grid.append(row_vals)
        sum_flags.append(row_sums)

    # Resolver celdas combinadas en banda de encabezado y cuerpo (no banners arriba)
    for m_range in list(ws_val.merged_cells.ranges):
        r1, c1, r2, c2 = m_range.min_row - 1, m_range.min_col - 1, m_range.max_row - 1, m_range.max_col - 1
        if r2 < (h_start - 1):
            continue
        src_val = grid[r1][c1] if (0 <= r1 < max_r and 0 <= c1 < max_c) else None
        if _is_empty_val(src_val):
            continue
        for rr in range(max(r1, h_start - 1), min(r2 + 1, max_r)):
            for cc in range(max(c1, 0), min(c2 + 1, max_c)):
                if rr == r1 and cc == c1:
                    continue
                if _is_empty_val(grid[rr][cc]):
                    grid[rr][cc] = src_val

    h_start_idx = max(0, min(max_r - 1, h_start - 1))
    h_end_idx = max(h_start_idx, min(max_r - 1, h_end - 1))

    # Construir columnas activas y nombres limpios (misma lógica que JS)
    active_cols = []
    raw_names = []
    for ci in range(max_c):
        parts = []
        for rr in range(h_start_idx, h_end_idx + 1):
            val = grid[rr][ci]
            if not _is_empty_val(val):
                txt = str(val).strip()
                if txt and (not parts or parts[-1] != txt):
                    parts.append(txt)
        has_body = any(not _is_empty_val(grid[rr][ci]) for rr in range(h_end_idx + 1, max_r))
        if not parts and not has_body:
            continue
        active_cols.append(ci)
        raw_names.append(" > ".join(parts) if parts else f"Columna_{len(active_cols)}")

    seen_names = {}
    clean_cols = []
    for name in raw_names:
        cnt = seen_names.get(name, 0) + 1
        seen_names[name] = cnt
        clean_cols.append(name if cnt == 1 else f"{name}_{cnt}")

    # Recortar filas vacías al final y notas al pie
    end_r = max_r - 1
    saw_blank = False
    while end_r > h_end_idx:
        non_empty = 0
        first_txt = ""
        has_num = False
        for ci in active_cols:
            v = grid[end_r][ci]
            if not _is_empty_val(v):
                non_empty += 1
                if not first_txt:
                    first_txt = str(v).strip()
                if _is_num_like(v) or sum_flags[end_r][ci]:
                    has_num = True
        if non_empty == 0:
            saw_blank = True
            end_r -= 1
            continue
        if non_empty == 1 and not has_num and len(active_cols) >= 3 and (saw_blank or bool(_FOOTNOTE_RE.match(first_txt))):
            end_r -= 1
            continue
        break

    data_rows = []
    for rr in range(h_end_idx + 1, end_r + 1):
        non_empty = 0
        sum_cnt = 0
        first_txt = ""
        first_idx = -1
        num_cnt = 0
        for k, ci in enumerate(active_cols):
            v = grid[rr][ci]
            if _is_empty_val(v):
                continue
            non_empty += 1
            if sum_flags[rr][ci]:
                sum_cnt += 1
            if first_idx == -1 and not _is_num_like(v):
                first_txt = str(v).strip()
                first_idx = k
            if _is_num_like(v):
                num_cnt += 1
        if non_empty == 0:
            continue
        if excl:
            label_is_tot = (0 <= first_idx <= 2) and bool(_TOTAL_LABEL_RE.match(first_txt))
            is_tot = (sum_cnt > 0 and (label_is_tot or non_empty <= max(len(active_cols) - 1, 2))) or (label_is_tot and num_cnt >= 1)
            if is_tot:
                continue
        data_rows.append([grid[rr][ci] for ci in active_cols])

    return pd.DataFrame(data_rows, columns=clean_cols)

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
`;

export async function runExcelReportPython({ code, filesMap, sheetConfigs = {}, onStatus }) {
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

  // Inyectar configuración aprobada de normalización por archivo/hoja
  const configsJson = JSON.stringify(sheetConfigs || {});
  pyodide.globals.set("_sheet_configs_json", configsJson);

  let exported = null;
  let exportedCharts = [];
  const exportFn = (wbOrBytes, filename = "reporte.xlsx") => {
    if (wbOrBytes && typeof wbOrBytes.save === "function") {
      throw new Error("Usa el helper exportar_xlsx(wb, filename) integrado.");
    }
    const bytes = wbOrBytes instanceof Uint8Array ? wbOrBytes : new Uint8Array(wbOrBytes);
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

  await pyodide.runPythonAsync(`import json\n_sheet_configs = json.loads(_sheet_configs_json)\n` + PYTHON_HELPERS);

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
