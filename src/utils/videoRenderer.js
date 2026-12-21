// Motor de render de Video Studio: dibuja cada fotograma en un <canvas> a partir
// de una línea de tiempo. Se usa tanto para la vista previa como para exportar.

export const FORMATS = {
  horizontal: { label: "Horizontal 16:9", w: 1920, h: 1080 },
  horizontalSm: { label: "Horizontal 1350×950", w: 1350, h: 950 },
  vertical: { label: "Vertical 9:16", w: 1080, h: 1920 },
};

export const STYLES = {
  tech: {
    label: "Tech Oscuro",
    bg: ["#0a0a0f", "#101826"],
    accent: "#22d3ee",
    text: "#f4f4f5",
    frame: "#1c1c24",
    subBg: "rgba(10,10,15,0.82)",
    subText: "#e4e4e7",
    subHi: "#22d3ee",
    badgeBg: "#22d3ee",
    badgeText: "#04141a",
    font: "'Segoe UI', Inter, system-ui, sans-serif",
    weight: 600,
    transition: "fade",
  },
  corporate: {
    label: "Corporativo Limpio",
    bg: ["#f8fafc", "#e2e8f0"],
    accent: "#2563eb",
    text: "#0f172a",
    frame: "#ffffff",
    subBg: "rgba(255,255,255,0.94)",
    subText: "#1e293b",
    subHi: "#2563eb",
    badgeBg: "#2563eb",
    badgeText: "#ffffff",
    font: "Georgia, 'Times New Roman', serif",
    weight: 500,
    transition: "slide",
  },
  social: {
    label: "Dinámico / Social",
    bg: ["#7c3aed", "#db2777"],
    accent: "#fde047",
    text: "#ffffff",
    frame: "#ffffff",
    subBg: "rgba(0,0,0,0.55)",
    subText: "#ffffff",
    subHi: "#fde047",
    badgeBg: "#fde047",
    badgeText: "#1f1147",
    font: "Impact, 'Arial Black', system-ui, sans-serif",
    weight: 800,
    transition: "zoom",
  },
};

const LEAD_IN_S = 0.3; // silencio antes de la voz
const TAIL_S = 0.5; // pausa después de la voz
const MIN_SLIDE_S = 2.5;
const NO_AUDIO_S = 4;
const END_S = 3;
const FADE_S = 0.45;
const ELEGANT_S = 0.9;

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeOut = (x) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);

// Estima tiempos por palabra cuando no hay marcas (audio subido a mano).
function estimateWords(script, durationMs) {
  const tokens = String(script || "").split(/\s+/).filter(Boolean);
  if (!tokens.length || !durationMs) return [];
  const totalChars = tokens.reduce((n, w) => n + w.length + 1, 0);
  let cursor = 0;
  return tokens.map((text) => {
    const share = ((text.length + 1) / totalChars) * durationMs;
    const w = { text, startMs: cursor, durationMs: share };
    cursor += share;
    return w;
  });
}

// clips: [{ kind, script, words, audioDurationS, mediaDurationS, manualDurationS }]
// -> línea de tiempo en segundos.
// - Imagen: dura lo que pida el usuario, o lo que dure la voz (4 s si no hay voz).
// - Video: dura lo que dura el clip; si la voz es más larga, se congela el último cuadro.
// - Nunca se corta la voz.
export function buildTimeline(slides) {
  let cursor = 0;
  const items = slides.map((s) => {
    const hasAudio = s.audioDurationS > 0;
    const voiceNeeds = hasAudio
      ? Math.max(MIN_SLIDE_S, LEAD_IN_S + s.audioDurationS + TAIL_S)
      : 0;
    let dur;
    // Recorte del video (segundos del archivo original que se usan).
    const full = s.mediaDurationS || NO_AUDIO_S;
    const srcStart = Math.min(Math.max(0, s.trimStartS || 0), Math.max(0, full - 0.3));
    const srcEnd = s.trimEndS > 0 ? Math.min(s.trimEndS, full) : full;
    const visible = Math.max(0.3, srcEnd - srcStart);
    if (s.kind === "video") {
      dur = Math.max(visible, voiceNeeds);
    } else if (s.manualDurationS > 0) {
      dur = Math.max(s.manualDurationS, voiceNeeds);
    } else {
      dur = hasAudio ? voiceNeeds : NO_AUDIO_S;
    }
    const item = {
      kind: s.kind === "video" || s.kind === "audio" ? s.kind : "image",
      start: cursor,
      dur,
      srcStart,
      srcVisible: visible,
      voiceNeeds,
      audioStart: cursor + LEAD_IN_S,
      words: hasAudio
        ? s.words && s.words.length
          ? s.words
          : estimateWords(s.script, s.audioDurationS * 1000)
        : [],
      script: s.script || "",
    };
    cursor += dur;
    return item;
  });
  return { items, endStart: cursor, total: cursor + END_S };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawBackground(ctx, W, H, st) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, st.bg[0]);
  g.addColorStop(1, st.bg[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// Dibuja la captura con efecto Ken Burns dentro del área de contenido.
function mediaSize(m) {
  if (!m) return { w: 0, h: 0 };
  // HTMLVideoElement usa videoWidth/videoHeight; ImageBitmap usa width/height.
  return { w: m.videoWidth || m.width || 0, h: m.videoHeight || m.height || 0 };
}

function drawSlideImage(ctx, img, area, st, localT, dur, alpha, transition, enterP, isVideo = false, layout = {}) {
  if (alpha <= 0) return;
  const progress = clamp(localT / dur, 0, 1);
  const zoom = isVideo || !layout.motion ? 1 : 1 + 0.06 * progress; // zoom lento (Ken Burns): solo imágenes y si está activado
  const sz = mediaSize(img);
  const ratio = sz.w && sz.h ? sz.w / sz.h : 16 / 9;
  const mode = layout.fit || "fit"; // fit: dentro del marco · fill: rellena el marco (recorta) · full: pantalla completa
  const sc = Math.min(Math.max((layout.scale || 100) / 100, 0.3), 1.5);
  let w = area.w;
  let h = w / ratio;
  if (mode === "fill") {
    h = area.h;
  } else if (h > area.h) {
    h = area.h;
    w = h * ratio;
  }
  w *= sc;
  h *= sc;
  let cx = area.x + area.w / 2;
  let cy = area.y + area.h / 2;
  let s = zoom;
  if (transition === "slide") cx += (1 - easeOut(enterP)) * 120;
  if (transition === "zoom") s *= 0.9 + 0.1 * easeOut(enterP);
  // Elegante: entra con un leve acercamiento y subida suave; la saliente se aleja un poco.
  if (transition === "elegant") {
    const e = easeInOut(enterP);
    s *= 0.94 + 0.06 * e;
    cy += (1 - e) * area.h * 0.03;
  }
  if (transition === "elegant-out") s *= 1 + 0.035 * easeInOut(enterP);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 14;
  const pad = mode === "full" ? 0 : 10;
  if (pad) {
    roundRect(ctx, -w / 2 - pad, -h / 2 - pad, w + pad * 2, h + pad * 2, 22);
    ctx.fillStyle = st.frame;
    ctx.fill();
  }
  ctx.shadowColor = "transparent";
  roundRect(ctx, -w / 2, -h / 2, w, h, mode === "full" ? 0 : 14);
  ctx.clip();
  if (img && sz.w) {
    try {
      if (mode === "fill") {
        const boxRatio = w / h;
        let sw = sz.w;
        let sh = sz.h;
        if (sz.w / sz.h > boxRatio) sw = sz.h * boxRatio;
        else sh = sz.w / boxRatio;
        ctx.drawImage(img, (sz.w - sw) / 2, (sz.h - sh) / 2, sw, sh, -w / 2, -h / 2, w, h);
      } else {
        ctx.drawImage(img, -w / 2, -h / 2, w, h);
      }
    } catch {
      // Video aún sin cuadro disponible: se deja el fondo oscuro
      ctx.fillStyle = "#27272a";
      ctx.fillRect(-w / 2, -h / 2, w, h);
    }
  } else {
    ctx.fillStyle = "#27272a";
    ctx.fillRect(-w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

function drawBadge(ctx, text, x, y, size, st) {
  ctx.save();
  ctx.font = `${st.weight} ${size}px ${st.font}`;
  const padX = size * 0.7;
  const w = ctx.measureText(text).width + padX * 2;
  const h = size * 1.9;
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = st.badgeBg;
  ctx.fill();
  ctx.fillStyle = st.badgeText;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + h / 2 + 1);
  ctx.restore();
}

// Agrupa palabras en frases cortas para los subtítulos.
function chunkWords(words, maxWords) {
  const chunks = [];
  let cur = [];
  words.forEach((w, i) => {
    cur.push({ ...w, i });
    const endsSentence = /[.!?;:,]$/.test(w.text);
    if (cur.length >= maxWords || (endsSentence && cur.length >= 3)) {
      chunks.push(cur);
      cur = [];
    }
  });
  if (cur.length) chunks.push(cur);
  return chunks;
}

function drawSubtitles(ctx, words, tInAudioMs, W, H, st, fontSize, bottom) {
  if (!words.length) return;
  const maxWords = W > H ? 8 : 5;
  const chunks = chunkWords(words, maxWords);
  // Frase actual = última cuyo primer término ya empezó.
  let ci = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (tInAudioMs >= chunks[i][0].startMs - 80) ci = i;
  }
  const chunk = chunks[ci];
  const hiIdx = chunk.reduce(
    (acc, w, k) => (tInAudioMs >= w.startMs ? k : acc),
    -1
  );

  ctx.save();
  ctx.font = `${st.weight} ${fontSize}px ${st.font}`;
  ctx.textBaseline = "alphabetic";
  const space = ctx.measureText(" ").width;
  const maxW = W * 0.82;
  const lines = [[]];
  let lineW = 0;
  chunk.forEach((w, k) => {
    const ww = ctx.measureText(w.text).width;
    if (lineW + ww > maxW && lines[lines.length - 1].length) {
      lines.push([]);
      lineW = 0;
    }
    lines[lines.length - 1].push({ ...w, k, ww });
    lineW += ww + space;
  });

  const lh = fontSize * 1.35;
  const boxPad = fontSize * 0.7;
  const widest = Math.max(
    ...lines.map((l) => l.reduce((n, w) => n + w.ww, 0) + space * (l.length - 1))
  );
  const boxW = widest + boxPad * 2;
  const boxH = lines.length * lh + boxPad * 1.2;
  const bx = (W - boxW) / 2;
  const by = H - bottom - boxH;
  roundRect(ctx, bx, by, boxW, boxH, fontSize * 0.6);
  ctx.fillStyle = st.subBg;
  ctx.fill();

  lines.forEach((line, li) => {
    const lw = line.reduce((n, w) => n + w.ww, 0) + space * (line.length - 1);
    let x = (W - lw) / 2;
    const y = by + boxPad * 0.6 + lh * li + fontSize * 1.0;
    line.forEach((w) => {
      ctx.fillStyle = w.k === hiIdx ? st.subHi : st.subText;
      ctx.fillText(w.text, x, y);
      x += w.ww + space;
    });
  });
  ctx.restore();
}

function drawEnd(ctx, W, H, st, title, p) {
  // Sin texto de pantalla final: queda solo el fondo, limpio.
  if (!String(title || "").trim()) return;
  ctx.save();
  ctx.globalAlpha = clamp(p, 0, 1);
  ctx.fillStyle = st.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const size = Math.round(Math.min(W, H) * 0.12);
  ctx.font = `${st.weight} ${size}px ${st.font}`;
  ctx.fillText(title, W / 2, H / 2);
  ctx.fillStyle = st.accent;
  const barW = Math.min(W * 0.2, 320);
  roundRect(ctx, W / 2 - barW / 2, H / 2 + size * 0.75, barW, 8, 4);
  ctx.fill();
  ctx.restore();
}

/**
 * Dibuja el fotograma del instante t (segundos).
 * assets.images[i] -> ImageBitmap|null
 */
export function drawFrame(ctx, t, timeline, assets, opts) {
  const { format, styleKey, endTitle } = opts;
  const layout = { fit: opts.fit || "fit", scale: opts.scale || 100, motion: !!opts.motion };
  const { w: W, h: H } = FORMATS[format] || FORMATS.horizontal;
  const st = STYLES[styleKey] || STYLES.tech;
  const vertical = H > W;

  drawBackground(ctx, W, H, st);

  const marginX = W * 0.07;
  const top = H * (vertical ? 0.09 : 0.12);
  const reservedBottom = vertical ? H * 0.1 : H * 0.07;
  const area =
    layout.fit === "full"
      ? { x: 0, y: 0, w: W, h: H }
      : { x: marginX, y: top, w: W - marginX * 2, h: H - top - reservedBottom };

  const items = timeline.items;
  if (!items.length || t >= timeline.endStart) {
    drawEnd(ctx, W, H, st, endTitle, (t - timeline.endStart) / FADE_S);
    return;
  }

  let idx = items.findIndex((it) => t >= it.start && t < it.start + it.dur);
  if (idx < 0) idx = 0;
  const it = items[idx];
  const local = t - it.start;
  const elegant = opts.transition === "elegant";
  // Sin transición: corte directo (enterP = 1 => no se dibuja la clip anterior).
  const enterP = opts.transition === "none" ? 1 : clamp(local / (elegant ? ELEGANT_S : FADE_S), 0, 1);

  // Salida de la anterior bajo la actual durante el cruce.
  if (idx > 0 && enterP < 1) {
    const prev = items[idx - 1];
    drawSlideImage(
      ctx, assets.images[idx - 1], area, st, prev.dur, prev.dur,
      elegant ? 1 - easeInOut(enterP) : 1,
      elegant ? "elegant-out" : "fade",
      elegant ? enterP : 1,
      prev.kind === "video",
      layout
    );
  }
  drawSlideImage(
    ctx,
    assets.images[idx],
    area,
    st,
    local,
    it.dur,
    elegant ? easeInOut(enterP) : easeOut(enterP),
    elegant ? "elegant" : "fade",
    enterP,
    it.kind === "video",
    layout
  );

  drawBadge(
    ctx,
    `${idx + 1} / ${items.length}`,
    marginX,
    H * 0.035,
    Math.round(Math.min(W, H) * 0.026),
    st
  );

  // Subtítulos desactivados a propósito (la voz va sin texto en pantalla).
}

export function pickRecorderMime() {
  const candidates = [
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  if (typeof MediaRecorder === "undefined") return null;
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || null;
}
