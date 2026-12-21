const { verifyAuth } = require("./_auth");

// Voces permitidas (evita que el cliente solicite voces arbitrarias).
const VOICES = {
  "es-MX-JorgeNeural": "es-MX",
  "es-MX-DaliaNeural": "es-MX",
  "es-ES-AlvaroNeural": "es-ES",
  "es-ES-ElviraNeural": "es-ES",
  "en-US-GuyNeural": "en-US",
  "en-US-JennyNeural": "en-US",
};

const MAX_CHARS = 3000;
const TICKS_PER_MS = 10000; // Offset/Duration vienen en unidades de 100 ns.

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function unescapeXml(str) {
  return String(str)
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// Devuelve la lista de chunks (cada chunk de metadata es un JSON completo).
function readChunks(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
    stream.on("end", () => resolve(chunks));
    stream.on("close", () => resolve(chunks));
    stream.on("error", reject);
  });
}

function parseBoundaries(chunks) {
  const words = [];
  const sentences = [];
  for (const chunk of chunks) {
    let json;
    try {
      json = JSON.parse(chunk.toString("utf8"));
    } catch {
      continue;
    }
    for (const item of json.Metadata || []) {
      const d = item.Data;
      if (!d || !d.text) continue;
      const entry = {
        text: unescapeXml(d.text.Text),
        startMs: Math.round(d.Offset / TICKS_PER_MS),
        durationMs: Math.round(d.Duration / TICKS_PER_MS),
      };
      if (item.Type === "WordBoundary") words.push(entry);
      else if (item.Type === "SentenceBoundary") sentences.push(entry);
    }
  }
  return { words, sentences };
}

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Método no permitido." });
  }
  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado." });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const text = String(body.text || "").trim();
  const voice = body.voice || "es-MX-JorgeNeural";
  const rate = Number.isFinite(Number(body.rate)) ? Number(body.rate) : 0;

  if (!text) return res.status(400).json({ error: "Escribe el texto a narrar." });
  if (text.length > MAX_CHARS) {
    return res.status(400).json({ error: `El texto excede ${MAX_CHARS} caracteres.` });
  }
  if (!VOICES[voice]) return res.status(400).json({ error: "Voz no soportada." });

  let tts;
  try {
    // Import dinámico: msedge-tts v2 es compatible con require, pero así
    // el error de carga se captura dentro del handler.
    const { MsEdgeTTS, OUTPUT_FORMAT } = require("msedge-tts");
    tts = new MsEdgeTTS();
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, {
      wordBoundaryEnabled: true,
      sentenceBoundaryEnabled: true,
    });

    const { audioStream, metadataStream } = tts.toStream(escapeXml(text), {
      // msedge-tts espera un multiplicador (1.0 = normal). `rate` llega como
      // variación relativa: 0 = normal, 0.2 = +20 %, -0.2 = -20 %.
      rate: 1 + Math.max(-0.5, Math.min(1, rate)),
    });

    const [audioChunks, meta] = await Promise.all([
      readChunks(audioStream),
      metadataStream ? readChunks(metadataStream) : Promise.resolve([]),
    ]);
    const audio = Buffer.concat(audioChunks);

    if (!audio.length) {
      return res.status(502).json({ error: "El servicio TTS no devolvió audio." });
    }

    const { words, sentences } = parseBoundaries(meta);
    const last = words[words.length - 1] || sentences[sentences.length - 1];
    const durationMs = last ? last.startMs + last.durationMs : 0;

    return res.status(200).json({
      voice,
      mime: "audio/mpeg",
      audioBase64: audio.toString("base64"),
      durationMs,
      words,
      sentences,
    });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Error generando la voz." });
  } finally {
    try {
      tts && tts.close();
    } catch {
      /* noop */
    }
  }
};

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
