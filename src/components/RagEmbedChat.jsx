import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Send, Bot, FileText } from "lucide-react";
import { ragFetch } from "../utils/ragApi";

const RagEmbedChat = () => {
  const { agentId } = useParams();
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
      <div className="h-screen flex items-center justify-center p-4 text-sm text-red-600 bg-white">
        {error}
      </div>
    );
  }

  return (
    <div className="h-screen flex flex-col bg-white">
      <div
        className="px-4 py-3 text-white flex items-center gap-2 shadow-sm"
        style={{ backgroundColor: accent }}
      >
        <Bot className="w-5 h-5" />
        <div className="font-semibold text-sm">{agent?.name || "Cargando asistente..."}</div>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm whitespace-pre-wrap ${
                m.role === "user" ? "text-white" : "bg-white border text-slate-800"
              }`}
              style={m.role === "user" ? { backgroundColor: accent } : undefined}
            >
              {m.content}
            </div>
            {m.sources && m.sources.length > 0 && (
              <div className="mt-1 flex flex-wrap gap-1 max-w-[85%]">
                {m.sources.map((s, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1 text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded"
                  >
                    <FileText className="w-3 h-3" />
                    {s.fileName} (p.{s.pageNumber})
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
        {loading && <div className="text-xs text-slate-400">Buscando en documentos...</div>}
      </div>

      <form onSubmit={sendMessage} className="p-2.5 border-t bg-white flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu pregunta..."
          className="flex-1 px-3 py-2 text-sm border rounded-xl focus:outline-none focus:ring-2"
        />
        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="px-3.5 py-2 rounded-xl text-white text-sm disabled:opacity-50"
          style={{ backgroundColor: accent }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

export default RagEmbedChat;
