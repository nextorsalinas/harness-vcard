import { loadPyodideInstance } from "./pyodideEngine";
import { computeSha256Hex } from "./excelAudit";

let packagesReady = false;

const PYTHON_HELPERS = `
import io, json, re, datetime
import pandas as pd
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment

_SUM_FORMULA_RE = re.compile(r"\\b(SUM|SUBTOTAL|SUMA|SUBTOTALES)\\s*\\(", re.IGNORECASE)
_SUMMARY_FORMULA_RE = re.compile(r"\\b(SUM|SUBTOTAL|SUMA|SUBTOTALES|AVERAGE|PROMEDIO|MAX|MIN|MEDIAN|MEDIANA|COUNT|COUNTA|CONTAR|CONTARA)\\s*\\(", re.IGNORECASE)
_TOTAL_LABEL_RE = re.compile(
    r"^(gran\\s+)?(sub\\s*-?\\s*)?total(es)?(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,45})?$|^suma(\\s+(total|general|de\\b[\\s\\w]{0,30}))?$",
    re.IGNORECASE,
)
_SUMMARY_LABEL_RE = re.compile(
    r"^(gran\\s+)?(sub\\s*-?\\s*)?total(es)?(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,45})?$|^suma(\\s+(total|general|de\\b[\\s\\w]{0,30}))?$|^promedio(s)?(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,40})?$|^media(\\s+aritm[eé]tica)?$|^m[aá]ximo(s)?(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,30})?$|^m[ií]nimo(s)?(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,30})?$|^mediana(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,30})?$|^conteo(\\b[\\s:()\\-a-záéíóúñ0-9./]{0,30})?$|^desviaci[oó]n(\\s+est[aá]ndar)?$",
    re.IGNORECASE,
)
_CURRENCY_COL_RE = re.compile(r"(precio|subtotal|iva|total|importe|monto|costo|sueldo|salario|ingreso|utilidad|ganancia|margen|facturaci[oó]n|pago|abono|cargo|saldo)", re.IGNORECASE)
_NON_CURRENCY_COL_RE = re.compile(r"(cantidad|unidades|piezas|conteo|num_|numero|folio|id\\b|clave|codigo|c[oó]digo|ventas$|^ventas\\b|porcentaje|%|tasa)", re.IGNORECASE)
_PERCENT_COL_RE = re.compile(r"(porcentaje|tasa|%|variaci[oó]n\\s*%|margen\\s*%)", re.IGNORECASE)
_NUM_STR_RE = re.compile(r"^(?:[\\$\\€\\£]\\s*-?\\d[\\d.,]*|-?\\d[\\d.,]*\\s*(?:%|mxn|usd|eur|pesos?)?)$", re.IGNORECASE)
_DATE_STR_RE = re.compile(r"^(\\d{4}[./-]\\d{1,2}[./-]\\d{1,2}|\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4})")
_FOOTNOTE_RE = re.compile(r"^(\\*|nota|fuente|observaci[oó]n|elabor[oó]|cifras)", re.IGNORECASE)
_ES_WORDS_NUM = {
    "cero": 0, "uno": 1, "una": 1, "un": 1, "dos": 2, "tres": 3, "cuatro": 4, "cinco": 5,
    "seis": 6, "siete": 7, "ocho": 8, "nueve": 9, "diez": 10, "once": 11, "doce": 12,
    "trece": 13, "catorce": 14, "quince": 15, "dieciseis": 16, "diecisiete": 17,
    "dieciocho": 18, "diecinueve": 19, "veinte": 20, "treinta": 30, "cuarenta": 40,
    "cincuenta": 50, "sesenta": 60, "setenta": 70, "ochenta": 80, "noventa": 90, "cien": 100,
}

_audit_inputs = []
_input_col_formats = {}
_audit_custom = {
    "join_type": None,
    "unmatched_rows": 0,
    "filters_applied": [],
    "notes": [],
}

def registrar_auditoria(info=None):
    if not isinstance(info, dict):
        return
    if info.get("join_type"):
        _audit_custom["join_type"] = str(info["join_type"])
    if "unmatched_rows" in info and info["unmatched_rows"] is not None:
        try:
            _audit_custom["unmatched_rows"] = int(info["unmatched_rows"])
        except Exception:
            pass
    if isinstance(info.get("filters_applied"), list):
        for flt in info["filters_applied"]:
            s = str(flt).strip()
            if s and s not in _audit_custom["filters_applied"]:
                _audit_custom["filters_applied"].append(s)
    if isinstance(info.get("notes"), list):
        for n in info["notes"]:
            s = str(n).strip()
            if s and s not in _audit_custom["notes"]:
                _audit_custom["notes"].append(s)
    elif isinstance(info.get("note"), str) and info["note"].strip():
        _audit_custom["notes"].append(info["note"].strip())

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

def _parse_num_coerce(v):
    if isinstance(v, (int, float)) and not isinstance(v, bool):
        return float(v)
    if not isinstance(v, str):
        return None
    s = v.strip()
    if not s or _DATE_STR_RE.match(s):
        return None
    low = s.lower()
    if low in _ES_WORDS_NUM:
        return float(_ES_WORDS_NUM[low])
    is_pct = s.endswith("%")
    s = re.sub(r"\\s*(mxn|usd|eur|pesos?)\\s*$", "", s, flags=re.IGNORECASE)
    s = re.sub(r"[\\$\\€\\£%\\s]", "", s)
    if not s:
        return None
    if re.match(r"^-?\\d{1,3}(\\.\\d{3})+,\\d+$", s):
        s = s.replace(".", "").replace(",", ".")
    else:
        s = s.replace(",", "")
    try:
        val = float(s)
        return val / 100.0 if is_pct else val
    except Exception:
        return None

def _eval_simple_sheet_formulas(grid, formula_grid):
    max_r = len(grid)
    max_c = len(grid[0]) if max_r else 0
    cache = {}
    visiting = set()

    def col_to_idx(letters):
        idx = 0
        for ch in letters.upper():
            idx = idx * 26 + (ord(ch) - 64)
        return idx - 1

    def get_val(r0, c0):
        if r0 < 0 or r0 >= max_r or c0 < 0 or c0 >= max_c:
            return 0.0
        key = (r0, c0)
        if key in cache:
            return cache[key]
        if key in visiting:
            return None
        v = grid[r0][c0]
        f = formula_grid[r0][c0]
        if _is_empty_val(v) and isinstance(f, str) and f.startswith("="):
            visiting.add(key)
            res = eval_formula(f[1:])
            visiting.discard(key)
            cache[key] = res
            if res is not None:
                grid[r0][c0] = res
            return res
        num = _parse_num_coerce(v)
        val = num if num is not None else (0.0 if _is_empty_val(v) else None)
        cache[key] = val
        return val

    def eval_range_sum(m):
        c1, r1 = col_to_idx(m.group(1)), int(m.group(2)) - 1
        c2, r2 = col_to_idx(m.group(3)), int(m.group(4)) - 1
        tot = 0.0
        for rr in range(min(r1, r2), max(r1, r2) + 1):
            for cc in range(min(c1, c2), max(c1, c2) + 1):
                rv = get_val(rr, cc)
                if isinstance(rv, (int, float)):
                    tot += rv
        return str(tot)

    def eval_formula(expr):
        try:
            s = expr.strip()
            s = re.sub(
                r"(?:SUM|SUMA)\\(\\s*\\$?([A-Za-z]{1,3})\\$?(\\d+)\\s*:\\s*\\$?([A-Za-z]{1,3})\\$?(\\d+)\\s*\\)",
                eval_range_sum,
                s,
                flags=re.IGNORECASE,
            )
            def repl_cell(m):
                c0, r0 = col_to_idx(m.group(1)), int(m.group(2)) - 1
                rv = get_val(r0, c0)
                if rv is None:
                    raise ValueError("non-numeric")
                return f"({float(rv)})"
            s = re.sub(r"\\$?([A-Za-z]{1,3})\\$?(\\d+)(?!\\s*\\()", repl_cell, s)
            if not re.match(r"^[0-9eE.+\\-*/()\\s]+$", s):
                return None
            return float(eval(s, {"__builtins__": {}}, {}))
        except Exception:
            return None

    for r0 in range(max_r):
        for c0 in range(max_c):
            if _is_empty_val(grid[r0][c0]) and isinstance(formula_grid[r0][c0], str) and formula_grid[r0][c0].startswith("="):
                get_val(r0, c0)

def _compute_df_numeric_sums(df):
    sums = {}
    if df is None or len(df) == 0:
        return sums
    for col in df.columns:
        ser = df[col]
        if pd.api.types.is_bool_dtype(ser):
            continue
        if pd.api.types.is_numeric_dtype(ser):
            val = float(pd.to_numeric(ser, errors="coerce").fillna(0).sum())
            sums[str(col)] = round(val, 2)
    return sums

def _record_audit_input(nombre_archivo, sheet_label, df):
    rec = {
        "file": str(nombre_archivo),
        "sheet": str(sheet_label),
        "rows": int(len(df)),
        "columns": [str(c) for c in list(df.columns)],
        "numericSums": _compute_df_numeric_sums(df),
    }
    for i, prev in enumerate(_audit_inputs):
        if prev["file"] == rec["file"] and prev["sheet"] == rec["sheet"]:
            _audit_inputs[i] = rec
            return
    _audit_inputs.append(rec)

def _register_col_format(col_name, num_fmt):
    if not col_name or not num_fmt:
        return
    fmt = str(num_fmt).strip()
    if not fmt or fmt.lower() in ("general", "@"):
        return
    key = str(col_name).strip().lower()
    _input_col_formats[key] = fmt
    if " > " in key:
        leaf = key.split(" > ")[-1].strip()
        if leaf and leaf not in _input_col_formats:
            _input_col_formats[leaf] = fmt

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
                is_tot = (0 <= first_idx <= 2 and bool(_SUMMARY_LABEL_RE.match(first_txt)) and num_cnt >= 1)
                keep_mask.append(not is_tot)
            df = df[keep_mask].reset_index(drop=True)
        _record_audit_input(nombre_archivo, "CSV", df)
        return df

    # Excel (.xlsx / .xlsm): usar openpyxl data_only=True + data_only=False
    try:
        wb_val = openpyxl.load_workbook(io.BytesIO(raw), data_only=True)
        wb_f = openpyxl.load_workbook(io.BytesIO(raw), data_only=False)
    except Exception:
        df_fallback = pd.read_excel(io.BytesIO(raw), sheet_name=sheet_name if sheet_name is not None else 0)
        _record_audit_input(nombre_archivo, str(sheet_name or 0), df_fallback)
        return df_fallback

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
        empty_df = pd.DataFrame()
        _record_audit_input(nombre_archivo, ws_name, empty_df)
        return empty_df

    grid = []
    fmt_grid = []
    formula_grid = []
    summary_flags = []
    any_formula_flags = []
    for r in range(1, max_r + 1):
        row_vals = []
        row_fmts = []
        row_f = []
        row_sums = []
        row_has_f = []
        for c in range(1, max_c + 1):
            cell_v = ws_val.cell(row=r, column=c)
            v = cell_v.value
            nf = cell_v.number_format
            f_val = ws_f.cell(row=r, column=c).value
            has_f = isinstance(f_val, str) and f_val.startswith("=")
            is_sum = has_f and bool(_SUMMARY_FORMULA_RE.search(f_val))
            row_vals.append(v)
            row_fmts.append(nf)
            row_f.append(f_val if has_f else None)
            row_sums.append(is_sum)
            row_has_f.append(has_f)
        grid.append(row_vals)
        fmt_grid.append(row_fmts)
        formula_grid.append(row_f)
        summary_flags.append(row_sums)
        any_formula_flags.append(row_has_f)

    # Evaluar fórmulas sin valor en caché antes de recortar la tabla
    _eval_simple_sheet_formulas(grid, formula_grid)

    h_start_idx = max(0, min(max_r - 1, h_start - 1))
    h_end_idx = max(h_start_idx, min(max_r - 1, h_end - 1))

    # Resolver merges en encabezados y merges verticales en cuerpo (NO merges horizontales de 1 fila en cuerpo)
    for m_range in list(ws_val.merged_cells.ranges):
        r1, c1, r2, c2 = m_range.min_row - 1, m_range.min_col - 1, m_range.max_row - 1, m_range.max_col - 1
        if r2 < h_start_idx:
            continue
        if r1 > h_end_idx and r1 == r2:
            continue
        src_val = grid[r1][c1] if (0 <= r1 < max_r and 0 <= c1 < max_c) else None
        if _is_empty_val(src_val):
            continue
        for rr in range(max(r1, h_start_idx), min(r2 + 1, max_r)):
            for cc in range(max(c1, 0), min(c2 + 1, max_c)):
                if rr == r1 and cc == c1:
                    continue
                if _is_empty_val(grid[rr][cc]):
                    grid[rr][cc] = src_val

    active_cols = []
    col_info = []
    for ci in range(max_c):
        parts = []
        for rr in range(h_start_idx, h_end_idx + 1):
            val = grid[rr][ci]
            if not _is_empty_val(val):
                txt = str(val).strip()
                if txt and (not parts or parts[-1] != txt):
                    parts.append(txt)
        b_val = grid[h_end_idx][ci]
        bottom_lbl = str(b_val).strip() if not _is_empty_val(b_val) else ""
        has_body = any(not _is_empty_val(grid[rr][ci]) or any_formula_flags[rr][ci] for rr in range(h_end_idx + 1, max_r))
        if not parts and not has_body:
            continue
        active_cols.append(ci)
        col_info.append((parts, bottom_lbl))

    bottom_freq = {}
    for _, b_lbl in col_info:
        if b_lbl:
            k_b = b_lbl.lower()
            bottom_freq[k_b] = bottom_freq.get(k_b, 0) + 1

    raw_names = []
    for idx_ci, (parts, b_lbl) in enumerate(col_info):
        if b_lbl and bottom_freq.get(b_lbl.lower(), 0) == 1:
            raw_names.append(b_lbl)
        elif parts:
            raw_names.append(" > ".join(parts))
        else:
            raw_names.append(f"Columna_{idx_ci + 1}")

    seen_names = {}
    clean_cols = []
    for name in raw_names:
        cnt = seen_names.get(name, 0) + 1
        seen_names[name] = cnt
        clean_cols.append(name if cnt == 1 else f"{name}_{cnt}")

    norm_hdr_keys = [c.strip().lower() for c in clean_cols]

    # Capturar number_format original de cada columna (moneda, fecha, porcentaje)
    for k, ci in enumerate(active_cols):
        for rr in range(h_end_idx + 1, min(h_end_idx + 30, max_r)):
            if not _is_empty_val(grid[rr][ci]):
                nf = fmt_grid[rr][ci]
                if nf and str(nf).strip().lower() not in ("general", "@"):
                    _register_col_format(clean_cols[k], nf)
                    break

    end_r = max_r - 1
    saw_blank = False
    while end_r > h_end_idx:
        non_empty = 0
        first_txt = ""
        has_num = False
        for ci in active_cols:
            v = grid[end_r][ci]
            if not _is_empty_val(v) or any_formula_flags[end_r][ci]:
                non_empty += 1
                if not first_txt and not _is_empty_val(v):
                    first_txt = str(v).strip()
                if _is_num_like(v) or any_formula_flags[end_r][ci]:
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
    min_hdr_matches = len(active_cols) if len(active_cols) < 3 else max(3, int(len(active_cols) * 0.6 + 0.99))
    for rr in range(h_end_idx + 1, end_r + 1):
        non_empty = 0
        sum_cnt = 0
        f_cnt = 0
        first_txt = ""
        first_idx = -1
        num_cnt = 0
        hdr_matches = 0
        for k, ci in enumerate(active_cols):
            v = grid[rr][ci]
            has_f = any_formula_flags[rr][ci]
            if _is_empty_val(v) and not has_f:
                continue
            non_empty += 1
            if has_f:
                f_cnt += 1
            if summary_flags[rr][ci]:
                sum_cnt += 1
            if not _is_empty_val(v):
                if not has_f and isinstance(v, str) and v.strip().lower() == norm_hdr_keys[k]:
                    hdr_matches += 1
                if first_idx == -1 and not _is_num_like(v) and not has_f:
                    first_txt = str(v).strip()
                    first_idx = k
                if _is_num_like(v):
                    num_cnt += 1
        if non_empty == 0:
            continue
        if excl:
            if f_cnt == 0 and hdr_matches >= min_hdr_matches:
                continue
            label_is_sum = (0 <= first_idx <= 2) and bool(_SUMMARY_LABEL_RE.match(first_txt))
            is_sparse = non_empty <= max(len(active_cols) - 1, 2)
            is_tot = (sum_cnt > 0 and (label_is_sum or is_sparse)) or (label_is_sum and (num_cnt >= 1 or f_cnt >= 1 or is_sparse))
            if is_tot:
                continue
        data_rows.append([grid[rr][ci] for ci in active_cols])

    df_out = pd.DataFrame(data_rows, columns=clean_cols)
    _record_audit_input(nombre_archivo, ws_name, df_out)
    return df_out

def _inspect_workbook_outputs(wb):
    outputs = []
    for s_name in wb.sheetnames:
        if s_name.lower() in ("graficas", "gráficas", "auditoria", "auditoría"):
            continue
        ws = wb[s_name]
        max_r = ws.max_row or 0
        max_c = ws.max_column or 0
        if max_r < 1 or max_c < 1:
            outputs.append({"sheetName": s_name, "rows": 0, "columns": [], "numericSums": {}, "formulaCells": 0})
            continue
        headers = []
        for c in range(1, max_c + 1):
            hv = ws.cell(row=1, column=c).value
            headers.append(str(hv).strip() if hv is not None else f"Col_{c}")
        sums = {}
        num_counts = {}
        data_rows = 0
        formula_cells = 0
        for r in range(2, max_r + 1):
            row_vals = [ws.cell(row=r, column=c).value for c in range(1, max_c + 1)]
            if all(_is_empty_val(v) for v in row_vals):
                continue
            row_has_sum_formula = any(
                isinstance(v, str) and v.startswith("=") and bool(_SUM_FORMULA_RE.search(v))
                for v in row_vals
            )
            for v in row_vals:
                if isinstance(v, str) and v.startswith("="):
                    formula_cells += 1
            # No contar filas de total con fórmula SUM como filas de registro
            first_str = next((str(v).strip() for v in row_vals if isinstance(v, str) and not v.startswith("=")), "")
            if row_has_sum_formula or (first_str and bool(_TOTAL_LABEL_RE.match(first_str))):
                continue
            data_rows += 1
            for idx_c, v in enumerate(row_vals):
                if isinstance(v, (int, float)) and not isinstance(v, bool):
                    col = headers[idx_c]
                    sums[col] = sums.get(col, 0.0) + float(v)
                    num_counts[col] = num_counts.get(col, 0) + 1
        rounded_sums = {k: round(v, 2) for k, v in sums.items() if num_counts.get(k, 0) > 0}
        outputs.append({
            "sheetName": s_name,
            "rows": data_rows,
            "columns": headers,
            "numericSums": rounded_sums,
            "formulaCells": formula_cells,
        })
    return outputs

def _build_audit_report(wb, filename):
    ctx = _audit_context if isinstance(_audit_context, dict) else {}
    outputs = _inspect_workbook_outputs(wb) if hasattr(wb, "sheetnames") else []
    input_meta_by_name = {f.get("fileName"): f for f in (ctx.get("inputFiles") or []) if isinstance(f, dict)}

    inputs_enriched = []
    for item in _audit_inputs:
        meta = input_meta_by_name.get(item["file"], {})
        inputs_enriched.append({
            **item,
            "sha256": meta.get("sha256", ""),
            "sizeBytes": meta.get("sizeBytes", 0),
            "isAnonymized": bool(meta.get("isAnonymized", False)),
        })

    # Si el script no llamó a leer_tabla_limpia (ej. leyó archivos_bytes directo), al menos incluir huellas
    if not inputs_enriched and ctx.get("inputFiles"):
        for f in ctx.get("inputFiles"):
            inputs_enriched.append({
                "file": f.get("fileName", ""),
                "sheet": "(lectura directa)",
                "rows": f.get("rows", 0),
                "columns": [],
                "numericSums": {},
                "sha256": f.get("sha256", ""),
                "sizeBytes": f.get("sizeBytes", 0),
                "isAnonymized": bool(f.get("isAnonymized", False)),
            })

    primary_in_rows = max((x["rows"] for x in inputs_enriched), default=0)
    primary_out = outputs[0] if outputs else {"sheetName": "Datos", "rows": 0, "numericSums": {}, "formulaCells": 0}
    primary_out_rows = primary_out["rows"]

    # Comparar sumas de control de columnas numéricas con mismo nombre en entrada vs salida principal
    in_sums = {}
    for x in inputs_enriched:
        for col, val in (x.get("numericSums") or {}).items():
            if col not in in_sums:
                in_sums[col] = val

    checksums = []
    for col, out_val in (primary_out.get("numericSums") or {}).items():
        if col in in_sums:
            in_val = in_sums[col]
            diff = round(out_val - in_val, 2)
            tol = max(0.02, abs(in_val) * 1e-6)
            checksums.append({
                "column": col,
                "inputSum": in_val,
                "outputSum": out_val,
                "diff": diff,
                "matched": abs(diff) <= tol,
            })

    warnings = []
    unmatched = int(_audit_custom.get("unmatched_rows") or 0)
    if unmatched > 0:
        warnings.append(f"Se detectaron {unmatched} registros sin cruce (unmatched).")
    has_filters = bool(ctx.get("hasUserFilters")) or len(_audit_custom.get("filters_applied") or []) > 0
    if len(inputs_enriched) == 1 and primary_in_rows > 0 and primary_out_rows < primary_in_rows and not has_filters:
        warnings.append(
            f"Las filas pasaron de {primary_in_rows} (entrada) a {primary_out_rows} (salida) sin filtro explícito; verifica si hubo agrupación o descarte."
        )

    total_formulas_out = sum(o.get("formulaCells", 0) for o in outputs)

    return {
        "executedAt": ctx.get("executedAt", ""),
        "executionMode": ctx.get("executionMode", "ai"),
        "privacyMode": ctx.get("privacyMode", "Modo Cero Datos (0 filas a la IA)"),
        "recipeName": ctx.get("recipeName"),
        "outputFilename": str(filename),
        "inputs": inputs_enriched,
        "outputs": outputs,
        "primaryInputRows": primary_in_rows,
        "primaryOutputRows": primary_out_rows,
        "joinType": _audit_custom.get("join_type"),
        "unmatchedRows": unmatched,
        "filtersApplied": list(_audit_custom.get("filters_applied") or []),
        "notes": list(_audit_custom.get("notes") or []),
        "checksums": checksums,
        "warnings": warnings,
        "formulaCellsOut": total_formulas_out,
        "auditSheetIncluded": bool(ctx.get("includeAuditSheet", True)),
        "code": str(_script_source or ""),
    }

def _append_audit_sheet(wb, report):
    if "Auditoria" in wb.sheetnames:
        return
    ws = wb.create_sheet(title="Auditoria")

    title_fill = PatternFill("solid", fgColor="0F172A")
    title_font = Font(bold=True, color="FFFFFF", size=12)
    sec_fill = PatternFill("solid", fgColor="1E293B")
    sec_font = Font(bold=True, color="FFFFFF", size=10)
    th_fill = PatternFill("solid", fgColor="E2E8F0")
    th_font = Font(bold=True, color="0F172A", size=9)
    ok_fill = PatternFill("solid", fgColor="DCFCE7")
    warn_fill = PatternFill("solid", fgColor="FEF3C7")
    mono_font = Font(name="Consolas", size=8, color="334155")

    ws.merge_cells("A1:F1")
    ws["A1"] = "CERTIFICADO DE AUDITORIA — ARQUEO (PROCESAMIENTO 100% LOCAL)"
    ws["A1"].fill = title_fill
    ws["A1"].font = title_font
    ws["A1"].alignment = Alignment(horizontal="left", vertical="center")
    ws.row_dimensions[1].height = 24

    r = 3
    meta_rows = [
        ("Fecha de ejecucion (UTC)", report.get("executedAt", "")),
        ("Modo de ejecucion", "Receta local deterministica (0 llamadas IA)" if report.get("executionMode") == "recipe" else "Generado con IA + ejecucion local Pyodide"),
        ("Privacidad", report.get("privacyMode", "")),
        ("Archivo generado", report.get("outputFilename", "")),
        ("Filas entrada -> salida", f"{report.get('primaryInputRows', 0)} -> {report.get('primaryOutputRows', 0)}"),
        ("Formulas nativas Excel en salida", str(report.get("formulaCellsOut", 0))),
    ]
    if report.get("recipeName"):
        meta_rows.append(("Receta utilizada", str(report["recipeName"])))
    if report.get("joinType"):
        meta_rows.append(("Tipo de cruce", str(report["joinType"])))
    if report.get("unmatchedRows", 0) > 0:
        meta_rows.append(("Registros sin cruce (unmatched)", str(report["unmatchedRows"])))
    if report.get("filtersApplied"):
        meta_rows.append(("Filtros aplicados", ", ".join(report["filtersApplied"])))

    for k, v in meta_rows:
        ws.cell(row=r, column=1, value=k).font = th_font
        ws.cell(row=r, column=2, value=v)
        r += 1

    if report.get("warnings"):
        r += 1
        ws.cell(row=r, column=1, value="ALERTAS DE CONCILIACION").fill = warn_fill
        ws.cell(row=r, column=1).font = th_font
        r += 1
        for w in report["warnings"]:
            c = ws.cell(row=r, column=1, value=w)
            c.fill = warn_fill
            r += 1

    # Tabla de fuentes de entrada con SHA-256
    r += 1
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
    ws.cell(row=r, column=1, value="1. FUENTES DE ENTRADA Y HUELLAS SHA-256").fill = sec_fill
    ws.cell(row=r, column=1).font = sec_font
    r += 1
    for idx_h, h in enumerate(["Archivo", "Hoja", "Filas limpias", "Anonimizado", "SHA-256", "Sumas de control"], 1):
        cell = ws.cell(row=r, column=idx_h, value=h)
        cell.fill = th_fill
        cell.font = th_font
    r += 1
    for inp in report.get("inputs", []):
        sums_str = ", ".join(f"{k}: {v:,.2f}" for k, v in list((inp.get("numericSums") or {}).items())[:6])
        ws.cell(row=r, column=1, value=inp.get("file", ""))
        ws.cell(row=r, column=2, value=inp.get("sheet", ""))
        ws.cell(row=r, column=3, value=inp.get("rows", 0))
        ws.cell(row=r, column=4, value="Si" if inp.get("isAnonymized") else "No")
        ws.cell(row=r, column=5, value=inp.get("sha256", ""))
        ws.cell(row=r, column=6, value=sums_str)
        r += 1

    # Tabla de hojas de salida
    r += 1
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
    ws.cell(row=r, column=1, value="2. HOJAS GENERADAS Y FORMULAS NATIVAS").fill = sec_fill
    ws.cell(row=r, column=1).font = sec_font
    r += 1
    for idx_h, h in enumerate(["Hoja", "Filas salida", "Columnas", "Formulas", "Sumas de control", ""], 1):
        cell = ws.cell(row=r, column=idx_h, value=h)
        cell.fill = th_fill
        cell.font = th_font
    r += 1
    for out in report.get("outputs", []):
        sums_str = ", ".join(f"{k}: {v:,.2f}" for k, v in list((out.get("numericSums") or {}).items())[:6])
        ws.cell(row=r, column=1, value=out.get("sheetName", ""))
        ws.cell(row=r, column=2, value=out.get("rows", 0))
        ws.cell(row=r, column=3, value=len(out.get("columns") or []))
        ws.cell(row=r, column=4, value=out.get("formulaCells", 0))
        ws.cell(row=r, column=5, value=sums_str)
        r += 1

    # Tabla de conciliación de sumas de control
    if report.get("checksums"):
        r += 1
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
        ws.cell(row=r, column=1, value="3. CONCILIACION DE SUMAS DE CONTROL (ENTRADA VS SALIDA)").fill = sec_fill
        ws.cell(row=r, column=1).font = sec_font
        r += 1
        for idx_h, h in enumerate(["Columna", "Suma entrada", "Suma salida", "Diferencia", "Estado", ""], 1):
            cell = ws.cell(row=r, column=idx_h, value=h)
            cell.fill = th_fill
            cell.font = th_font
        r += 1
        for cs in report["checksums"]:
            ws.cell(row=r, column=1, value=cs["column"])
            ws.cell(row=r, column=2, value=cs["inputSum"])
            ws.cell(row=r, column=3, value=cs["outputSum"])
            ws.cell(row=r, column=4, value=cs["diff"])
            st_cell = ws.cell(row=r, column=5, value="CUADRA" if cs["matched"] else "DIFERENCIA")
            st_cell.fill = ok_fill if cs["matched"] else warn_fill
            r += 1

    # Código Python exacto ejecutado
    code_lines = str(report.get("code") or "").splitlines()
    if code_lines:
        r += 1
        ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
        ws.cell(row=r, column=1, value="4. CODIGO PYTHON EXACTO EJECUTADO (AUDITABLE Y REPRODUCIBLE)").fill = sec_fill
        ws.cell(row=r, column=1).font = sec_font
        r += 1
        for idx_l, line in enumerate(code_lines[:400], 1):
            ws.cell(row=r, column=1, value=idx_l).font = mono_font
            ws.cell(row=r, column=2, value=line).font = mono_font
            r += 1

    col_widths = {1: 28, 2: 24, 3: 14, 4: 14, 5: 38, 6: 40}
    for col_i, width in col_widths.items():
        ws.column_dimensions[openpyxl.utils.get_column_letter(col_i)].width = width

def _resolve_target_format(col_name):
    key = str(col_name or "").strip().lower()
    if not key:
        return None
    if key in _input_col_formats:
        return _input_col_formats[key]
    if " > " in key:
        leaf = key.split(" > ")[-1].strip()
        if leaf in _input_col_formats:
            return _input_col_formats[leaf]
    if _PERCENT_COL_RE.search(key):
        return "0.0%"
    if _CURRENCY_COL_RE.search(key) and not _NON_CURRENCY_COL_RE.search(key):
        return "$#,##0.00"
    return None

def _preserve_workbook_formats(wb):
    if not hasattr(wb, "sheetnames"):
        return
    for s_name in wb.sheetnames:
        if s_name.lower() in ("graficas", "gráficas", "auditoria", "auditoría"):
            continue
        ws = wb[s_name]
        max_r = ws.max_row or 0
        max_c = ws.max_column or 0
        if max_r < 2 or max_c < 1:
            continue
        # Detectar fila de encabezados dentro de las primeras 6 filas
        hdr_row = 1
        best_hits = -1
        for rr in range(1, min(6, max_r) + 1):
            hits = 0
            for cc in range(1, max_c + 1):
                hv = ws.cell(row=rr, column=cc).value
                if isinstance(hv, str) and hv.strip():
                    hits += 1
                    if _resolve_target_format(hv):
                        hits += 2
            if hits > best_hits:
                best_hits = hits
                hdr_row = rr
        col_fmts = {}
        for cc in range(1, max_c + 1):
            hv = ws.cell(row=hdr_row, column=cc).value
            if isinstance(hv, str) and hv.strip():
                fmt = _resolve_target_format(hv)
                if fmt:
                    col_fmts[cc] = fmt
        for rr in range(hdr_row + 1, max_r + 1):
            for cc in range(1, max_c + 1):
                cell = ws.cell(row=rr, column=cc)
                val = cell.value
                if val is None or isinstance(val, bool):
                    continue
                cur_fmt = str(cell.number_format or "").strip()
                if cur_fmt and cur_fmt.lower() != "general":
                    continue
                if isinstance(val, (datetime.datetime, datetime.date)):
                    cell.number_format = col_fmts.get(cc) or "dd/mm/yyyy"
                elif cc in col_fmts and (isinstance(val, (int, float)) or (isinstance(val, str) and val.startswith("="))):
                    cell.number_format = col_fmts[cc]

def exportar_xlsx(wb_or_bytes, filename="reporte.xlsx"):
    ctx = _audit_context if isinstance(_audit_context, dict) else {}
    if hasattr(wb_or_bytes, "save"):
        try:
            _preserve_workbook_formats(wb_or_bytes)
        except Exception:
            pass
    report = _build_audit_report(wb_or_bytes, filename)
    if hasattr(wb_or_bytes, "save"):
        if ctx.get("includeAuditSheet", True):
            try:
                _append_audit_sheet(wb_or_bytes, report)
            except Exception as exc:
                report["warnings"].append(f"No se pudo adjuntar hoja Auditoria: {exc}")
        buf = io.BytesIO()
        wb_or_bytes.save(buf)
        data = buf.getvalue()
    elif isinstance(wb_or_bytes, io.BytesIO):
        data = wb_or_bytes.getvalue()
    else:
        data = bytes(wb_or_bytes)
    _js_exportar_auditoria(json.dumps(report, default=str))
    _js_exportar_xlsx(data, filename)

def exportar_graficas(lista):
    _js_exportar_graficas(json.dumps(lista or [], default=str))
`;

export async function runExcelReportPython({
  code,
  filesMap,
  sheetConfigs = {},
  auditContext = {},
  onStatus,
}) {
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

  // Inyectar configuración de normalización, contexto de auditoría y código fuente
  pyodide.globals.set("_sheet_configs_json", JSON.stringify(sheetConfigs || {}));
  pyodide.globals.set("_audit_context_json", JSON.stringify(auditContext || {}));
  pyodide.globals.set("_script_source", String(code || ""));

  let exported = null;
  let exportedCharts = [];
  let exportedAudit = null;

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
  pyodide.globals.set("_js_exportar_auditoria", (jsonStr) => {
    try {
      exportedAudit = JSON.parse(String(jsonStr || "{}"));
    } catch { /* ignore */ }
  });

  await pyodide.runPythonAsync(
    `import json\n_sheet_configs = json.loads(_sheet_configs_json)\n_audit_context = json.loads(_audit_context_json)\n` +
      PYTHON_HELPERS
  );

  try {
    await pyodide.runPythonAsync(code);
    if (!exported) {
      throw new Error("El script terminó pero no llamó a exportar_xlsx(wb, filename).");
    }
    const outputSha256 = await computeSha256Hex(exported.bytes);
    const audit = exportedAudit
      ? { ...exportedAudit, outputSha256 }
      : { outputFilename: exported.filename, outputSha256, code: String(code || "") };
    return { ok: true, logs, file: exported, charts: exportedCharts, audit };
  } catch (err) {
    return { ok: false, logs, error: err?.message || String(err) };
  } finally {
    archivosPy.destroy?.();
  }
}
