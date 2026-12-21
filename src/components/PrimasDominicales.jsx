import React, { useEffect, useMemo, useRef, useState } from "react";
import { Upload, FileSpreadsheet, Download, Loader2, X, AlertTriangle, CalendarDays } from "lucide-react";
import {
  loadIncidencias,
  loadCatalogo,
  guessCatalogSheet,
  buildResult,
  buildWorkbook,
  outputFileName,
} from "../utils/primasDominicales";

const btnPrimary =
  "inline-flex items-center justify-center gap-2 px-3 py-2 rounded-md text-sm font-semibold bg-cyan-500 text-[#04141a] hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors";
const field =
  "w-full rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-cyan-600 disabled:opacity-50";

// Selección por defecto: los dos últimos domingos del bloque que tengan asistencias.
function defaultCols(block) {
  if (!block) return [];
  const withData = block.sundays.filter((s) => s.greens > 0);
  const pick = (withData.length ? withData : block.sundays).slice(-2);
  return pick.map((s) => s.col);
}

const FileDrop = ({ label, optional, file, busy, onFile, onClear, detail }) => {
  const [over, setOver] = useState(false);
  const inputRef = useRef(null);
  return (
    <div
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
      onClick={() => !file && inputRef.current?.click()}
      className={`rounded-lg border border-dashed p-3 text-xs transition-colors ${
        file ? "border-emerald-700/60 bg-[#0f1a16]" : over ? "border-cyan-400 bg-cyan-950/20 cursor-pointer" : "border-[#27272A] bg-[#141416] cursor-pointer"
      }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xlsm"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
      />
      <div className="flex items-center gap-2">
        {busy ? <Loader2 size={16} className="animate-spin text-cyan-400 shrink-0" /> : <FileSpreadsheet size={16} className={file ? "text-emerald-400 shrink-0" : "text-zinc-500 shrink-0"} />}
        <div className="flex-1 min-w-0">
          <div className="font-medium text-zinc-200">
            {label} {optional && <span className="text-zinc-500 font-normal">(opcional)</span>}
          </div>
          <div className="truncate text-zinc-500" title={file?.name}>
            {file ? file.name : "Soltar archivo .xlsx"}
          </div>
          {detail && <div className="text-[11px] text-zinc-400 mt-0.5">{detail}</div>}
        </div>
        {file && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClear();
            }}
            className="p-1 text-zinc-500 hover:text-red-400"
            aria-label="Quitar archivo"
          >
            <X size={14} />
          </button>
        )}
      </div>
    </div>
  );
};

const Chip = ({ label, value, tone = "default" }) => (
  <div
    className={`rounded-lg border px-3 py-2 min-w-[110px] ${
      tone === "warn" ? "border-amber-700/60 bg-amber-950/20" : "border-[#232326] bg-[#141416]"
    }`}
  >
    <div className="text-[10px] uppercase tracking-wide text-zinc-500">{label}</div>
    <div className={`text-lg font-semibold ${tone === "warn" ? "text-amber-300" : "text-zinc-100"}`}>{value}</div>
  </div>
);

const PrimasDominicales = () => {
  const [incFile, setIncFile] = useState(null);
  const [inc, setInc] = useState(null);
  const [catFile, setCatFile] = useState(null);
  const [cat, setCat] = useState(null);
  const [busy, setBusy] = useState({});
  const [error, setError] = useState("");
  const [blockFrom, setBlockFrom] = useState(null);
  const [cols, setCols] = useState([]);
  const [sheetName, setSheetName] = useState("");
  const [onlyPrima, setOnlyPrima] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const sheetTouched = useRef(false);

  const blocks = useMemo(() => (inc ? inc.blocks.filter((b) => b.hasData) : []), [inc]);
  const block = useMemo(() => blocks.find((b) => b.from === blockFrom) || null, [blocks, blockFrom]);

  const readFile = async (file, kind) => {
    setError("");
    setBusy((b) => ({ ...b, [kind]: true }));
    try {
      const buf = await file.arrayBuffer();
      if (kind === "inc") {
        const parsed = await loadIncidencias(buf);
        const withData = parsed.blocks.filter((b) => b.hasData);
        if (!withData.length) throw new Error("No se encontraron celdas verdes en los domingos del archivo.");
        const last = withData[withData.length - 1];
        setIncFile(file);
        setInc(parsed);
        setBlockFrom(last.from);
        setCols(defaultCols(last));
      } else {
        const parsed = await loadCatalogo(buf);
        setCatFile(file);
        setCat(parsed);
        sheetTouched.current = false;
      }
    } catch (e) {
      setError(`${kind === "inc" ? "Incidencias" : "Catálogo"}: ${e.message || "no se pudo leer el archivo."}`);
    } finally {
      setBusy((b) => ({ ...b, [kind]: false }));
    }
  };

  // La hoja del catálogo sigue al mes elegido, salvo que se cambie a mano.
  useEffect(() => {
    if (cat && !sheetTouched.current) setSheetName(guessCatalogSheet(cat, block));
  }, [cat, block]);

  const sundays = useMemo(
    () => (block ? block.sundays.filter((s) => cols.includes(s.col)) : []),
    [block, cols]
  );

  const result = useMemo(() => {
    if (!inc || !block) return null;
    return buildResult({
      inc,
      catalogMap: cat ? cat.getMap(sheetName || guessCatalogSheet(cat, block)) : null,
      block,
      sundays,
      onlyWithPrima: onlyPrima,
    });
  }, [inc, cat, block, sundays, sheetName, onlyPrima]);

  const toggleSunday = (col) =>
    setCols((cur) => (cur.includes(col) ? cur.filter((c) => c !== col) : [...cur, col]));

  const download = async () => {
    if (!result) return;
    setDownloading(true);
    setError("");
    try {
      const out = await buildWorkbook(result, {
        sourceName: incFile?.name || "",
        catalogName: cat ? sheetName : "",
      });
      const blob = new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = outputFileName(result.meta);
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch (e) {
      setError(`No se pudo generar el Excel: ${e.message}`);
    } finally {
      setDownloading(false);
    }
  };

  const stats = result?.stats;

  return (
    <div className="lg:h-[calc(100vh-3rem)] flex flex-col lg:flex-row gap-3 text-zinc-200">
      {/* ---- Panel izquierdo: archivos y selección ---- */}
      <div className="lg:w-[340px] shrink-0 rounded-xl border border-[#232326] bg-[#101012] p-3 flex flex-col gap-3 lg:overflow-y-auto no-scrollbar">
        <div className="flex items-center gap-2">
          <CalendarDays size={18} className="text-cyan-400" />
          <h1 className="text-sm font-semibold">Primas Dominicales</h1>
        </div>

        <FileDrop
          label="Incidencias OTC"
          file={incFile}
          busy={busy.inc}
          onFile={(f) => readFile(f, "inc")}
          onClear={() => {
            setIncFile(null);
            setInc(null);
            setBlockFrom(null);
            setCols([]);
          }}
          detail={inc ? `${inc.people.length} personas · ${blocks.length} meses con datos` : null}
        />
        <FileDrop
          label="Catálogo por ruta"
          optional
          file={catFile}
          busy={busy.cat}
          onFile={(f) => readFile(f, "cat")}
          onClear={() => {
            setCatFile(null);
            setCat(null);
            setSheetName("");
          }}
          detail={cat ? `${cat.sheets.length} hoja(s) válidas` : null}
        />

        {error && (
          <div className="flex items-start justify-between gap-2 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
            <span>{error}</span>
            <button onClick={() => setError("")} aria-label="Cerrar">
              <X size={13} />
            </button>
          </div>
        )}

        <div>
          <div className="text-[11px] text-zinc-500 mb-1">Mes</div>
          <select
            className={field}
            disabled={!blocks.length}
            value={blockFrom ?? ""}
            onChange={(e) => {
              const b = blocks.find((x) => x.from === Number(e.target.value));
              setBlockFrom(b.from);
              setCols(defaultCols(b));
            }}
          >
            {!blocks.length && <option value="">—</option>}
            {[...blocks].reverse().map((b) => (
              <option key={b.from} value={b.from}>
                {b.title}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="text-[11px] text-zinc-500 mb-1">Domingos</div>
          <div className="flex flex-wrap gap-1.5">
            {block ? (
              block.sundays.map((s) => {
                const on = cols.includes(s.col);
                return (
                  <button
                    key={s.col}
                    onClick={() => toggleSunday(s.col)}
                    className={`rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                      on ? "border-cyan-500 text-cyan-300 bg-[#0f2228]" : "border-[#27272A] text-zinc-400 hover:bg-[#1b1b1f]"
                    }`}
                    title={`${s.greens} con prima`}
                  >
                    <span className="font-semibold">{s.day}</span>
                    <span className={`ml-1.5 text-[10px] ${s.greens ? "text-emerald-400" : "text-amber-400"}`}>{s.greens}</span>
                  </button>
                );
              })
            ) : (
              <span className="text-xs text-zinc-600">—</span>
            )}
          </div>
        </div>

        {cat && (
          <div>
            <div className="text-[11px] text-zinc-500 mb-1">Hoja del catálogo</div>
            <select
              className={field}
              value={sheetName}
              onChange={(e) => {
                sheetTouched.current = true;
                setSheetName(e.target.value);
              }}
            >
              {cat.sheets.map((s) => (
                <option key={s.name} value={s.name}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
          <input type="checkbox" checked={onlyPrima} onChange={(e) => setOnlyPrima(e.target.checked)} />
          Solo personal con prima
        </label>

        <button className={`${btnPrimary} mt-auto`} onClick={download} disabled={!result || !sundays.length || downloading}>
          {downloading ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
          Descargar Excel
        </button>
      </div>

      {/* ---- Panel derecho: vista previa ---- */}
      <div className="flex-1 min-w-0 min-h-[360px] rounded-xl border border-[#232326] bg-[#101012] p-3 flex flex-col gap-3">
        {stats && (
          <div className="flex flex-wrap gap-2 shrink-0">
            <Chip label="Personal" value={stats.total} />
            <Chip label="Con prima" value={stats.conPrima} />
            {sundays.map((s, i) => (
              <Chip key={s.col} label={`Domingo ${s.day}`} value={stats.perSunday[i]} tone={stats.perSunday[i] === 0 ? "warn" : "default"} />
            ))}
            {stats.hayCatalogo && (
              <Chip label="Sin nómina" value={stats.sinNomina.length} tone={stats.sinNomina.length ? "warn" : "default"} />
            )}
          </div>
        )}

        <div className="flex-1 min-h-0 rounded-lg border border-[#232326] bg-[#0c0c0e] overflow-auto no-scrollbar">
          {result ? (
            <table className="w-full text-[11px] border-separate border-spacing-0">
              <thead>
                <tr>
                  {["SUPERVISOR", "POSICIÓN", "RUTA", "# NÓMINA", "NOMBRE COMPLETO", "NOMBRE(S)", "A. PATERNO", "A. MATERNO", ...result.meta.days].map((h, i) => (
                    <th
                      key={`${h}-${i}`}
                      className={`sticky top-0 z-10 bg-[#134e4a] text-white font-semibold px-2 py-2 border-b border-[#0f766e] whitespace-nowrap ${i >= 8 ? "text-center" : "text-left"}`}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {result.rows.map((r, i) => (
                  <tr key={i} className={i % 2 ? "bg-[#111114]" : ""}>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20]">{r.supervisor}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20] text-zinc-400">{r.posicion}</td>
                    <td className="px-2 py-1.5 text-center border-b border-[#1c1c20]">{r.ruta}</td>
                    <td className="px-2 py-1.5 text-center border-b border-[#1c1c20]">
                      {r.sinCatalogo ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-900/40 text-amber-300 px-1.5 py-0.5 text-[9px] font-bold">
                          <AlertTriangle size={9} /> SIN CATÁLOGO
                        </span>
                      ) : (
                        r.nomina
                      )}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20]">{r.nombreCompleto}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20] text-zinc-400">{r.nombres}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20] text-zinc-400">{r.paterno}</td>
                    <td className="px-2 py-1.5 whitespace-nowrap border-b border-[#1c1c20] text-zinc-400">{r.materno}</td>
                    {r.marks.map((on, j) => (
                      <td key={j} className="px-2 py-1.5 text-center border-b border-[#1c1c20]">
                        {on && <span className="inline-block rounded bg-emerald-900/50 text-emerald-300 font-bold px-2 py-0.5">SI</span>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="h-full flex items-center justify-center text-zinc-600">
              <Upload size={28} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PrimasDominicales;
