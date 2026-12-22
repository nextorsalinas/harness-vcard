const { denyCreator, verifyAuth } = require("./_auth");

const NESCODE_BASE = (
  process.env.NESCODE_URL || "https://nescode.funifay.com"
).replace(/\/+$/, "");
const NESCODE_KEY = process.env.NESCODE_KEY || "";

function nescodeHeaders() {
  const h = { "Content-Type": "application/json" };
  if (NESCODE_KEY) h["X-NesCode-Key"] = NESCODE_KEY;
  return h;
}

async function runNesCode({
  runtime = "javascript",
  code = "",
  payload = {},
  timeout_ms = 3000,
  memory_mb = 128,
} = {}) {
  const safeRuntime = runtime === "python" ? "python" : "javascript";
  // El contenedor Python tarda ~15-20 s en arrancar en la VM gratuita (e2-micro).
  const defaultTimeout = safeRuntime === "python" ? 28000 : 3000;
  const requested = Number(timeout_ms) || defaultTimeout;
  const safeTimeout = Math.min(
    Math.max(safeRuntime === "python" ? Math.max(requested, 25000) : requested, 500),
    30000
  );
  const safeMemory = Math.min(Math.max(Number(memory_mb) || 256, 32), 512);

  let finalCode = String(code || "");
  if (!finalCode.trim()) {
    throw new Error("El código a ejecutar es requerido.");
  }

  if (safeRuntime === "javascript" && !finalCode.includes("export default")) {
    finalCode = `export default async function(ctx) {\n${finalCode}\n}`;
  }

  const res = await fetch(`${NESCODE_BASE}/v1/execute`, {
    method: "POST",
    headers: nescodeHeaders(),
    body: JSON.stringify({
      runtime: safeRuntime,
      limits: {
        timeout_ms: safeTimeout,
        memory_mb: safeMemory,
        allow_net: false,
      },
      context: {
        payload: payload && typeof payload === "object" ? payload : {},
      },
      code: finalCode,
    }),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      data?.error || data?.detail || `Error de NesCode (${res.status}).`
    );
  }
  return data;
}

async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado. Inicia sesión." });
  }
  if (denyCreator(req, res)) return;

  if (req.method === "GET") {
    try {
      const healthRes = await fetch(`${NESCODE_BASE}/v1/health`, {
        headers: nescodeHeaders(),
      });
      const healthData = await healthRes.json().catch(() => ({}));
      return res.status(healthRes.ok ? 200 : healthRes.status).json(healthData);
    } catch (err) {
      return res.status(502).json({
        status: "offline",
        error: err?.message || "No se pudo conectar con NesCode.",
      });
    }
  }

  if (req.method === "POST") {
    try {
      const { runtime, code, payload, timeout_ms, memory_mb } = req.body || {};
      if (!code || !String(code).trim()) {
        return res.status(400).json({ error: "El parámetro 'code' es requerido." });
      }
      const output = await runNesCode({
        runtime,
        code,
        payload,
        timeout_ms,
        memory_mb,
      });
      return res.status(200).json(output);
    } catch (err) {
      return res.status(500).json({
        status: "error",
        error: err?.message || "Error ejecutando en NesCode Sandbox.",
      });
    }
  }

  return res.status(405).json({ error: "Method not allowed" });
}

handler.runNesCode = runNesCode;
module.exports = handler;
