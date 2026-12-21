import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Video,
  ImagePlus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Play,
  Square,
  Download,
  Sparkles,
  Loader2,
  Mic,
  Music,
  X,
  RotateCcw,
  Upload,
} from "lucide-react";
import {
  loadVideoProject,
  saveVideoProject,
  clearVideoProject,
  EMPTY_PROJECT,
} from "../utils/videoStorage";
import {
  FORMATS,
  STYLES,
  buildTimeline,
  drawFrame,
  pickRecorderMime,
} from "../utils/videoRenderer";

const VOICES = [
  { id: "es-MX-JorgeNeural", label: "Jorge (México, hombre)" },
  { id: "es-MX-DaliaNeural", label: "Dalia (México, mujer)" },
  { id: "es-ES-AlvaroNeural", label: "Álvaro (España, hombre)" },
  { id: "es-ES-ElviraNeural", label: "Elvira (España, mujer)" },
];

const uid = () => `s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

function base64ToBlob(b64, mime) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

async function postJson(url, payload) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // respuesta sin JSON
  }
  if (!res.ok) throw new Error(data?.error || `Error ${res.status}`);
  return data;
}

const SlideThumb = ({ blob }) => {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  if (!url) return <div className="w-20 h-14 bg-[#27272A] rounded" />;
  return (
    <img src={url} alt="" className="w-20 h-14 object-cover rounded border border-[#27272A]" />
  );
};

const btn =
  "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#27272A] bg-[#1b1b1f] text-zinc-200 hover:bg-[#232326] disabled:opacity-40 disabled:cursor-not-allowed transition-colors";
const btnPrimary =
  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-cyan-500 text-[#04141a] hover:bg-cyan-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors";

const VideoStudio = () => {
  const [project, setProject] = useState({ ...EMPTY_PROJECT });
  const [loaded, setLoaded] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState({}); // { [slideId|"all"|"script"]: true }
  const [error, setError] = useState("");
  const [assetsTick, setAssetsTick] = useState(0);
  const [mode, setMode] = useState("idle"); // idle | playing | exporting
  const [progress, setProgress] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  const cacheRef = useRef(new Map()); // slideId -> { imgBlob, bitmap, audioBlob, buffer }
  const musicRef = useRef({ blob: null, buffer: null });
  const playRef = useRef(null); // { raf, sources, recorder, cancel }
  const cursorRef = useRef(0.8);

  const { slides, format, style, voice, topic, endTitle, music, musicVolume } = project;
  const patch = useCallback((p) => setProject((prev) => ({ ...prev, ...p })), []);
  const patchSlide = useCallback(
    (id, p) =>
      setProject((prev) => ({
        ...prev,
        slides: prev.slides.map((s) => (s.id === id ? { ...s, ...p } : s)),
      })),
    []
  );
  const setBusyKey = (key, v) =>
    setBusy((b) => {
      const n = { ...b };
      if (v) n[key] = true;
      else delete n[key];
      return n;
    });

  const getAudioCtx = () => {
    if (!audioCtxRef.current) {
      const AC = window.AudioContext || window.webkitAudioContext;
      audioCtxRef.current = new AC();
    }
    return audioCtxRef.current;
  };

  // ---- Carga inicial desde IndexedDB ----
  useEffect(() => {
    let alive = true;
    loadVideoProject().then((p) => {
      if (!alive) return;
      setProject(p);
      setSelectedId(p.slides[0]?.id || null);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  // ---- Guardado con debounce ----
  useEffect(() => {
    if (!loaded) return undefined;
    setSaveState("guardando");
    const h = setTimeout(async () => {
      const ok = await saveVideoProject(project);
      setSaveState(ok ? "guardado" : "error");
    }, 700);
    return () => clearTimeout(h);
  }, [project, loaded]);

  // ---- Decodificación de imágenes y audios (con caché por Blob) ----
  useEffect(() => {
    let alive = true;
    const cache = cacheRef.current;
    const ids = new Set(slides.map((s) => s.id));
    for (const k of cache.keys()) {
      if (!ids.has(k)) {
        cache.get(k)?.bitmap?.close?.();
        cache.delete(k);
      }
    }
    (async () => {
      let changed = false;
      for (const s of slides) {
        const entry = cache.get(s.id) || {};
        if (s.imageBlob && entry.imgBlob !== s.imageBlob) {
          try {
            entry.bitmap?.close?.();
            entry.bitmap = await createImageBitmap(s.imageBlob);
            entry.imgBlob = s.imageBlob;
            changed = true;
          } catch {
            entry.bitmap = null;
          }
        }
        if (s.audioBlob && entry.audioBlob !== s.audioBlob) {
          try {
            const buf = await s.audioBlob.arrayBuffer();
            entry.buffer = await getAudioCtx().decodeAudioData(buf);
            entry.audioBlob = s.audioBlob;
            changed = true;
          } catch {
            entry.buffer = null;
            entry.audioBlob = s.audioBlob;
            setError(`No se pudo leer el audio de la diapositiva "${s.name}".`);
          }
        } else if (!s.audioBlob && entry.buffer) {
          entry.buffer = null;
          entry.audioBlob = null;
          changed = true;
        }
        cache.set(s.id, entry);
      }
      if (music?.blob && musicRef.current.blob !== music.blob) {
        try {
          const buf = await music.blob.arrayBuffer();
          musicRef.current = {
            blob: music.blob,
            buffer: await getAudioCtx().decodeAudioData(buf),
          };
          changed = true;
        } catch {
          musicRef.current = { blob: music.blob, buffer: null };
          setError("No se pudo leer el archivo de música.");
        }
      } else if (!music && musicRef.current.blob) {
        musicRef.current = { blob: null, buffer: null };
        changed = true;
      }
      if (alive && changed) setAssetsTick((n) => n + 1);
    })();
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slides, music]);

  // ---- Línea de tiempo ----
  const timeline = useMemo(
    () =>
      buildTimeline(
        slides.map((s) => ({
          script: s.script,
          words: s.words,
          audioDurationS: cacheRef.current.get(s.id)?.buffer?.duration || 0,
        }))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slides, assetsTick]
  );

  const assetsForDraw = useCallback(
    () => ({ images: slides.map((s) => cacheRef.current.get(s.id)?.bitmap || null) }),
    [slides]
  );

  const drawAt = useCallback(
    (t) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawFrame(canvas.getContext("2d"), t, timeline, assetsForDraw(), {
        format,
        styleKey: style,
        endTitle,
      });
    },
    [timeline, assetsForDraw, format, style, endTitle]
  );

  // Fotograma estático cuando no se está reproduciendo.
  useEffect(() => {
    if (mode !== "idle") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const f = FORMATS[format] || FORMATS.horizontal;
    if (canvas.width !== f.w) canvas.width = f.w;
    if (canvas.height !== f.h) canvas.height = f.h;
    drawAt(cursorRef.current);
  }, [mode, drawAt, format, assetsTick]);

  // Limpieza al salir de la vista.
  useEffect(() => () => stopPlayback(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function stopPlayback() {
    const p = playRef.current;
    if (!p) return;
    playRef.current = null;
    cancelAnimationFrame(p.raf);
    p.sources.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* ya detenido */
      }
    });
    if (p.recorder && p.recorder.state !== "inactive") {
      p.recorder.ondataavailable = null;
      p.recorder.onstop = null;
      try {
        p.recorder.stop();
      } catch {
        /* noop */
      }
    }
    setMode("idle");
    setProgress(0);
  }

  async function startPlayback(record) {
    if (!slides.length) return;
    stopPlayback();
    setError("");
    const canvas = canvasRef.current;
    const f = FORMATS[format] || FORMATS.horizontal;
    canvas.width = f.w;
    canvas.height = f.h;

    const actx = getAudioCtx();
    await actx.resume();

    const tl = timeline;
    const t0 = actx.currentTime + 0.25;
    const dest = record ? actx.createMediaStreamDestination() : null;
    const out = record ? dest : actx.destination;
    const sources = [];

    tl.items.forEach((it, i) => {
      const buf = cacheRef.current.get(slides[i].id)?.buffer;
      if (!buf) return;
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.connect(out);
      src.start(t0 + it.audioStart);
      sources.push(src);
    });

    const mBuf = musicRef.current.buffer;
    if (mBuf) {
      const src = actx.createBufferSource();
      src.buffer = mBuf;
      src.loop = true;
      const gain = actx.createGain();
      gain.gain.setValueAtTime(musicVolume, t0);
      // Fundido de salida de la música al final.
      gain.gain.setValueAtTime(musicVolume, t0 + Math.max(0, tl.total - 1.5));
      gain.gain.linearRampToValueAtTime(0, t0 + tl.total);
      src.connect(gain);
      gain.connect(out);
      src.start(t0);
      src.stop(t0 + tl.total + 0.1);
      sources.push(src);
    }

    let recorder = null;
    const chunks = [];
    let mime = null;
    if (record) {
      mime = pickRecorderMime();
      if (!mime) {
        setError("Este navegador no soporta exportar video (MediaRecorder).");
        return;
      }
      const stream = canvas.captureStream(30);
      dest.stream.getAudioTracks().forEach((tr) => stream.addTrack(tr));
      recorder = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: 6_000_000,
      });
      recorder.ondataavailable = (e) => e.data?.size && chunks.push(e.data);
      recorder.onstop = () => {
        const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
        const blob = new Blob(chunks, { type: mime.split(";")[0] });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `video-arnes-${format}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      };
      recorder.start(500);
    }

    const state = { raf: 0, sources, recorder };
    playRef.current = state;
    setMode(record ? "exporting" : "playing");

    const loop = () => {
      if (playRef.current !== state) return;
      const t = Math.max(0, actx.currentTime - t0);
      drawAt(t);
      setProgress(Math.min(1, t / tl.total));
      if (t >= tl.total + 0.2) {
        if (recorder && recorder.state !== "inactive") recorder.stop();
        playRef.current = null;
        sources.forEach((s) => {
          try {
            s.stop();
          } catch {
            /* noop */
          }
        });
        cursorRef.current = 0.8;
        setMode("idle");
        setProgress(0);
        return;
      }
      state.raf = requestAnimationFrame(loop);
    };
    state.raf = requestAnimationFrame(loop);
  }

  // ---- Acciones de diapositivas ----
  const addImages = (fileList) => {
    const files = Array.from(fileList || [])
      .filter((f) => f.type.startsWith("image/"))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return;
    const news = files.map((f) => ({
      id: uid(),
      name: f.name,
      imageBlob: f,
      script: "",
      audioBlob: null,
      audioSource: null,
      audioScript: "",
      words: [],
    }));
    setProject((prev) => ({ ...prev, slides: [...prev.slides, ...news] }));
    setSelectedId((cur) => cur || news[0].id);
  };

  const removeSlide = (id) => {
    setProject((prev) => ({ ...prev, slides: prev.slides.filter((s) => s.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const moveSlide = (id, dir) =>
    setProject((prev) => {
      const i = prev.slides.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.slides.length) return prev;
      const arr = [...prev.slides];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return { ...prev, slides: arr };
    });

  const selectSlide = (id) => {
    setSelectedId(id);
    if (mode !== "idle") return;
    const idx = slides.findIndex((s) => s.id === id);
    const it = timeline.items[idx];
    if (it) {
      cursorRef.current = it.start + Math.min(0.8, it.dur / 2);
      drawAt(cursorRef.current);
    }
  };

  // ---- Voz ----
  const generateVoice = async (id) => {
    const s = slides.find((x) => x.id === id);
    if (!s || !s.script.trim()) {
      setError("Escribe el guion de la diapositiva antes de generar la voz.");
      return false;
    }
    setBusyKey(id, true);
    setError("");
    try {
      const data = await postJson("/api/tts", { text: s.script, voice });
      patchSlide(id, {
        audioBlob: base64ToBlob(data.audioBase64, data.mime || "audio/mpeg"),
        audioSource: "tts",
        audioScript: s.script,
        words: data.words || [],
      });
      return true;
    } catch (e) {
      setError(`Voz (${s.name}): ${e.message}`);
      return false;
    } finally {
      setBusyKey(id, false);
    }
  };

  const generateAllVoices = async () => {
    setBusyKey("all", true);
    for (const s of slides) {
      if (!s.script.trim()) continue;
      const stale = s.audioSource === "tts" && s.audioScript !== s.script;
      if (s.audioBlob && s.audioSource === "manual") continue;
      if (s.audioBlob && !stale) continue;
      // eslint-disable-next-line no-await-in-loop
      const ok = await generateVoice(s.id);
      if (!ok) break;
    }
    setBusyKey("all", false);
  };

  const uploadManualAudio = (id, file) => {
    if (!file) return;
    patchSlide(id, { audioBlob: file, audioSource: "manual", audioScript: "", words: [] });
  };

  const removeAudio = (id) =>
    patchSlide(id, { audioBlob: null, audioSource: null, audioScript: "", words: [] });

  // ---- Guion con IA ----
  const aiScript = async () => {
    if (!slides.length) {
      setError("Primero agrega las capturas para saber cuántas diapositivas redactar.");
      return;
    }
    setBusyKey("script", true);
    setError("");
    try {
      const data = await postJson("/api/video-script", {
        topic,
        slideCount: slides.length,
        existing: slides.map((s) => s.script),
      });
      setProject((prev) => ({
        ...prev,
        slides: prev.slides.map((s, i) =>
          data.slides?.[i] ? { ...s, script: data.slides[i] } : s
        ),
      }));
    } catch (e) {
      setError(`Guion IA: ${e.message}`);
    } finally {
      setBusyKey("script", false);
    }
  };

  const resetProject = async () => {
    if (!window.confirm("¿Borrar todo el proyecto de video? Esta acción no se puede deshacer.")) return;
    stopPlayback();
    await clearVideoProject();
    cacheRef.current.clear();
    musicRef.current = { blob: null, buffer: null };
    setProject({ ...EMPTY_PROJECT });
    setSelectedId(null);
    cursorRef.current = 0.8;
  };

  const totalSecs = Math.round(timeline.total);
  const anyBusy = Object.keys(busy).length > 0;
  const missingVoice = slides.filter((s) => s.script.trim() && !s.audioBlob).length;

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-64 text-zinc-400">
        <Loader2 className="animate-spin mr-2" size={18} /> Cargando proyecto…
      </div>
    );
  }

  return (
    <div className="max-w-[1500px] mx-auto text-zinc-200">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-2">
          <Video size={20} className="text-cyan-400" />
          <h1 className="text-lg font-semibold">Video Studio</h1>
          <span className="text-xs text-zinc-500">
            {saveState === "guardando" && "Guardando…"}
            {saveState === "guardado" && "Guardado localmente"}
            {saveState === "error" && (
              <span className="text-amber-400">No se pudo guardar (almacenamiento lleno)</span>
            )}
          </span>
        </div>
        <button className={btn} onClick={resetProject}>
          <RotateCcw size={13} /> Nuevo proyecto
        </button>
      </div>

      {error && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Cerrar">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[480px_1fr] gap-4">
        {/* ---------- Panel izquierdo ---------- */}
        <div className="space-y-3">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              addImages(e.dataTransfer.files);
            }}
            className={`rounded-lg border border-dashed p-4 text-center text-xs transition-colors ${
              dragOver ? "border-cyan-400 bg-cyan-950/20" : "border-[#27272A] bg-[#141416]"
            }`}
          >
            <ImagePlus size={20} className="mx-auto mb-1 text-zinc-500" />
            <p className="text-zinc-400 mb-2">Arrastra aquí las capturas (una por diapositiva)</p>
            <label className={`${btn} cursor-pointer`}>
              <Upload size={13} /> Agregar imágenes
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addImages(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <div className="rounded-lg border border-[#232326] bg-[#141416] p-3 space-y-2">
            <label className="text-xs text-zinc-400">Tema / contexto del video (para el guion IA)</label>
            <textarea
              value={topic}
              onChange={(e) => patch({ topic: e.target.value })}
              rows={2}
              placeholder="Ej. Tutorial para solicitar una tarjeta de acceso paso a paso"
              className="w-full rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs focus:outline-none focus:border-cyan-600"
            />
            <div className="flex flex-wrap gap-2 items-center">
              <button className={btn} onClick={aiScript} disabled={busy.script || !slides.length}>
                {busy.script ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                {slides.some((s) => s.script.trim()) ? "Mejorar guion con IA" : "Redactar guion con IA"}
              </button>
              <select
                value={voice}
                onChange={(e) => patch({ voice: e.target.value })}
                className="rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs"
              >
                {VOICES.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <button
                className={btnPrimary}
                onClick={generateAllVoices}
                disabled={anyBusy || !missingVoice}
                title={missingVoice ? `${missingVoice} diapositiva(s) sin voz` : "Todas tienen voz"}
              >
                {busy.all ? <Loader2 size={13} className="animate-spin" /> : <Mic size={13} />}
                Generar voz ({missingVoice})
              </button>
            </div>
          </div>

          {slides.length === 0 && (
            <p className="text-xs text-zinc-500 text-center py-6">
              Aún no hay diapositivas. Agrega capturas para comenzar.
            </p>
          )}

          {slides.map((s, i) => {
            const entry = cacheRef.current.get(s.id);
            const dur = entry?.buffer?.duration;
            const stale = s.audioSource === "tts" && s.audioScript !== s.script;
            return (
              <div
                key={s.id}
                onClick={() => selectSlide(s.id)}
                className={`rounded-lg border p-3 space-y-2 cursor-pointer ${
                  selectedId === s.id ? "border-cyan-600/70 bg-[#16181b]" : "border-[#232326] bg-[#141416]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <SlideThumb blob={s.imageBlob} />
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold">Diapositiva {i + 1}</div>
                    <div className="text-[11px] text-zinc-500 truncate">{s.name}</div>
                    <div className="text-[11px] mt-0.5">
                      {s.audioBlob ? (
                        <span className={stale ? "text-amber-400" : "text-emerald-400"}>
                          {s.audioSource === "manual" ? "Audio propio" : "Voz IA"}
                          {dur ? ` · ${dur.toFixed(1)} s` : ""}
                          {stale ? " · el guion cambió, regenera" : ""}
                        </span>
                      ) : (
                        <span className="text-zinc-500">Sin voz (4 s por defecto)</span>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-col gap-1" onClick={(e) => e.stopPropagation()}>
                    <div className="flex gap-1">
                      <button className={btn} onClick={() => moveSlide(s.id, -1)} disabled={i === 0} aria-label="Subir">
                        <ArrowUp size={12} />
                      </button>
                      <button
                        className={btn}
                        onClick={() => moveSlide(s.id, 1)}
                        disabled={i === slides.length - 1}
                        aria-label="Bajar"
                      >
                        <ArrowDown size={12} />
                      </button>
                      <button className={btn} onClick={() => removeSlide(s.id)} aria-label="Eliminar">
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                </div>
                <textarea
                  value={s.script}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => patchSlide(s.id, { script: e.target.value })}
                  rows={3}
                  maxLength={3000}
                  placeholder="Texto que se narrará en esta diapositiva…"
                  className="w-full rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs focus:outline-none focus:border-cyan-600"
                />
                <div className="flex flex-wrap gap-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    className={btn}
                    onClick={() => generateVoice(s.id)}
                    disabled={anyBusy || !s.script.trim()}
                  >
                    {busy[s.id] ? <Loader2 size={12} className="animate-spin" /> : <Mic size={12} />}
                    {s.audioBlob ? "Regenerar voz" : "Generar voz"}
                  </button>
                  <label className={`${btn} cursor-pointer`}>
                    <Upload size={12} /> Subir MP3
                    <input
                      type="file"
                      accept="audio/*"
                      className="hidden"
                      onChange={(e) => {
                        uploadManualAudio(s.id, e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  {s.audioBlob && (
                    <button className={btn} onClick={() => removeAudio(s.id)}>
                      <X size={12} /> Quitar audio
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="rounded-lg border border-[#232326] bg-[#141416] p-3 space-y-2">
            <div className="flex items-center gap-2 text-xs">
              <Music size={14} className="text-zinc-400" />
              <span className="font-medium">Música de fondo</span>
              <span className="text-zinc-500 truncate flex-1">{music?.name || "Ninguna"}</span>
              <label className={`${btn} cursor-pointer`}>
                <Upload size={12} /> {music ? "Cambiar" : "Subir"}
                <input
                  type="file"
                  accept="audio/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) patch({ music: { name: f.name, blob: f } });
                    e.target.value = "";
                  }}
                />
              </label>
              {music && (
                <button className={btn} onClick={() => patch({ music: null })} aria-label="Quitar música">
                  <X size={12} />
                </button>
              )}
            </div>
            {music && (
              <div className="flex items-center gap-2 text-xs text-zinc-400">
                Volumen
                <input
                  type="range"
                  min="0"
                  max="0.6"
                  step="0.01"
                  value={musicVolume}
                  onChange={(e) => patch({ musicVolume: Number(e.target.value) })}
                  className="flex-1"
                />
                {Math.round(musicVolume * 100)}%
              </div>
            )}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-400 shrink-0">Pantalla final</span>
              <input
                value={endTitle}
                onChange={(e) => patch({ endTitle: e.target.value })}
                maxLength={60}
                className="flex-1 rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 focus:outline-none focus:border-cyan-600"
              />
            </div>
          </div>
        </div>

        {/* ---------- Panel derecho ---------- */}
        <div className="space-y-3 xl:sticky xl:top-0 self-start">
          <div className="rounded-lg border border-[#232326] bg-[#141416] p-3 space-y-3">
            <div className="flex flex-wrap gap-4">
              <div>
                <div className="text-[11px] text-zinc-500 mb-1">Formato</div>
                <div className="flex gap-1.5 flex-wrap">
                  {Object.entries(FORMATS).map(([key, f]) => (
                    <button
                      key={key}
                      disabled={mode !== "idle"}
                      onClick={() => patch({ format: key })}
                      className={`${btn} ${format === key ? "!border-cyan-500 !text-cyan-300" : ""}`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-500 mb-1">Estilo visual</div>
                <div className="flex gap-1.5 flex-wrap">
                  {Object.entries(STYLES).map(([key, st]) => (
                    <button
                      key={key}
                      disabled={mode !== "idle"}
                      onClick={() => patch({ style: key })}
                      className={`${btn} ${style === key ? "!border-cyan-500 !text-cyan-300" : ""}`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#232326] bg-black p-2 flex justify-center relative">
            <canvas
              ref={canvasRef}
              width={FORMATS[format].w}
              height={FORMATS[format].h}
              className="max-w-full rounded"
              style={{ maxHeight: "62vh", width: "auto", height: "auto" }}
            />
            {!slides.length && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-zinc-500 pointer-events-none">
                La vista previa aparecerá aquí
              </div>
            )}
          </div>

          <div className="h-1.5 rounded bg-[#232326] overflow-hidden">
            <div className="h-full bg-cyan-500" style={{ width: `${progress * 100}%` }} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {mode === "idle" ? (
              <button className={btnPrimary} onClick={() => startPlayback(false)} disabled={!slides.length}>
                <Play size={13} /> Reproducir
              </button>
            ) : (
              <button className={btn} onClick={stopPlayback}>
                <Square size={13} /> Detener
              </button>
            )}
            <button
              className={btn}
              onClick={() => startPlayback(true)}
              disabled={!slides.length || mode !== "idle"}
            >
              {mode === "exporting" ? (
                <Loader2 size={13} className="animate-spin" />
              ) : (
                <Download size={13} />
              )}
              {mode === "exporting" ? "Exportando…" : "Exportar video"}
            </button>
            <span className="text-xs text-zinc-500">
              Duración total ≈ {totalSecs} s · {slides.length} diapositiva(s)
            </span>
          </div>
          <p className="text-[11px] text-zinc-500">
            La exportación se graba en tiempo real: deja esta pestaña visible hasta que termine y se
            descargue el archivo ({pickRecorderMime()?.startsWith("video/mp4") ? "MP4" : "WebM"} en este navegador).
          </p>
        </div>
      </div>
    </div>
  );
};

export default VideoStudio;
