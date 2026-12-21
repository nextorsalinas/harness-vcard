import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Video,
  Film,
  Image as ImageIcon,
  GripVertical,
  Plus,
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
  Scissors,
  Pause,
  SkipBack,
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

const uid = () => `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
const fmtDur = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}` : `${s.toFixed(1)} s`);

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

// Proyectos guardados con la versión anterior (solo imágenes) se adaptan al modelo de clips.
const normalizeClip = (s) => ({
  kind: "image",
  mediaDurationS: 0,
  manualDurationS: null,
  trimStartS: 0,
  trimEndS: null,
  thumb: null,
  ...s,
  blob: s.blob || s.imageBlob || null,
  imageBlob: undefined,
});

function once(target, event, ms = 8000) {
  return new Promise((resolve, reject) => {
    const to = setTimeout(() => {
      target.removeEventListener(event, ok);
      reject(new Error("timeout"));
    }, ms);
    const ok = () => {
      clearTimeout(to);
      resolve();
    };
    target.addEventListener(event, ok, { once: true });
  });
}

async function probeAudio(file) {
  const url = URL.createObjectURL(file);
  try {
    const a = document.createElement("audio");
    a.preload = "metadata";
    a.src = url;
    await once(a, "loadedmetadata");
    if (!Number.isFinite(a.duration) || a.duration <= 0) throw new Error("duración inválida");
    return a.duration;
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Lee duración y una miniatura del primer cuadro de un video.
async function probeVideo(file) {
  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement("video");
    v.muted = true;
    v.preload = "metadata";
    v.src = url;
    await once(v, "loadedmetadata");
    const duration = v.duration;
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("duración inválida");
    v.currentTime = Math.min(0.1, duration / 2);
    await once(v, "seeked");
    const c = document.createElement("canvas");
    const ratio = v.videoWidth / v.videoHeight || 16 / 9;
    c.width = 160;
    c.height = Math.round(160 / ratio);
    c.getContext("2d").drawImage(v, 0, 0, c.width, c.height);
    return { duration, thumb: c.toDataURL("image/jpeg", 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function seekVideo(v, time) {
  return new Promise((resolve) => {
    if (Math.abs(v.currentTime - time) < 0.03) return resolve();
    const done = () => {
      v.removeEventListener("seeked", done);
      clearTimeout(to);
      resolve();
    };
    const to = setTimeout(done, 1200);
    v.addEventListener("seeked", done);
    try {
      v.currentTime = time;
    } catch {
      done();
    }
  });
}

const TRACK_LABEL_W = 64;
const MIN_TIMELINE_S = 20;

// Línea de tiempo: regla, cabezal, pista de clips (recortables y reordenables),
// pista de voz y pista de música.
const Timeline = ({
  clips,
  timeline,
  cacheRef,
  music,
  headT,
  zoom,
  selectedId,
  playing,
  draggingId,
  onSeek,
  onSelect,
  onTrim,
  onReorder,
  onDragStart,
  onDragEnd,
}) => {
  const total = timeline.total;
  // La línea de tiempo siempre muestra al menos 20 s, aunque no haya clips.
  const span = Math.max(total, MIN_TIMELINE_S);
  const scrollRef = useRef(null);
  const innerRef = useRef(null);
  const [trimming, setTrimming] = useState(false);
  // Ancho disponible: con zoom 100 % todo el tramo (mín. 20 s) ocupa exactamente el ancho de la línea.
  const [cw, setCw] = useState(900);
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setCw(el.clientWidth));
    ro.observe(el);
    setCw(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const fitPps = Math.max(4, (cw - TRACK_LABEL_W - 2) / span);
  const pps = fitPps * (zoom / 100);
  const width = Math.ceil(span * pps);
  const step = [1, 2, 5, 10, 15, 30, 60, 120].find((s) => s * pps >= 56) || 120;
  const ticks = [];
  for (let t = 0; t <= span; t += step) ticks.push(t);

  const timeFromX = (clientX) => {
    const r = innerRef.current.getBoundingClientRect();
    return Math.min(Math.max(0, (clientX - r.left) / pps), total);
  };

  const startScrub = (e) => {
    e.preventDefault();
    onSeek(timeFromX(e.clientX));
    const move = (ev) => onSeek(timeFromX(ev.clientX));
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const startTrim = (e, it, clip, edge) => {
    e.preventDefault();
    e.stopPropagation();
    const x0 = e.clientX;
    const base = edge === "left" ? it.srcStart : clip.kind === "video" ? it.srcVisible : it.dur;
    setTrimming(true);
    const move = (ev) => onTrim(clip.id, edge, base + (ev.clientX - x0) / pps);
    const up = () => {
      setTrimming(false);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  // Durante la reproducción, el área visible sigue al cabezal.
  useEffect(() => {
    const sc = scrollRef.current;
    if (!playing || !sc) return;
    const x = headT * pps;
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 40) sc.scrollLeft = Math.max(0, x - 40);
  }, [headT, playing, pps]);

  const rowStyle = { height: 35 }; // 30 % más bajo que antes (50 px)
  const label = "absolute left-0 top-0 bottom-0 flex items-center px-2 text-[11px] font-semibold uppercase tracking-wide text-cyan-300 bg-[#101012] z-10 border-r border-[#232326]";

  return (
    <div className="rounded-lg border border-[#232326] bg-[#101012] overflow-hidden">
      <div
        ref={scrollRef}
        className="overflow-x-auto no-scrollbar relative"
        onWheel={(e) => {
          // Con zoom, la rueda del ratón desplaza la línea de tiempo en horizontal (sin barra visible).
          if (zoom > 100 && scrollRef.current && Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            scrollRef.current.scrollLeft += e.deltaY;
          }
        }}
      >
        <div style={{ width: width + TRACK_LABEL_W }} className="relative">
          {/* Regla */}
          <div className="relative h-6 border-b border-[#232326] cursor-pointer select-none" style={{ marginLeft: TRACK_LABEL_W }} onPointerDown={startScrub}>
            {ticks.map((t) => (
              <div key={t} className="absolute top-0 bottom-0 border-l border-[#2c2c31] pl-1 text-[10px] text-zinc-500" style={{ left: t * pps }}>
                {t >= 60 ? `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}` : `${t}s`}
              </div>
            ))}
          </div>

          <div ref={innerRef} className="relative" style={{ marginLeft: TRACK_LABEL_W, width }}>
            {/* Pista de clips */}
            <div className="relative border-b border-[#1c1c1f]" style={rowStyle} onPointerDown={startScrub}>
              <div className={label} style={{ left: -TRACK_LABEL_W, width: TRACK_LABEL_W }}>Clips</div>
              {timeline.items.map((it, i) => {
                const c = clips[i];
                if (!c) return null;
                const sel = selectedId === c.id;
                return (
                  <div
                    key={c.id}
                    draggable={!playing && !trimming}
                    onDragStart={(e) => {
                      onDragStart(c.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", c.id);
                    }}
                    onDragEnd={onDragEnd}
                    onDragOver={(e) => draggingId && e.preventDefault()}
                    onDrop={(e) => {
                      if (!draggingId) return;
                      e.preventDefault();
                      onReorder(draggingId, c.id);
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      onSelect(c.id);
                      onSeek(timeFromX(e.clientX));
                    }}
                    title={`${c.name} · arrastra para reordenar; usa los bordes para recortar`}
                    className={`absolute top-1 bottom-1 rounded overflow-hidden border flex items-center gap-1.5 px-1.5 cursor-grab ${
                      c.kind === "video" ? "bg-[#12303a]" : c.kind === "audio" ? "bg-[#183326]" : "bg-[#2a2440]"
                    } ${sel ? "border-cyan-400" : "border-[#3a3a40]"} ${draggingId === c.id ? "opacity-40" : ""}`}
                    style={{ left: it.start * pps, width: Math.max(8, it.dur * pps - 2) }}
                  >
                    {c.kind === "video" && (
                      <div
                        onPointerDown={(e) => startTrim(e, it, c, "left")}
                        className="absolute left-0 top-0 bottom-0 w-2 cursor-ew-resize bg-cyan-400/40 hover:bg-cyan-400/80"
                      />
                    )}
                    <span className="pointer-events-none flex items-center gap-1 text-[10px] text-zinc-200 truncate pl-1.5">
                      {c.kind === "video" ? <Film size={10} /> : c.kind === "audio" ? <Music size={10} /> : <ImageIcon size={10} />}
                      <span className="truncate">{c.name}</span>
                    </span>
                    {c.kind === "video" && it.dur > it.srcVisible + 0.05 && (
                      <div
                        className="absolute top-0 bottom-0 bg-black/40 pointer-events-none"
                        style={{ left: it.srcVisible * pps, right: 0 }}
                        title="Último cuadro congelado mientras termina la voz"
                      />
                    )}
                    <div
                      onPointerDown={(e) => startTrim(e, it, c, "right")}
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-cyan-400/40 hover:bg-cyan-400/80"
                    />
                  </div>
                );
              })}
              {clips.length > 0 && (
                <div
                  className="absolute top-1 bottom-1 rounded border border-dashed border-[#3a3a40] flex items-center justify-center text-[10px] text-zinc-500 pointer-events-none"
                  style={{ left: timeline.endStart * pps, width: Math.max(8, (total - timeline.endStart) * pps - 2) }}
                >
                  Final
                </div>
              )}
            </div>

            {/* Pista de voz */}
            <div className="relative border-b border-[#1c1c1f]" style={rowStyle} onPointerDown={startScrub}>
              <div className={label} style={{ left: -TRACK_LABEL_W, width: TRACK_LABEL_W }}>Voz</div>
              {timeline.items.map((it, i) => {
                const c = clips[i];
                const dur = c && cacheRef.current.get(c.id)?.buffer?.duration;
                if (!dur) return null;
                return (
                  <div
                    key={c.id}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      onSelect(c.id);
                      onSeek(timeFromX(e.clientX));
                    }}
                    className="absolute top-1 bottom-1 rounded bg-emerald-900/60 border border-emerald-700/70 text-[10px] text-emerald-200 px-1.5 flex items-center truncate cursor-pointer"
                    style={{ left: it.audioStart * pps, width: Math.max(6, dur * pps - 1) }}
                    title={c.script}
                  >
                    <span className="truncate">{c.script || "Audio"}</span>
                  </div>
                );
              })}
            </div>

            {/* Pista de música */}
            <div className="relative" style={rowStyle} onPointerDown={startScrub}>
              <div className={label} style={{ left: -TRACK_LABEL_W, width: TRACK_LABEL_W }}>Música</div>
              {music && clips.length > 0 && (
                <div
                  className="absolute top-1 bottom-1 rounded bg-amber-900/50 border border-amber-700/60 text-[10px] text-amber-200 px-1.5 flex items-center truncate pointer-events-none"
                  style={{ left: 0, width: Math.max(6, total * pps - 1) }}
                >
                  <Music size={10} className="mr-1 shrink-0" /> <span className="truncate">{music.name}</span>
                </div>
              )}
            </div>

            {/* Cabezal */}
            <div className="absolute top-0 bottom-0 w-px bg-red-500 pointer-events-none z-20" style={{ left: headT * pps }}>
              <div className="absolute -top-1 -left-1 w-2 h-2 bg-red-500 rotate-45" />
            </div>
          </div>
          <div className="absolute top-0 left-0 z-10 bg-[#101012] border-r border-b border-[#232326] h-6 flex items-center px-2 text-[10px] text-zinc-500" style={{ width: TRACK_LABEL_W }}>
            {headT.toFixed(1)}s
          </div>
        </div>
      </div>
    </div>
  );
};

const Thumb = ({ clip }) => {
  const url = useMemo(
    () => (clip.kind === "image" && clip.blob ? URL.createObjectURL(clip.blob) : null),
    [clip.kind, clip.blob]
  );
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  const src = clip.kind === "video" ? clip.thumb : url;
  return src ? (
    <img src={src} alt="" className="w-16 h-10 object-cover rounded border border-[#27272A] shrink-0" />
  ) : (
    <div className="w-16 h-10 bg-[#27272A] rounded shrink-0" />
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
  const [busy, setBusy] = useState({}); // { [clipId|"all"|"script"|"adding"]: true }
  const [error, setError] = useState("");
  const [assetsTick, setAssetsTick] = useState(0);
  const [cursorTick, setCursorTick] = useState(0);
  const [mode, setMode] = useState("idle"); // idle | playing | exporting
  const [progress, setProgress] = useState(0);
  const [headT, setHeadT] = useState(0.8);
  const [zoom, setZoom] = useState(100); // % de zoom: 100 = la línea de tiempo se ajusta al ancho disponible
  const headRef = useRef(0.8);
  const [paused, setPaused] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [draggingId, setDraggingId] = useState(null);
  const [overId, setOverId] = useState(null);

  const canvasRef = useRef(null);
  const audioCtxRef = useRef(null);
  // clipId -> { mediaBlob, media (ImageBitmap | HTMLVideoElement), url, audioBlob, buffer }
  const cacheRef = useRef(new Map());
  const musicRef = useRef({ blob: null, buffer: null });
  const playRef = useRef(null);
  const cursorRef = useRef(0.8);

  const { slides: clips, format, style, voice, topic, endTitle, music, musicVolume } = project;
  const imageFit = project.imageFit || "fit";
  const imageScale = project.imageScale || 100;
  const transition = project.transition || "fade";
  const motion = !!project.motion;
  const patch = useCallback((p) => setProject((prev) => ({ ...prev, ...p })), []);
  const patchClip = useCallback(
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
      const slides = p.slides.map(normalizeClip);
      // Versión 2: la pantalla final vacía es el valor por defecto (se limpia el "Gracias" antiguo).
      const migrated = p.endTitleV >= 2 ? p : { ...p, endTitle: p.endTitle === "Gracias" ? "" : p.endTitle, endTitleV: 2 };
      setProject({ ...migrated, slides });
      setSelectedId(slides[0]?.id || null);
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

  // ---- Decodificación de imágenes, videos y audios (caché por Blob) ----
  useEffect(() => {
    let alive = true;
    const cache = cacheRef.current;
    const ids = new Set(clips.map((s) => s.id));
    for (const [k, entry] of cache.entries()) {
      if (!ids.has(k)) {
        entry.media?.close?.();
        if (entry.url) URL.revokeObjectURL(entry.url);
        cache.delete(k);
      }
    }
    (async () => {
      let changed = false;
      for (const s of clips) {
        const entry = cache.get(s.id) || {};
        if (s.kind !== "audio" && s.blob && entry.mediaBlob !== s.blob) {
          try {
            if (entry.url) URL.revokeObjectURL(entry.url);
            entry.media?.close?.();
            if (s.kind === "video") {
              const url = URL.createObjectURL(s.blob);
              const v = document.createElement("video");
              v.muted = true; // el audio original no se mezcla (solo voz y música)
              v.playsInline = true;
              v.preload = "auto";
              v.src = url;
              await once(v, "loadeddata", 15000);
              entry.url = url;
              entry.media = v;
            } else {
              entry.url = null;
              entry.media = await createImageBitmap(s.blob);
            }
            entry.mediaBlob = s.blob;
            changed = true;
          } catch {
            entry.media = null;
            setError(`No se pudo leer "${s.name}".`);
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
            setError(`No se pudo leer el audio de "${s.name}".`);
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
  }, [clips, music]);

  // ---- Línea de tiempo ----
  const timeline = useMemo(
    () =>
      buildTimeline(
        clips.map((s) => ({
          kind: s.kind,
          script: s.script,
          words: s.words,
          audioDurationS: cacheRef.current.get(s.id)?.buffer?.duration || 0,
          mediaDurationS: s.mediaDurationS,
          manualDurationS: s.manualDurationS,
          trimStartS: s.trimStartS,
          trimEndS: s.trimEndS,
        }))
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clips, assetsTick]
  );

  const assetsForDraw = useCallback(
    () => ({ images: clips.map((s) => cacheRef.current.get(s.id)?.media || null) }),
    [clips]
  );

  const drawAt = useCallback(
    (t) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      drawFrame(canvas.getContext("2d"), t, timeline, assetsForDraw(), {
        format,
        styleKey: style,
        endTitle,
        fit: imageFit,
        scale: imageScale,
        transition,
        motion,
      });
    },
    [timeline, assetsForDraw, format, style, endTitle, imageFit, imageScale, transition, motion]
  );

  // Fotograma estático cuando no se está reproduciendo (busca el cuadro en los videos).
  useEffect(() => {
    if (mode !== "idle") return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    let alive = true;
    const f = FORMATS[format] || FORMATS.horizontal;
    if (canvas.width !== f.w) canvas.width = f.w;
    if (canvas.height !== f.h) canvas.height = f.h;

    const t = Math.max(cursorRef.current, 0.95);
    const idx = timeline.items.findIndex((it) => t >= it.start && t < it.start + it.dur);
    const clip = clips[idx];
    const v = clip?.kind === "video" ? cacheRef.current.get(clip.id)?.media : null;
    if (v && v.readyState >= 1) {
      const it = timeline.items[idx];
      const local = Math.min(t - it.start, it.srcVisible);
      seekVideo(v, Math.min(it.srcStart + local, Math.max(0, (v.duration || 0) - 0.05))).then(() => {
        if (alive) drawAt(t);
      });
    } else {
      drawAt(t);
    }
    return () => {
      alive = false;
    };
  }, [mode, drawAt, format, assetsTick, cursorTick, timeline, clips]);

  // Limpieza al salir de la vista.
  useEffect(() => () => stopPlayback(), []); // eslint-disable-line react-hooks/exhaustive-deps

  function pauseAllVideos() {
    for (const entry of cacheRef.current.values()) {
      if (entry.media && typeof entry.media.pause === "function") entry.media.pause();
    }
  }

  // Mantiene los <video> sincronizados con el reloj de audio durante la reproducción.
  function syncVideos(t, tl) {
    const idx = tl.items.findIndex((it) => t >= it.start && t < it.start + it.dur);
    clips.forEach((s, i) => {
      if (s.kind !== "video") return;
      const v = cacheRef.current.get(s.id)?.media;
      if (!v) return;
      if (i === idx) {
        const it = tl.items[i];
        const rel = t - it.start;
        const local = it.srcStart + rel;
        if (rel < it.srcVisible && local < (v.duration || 0) - 0.03) {
          if (v.paused) {
            try {
              v.currentTime = local;
            } catch {
              /* aún sin metadatos */
            }
            v.play().catch(() => {});
          } else if (Math.abs(v.currentTime - local) > 0.4) {
            v.currentTime = local;
          }
        } else if (!v.paused) {
          v.pause();
        }
      } else if (!v.paused) {
        v.pause();
      }
    });
  }

  function stopPlayback() {
    const p = playRef.current;
    pauseAllVideos();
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
    cursorRef.current = Math.max(0.8, headRef.current);
    setPaused(false);
    setMode("idle");
    setProgress(0);
  }

  // Pausa / continúa la reproducción (no aplica a la exportación).
  function togglePause() {
    const p = playRef.current;
    if (!p || p.recorder) return;
    const actx = getAudioCtx();
    if (p.paused) {
      p.paused = false;
      setPaused(false);
      actx.resume();
    } else {
      p.paused = true;
      setPaused(true);
      actx.suspend();
      pauseAllVideos();
    }
  }

  async function startPlayback(record) {
    if (!clips.length) return;
    stopPlayback();
    setError("");
    const canvas = canvasRef.current;
    const f = FORMATS[format] || FORMATS.horizontal;
    canvas.width = f.w;
    canvas.height = f.h;

    const actx = getAudioCtx();
    await actx.resume();

    const tl = timeline;
    // Al reproducir (no al exportar) se arranca desde el cabezal si no está al inicio.
    const off = !record && cursorRef.current > 0.85 && cursorRef.current < tl.total - 0.3 ? cursorRef.current : 0;
    const now = actx.currentTime + 0.25;
    const t0 = now - off;
    const dest = record ? actx.createMediaStreamDestination() : null;
    const out = record ? dest : actx.destination;
    const sources = [];

    tl.items.forEach((it, i) => {
      const buf = cacheRef.current.get(clips[i].id)?.buffer;
      if (!buf) return;
      if (it.audioStart + buf.duration <= off) return;
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.connect(out);
      if (it.audioStart >= off) src.start(t0 + it.audioStart);
      else src.start(now, off - it.audioStart);
      sources.push(src);
    });

    const mBuf = musicRef.current.buffer;
    if (mBuf) {
      const src = actx.createBufferSource();
      src.buffer = mBuf;
      src.loop = true;
      const gain = actx.createGain();
      gain.gain.setValueAtTime(musicVolume, now);
      gain.gain.setValueAtTime(musicVolume, t0 + Math.max(off, tl.total - 1.5));
      gain.gain.linearRampToValueAtTime(0, t0 + tl.total);
      src.connect(gain);
      gain.connect(out);
      src.start(now, off % mBuf.duration);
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

    const state = { raf: 0, sources, recorder, paused: false };
    playRef.current = state;
    setMode(record ? "exporting" : "playing");

    const loop = () => {
      if (playRef.current !== state) return;
      if (state.paused) {
        state.raf = requestAnimationFrame(loop);
        return;
      }
      const t = Math.max(off, actx.currentTime - t0);
      syncVideos(t, tl);
      drawAt(t);
      headRef.current = Math.min(t, tl.total);
      setHeadT(headRef.current);
      setProgress(Math.min(1, t / tl.total));
      if (t >= tl.total + 0.2) {
        if (recorder && recorder.state !== "inactive") recorder.stop();
        playRef.current = null;
        pauseAllVideos();
        sources.forEach((s) => {
          try {
            s.stop();
          } catch {
            /* noop */
          }
        });
        cursorRef.current = 0.8;
        headRef.current = 0.8;
        setHeadT(0.8);
        setMode("idle");
        setProgress(0);
        return;
      }
      state.raf = requestAnimationFrame(loop);
    };
    state.raf = requestAnimationFrame(loop);
  }

  // ---- Clips: agregar, quitar, ordenar ----
  const addFiles = async (fileList) => {
    const files = Array.from(fileList || [])
      .filter((f) => /^(image|video|audio)\//.test(f.type))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) {
      if (fileList?.length) setError("Solo se admiten imágenes, videos y audios.");
      return;
    }
    setBusyKey("adding", true);
    setError("");
    const news = [];
    for (const f of files) {
      const base = {
        id: uid(),
        name: f.name,
        blob: f,
        script: "",
        audioBlob: null,
        audioSource: null,
        audioScript: "",
        words: [],
        manualDurationS: null,
        trimStartS: 0,
        trimEndS: null,
      };
      if (f.type.startsWith("audio/")) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const duration = await probeAudio(f);
          news.push({ ...base, kind: "audio", mediaDurationS: duration, thumb: null, audioBlob: f, audioSource: "manual" });
        } catch {
          setError(`No se pudo leer el audio "${f.name}".`);
        }
      } else if (f.type.startsWith("video/")) {
        try {
          // eslint-disable-next-line no-await-in-loop
          const { duration, thumb } = await probeVideo(f);
          news.push({ ...base, kind: "video", mediaDurationS: duration, thumb });
        } catch {
          setError(`No se pudo leer el video "${f.name}". Prueba con MP4 (H.264) o WebM.`);
        }
      } else {
        news.push({ ...base, kind: "image", mediaDurationS: 0, thumb: null });
      }
    }
    if (news.length) {
      setProject((prev) => ({ ...prev, slides: [...prev.slides, ...news] }));
      setSelectedId((cur) => cur || news[0].id);
    }
    setBusyKey("adding", false);
  };

  const removeClip = (id) => {
    setProject((prev) => ({ ...prev, slides: prev.slides.filter((s) => s.id !== id) }));
    if (selectedId === id) setSelectedId(null);
  };

  const moveClip = (id, dir) =>
    setProject((prev) => {
      const i = prev.slides.findIndex((s) => s.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= prev.slides.length) return prev;
      const arr = [...prev.slides];
      [arr[i], arr[j]] = [arr[j], arr[i]];
      return { ...prev, slides: arr };
    });

  // Arrastrar y soltar: mueve el clip arrastrado a la posición del clip sobre el que se suelta.
  const reorder = (fromId, toId) => {
    if (!fromId || !toId || fromId === toId) return;
    setProject((prev) => {
      const arr = [...prev.slides];
      const from = arr.findIndex((s) => s.id === fromId);
      const to = arr.findIndex((s) => s.id === toId);
      if (from < 0 || to < 0) return prev;
      arr.splice(to, 0, arr.splice(from, 1)[0]);
      return { ...prev, slides: arr };
    });
  };

  const selectClip = (id) => {
    setSelectedId(id);
    if (mode !== "idle") return;
    const idx = clips.findIndex((s) => s.id === id);
    const it = timeline.items[idx];
    if (it) seekTo(it.start + Math.min(0.8, it.dur / 2));
  };

  // Mueve el cabezal (detiene la reproducción si estaba activa).
  const seekTo = (t) => {
    if (playRef.current) stopPlayback();
    const v = Math.min(Math.max(0, t), timeline.total);
    cursorRef.current = v;
    headRef.current = v;
    setHeadT(v);
    setCursorTick((n) => n + 1);
  };

  // Recorte desde la línea de tiempo. Video: 'left' = nuevo inicio, 'right' = nueva longitud.
  // Imagen: 'right' = nueva duración.
  const trimClip = (id, edge, v) =>
    setProject((prev) => ({
      ...prev,
      slides: prev.slides.map((s) => {
        if (s.id !== id) return s;
        if (s.kind !== "video") {
          return edge === "right" ? { ...s, manualDurationS: Math.max(1, Math.round(v * 10) / 10) } : s;
        }
        const full = s.mediaDurationS || 0;
        let start = s.trimStartS || 0;
        let end = s.trimEndS > 0 ? Math.min(s.trimEndS, full) : full;
        if (edge === "left") start = Math.min(Math.max(0, v), end - 0.3);
        else end = Math.min(Math.max(start + v, start + 0.3), full);
        return { ...s, trimStartS: Math.round(start * 100) / 100, trimEndS: Math.round(end * 100) / 100 };
      }),
    }));

  // Divide el clip bajo el cabezal en dos. La voz y el diálogo se quedan en la primera parte.
  const splitAtHead = () => {
    const t = headRef.current;
    const idx = timeline.items.findIndex((it) => t >= it.start && t < it.start + it.dur);
    const it = timeline.items[idx];
    const s = clips[idx];
    if (!it || !s) {
      setError("Coloca el cabezal dentro de un clip para dividirlo.");
      return;
    }
    if (s.kind === "audio") {
      setError("Los clips de audio no se pueden dividir.");
      return;
    }
    const rel = t - it.start;
    if (rel < 0.3 || it.dur - rel < 0.3) {
      setError("Mueve el cabezal al menos 0.3 s lejos de los bordes del clip.");
      return;
    }
    setError("");
    const blank = { script: "", audioBlob: null, audioSource: null, audioScript: "", words: [] };
    let first;
    let second;
    if (s.kind === "video") {
      const full = s.mediaDurationS || 0;
      const end = s.trimEndS > 0 ? Math.min(s.trimEndS, full) : full;
      const cut = it.srcStart + Math.min(rel, it.srcVisible);
      if (cut >= end - 0.3) {
        setError("El cabezal está en la parte congelada del clip; muévelo antes.");
        return;
      }
      first = { ...s, trimStartS: it.srcStart, trimEndS: cut };
      second = { ...s, ...blank, id: uid(), name: `${s.name} (2)`, trimStartS: cut, trimEndS: end };
    } else {
      first = { ...s, manualDurationS: Math.round(rel * 10) / 10 };
      second = { ...s, ...blank, id: uid(), name: `${s.name} (2)`, manualDurationS: Math.max(1, Math.round((it.dur - rel) * 10) / 10) };
    }
    setProject((prev) => {
      const arr = [...prev.slides];
      const i = arr.findIndex((x) => x.id === s.id);
      if (i < 0) return prev;
      arr.splice(i, 1, first, second);
      return { ...prev, slides: arr };
    });
    setSelectedId(second.id);
  };

  // ---- Voz ----
  const generateVoice = async (id) => {
    const s = clips.find((x) => x.id === id);
    if (!s || !s.script.trim()) {
      setError("Escribe el diálogo del clip antes de generar la voz.");
      return false;
    }
    setBusyKey(id, true);
    setError("");
    try {
      const data = await postJson("/api/tts", { text: s.script, voice, rate: (s.voiceRate || 0) / 100 });
      patchClip(id, {
        audioBlob: base64ToBlob(data.audioBase64, data.mime || "audio/mpeg"),
        audioSource: "tts",
        audioScript: s.script,
        audioRate: s.voiceRate || 0,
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
    for (const s of clips) {
      if (!s.script.trim()) continue;
      const stale = s.audioSource === "tts" && (s.audioScript !== s.script || (s.audioRate || 0) !== (s.voiceRate || 0));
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
    patchClip(id, { audioBlob: file, audioSource: "manual", audioScript: "", words: [] });
  };

  const removeAudio = (id) =>
    patchClip(id, { audioBlob: null, audioSource: null, audioScript: "", words: [] });

  // ---- Guion con IA ----
  const aiScript = async () => {
    if (!clips.length) {
      setError("Primero agrega los clips para saber cuántos diálogos redactar.");
      return;
    }
    const visual = clips.filter((s) => s.kind !== "audio");
    if (!visual.length) {
      setError("Agrega imágenes o videos para redactar sus diálogos.");
      return;
    }
    setBusyKey("script", true);
    setError("");
    try {
      const data = await postJson("/api/video-script", {
        topic,
        slideCount: visual.length,
        existing: visual.map((s) => s.script),
      });
      const idxOf = new Map(visual.map((s, i) => [s.id, i]));
      setProject((prev) => ({
        ...prev,
        slides: prev.slides.map((s) => {
          const i = idxOf.get(s.id);
          return i !== undefined && data.slides?.[i] ? { ...s, script: data.slides[i] } : s;
        }),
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
    for (const entry of cacheRef.current.values()) {
      entry.media?.close?.();
      if (entry.url) URL.revokeObjectURL(entry.url);
    }
    cacheRef.current.clear();
    musicRef.current = { blob: null, buffer: null };
    setProject({ ...EMPTY_PROJECT });
    setSelectedId(null);
    cursorRef.current = 0.8;
  };

  const totalSecs = timeline.total;
  const anyBusy = Object.keys(busy).some((k) => k !== "adding");
  const missingVoice = clips.filter((s) => s.script.trim() && !s.audioBlob).length;
  const hasVideo = clips.some((s) => s.kind === "video");

  if (!loaded) {
    return (
      <div className="flex items-center justify-center h-64 text-zinc-400">
        <Loader2 className="animate-spin mr-2" size={18} /> Cargando proyecto…
      </div>
    );
  }

  return (
    <div className="lg:h-[calc(100vh-3rem)] lg:flex lg:flex-col text-zinc-200">

      {error && (
        <div className="mb-3 flex items-start justify-between gap-3 rounded-md border border-red-900/60 bg-red-950/40 px-3 py-2 text-xs text-red-300">
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Cerrar">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Línea de tiempo + controles de reproducción, al inicio de la pantalla */}
      <div className="mb-3 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs font-medium text-zinc-300">Línea de tiempo</span>
            <button className={btn} onClick={splitAtHead} disabled={!clips.length || mode !== "idle"} title="Divide el clip bajo el cabezal">
              <Scissors size={13} /> Dividir
            </button>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
              Zoom
              <input type="range" min="100" max="800" step="10" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="w-24" />
            </label>
            <span className="text-xs text-zinc-500">
              {fmtDur(totalSecs)} · {clips.length} clip(s)
            </span>
          </div>
          <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-[#27272A] bg-[#141416] p-1">
            <button
              className="p-2 rounded-md text-cyan-300 hover:bg-[#1f2a2e] disabled:opacity-40"
              onClick={() => (mode === "idle" ? startPlayback(false) : togglePause())}
              disabled={!clips.length || mode === "exporting"}
              title={mode === "playing" && !paused ? "Pausar" : "Reproducir"}
              aria-label={mode === "playing" && !paused ? "Pausar" : "Reproducir"}
            >
              {mode === "playing" && !paused ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button
              className="p-2 rounded-md text-zinc-300 hover:bg-[#1f1f23] disabled:opacity-40"
              onClick={() => seekTo(0)}
              disabled={!clips.length}
              title="Volver al inicio"
              aria-label="Volver al inicio"
            >
              <SkipBack size={16} />
            </button>
            <button
              className="p-2 rounded-md text-zinc-300 hover:bg-[#1f1f23] disabled:opacity-40"
              onClick={() => startPlayback(true)}
              disabled={!clips.length || mode !== "idle"}
              title="Exportar video"
              aria-label="Exportar video"
            >
              {mode === "exporting" ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
            </button>
          </div>
          <button className={btn} onClick={resetProject}>
            <RotateCcw size={13} /> Nuevo proyecto
          </button>
          <span className="text-[11px] text-zinc-500">
            {saveState === "guardando" && "Guardando…"}
            {saveState === "guardado" && "Guardado"}
            {saveState === "error" && <span className="text-amber-400">No se pudo guardar</span>}
          </span>
          </div>
        </div>
        <Timeline
          clips={clips}
          timeline={timeline}
          cacheRef={cacheRef}
          music={music}
          headT={headT}
          zoom={zoom}
          selectedId={selectedId}
          playing={mode !== "idle"}
          draggingId={draggingId}
          onSeek={seekTo}
          onSelect={setSelectedId}
          onTrim={trimClip}
          onReorder={(from, to) => {
            reorder(from, to);
            setDraggingId(null);
            setOverId(null);
          }}
          onDragStart={setDraggingId}
          onDragEnd={() => {
            setDraggingId(null);
            setOverId(null);
          }}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,24%)_minmax(0,1fr)_minmax(300px,26%)] gap-3 lg:flex-1 lg:min-h-0">
        {/* ---------- Panel 1: archivos y navegador de clips ---------- */}
        <div className="rounded-xl border border-[#232326] bg-[#101012] p-3 flex flex-col gap-2.5 lg:min-h-0 min-h-[320px]">
          <div
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setDragOver(true);
              }
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              if (!e.dataTransfer.files?.length) return;
              e.preventDefault();
              setDragOver(false);
              addFiles(e.dataTransfer.files);
            }}
            className={`rounded-lg border border-dashed p-4 text-center text-xs transition-colors ${
              dragOver ? "border-cyan-400 bg-cyan-950/20" : "border-[#27272A] bg-[#141416]"
            }`}
          >
            <p className="text-zinc-400 mb-2">Arrastra aquí imágenes, videos o audios</p>
            <label className={`${btn} cursor-pointer`}>
              {busy.adding ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
              {busy.adding ? "Leyendo archivos…" : "Agregar clips"}
              <input
                type="file"
                accept="image/*,video/*,audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar space-y-2">

          {/* Lista de clips: solo nombre, tipo y duración */}
          <div className="rounded-lg border border-[#232326] bg-[#141416] divide-y divide-[#1f1f23] overflow-hidden">
            {clips.map((s, i) => {
              const dur = s.kind === "audio" ? cacheRef.current.get(s.id)?.buffer?.duration || s.mediaDurationS : timeline.items[i]?.dur;
              const TypeIcon = s.kind === "video" ? Film : s.kind === "audio" ? Music : ImageIcon;
              const typeLabel = s.kind === "video" ? "Video" : s.kind === "audio" ? "Audio" : "Imagen";
              return (
                <div
                  key={s.id}
                  onClick={() => selectClip(s.id)}
                  onDragOver={(e) => {
                    if (draggingId) {
                      e.preventDefault();
                      if (overId !== s.id) setOverId(s.id);
                    }
                  }}
                  onDrop={(e) => {
                    if (!draggingId) return;
                    e.preventDefault();
                    reorder(draggingId, s.id);
                    setDraggingId(null);
                    setOverId(null);
                  }}
                  className={`flex items-center gap-2 px-2 py-1.5 cursor-pointer text-xs transition-colors ${
                    selectedId === s.id ? "bg-[#16222a]" : "hover:bg-[#18181b]"
                  } ${draggingId === s.id ? "opacity-40" : ""} ${
                    draggingId && overId === s.id && draggingId !== s.id ? "shadow-[inset_0_2px_0_#22d3ee]" : ""
                  }`}
                >
                  <div
                    draggable
                    onDragStart={(e) => {
                      setDraggingId(s.id);
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", s.id);
                      if (e.currentTarget.parentElement) e.dataTransfer.setDragImage(e.currentTarget.parentElement, 20, 10);
                    }}
                    onDragEnd={() => {
                      setDraggingId(null);
                      setOverId(null);
                    }}
                    onClick={(e) => e.stopPropagation()}
                    className="cursor-grab active:cursor-grabbing text-zinc-500 hover:text-zinc-300"
                    title="Arrastra para reordenar"
                  >
                    <GripVertical size={15} />
                  </div>
                  <span className="w-5 text-zinc-500 text-right">{i + 1}</span>
                  <span className="flex-1 min-w-0 truncate" title={s.name}>
                    {s.name}
                  </span>
                  <span className="inline-flex items-center gap-1 w-16 text-zinc-400">
                    <TypeIcon size={12} /> {typeLabel}
                  </span>
                  <span className="w-14 text-right text-zinc-300">{dur ? fmtDur(dur) : "—"}</span>
                  <div className="flex gap-0.5" onClick={(e) => e.stopPropagation()}>
                    <button className="p-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30" onClick={() => moveClip(s.id, -1)} disabled={i === 0} aria-label="Subir">
                      <ArrowUp size={12} />
                    </button>
                    <button className="p-1 text-zinc-400 hover:text-zinc-100 disabled:opacity-30" onClick={() => moveClip(s.id, 1)} disabled={i === clips.length - 1} aria-label="Bajar">
                      <ArrowDown size={12} />
                    </button>
                    <button className="p-1 text-zinc-400 hover:text-red-400" onClick={() => removeClip(s.id)} aria-label="Eliminar">
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {clips.length > 0 && (
            <button
              className={`${btn} w-full justify-center border-dashed`}
              onClick={() => document.getElementById("vs-add-more")?.click()}
            >
              <Plus size={13} /> Agregar más clips
              <input
                id="vs-add-more"
                type="file"
                accept="image/*,video/*,audio/*"
                multiple
                className="hidden"
                onChange={(e) => {
                  addFiles(e.target.files);
                  e.target.value = "";
                }}
              />
            </button>
          )}

          </div>
        </div>

        {/* ---------- Panel 2: vista previa ---------- */}
        <div className="rounded-xl border border-[#232326] bg-[#101012] p-3 flex flex-col gap-2.5 lg:min-h-0 min-h-[420px]">
          <div className="relative flex-1 min-h-[160px] rounded-lg border border-[#232326] bg-black overflow-hidden">
            <canvas
              ref={canvasRef}
              width={FORMATS[format].w}
              height={FORMATS[format].h}
              className="absolute inset-0 m-auto rounded"
              style={{ maxWidth: "100%", maxHeight: "100%" }}
            />
          </div>

              <div className="rounded-lg border border-cyan-900/60 bg-[#101a1e] px-3 py-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-cyan-300">Transición</span>
                <select
                  value={transition}
                  disabled={mode !== "idle"}
                  onChange={(e) => patch({ transition: e.target.value })}
                  className="rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs"
                >
                  <option value="none">Sin transición (corte directo)</option>
                  <option value="fade">Fundido simple</option>
                  <option value="elegant">Elegante (fundido + acercamiento suave)</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
                  <input type="checkbox" checked={motion} disabled={mode !== "idle"} onChange={(e) => patch({ motion: e.target.checked })} />
                  Zoom lento en imágenes
                </label>
                <span className="text-xs font-medium text-cyan-300 ml-2">Tamaño de la imagen</span>
                <div className="flex gap-1.5 flex-wrap items-center">
                  <select
                    value={imageFit}
                    disabled={mode !== "idle"}
                    onChange={(e) => patch({ imageFit: e.target.value })}
                    className="rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs"
                  >
                    <option value="fit">Ajustar al marco</option>
                    <option value="fill">Rellenar el marco (recorta)</option>
                    <option value="full">Pantalla completa</option>
                  </select>
                  <input
                    type="range"
                    min="50"
                    max="120"
                    step="5"
                    value={imageScale}
                    disabled={mode !== "idle"}
                    onChange={(e) => patch({ imageScale: Number(e.target.value) })}
                    className="w-28"
                    aria-label="Escala de la imagen"
                  />
                  <span className="text-[11px] text-zinc-300 w-10">{imageScale}%</span>
                  {(imageFit !== "fit" || imageScale !== 100) && (
                    <button className="text-[11px] text-cyan-400 hover:text-cyan-300" onClick={() => patch({ imageFit: "fit", imageScale: 100 })}>
                      Restablecer
                    </button>
                  )}
                </div>
              </div>


          <div className="h-1.5 rounded bg-[#232326] overflow-hidden">
            <div className="h-full bg-cyan-500" style={{ width: `${progress * 100}%` }} />
          </div>

        </div>

        {/* ---------- Panel 3: formato, estilo y ajustes ---------- */}
        <div className="rounded-xl border border-[#232326] bg-[#101012] p-3 flex flex-col gap-2.5 lg:min-h-0 overflow-y-auto no-scrollbar">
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

          {/* Detalle del clip seleccionado: diálogo y voz */}
          {(() => {
            const s = clips.find((x) => x.id === selectedId);
            if (!s) return null;
            const entry = cacheRef.current.get(s.id);
            const audioDur = entry?.buffer?.duration;
            const stale = s.audioSource === "tts" && (s.audioScript !== s.script || (s.audioRate || 0) !== (s.voiceRate || 0));
            return (
              <div className="rounded-lg border border-[#232326] bg-[#141416] p-3 space-y-2">
                <div className="text-xs font-medium truncate">Clip seleccionado: {s.name}</div>
                {s.kind === "audio" ? (
                  <p className="text-[11px] text-zinc-500">
                    Los clips de audio se reproducen en su turno de la secuencia ({audioDur ? `${audioDur.toFixed(1)} s` : "…"}).
                  </p>
                ) : (
                  <>
                    <textarea
                      value={s.script}
                      onChange={(e) => patchClip(s.id, { script: e.target.value })}
                      rows={3}
                      maxLength={3000}
                      placeholder="Diálogo que se narrará en este clip…"
                      className="w-full rounded-md bg-[#0f0f11] border border-[#27272A] px-2 py-1.5 text-xs focus:outline-none focus:border-cyan-600"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button className={btn} onClick={() => generateVoice(s.id)} disabled={anyBusy || !s.script.trim()}>
                        {busy[s.id] ? <Loader2 size={12} className="animate-spin" /> : <Mic size={12} />}
                        {s.audioBlob ? "Regenerar voz" : "Generar voz"}
                      </button>
                      <label className={`${btn} cursor-pointer`}>
                        <Upload size={12} /> Subir audio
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
                      <span className={`text-[11px] ${s.audioBlob ? (stale ? "text-amber-400" : "text-emerald-400") : "text-zinc-500"}`}>
                        {s.audioBlob
                          ? `${s.audioSource === "manual" ? "Audio propio" : "Voz IA"}${audioDur ? ` · ${audioDur.toFixed(1)} s` : ""}${stale ? " · regenerar" : ""}`
                          : "Sin voz"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                      Velocidad de la voz
                      <input
                        type="range"
                        min="-30"
                        max="60"
                        step="5"
                        value={s.voiceRate || 0}
                        onChange={(e) => patchClip(s.id, { voiceRate: Number(e.target.value) })}
                        className="flex-1"
                      />
                      <span className="w-16 text-right text-zinc-300">
                        {(s.voiceRate || 0) === 0 ? "Normal" : `${s.voiceRate > 0 ? "+" : ""}${s.voiceRate}%`}
                      </span>
                      {(s.voiceRate || 0) !== 0 && (
                        <button className="text-cyan-400 hover:text-cyan-300" onClick={() => patchClip(s.id, { voiceRate: 0 })}>
                          Restablecer
                        </button>
                      )}
                    </div>
                    {s.kind === "image" && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
                        Duración
                        <input
                          type="number"
                          min="1"
                          max="120"
                          step="0.5"
                          value={s.manualDurationS ?? ""}
                          placeholder="auto"
                          onChange={(e) =>
                            patchClip(s.id, {
                              manualDurationS: e.target.value === "" ? null : Math.max(1, Number(e.target.value)),
                            })
                          }
                          className="w-16 rounded-md bg-[#0f0f11] border border-[#27272A] px-1.5 py-1 text-xs text-zinc-200 focus:outline-none focus:border-cyan-600"
                        />
                        s
                      </label>
                    )}
                  </>
                )}
              </div>
            );
          })()}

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
              <button className={btn} onClick={aiScript} disabled={busy.script || !clips.length}>
                {busy.script ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />}
                {clips.some((s) => s.script.trim()) ? "Mejorar diálogos con IA" : "Redactar diálogos con IA"}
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
                title={missingVoice ? `${missingVoice} clip(s) sin voz` : "Todos tienen voz"}
              >
                {busy.all ? <Loader2 size={13} className="animate-spin" /> : <Mic size={13} />}
                Generar voz ({missingVoice})
              </button>
            </div>
          </div>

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
      </div>
    </div>
  );
};

export default VideoStudio;
