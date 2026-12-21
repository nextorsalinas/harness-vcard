import React, { useState, useRef, useEffect } from "react";
import baseImage from "../assets/base.png";
import { renderStyledQrDataUrl } from "../utils/styledQr";
import {
  Plus,
  SlidersHorizontal,
  ArrowUp,
  Download,
  CheckCircle2,
  X,
  Trash2,
  MessageSquare,
  PanelLeft,
  Clock,
} from "lucide-react";

const AccessCardArtifact = ({ artifact }) => {
  const [cardUrl, setCardUrl] = useState(artifact.imageDataUrl || "");

  useEffect(() => {
    const data = artifact.cardData;
    if (!data?.url) return;

    let cancelled = false;
    const renderCard = async () => {
      try {
        const qrSize = 480;
        const qrDataUrl = await renderStyledQrDataUrl({
          data: data.url,
          width: qrSize,
          height: qrSize,
          margin: 20,
        });
        const qrImg = new Image();
        qrImg.src = qrDataUrl;
        await new Promise((resolve, reject) => {
          qrImg.onload = resolve;
          qrImg.onerror = reject;
        });

        const baseImg = new Image();
        baseImg.src = baseImage;
        await new Promise((resolve, reject) => {
          baseImg.onload = resolve;
          baseImg.onerror = reject;
        });

        const canvas = document.createElement("canvas");
        canvas.width = baseImg.width;
        canvas.height = baseImg.height;
        const ctx = canvas.getContext("2d");

        ctx.drawImage(baseImg, 0, 0);
        ctx.drawImage(qrImg, 65, 186, qrSize, qrSize);

        if (data.doctorName) {
          ctx.font = "bold 40px Poppins, Inter, sans-serif";
          ctx.fillStyle = "#000000";
          ctx.textAlign = "center";
          ctx.fillText(data.doctorName, canvas.width / 2, 186 + qrSize + 80);
        }

        if (data.password) {
          ctx.font = "bold 30px Poppins, Inter, sans-serif";
          ctx.fillStyle = "#FF0000";
          ctx.textAlign = "center";
          ctx.fillText(data.password, canvas.width / 2, 186 + qrSize + 150);
        }

        if (!cancelled) {
          setCardUrl(canvas.toDataURL("image/png"));
        }
      } catch {
        // Fallback to plain QR if canvas fails
      }
    };

    renderCard();
    return () => {
      cancelled = true;
    };
  }, [artifact]);

  return (
    <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3 flex flex-col items-center gap-2">
      <div className="text-xs font-medium text-white text-center">
        {artifact.title}
      </div>
      {cardUrl && (
        <img
          src={cardUrl}
          alt={artifact.title}
          className="w-44 h-auto object-contain bg-white rounded-lg p-1"
        />
      )}
      {artifact.subtitle && (
        <div className="text-[11px] text-[#A1A1AA] break-all text-center">
          {artifact.subtitle}
        </div>
      )}
      {cardUrl && (
        <a
          href={cardUrl}
          download={artifact.filename || "tarjeta_acceso.png"}
          className="inline-flex items-center gap-1.5 text-xs bg-white text-[#121214] font-medium px-3 py-1.5 rounded-lg hover:bg-[#E4E4E7] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Descargar Tarjeta
        </a>
      )}
    </div>
  );
};

const StyledQrArtifact = ({ artifact }) => {
  const [qrUrl, setQrUrl] = useState(artifact.imageDataUrl || "");

  useEffect(() => {
    const payload = artifact.qrPayload || artifact.subtitle;
    if (!payload) return;

    let cancelled = false;
    renderStyledQrDataUrl({
      data: payload,
      width: 320,
      height: 320,
      margin: 28,
      color: artifact.qrColor || "#000000",
    })
      .then((url) => {
        if (!cancelled && url) setQrUrl(url);
      })
      .catch(() => {
        // Keep fallback imageDataUrl
      });

    return () => {
      cancelled = true;
    };
  }, [artifact]);

  return (
    <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3 flex flex-col items-center gap-2">
      <div className="text-xs font-medium text-white text-center">
        {artifact.title}
      </div>
      {qrUrl && (
        <img
          src={qrUrl}
          alt={artifact.title}
          className="w-40 h-40 object-contain bg-white rounded-lg p-1"
        />
      )}
      {artifact.subtitle && (
        <div className="text-[11px] text-[#A1A1AA] break-all text-center">
          {artifact.subtitle}
        </div>
      )}
      {qrUrl && (
        <a
          href={qrUrl}
          download={artifact.filename || "qr.png"}
          className="inline-flex items-center gap-1.5 text-xs bg-white text-[#121214] font-medium px-3 py-1.5 rounded-lg hover:bg-[#E4E4E7] transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Descargar PNG
        </a>
      )}
    </div>
  );
};

const VcfArtifact = ({ artifact }) => {
  const [copied, setCopied] = useState(false);

  const handleDownload = () => {
    const blob = new Blob([artifact.vcfContent || ""], {
      type: "text/vcard;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = artifact.filename || "contacto.vcf";
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(artifact.vcfContent || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3.5 flex flex-col gap-2.5 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-medium text-white">{artifact.title}</div>
          {artifact.subtitle && (
            <div className="text-[11px] text-[#A1A1AA]">{artifact.subtitle}</div>
          )}
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="text-[11px] text-blue-400 hover:text-blue-300 px-2 py-1 rounded bg-[#141416] border border-[#2E2E32]"
        >
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
      <pre className="bg-[#121214] border border-[#232326] rounded-lg p-2.5 text-[11px] font-mono text-[#E4E4E7] overflow-x-auto whitespace-pre-wrap break-all max-h-48">
        {artifact.vcfContent}
      </pre>
      <button
        type="button"
        onClick={handleDownload}
        className="self-start inline-flex items-center gap-1.5 text-xs bg-white text-[#121214] font-medium px-3 py-1.5 rounded-lg hover:bg-[#E4E4E7] transition-colors"
      >
        <Download className="w-3.5 h-3.5" />
        Descargar {artifact.filename || "contacto.vcf"}
      </button>
    </div>
  );
};

const CodeResultArtifact = ({ artifact }) => {
  const [copied, setCopied] = useState(false);

  const formattedResult =
    artifact.result !== null && artifact.result !== undefined
      ? typeof artifact.result === "string"
        ? artifact.result
        : JSON.stringify(artifact.result, null, 2)
      : "";

  const handleCopy = () => {
    navigator.clipboard.writeText(formattedResult || artifact.error || "");
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const isSuccess = artifact.status === "success";

  return (
    <div className="bg-[#1C1C1F] border border-[#2E2E32] rounded-xl p-3.5 flex flex-col gap-2.5 sm:col-span-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs font-medium text-white truncate">
            {artifact.title}
          </span>
          <span
            className={`text-[10px] px-2 py-0.5 rounded-full border ${
              isSuccess
                ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                : "bg-red-500/10 border-red-500/30 text-red-400"
            }`}
          >
            {artifact.status || "done"}
          </span>
          {artifact.subtitle && (
            <span className="text-[11px] text-[#71717A] font-mono">
              {artifact.subtitle}
            </span>
          )}
        </div>
        {(formattedResult || artifact.error) && (
          <button
            type="button"
            onClick={handleCopy}
            className="text-[11px] text-blue-400 hover:text-blue-300 px-2 py-1 rounded bg-[#141416] border border-[#2E2E32] shrink-0"
          >
            {copied ? "Copiado" : "Copiar"}
          </button>
        )}
      </div>

      {artifact.code && (
        <pre className="bg-[#121214] border border-[#232326] rounded-lg p-2.5 text-[11px] font-mono text-[#A1A1AA] overflow-x-auto whitespace-pre-wrap max-h-36">
          {artifact.code}
        </pre>
      )}

      {formattedResult && (
        <div>
          <div className="text-[10px] uppercase tracking-wider text-[#71717A] mb-1">
            Resultado
          </div>
          <pre className="bg-[#121214] border border-[#232326] rounded-lg p-2.5 text-[11px] font-mono text-emerald-300 overflow-x-auto whitespace-pre-wrap max-h-48">
            {formattedResult}
          </pre>
        </div>
      )}

      {artifact.logs && artifact.logs.length > 0 && (
        <pre className="bg-[#121214] border border-[#232326] rounded-lg p-2 text-[11px] font-mono text-[#A1A1AA] overflow-x-auto">
          {artifact.logs.join("\n")}
        </pre>
      )}

      {artifact.error && (
        <pre className="bg-red-500/10 border border-red-500/20 rounded-lg p-2.5 text-[11px] font-mono text-red-400 overflow-x-auto whitespace-pre-wrap">
          {artifact.error}
        </pre>
      )}
    </div>
  );
};

// Archivo generado por un agente (Excel, PDF, PowerPoint): se descarga desde el navegador.
const FileArtifact = ({ artifact }) => {
  const ext = (artifact.filename || "").split(".").pop().toUpperCase();
  const sizeKb = artifact.size ? Math.max(1, Math.round(artifact.size / 1024)) : null;

  const handleDownload = () => {
    const bin = atob(artifact.base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: artifact.mime }));
    const a = document.createElement("a");
    a.href = url;
    a.download = artifact.filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  return (
    <div className="col-span-full flex items-center justify-between gap-3 bg-[#1C1C1F] border border-[#2E2E32] rounded-xl px-3.5 py-2.5">
      <div className="min-w-0">
        <div className="text-xs font-medium text-[#F4F4F5] truncate">
          {artifact.filename}
        </div>
        <div className="text-[11px] text-[#71717A]">
          {ext}
          {sizeKb ? ` · ${sizeKb} KB` : ""}
        </div>
      </div>
      {artifact.base64 ? (
        <button
          type="button"
          onClick={handleDownload}
          className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Descargar
        </button>
      ) : (
        <span className="text-[11px] text-[#71717A]">
          Ya no disponible: vuelve a generarlo
        </span>
      )}
    </div>
  );
};

const STORAGE_KEY = "arnes_conversations_v1";
const ACTIVE_KEY = "arnes_active_conversation_v1";
const AGENT_KEY = "arnes_selected_agent_v1";

const loadConversations = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const saveConversations = (list) => {
  try {
    // Los archivos generados (base64) pesan mucho: no se guardan al recargar.
    const light = list.map((c) => ({
      ...c,
      messages: (c.messages || []).map((m) =>
        m.artifacts?.some((a) => a.type === "file")
          ? {
              ...m,
              artifacts: m.artifacts.map((a) =>
                a.type === "file" ? { ...a, base64: undefined } : a
              ),
            }
          : m
      ),
    }));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(light));
  } catch {
    // Ignore storage quota errors
  }
};

const formatRelativeTime = (ts) => {
  if (!ts) return "";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "ahora";
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `hace ${diffH} h`;
  const diffD = Math.floor(diffH / 24);
  return `hace ${diffD} d`;
};

const makeTitle = (text) => {
  const clean = (text || "").replace(/\s+/g, " ").trim();
  if (!clean) return "Nueva sesión";
  return clean.length > 42 ? `${clean.slice(0, 42)}…` : clean;
};

const AiHarness = () => {
  const [conversations, setConversations] = useState(() => loadConversations());
  const [activeId, setActiveId] = useState(() => {
    const savedId = localStorage.getItem(ACTIVE_KEY);
    const list = loadConversations();
    if (savedId && list.some((c) => c.id === savedId)) return savedId;
    return list[0]?.id || null;
  });
  const [showSidebar, setShowSidebar] = useState(true);
  const [input, setInput] = useState("");
  const [apiKey, setApiKey] = useState(
    () => sessionStorage.getItem("deepseek_api_key") || ""
  );
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [loading, setLoading] = useState(false);
  const messagesEndRef = useRef(null);

  // Agentes disponibles según el rol de la sesión (el servidor decide cuáles).
  const [agents, setAgents] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState(
    () => localStorage.getItem(AGENT_KEY) || ""
  );

  useEffect(() => {
    let alive = true;
    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => {
        if (alive && Array.isArray(d.agents)) setAgents(d.agents);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const activeConversation =
    conversations.find((c) => c.id === activeId) || null;
  const messages = activeConversation?.messages || [];
  // Una sesión conserva el agente con el que empezó; una nueva usa el seleccionado.
  const currentAgentId = activeConversation
    ? activeConversation.agentId || ""
    : agents.some((a) => a.id === selectedAgentId)
    ? selectedAgentId
    : "";
  const currentAgent = agents.find((a) => a.id === currentAgentId) || null;

  const handleSelectAgent = (id) => {
    setSelectedAgentId(id);
    if (id) localStorage.setItem(AGENT_KEY, id);
    else localStorage.removeItem(AGENT_KEY);
  };

  useEffect(() => {
    saveConversations(conversations);
  }, [conversations]);

  useEffect(() => {
    if (activeId) localStorage.setItem(ACTIVE_KEY, activeId);
    else localStorage.removeItem(ACTIVE_KEY);
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, loading]);

  const handleSaveKey = (val) => {
    setApiKey(val);
    if (val) sessionStorage.setItem("deepseek_api_key", val);
    else sessionStorage.removeItem("deepseek_api_key");
  };

  const handleNewSession = () => {
    if (loading) return;
    setActiveId(null);
  };

  const handleDeleteSession = (e, id) => {
    e.stopPropagation();
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
    }
  };

  const upsertConversationMessages = (
    convId,
    nextMessages,
    firstUserText,
    agentIdForNew = ""
  ) => {
    setConversations((prev) => {
      const exists = prev.some((c) => c.id === convId);
      if (exists) {
        const updated = prev.map((c) =>
          c.id === convId
            ? {
                ...c,
                messages: nextMessages,
                updatedAt: Date.now(),
                title:
                  c.title && c.title !== "Nueva sesión"
                    ? c.title
                    : makeTitle(firstUserText),
              }
            : c
        );
        return [...updated].sort((a, b) => b.updatedAt - a.updatedAt);
      }
      const created = {
        id: convId,
        title: makeTitle(firstUserText),
        messages: nextMessages,
        updatedAt: Date.now(),
        agentId: agentIdForNew || undefined,
      };
      return [created, ...prev];
    });
  };

  const sendMessage = async (textOverride) => {
    const content = (textOverride ?? input).trim();
    if (!content || loading) return;

    const convId = activeId || `conv_${Date.now()}`;
    if (!activeId) setActiveId(convId);

    const userMsg = { role: "user", content };
    const nextMessages = [...messages, userMsg];
    upsertConversationMessages(convId, nextMessages, content, currentAgentId);

    if (!textOverride) setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextMessages.map((m) => ({ role: m.role, content: m.content })),
          apiKey: apiKey || undefined,
          agentId: currentAgentId || undefined,
        }),
      });

      const data = await res.json();
      const assistantMsg = !res.ok
        ? {
            role: "assistant",
            content: data.error || "No se pudo completar tu solicitud.",
            toolEvents: [],
            artifacts: [],
          }
        : {
            role: "assistant",
            content: data.reply || "",
            toolEvents: data.toolEvents || [],
            artifacts: data.artifacts || [],
          };

      if (!res.ok && res.status === 400) {
        setShowKeyInput(true);
      }

      upsertConversationMessages(convId, [...nextMessages, assistantMsg], content);
    } catch (err) {
      const errMsg = {
        role: "assistant",
        content: `Error de conexión: ${err.message}`,
        toolEvents: [],
        artifacts: [],
      };
      upsertConversationMessages(convId, [...nextMessages, errMsg], content);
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
    <div className="bg-[#121214] text-[#F4F4F5] h-full w-full flex overflow-hidden relative">
      {/* Panel lateral de Sesiones estilo Devin */}
      {showSidebar && (
        <aside className="w-60 sm:w-64 shrink-0 border-r border-[#232326] bg-[#141416] flex flex-col h-full">
          <div className="px-4 py-3.5 flex items-center justify-between border-b border-[#232326]">
            <span className="text-sm font-medium text-[#E4E4E7]">Sesiones</span>
            <button
              type="button"
              onClick={() => setShowSidebar(false)}
              className="p-1 rounded-lg text-[#71717A] hover:text-white hover:bg-[#27272A] transition-colors"
              title="Ocultar sesiones"
            >
              <PanelLeft className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3">
            <button
              type="button"
              onClick={handleNewSession}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-[#1C1C1F] hover:bg-[#27272A] border border-[#2E2E32] text-sm text-[#E4E4E7] transition-colors"
            >
              <Plus className="w-4 h-4 text-[#A1A1AA]" />
              <span>Nueva sesión</span>
            </button>
          </div>

          <div className="px-4 pb-2 flex items-center gap-1.5 text-xs text-[#71717A]">
            <Clock className="w-3.5 h-3.5" />
            <span>Recientes</span>
            {conversations.length > 0 && (
              <span className="ml-1 text-[#A1A1AA]">{conversations.length}</span>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-1">
            {conversations.length === 0 ? (
              <div className="px-3 py-6 text-xs text-[#71717A] text-center">
                Tus conversaciones se guardarán aquí automáticamente.
              </div>
            ) : (
              conversations.map((conv) => {
                const isSelected = conv.id === activeId;
                return (
                  <div
                    key={conv.id}
                    onClick={() => !loading && setActiveId(conv.id)}
                    className={`group flex items-start justify-between gap-2 px-3 py-2 rounded-xl cursor-pointer transition-colors ${
                      isSelected
                        ? "bg-[#27272A] text-white"
                        : "text-[#A1A1AA] hover:bg-[#1C1C1F] hover:text-[#E4E4E7]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">
                        {conv.title || "Nueva sesión"}
                      </div>
                      <div className="text-[11px] text-[#71717A] mt-0.5 flex items-center gap-1">
                        <MessageSquare className="w-3 h-3" />
                        <span>{formatRelativeTime(conv.updatedAt)}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => handleDeleteSession(e, conv.id)}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-[#71717A] hover:text-red-400 transition-opacity"
                      title="Eliminar sesión"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </aside>
      )}

      {/* Área principal del Agente */}
      <div className="flex-1 h-full flex flex-col justify-between px-4 py-6 md:px-8 overflow-y-auto relative">
        {!showSidebar && (
          <button
            type="button"
            onClick={() => setShowSidebar(true)}
            className="absolute top-4 left-4 p-2 rounded-xl bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
            title="Mostrar sesiones"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
        )}

        <div
          className={`max-w-2xl w-full mx-auto flex flex-col flex-1 ${
            hasMessages ? "justify-between" : "justify-center pb-12"
          }`}
        >
          {/* Encabezado estilo Devin */}
          <div
            className={`flex items-center justify-between ${
              hasMessages ? "mb-4 pb-3 border-b border-[#232326]" : "mb-5"
            }`}
          >
            <div className="flex items-center gap-3">
              <img
                src="/arnes-isotipo-white.png"
                alt="Arnes"
                className="h-8 w-auto object-contain"
              />
              <span className="text-2xl font-light tracking-normal text-white">
                Arnes
              </span>
            </div>

            <div className="flex items-center gap-3">
              {/* Selector de agente: solo aparece si la sesión tiene agentes habilitados */}
              {agents.length > 0 &&
                (hasMessages ? (
                  currentAgent && (
                    <span className="text-[11px] px-2.5 py-1 rounded-full bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA]">
                      {currentAgent.name}
                    </span>
                  )
                ) : (
                  <select
                    value={currentAgentId}
                    onChange={(e) => handleSelectAgent(e.target.value)}
                    className="text-xs bg-[#1C1C1F] text-[#E4E4E7] border border-[#2E2E32] rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-[#52525B]"
                    title="Agente"
                  >
                    <option value="">Asistente Arnes</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                ))}
              {hasMessages && (
                <button
                  onClick={handleNewSession}
                  className="text-xs text-[#A1A1AA] hover:text-white transition-colors"
                >
                  Nueva sesión
                </button>
              )}
            </div>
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
            <div className="flex-1 overflow-y-auto space-y-5 mb-6 pr-1">
              {messages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`flex flex-col ${
                    msg.role === "user" ? "items-end" : "items-start"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    <div className="flex items-start gap-2.5 max-w-[92%]">
                      <div className="w-7 h-7 rounded-full overflow-hidden border border-[#2E2E32] shrink-0 mt-0.5 bg-[#1C1C1F] flex items-center justify-center p-1">
                        <img
                          src="/arnes-isotipo-white.png"
                          alt="Arnes"
                          className="w-full h-full object-contain"
                        />
                      </div>
                      <div className="rounded-2xl px-3.5 py-2 text-sm leading-relaxed whitespace-pre-wrap text-[#E4E4E7]">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div className="max-w-[88%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap bg-[#27272A] text-white border border-[#3F3F46]">
                      {msg.content}
                    </div>
                  )}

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
                      {msg.artifacts.map((art, i) =>
                        art.type === "access_card" && art.cardData ? (
                          <AccessCardArtifact key={i} artifact={art} />
                        ) : art.type === "vcf" && art.vcfContent ? (
                          <VcfArtifact key={i} artifact={art} />
                        ) : art.type === "file" ? (
                          <FileArtifact key={i} artifact={art} />
                        ) : art.type === "code_result" ? (
                          <CodeResultArtifact key={i} artifact={art} />
                        ) : (
                          <StyledQrArtifact key={i} artifact={art} />
                        )
                      )}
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
          ) : null}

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
                  onClick={handleNewSession}
                  className="p-1.5 rounded-lg hover:bg-[#27272A] hover:text-white transition-colors"
                  title="Nueva sesión"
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
        </div>
      </div>
    </div>
  );
};

export default AiHarness;
