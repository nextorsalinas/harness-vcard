import React, { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { Send, Bot, FileText } from "lucide-react";
import { ragFetch } from "../utils/ragApi";

const RagEmbedChat = () => {
  const { agentId } = useParams();
  const [searchParams] = useSearchParams();
  const isDark = searchParams.get("theme") === "dark";
  const [agent, setAgent] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!agentId) return;
    ragFetch(`rag-agents?id=${encodeURIComponent(agentId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (data.agent) {
          setAgent(data.agent);
          setMessages([
            {
              role: "assistant",
              content: data.agent.welcome_message || "¡Hola! ¿En qué te puedo ayudar?",
              sources: [],
            },
          ]);
        } else {
          setError(data.error || "Agente no encontrado");
        }
      })
      .catch((err) => setError(err.message));
  }, [agentId]);

  const sendMessage = async (e) => {
    e.preventDefault();
    const content = input.trim();
    if (!content || loading) return;

    const nextMessages = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    setInput("");
    setLoading(true);

    try {
      const res = await ragFetch("rag-chat", {
        method: "POST",
        body: JSON.stringify({
          agentId,
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: `Error: ${data.error || "No se pudo responder"}`, sources: [] },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          { role: "assistant", content: data.reply, sources: data.sources || [] },
        ]);
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error de red: ${err.message}`, sources: [] },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const accent = agent?.theme_color || "#2563eb";

  if (error) {
    return (
      <div
        className={`h-screen flex items-center justify-center p-4 text-sm ${
          isDark ? "bg-[#121214] text-red-400" : "bg-white text-red-600"
        }`}
      >
        {error}
      </div>
    );
  }

  return (
    <div
      className={`h-screen flex flex-col ${
        isDark ? "bg-[#121214] text-[#F4F4F5]" : "bg-white text-slate-900"
      }`}
    >
      <div
        className={`px-4 py-3 flex items-center gap-2.5 ${
          isDark
            ? "bg-[#141416] border-b border-[#232326] text-[#F4F4F5]"
            : "text-white shadow-sm"
        }`}
        style={isDark ? undefined : { backgroundColor: accent }}
      >
        <div
          className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
          style={
            isDark
              ? { backgroundColor: `${accent}22`, color: accent }
              : undefined
          }
        >
          <Bot className="w-4 h-4" />
        </div>
        <div className="font-semibold text-sm truncate">
          {agent?.name || "Cargando asistente..."}
        </div>
      </div>

      <div
        className={`flex-1 overflow-y-auto p-3.5 space-y-3 ${
          isDark ? "bg-[#121214]" : "bg-slate-50"
        }`}
      >
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${
              m.role === "user" ? "items-end" : "items-start"
            }`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap leading-relaxed ${
                m.role === "user"
                  ? "text-white"
                  : isDark
                  ? "bg-[#1C1C1F] border border-[#2E2E32] text-[#E4E4E7]"
                  : "bg-white border text-slate-800"
              }`}
              style={m.role === "user" ? { backgroundColor: accent } : undefined}
            >
              {m.content}
            </div>
            {m.sources && m.sources.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1 max-w-[85%]">
                {m.sources.map((s, i) => (
                  <span
                    key={i}
                    className={`inline-flex items-center gap-1 text-[10px] px-2 py-0.5 rounded ${
                      isDark
                        ? "bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA]"
                        : "bg-slate-200 text-slate-700"
                    }`}
                  >
                    <FileText className="w-3 h-3" />
                    {s.fileName} (p.{s.pageNumber})
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div
            className={`text-xs ${
              isDark ? "text-[#71717A] animate-pulse" : "text-slate-400"
            }`}
          >
            Buscando en documentos...
          </div>
        )}
      </div>

      <form
        onSubmit={sendMessage}
        className={`p-2.5 border-t flex gap-2 ${
          isDark
            ? "bg-[#141416] border-[#232326]"
            : "bg-white border-slate-200"
        }`}
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu pregunta..."
          className={`flex-1 px-3.5 py-2 text-sm rounded-xl focus:outline-none ${
            isDark
              ? "bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:border-[#3F3F46]"
              : "border focus:ring-2"
          }`}
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-3.5 py-2 rounded-xl text-white text-sm disabled:opacity-40 transition-opacity flex items-center justify-center"
          style={{ backgroundColor: accent }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

export default RagEmbedChat;
