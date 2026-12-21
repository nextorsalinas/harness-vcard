const { verifyAuth } = require("./_auth");

const DEEPSEEK_ENDPOINT = "https://api.deepseek.com/chat/completions";

const SYSTEM = `Eres un guionista de videos tutoriales cortos en español neutro (México). Redactas la locución que leerá una voz sintética sobre capturas de pantalla.

REGLAS:
1. Texto natural, claro y breve (1 a 3 oraciones por diapositiva, máximo 280 caracteres cada una).
2. Sin emojis, sin viñetas, sin markdown, sin acotaciones ni indicaciones de escena: solo el texto a locutar.
3. Escribe números y siglas de forma legible para una voz (por ejemplo "PDF" o "uno de tres").
4. Mantén un tono coherente entre diapositivas con una secuencia lógica (introducción, pasos, cierre).
5. Responde SIEMPRE un JSON válido con la forma exacta: { "slides": ["texto diapositiva 1", "texto diapositiva 2", ...] }`;

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado. Inicia sesión." });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "DEEPSEEK_API_KEY no está configurada." });
  }

  const body = typeof req.body === "string" ? safeParse(req.body) : req.body || {};
  const topic = String(body.topic || "").trim().slice(0, 1500);
  const count = Math.max(1, Math.min(30, parseInt(body.slideCount, 10) || 1));
  // Guiones existentes (por diapositiva) que el usuario quiere mejorar.
  const existing = Array.isArray(body.existing)
    ? body.existing.slice(0, 30).map((s) => String(s || "").slice(0, 600))
    : [];
  const hasExisting = existing.some((s) => s.trim());

  if (!topic && !hasExisting) {
    return res.status(400).json({ error: "Escribe un tema o redacta algo para mejorar." });
  }

  const numbered = existing.map((s, i) => `${i + 1}. ${s.trim() || "(vacío)"}`).join("\n");
  const userPrompt = hasExisting
    ? `Mejora y completa el guion de ${count} diapositivas. Conserva la intención del texto existente y rellena las que estén vacías.
${topic ? `TEMA/CONTEXTO: ${topic}\n` : ""}GUION ACTUAL:
${numbered}

Devuelve exactamente ${count} elementos en "slides".`
    : `Redacta el guion para un video de ${count} diapositivas sobre este tema:
${topic}

Devuelve exactamente ${count} elementos en "slides".`;

  try {
    const dsRes = await fetch(DEEPSEEK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        response_format: { type: "json_object" },
        temperature: 0.6,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userPrompt },
        ],
      }),
    });

    const dsData = await dsRes.json();
    if (!dsRes.ok) {
      return res.status(dsRes.status).json({
        error: dsData?.error?.message || "Error consultando DeepSeek.",
      });
    }

    const parsed = JSON.parse(dsData.choices?.[0]?.message?.content || "{}");
    let slides = Array.isArray(parsed.slides) ? parsed.slides.map((s) => String(s || "").trim()) : [];
    // Ajusta al número de diapositivas pedido.
    slides = slides.slice(0, count);
    while (slides.length < count) slides.push("");

    return res.status(200).json({ slides });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Error procesando la respuesta de IA.",
    });
  }
};

function safeParse(s) {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
}
