import React, { useState, useRef, useEffect } from "react";
import {
  Plus,
  SlidersHorizontal,
  ArrowUp,
  Download,
  Sparkles,
  CheckCircle2,
  X,
} from "lucide-react";

const QUICK_PROMPTS = [
  {
    label: "QR VCard",
    text: "Genera un QR VCard de psicofarma para el usuario juan.perez",
  },
  {
    label: "QR WhatsApp",
    text: "Crea un QR de WhatsApp para el teléfono 5512345678 con el mensaje Hola",
  },
  {
    label: "Tarjeta de Acceso",
    text: "Genera una tarjeta de acceso para el clientId 12345 del Dr. Gómez",
  },
  {
    label: "Buscar Cheque",
    text: "Busca en el catálogo de cheques productos de Benavides",
  },
];

const AiHarness = () => {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useState(
    () => sessionStorage.getItem("deepseek_api_key") || ""
  );
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [showSuggestions, setShowSuggestions] = useState(true);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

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
            content: data.error || "No se pudo completar tu solicitud.",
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
          content: `Error de conexión: ${err.message}`,
          toolEvents: [],
          artifacts: [],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const hasMessages = messages.length > 0;

  return (
    <div className="bg-[#121214] text-[#F4F4F5] rounded-2xl border border-[#27272A] shadow-xl min-h-[560px] flex flex-col justify-between p-5 md:p-8">
      {/* Encabezado estilo Devin */}
      <div className="max-w-3xl w-full mx-auto flex flex-col flex-1">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg overflow-hidden flex items-center justify-center border border-[#27272A]">
              <img
                src="/arneslogo.jpeg"
                alt="Arnes Vcard"
                className="w-full h-full object-cover object-[50%_36%] scale-150"
              />
            </div>
            <span className="text-xl font-semibold tracking-tight text-white">
              Arnes Vcard
            </span>
          </div>

          {hasMessages && (
            <button
              onClick={() => setMessages([])}
              className="text-xs text-[#A1A1AA] hover:text-white transition-colors"
            >
              Nueva conversación
            </button>
          )}
        </div>

        {/* Panel opcional de clave */}
        {showKeyInput && (
          <div className="mb-4 bg-[#1C1C1F] border border-[#3F3F46] rounded-xl p-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-[#A1A1AA]">
              Clave de acceso (opcional en sesión):
            </span>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => handleSaveKey(e.target.value)}
              placeholder="sk-..."
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-[#121214] text-white border border-[#2E2E32] rounded-lg focus:outline-none focus:border-[#52525B]"
            />
            <button
              onClick={() => setShowKeyInput(false)}
              className="text-[#A1A1AA] hover:text-white p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Historial de conversación */}
        {hasMessages ? (
          <div className="flex-1 overflow-y-auto space-y-5 mb-6 max-h-[380px] pr-1">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  msg.role === "user" ? "items-end" : "items-start"
                }`}
              >
                <div
                  className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap ${
                    msg.role === "user"
                      ? "bg-[#27272A] text-white border border-[#3F3F46]"
                      : "text-[#E4E4E7]"
                  }`}
                >
                  {msg.content}
                </div>

                {msg.toolEvents && msg.toolEvents.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {msg.toolEvents.map((ev, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 text-[11px] bg-[#1C1C1F] text-[#A1A1AA] border border-[#2E2E32] px-2.5 py-0.5 rounded-full"
                      >
                        <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        Listo
                      </span>
                    ))}
                  </div>
                )}

                {msg.artifacts && msg.artifacts.length > 0 && (
                  <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md">
                    {msg.artifacts.map((art, i) => (
                      <div
                        key={i}
                        className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3 flex flex-col items-center gap-2"
                      >
                        <div className="text-xs font-medium text-white text-center">
                          {art.title}
                        </div>
                        {art.imageDataUrl && (
                          <img
                            src={art.imageDataUrl}
                            alt={art.title}
                            className="w-36 h-36 object-contain bg-white rounded-lg p-1"
                          />
                        )}
                        {art.subtitle && (
                          <div className="text-[11px] text-[#A1A1AA] break-all text-center">
                            {art.subtitle}
                          </div>
                        )}
                        {art.imageDataUrl && (
                          <a
                            href={art.imageDataUrl}
                            download={art.filename || "qr.png"}
                            className="inline-flex items-center gap-1.5 text-xs bg-white text-[#121214] font-medium px-3 py-1.5 rounded-lg hover:bg-[#E4E4E7] transition-colors"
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
              <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
                <span className="w-2 h-2 rounded-full bg-[#A1A1AA] animate-pulse" />
                Trabajando en tu solicitud...
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        ) : (
          <div className="flex-1 flex flex-col justify-center py-4" />
        )}

        {/* Caja principal estilo Devin */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="bg-[#1C1C1F] border border-[#2E2E32] focus-within:border-[#52525B] rounded-2xl p-3.5 transition-colors"
        >
          <textarea
            rows={hasMessages ? 2 : 3}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="¿Qué necesitas hacer hoy?"
            className="w-full bg-transparent text-sm text-white placeholder-[#71717A] resize-none focus:outline-none leading-relaxed"
          />

          <div className="flex items-center justify-between pt-2 mt-1">
            <div className="flex items-center gap-2 text-xs text-[#A1A1AA]">
              <button
                type="button"
                onClick={() => setShowSuggestions((v) => !v)}
                className="p-1.5 rounded-lg hover:bg-[#27272A] hover:text-white transition-colors"
                title="Sugerencias"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowKeyInput((v) => !v)}
                className="p-1.5 rounded-lg hover:bg-[#27272A] hover:text-white transition-colors"
                title="Configuración"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
              <span className="text-[#D4D4D8] font-medium px-1">Agente</span>
            </div>

            <div className="flex items-center gap-3">
              <span className="text-xs text-[#A1A1AA]">Normal</span>
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                  input.trim() && !loading
                    ? "bg-[#E4E4E7] text-[#121214] hover:bg-white"
                    : "bg-[#2E2E32] text-[#71717A] cursor-not-allowed"
                }`}
                title="Enviar"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            </div>
          </div>
        </form>

        {/* Sugerencias rápidas debajo */}
        {showSuggestions && !hasMessages && (
          <div className="mt-5">
            <div className="text-xs text-[#71717A] mb-2.5">Sugerencias rápidas</div>
            <div className="flex flex-wrap gap-2">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => sendMessage(item.text)}
                  disabled={loading}
                  className="inline-flex items-center gap-1.5 text-xs bg-[#1C1C1F] hover:bg-[#27272A] text-[#D4D4D8] border border-[#2E2E32] px-3 py-1.5 rounded-full transition-colors"
                >
                  <Sparkles className="w-3 h-3 text-[#A1A1AA]" />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default AiHarness;
