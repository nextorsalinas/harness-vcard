const { denyCreator, verifyAuth } = require("./_auth");

const NESCODE_BASE = (
  process.env.NESCODE_URL || "http://163.192.152.225"
).replace(/\/+$/, "");

async function runNesCode({
  runtime = "javascript",
  code = "",
  payload = {},
  timeout_ms = 3000,
  memory_mb = 128,
} = {}) {
  const safeRuntime = runtime === "python" ? "python" : "javascript";
  const safeTimeout = Math.min(Math.max(Number(timeout_ms) || 3000, 500), 8000);
  const safeMemory = Math.min(Math.max(Number(memory_mb) || 128, 32), 256);

  let finalCode = String(code || "");
  if (!finalCode.trim()) {
    throw new Error("El código a ejecutar es requerido.");
  }

  if (safeRuntime === "javascript" && !finalCode.includes("export default")) {
    finalCode = `export default async function(ctx) {\n${finalCode}\n}`;
  }

  const res = await fetch(`${NESCODE_BASE}/v1/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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
      const healthRes = await fetch(`${NESCODE_BASE}/v1/health`);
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
