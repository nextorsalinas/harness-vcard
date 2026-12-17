import React, { useEffect, useState } from "react";
import {
  Terminal,
  Play,
  RefreshCw,
  Copy,
  Check,
  AlertCircle,
  Cpu,
  Clock,
} from "lucide-react";

const EXAMPLES = {
  javascript: `const items = ctx.payload.items || [120, 250, 89.5];
const subtotal = items.reduce((a, b) => a + b, 0);
const iva = Number((subtotal * 0.16).toFixed(2));
return {
  engine: "NesCode V8 Isolate",
  subtotal,
  iva,
  total: Number((subtotal + iva).toFixed(2)),
};`,
  python: `items = ctx["payload"].get("items", [120, 250, 89.5])
subtotal = sum(items)
iva = round(subtotal * 0.16, 2)
return {
    "engine": "NesCode Python Docker",
    "subtotal": subtotal,
    "iva": iva,
    "total": round(subtotal + iva, 2),
}`,
};

const DEFAULT_PAYLOAD = `{
  "items": [1250.5, 480, 320.75]
}`;

const NesCodeSandbox = () => {
  const [runtime, setRuntime] = useState("javascript");
  const [code, setCode] = useState(EXAMPLES.javascript);
  const [payloadText, setPayloadText] = useState(DEFAULT_PAYLOAD);
  const [timeoutMs, setTimeoutMs] = useState(3000);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");
  const [health, setHealth] = useState(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const checkHealth = async () => {
    setHealthLoading(true);
    try {
      const res = await fetch("/api/sandbox");
      const data = await res.json();
      setHealth(res.ok ? data : { status: "offline", error: data.error });
    } catch {
      setHealth({ status: "offline" });
    } finally {
      setHealthLoading(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleSwitchRuntime = (nextRuntime) => {
    setRuntime(nextRuntime);
    if (
      code.trim() === EXAMPLES.javascript.trim() ||
      code.trim() === EXAMPLES.python.trim()
    ) {
      setCode(EXAMPLES[nextRuntime]);
    }
  };

  const handleRun = async () => {
    if (running) return;
    setErrorMsg("");

    let parsedPayload = {};
    if (payloadText.trim()) {
      try {
        parsedPayload = JSON.parse(payloadText);
      } catch (err) {
        setErrorMsg(`Payload JSON inválido: ${err.message}`);
        return;
      }
    }

    if (!code.trim()) {
      setErrorMsg("Escribe código antes de ejecutar.");
      return;
    }

    setRunning(true);
    try {
      const res = await fetch("/api/sandbox", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          runtime,
          code,
          payload: parsedPayload,
          timeout_ms: timeoutMs,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error || "Error al ejecutar en NesCode.");
        setOutput(data);
      } else {
        setOutput(data);
      }
    } catch (err) {
      setErrorMsg(`Error de conexión: ${err.message}`);
    } finally {
      setRunning(false);
    }
  };

  const handleEditorKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
      e.preventDefault();
      handleRun();
    }
  };

  const formattedResult =
    output?.result !== null && output?.result !== undefined
      ? typeof output.result === "string"
        ? output.result
        : JSON.stringify(output.result, null, 2)
      : "";

  const handleCopyResult = () => {
    navigator.clipboard.writeText(formattedResult || output?.error || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isHealthy = health?.status === "healthy";
  const freeGb = health?.memory?.available_mb
    ? (health.memory.available_mb / 1024).toFixed(1)
    : null;

  return (
    <div className="max-w-7xl mx-auto text-[#F4F4F5] space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[#232326] pb-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-blue-400">
            <Terminal className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-[#F4F4F5]">
              NesCode Sandbox
            </h1>
            <p className="text-xs md:text-sm text-[#A1A1AA]">
              Entorno efímero aislado en OCI (JS V8 / Python Docker)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                isHealthy ? "bg-emerald-400" : "bg-amber-400"
              }`}
            />
            <span className="text-[#E4E4E7]">
              {isHealthy ? "OCI Activo" : "Verificando..."}
            </span>
            {isHealthy && freeGb && (
              <span className="text-[#71717A] font-mono">
                · CPU {health.cpu?.usage_percent ?? 0}% · {freeGb} GB libres
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={checkHealth}
            disabled={healthLoading}
            className="p-2 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
            title="Actualizar estado OCI"
          >
            <RefreshCw
              className={`w-4 h-4 ${healthLoading ? "animate-spin" : ""}`}
            />
          </button>
        </div>
      </div>

      {/* Layout de 2 columnas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Editor */}
        <div className="lg:col-span-7 bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex bg-[#141416] border border-[#2E2E32] rounded-xl p-1">
              {[
                { id: "javascript", label: "JavaScript (V8)" },
                { id: "python", label: "Python (Docker)" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleSwitchRuntime(opt.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    runtime === opt.id
                      ? "bg-[#27272A] text-white"
                      : "text-[#A1A1AA] hover:text-white"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCode(EXAMPLES[runtime])}
                className="text-xs px-2.5 py-1.5 rounded-lg bg-[#141416] border border-[#2E2E32] text-[#E4E4E7] hover:bg-[#232326]"
              >
                Cargar ejemplo
              </button>
              <select
                value={timeoutMs}
                onChange={(e) => setTimeoutMs(Number(e.target.value))}
                className="bg-[#141416] border border-[#2E2E32] rounded-lg px-2.5 py-1.5 text-xs text-[#E4E4E7] focus:outline-none"
                title="Timeout"
              >
                <option value={1500}>1.5s límite</option>
                <option value={3000}>3.0s límite</option>
                <option value={5000}>5.0s límite</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
                Código ({runtime === "python" ? "ctx['payload']" : "ctx.payload"})
              </label>
              <span className="text-[11px] text-[#71717A]">
                Ctrl + Enter para ejecutar
              </span>
            </div>
            <textarea
              rows={11}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              onKeyDown={handleEditorKeyDown}
              spellCheck={false}
              className="w-full bg-[#121214] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-xl p-3.5 text-xs font-mono text-[#F4F4F5] leading-relaxed resize-y"
            />
          </div>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-[#A1A1AA] mb-1.5">
              Payload JSON (opcional)
            </label>
            <textarea
              rows={4}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              spellCheck={false}
              className="w-full bg-[#121214] border border-[#2E2E32] focus:border-[#3F3F46] focus:outline-none rounded-xl p-3 text-xs font-mono text-[#E4E4E7] resize-y"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg px-3 py-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleRun}
            disabled={running}
            className={`w-full py-2.5 px-4 rounded-lg font-medium text-sm flex items-center justify-center gap-2 transition-colors ${
              running
                ? "bg-[#27272A] text-[#71717A] cursor-not-allowed"
                : "bg-blue-600 hover:bg-blue-500 text-white"
            }`}
          >
            <Play className="w-4 h-4" />
            <span>{running ? "Ejecutando en OCI..." : "Ejecutar en Sandbox"}</span>
          </button>
        </div>

        {/* Salida */}
        <div className="lg:col-span-5 bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-xs font-medium uppercase tracking-wider text-[#A1A1AA]">
              Salida de ejecución
            </h2>
            {output && (
              <span
                className={`text-xs px-2 py-0.5 rounded-full border ${
                  output.status === "success"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-red-500/10 border-red-500/30 text-red-400"
                }`}
              >
                {output.status || "error"}
              </span>
            )}
          </div>

          {output?.metrics && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-400 shrink-0" />
                <div>
                  <span className="block text-[11px] text-[#71717A]">
                    Duración
                  </span>
                  <span className="font-mono text-[#F4F4F5]">
                    {typeof output.metrics.duration_ms === "number"
                      ? `${output.metrics.duration_ms.toFixed(2)} ms`
                      : "—"}
                  </span>
                </div>
              </div>
              <div className="bg-[#141416] border border-[#2E2E32] rounded-lg p-3 flex items-center gap-2">
                <Cpu className="w-4 h-4 text-blue-400 shrink-0" />
                <div>
                  <span className="block text-[11px] text-[#71717A]">
                    Memoria pico
                  </span>
                  <span className="font-mono text-[#F4F4F5]">
                    {output.metrics.memory_peak_kb
                      ? `${(output.metrics.memory_peak_kb / 1024).toFixed(1)} MB`
                      : "—"}
                  </span>
                </div>
              </div>
            </div>
          )}

          <div className="bg-[#141416] border border-[#2E2E32] rounded-xl p-4 min-h-[260px] flex flex-col gap-3">
            {!output ? (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-[#71717A] space-y-2 py-10">
                <Terminal className="w-9 h-9 opacity-40" />
                <p className="text-sm">
                  Ejecuta código JS o Python para ver el resultado efímero aquí.
                </p>
              </div>
            ) : (
              <>
                {formattedResult && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                        Result
                      </span>
                      <button
                        type="button"
                        onClick={handleCopyResult}
                        className="inline-flex items-center gap-1 text-xs text-blue-400 hover:text-blue-300"
                      >
                        {copied ? (
                          <Check className="w-3.5 h-3.5 text-emerald-400" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copied ? "Copiado" : "Copiar"}</span>
                      </button>
                    </div>
                    <pre className="bg-[#121214] border border-[#232326] rounded-lg p-3 text-xs font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap">
                      {formattedResult}
                    </pre>
                  </div>
                )}

                {output.logs && output.logs.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] uppercase tracking-wider text-[#71717A]">
                      Logs
                    </span>
                    <pre className="bg-[#121214] border border-[#232326] rounded-lg p-3 text-xs font-mono text-[#E4E4E7] overflow-x-auto whitespace-pre-wrap">
                      {output.logs.join("\n")}
                    </pre>
                  </div>
                )}

                {output.error && (
                  <div className="space-y-1">
                    <span className="text-[11px] uppercase tracking-wider text-red-400">
                      Error
                    </span>
                    <pre className="bg-red-500/10 border border-red-500/20 rounded-lg p-3 text-xs font-mono text-red-400 overflow-x-auto whitespace-pre-wrap">
                      {output.error}
                    </pre>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default NesCodeSandbox;
