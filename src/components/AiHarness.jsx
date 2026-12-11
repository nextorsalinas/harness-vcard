import React, { useState } from "react";
import { Bot, Send, Key, Download, Wrench, Sparkles, Server } from "lucide-react";

const QUICK_PROMPTS = [
  "Genera un QR VCard de psicofarma para el usuario juan.perez",
  "Crea un QR de WhatsApp para el teléfono 5512345678 con el mensaje Hola",
  "Busca en el catálogo de cheques productos de Benavides",
  "Genera una tarjeta de acceso para el clientId 12345 del Dr. Gómez",
];

const AiHarness = () => {
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      content:
        "Hola, soy el asistente de Harness VCard (DeepSeek). Puedo generar códigos QR de VCard, tarjetas de acceso, QRs de WhatsApp/Web, buscar en el catálogo de cheques, validar códigos de barras o convertir datos CSV/JSON. ¿Qué necesitas hacer?",
      toolEvents: [],
      artifacts: [],
    },
  ]);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useState(() => sessionStorage.getItem("deepseek_api_key") || "");
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSaveKey = (val) => {
    setApiKey(val);
    if (val) sessionStorage.setItem("deepseek_api_key", val);
    else sessionStorage.removeItem("deepseek_api_key");
  };

  const sendMessage = async (textOverride) => {
    const content = (textOverride ?? input).trim();
    if (!content || loading) return;

    const userMsg = { role: "user", content };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    if (!textOverride) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
          apiKey: apiKey || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: `Error: ${data.error || "No se pudo conectar con /api/chat"}`,
            toolEvents: [],
            artifacts: [],
          },
        ]);
        if (res.status === 400) setShowKeyInput(true);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.reply || "",
            toolEvents: data.toolEvents || [],
            artifacts: data.artifacts || [],
          },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: `Error de red: ${err.message}`,
          toolEvents: [],
          artifacts: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto flex flex-col gap-4">
      {/* Header del Harness */}
      <div className="bg-white rounded-xl shadow-sm border p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
            <Bot className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-800">Harness IA (DeepSeek + MCP)</h1>
            <p className="text-xs text-gray-500 flex items-center gap-1">
              <Server className="w-3.5 h-3.5" />
              Endpoint MCP externo: <code className="bg-gray-100 px-1.5 py-0.5 rounded">/api/mcp</code>
            </p>
          </div>
        </div>

        <button
          onClick={() => setShowKeyInput((v) => !v)}
          className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-gray-700"
        >
          <Key className="w-3.5 h-3.5" />
          {apiKey ? "API Key configurada" : "Configurar DeepSeek Key"}
        </button>
      </div>

      {showKeyInput && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-amber-800">
            Si no configuraste <code>DEEPSEEK_API_KEY</code> en Vercel, ingrésala aquí (solo en tu sesión):
          </span>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => handleSaveKey(e.target.value)}
            placeholder="sk-..."
            className="flex-1 min-w-[220px] px-3 py-1.5 text-sm border rounded-lg bg-white"
          />
        </div>
      )}

      {/* Prompts rápidos */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => sendMessage(p)}
            disabled={loading}
            className="text-xs bg-white border border-gray-200 hover:border-blue-400 hover:text-blue-600 px-3 py-1.5 rounded-full transition-colors flex items-center gap-1"
          >
            <Sparkles className="w-3 h-3" />
            {p}
          </button>
        ))}
      </div>

      {/* Chat */}
      <div className="bg-white rounded-xl shadow-sm border flex flex-col h-[520px]">
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-2.5 text-sm whitespace-pre-wrap ${
                  msg.role === "user"
                    ? "bg-blue-600 text-white"
                    : "bg-gray-100 text-gray-800"
                }`}
              >
                {msg.content}
              </div>

              {msg.toolEvents && msg.toolEvents.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5 max-w-[85%]">
                  {msg.toolEvents.map((ev, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 text-[11px] bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded-md"
                    >
                      <Wrench className="w-3 h-3" />
                      {ev.name}
                    </span>
                  ))}
                </div>
              )}

              {msg.artifacts && msg.artifacts.length > 0 && (
                <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-[85%]">
                  {msg.artifacts.map((art, i) => (
                    <div key={i} className="border rounded-xl p-3 bg-white shadow-sm flex flex-col items-center gap-2">
                      <div className="text-xs font-semibold text-gray-800 text-center">{art.title}</div>
                      {art.imageDataUrl && (
                        <img
                          src={art.imageDataUrl}
                          alt={art.title}
                          className="w-40 h-40 object-contain border rounded"
                        />
                      )}
                      {art.subtitle && (
                        <div className="text-[11px] text-gray-500 break-all text-center max-w-[220px]">
                          {art.subtitle}
                        </div>
                      )}
                      {art.imageDataUrl && (
                        <a
                          href={art.imageDataUrl}
                          download={art.filename || "qr.png"}
                          className="inline-flex items-center gap-1 text-xs bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Descargar PNG
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="text-xs text-gray-500 italic">Ejecutando DeepSeek y herramientas...</div>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="border-t p-3 flex gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Pide a la IA generar un QR, tarjeta, buscar cheque o convertir datos..."
            className="flex-1 px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50 flex items-center gap-1.5"
          >
            <Send className="w-4 h-4" />
            Enviar
          </button>
        </form>
      </div>
    </div>
  );
};

export default AiHarness;
