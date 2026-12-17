import React, { useEffect, useState } from "react";
import {
  Bot,
  FolderUp,
  Plus,
  Trash2,
  Settings,
  MessageSquare,
  Code2,
  FileText,
  Check,
  Copy,
  Send,
  ExternalLink,
  PanelRight,
  RefreshCw,
  X,
} from "lucide-react";
import { extractPagesFromFile } from "../utils/ragFileExtractor";
import { ragFetch } from "../utils/ragApi";

const RagStudio = () => {
  const [agents, setAgents] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [agentForm, setAgentForm] = useState({
    name: "",
    description: "",
    system_prompt: "",
    welcome_message: "",
    theme_color: "#2563eb",
  });
  const [documents, setDocuments] = useState([]);
  const [tab, setTab] = useState("docs");
  const [newAgentName, setNewAgentName] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadLog, setUploadLog] = useState([]);
  const [copiedKey, setCopiedKey] = useState("");

  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const [showSplitEmbed, setShowSplitEmbed] = useState(false);
  const [embedRefreshKey, setEmbedRefreshKey] = useState(0);

  const loadAgents = async (selectFirst = false) => {
    try {
      const res = await ragFetch("rag-agents");
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg(data.error || "Error cargando agentes");
        return;
      }
      const list = data.agents || [];
      setAgents(list);
      if (selectFirst && list.length > 0 && !selectedId) {
        setSelectedId(list[0].id);
      }
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  const loadAgentDetail = async (id) => {
    if (!id) return;
    try {
      const res = await ragFetch(`rag-agents?id=${encodeURIComponent(id)}`);
      const data = await res.json();
      if (data.agent) {
        setAgentForm({
          name: data.agent.name || "",
          description: data.agent.description || "",
          system_prompt: data.agent.system_prompt || "",
          welcome_message: data.agent.welcome_message || "",
          theme_color: data.agent.theme_color || "#2563eb",
        });
        setDocuments(data.documents || []);
        setChatMessages([
          {
            role: "assistant",
            content:
              data.agent.welcome_message ||
              "¡Hola! Pregúntame sobre los documentos.",
            sources: [],
          },
        ]);
      }
    } catch (err) {
      setStatusMsg(err.message);
    }
  };

  useEffect(() => {
    loadAgents(true);
  }, []);

  useEffect(() => {
    if (selectedId) loadAgentDetail(selectedId);
  }, [selectedId]);

  const handleCreateAgent = async (e) => {
    e.preventDefault();
    if (!newAgentName.trim()) return;
    const res = await ragFetch("rag-agents", {
      method: "POST",
      body: JSON.stringify({ name: newAgentName.trim() }),
    });
    const data = await res.json();
    if (res.ok && data.agent) {
      setNewAgentName("");
      await loadAgents(false);
      setSelectedId(data.agent.id);
    } else {
      setStatusMsg(data.error || "No se pudo crear el agente.");
    }
  };

  const handleDeleteAgent = async (id) => {
    if (!window.confirm("¿Eliminar este agente y todos sus documentos RAG?"))
      return;
    await ragFetch(`rag-agents?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    setSelectedId(null);
    setDocuments([]);
    loadAgents(true);
  };

  const handleSaveAgent = async (e) => {
    e.preventDefault();
    if (!selectedId) return;
    const res = await ragFetch("rag-agents", {
      method: "PUT",
      body: JSON.stringify({ id: selectedId, ...agentForm }),
    });
    const data = await res.json();
    if (res.ok) {
      setStatusMsg("Configuración guardada.");
      setEmbedRefreshKey((k) => k + 1);
      loadAgents(false);
    } else {
      setStatusMsg(data.error || "Error al guardar.");
    }
  };

  const handleFilesSelected = async (fileList) => {
    if (!selectedId || !fileList || fileList.length === 0) return;
    const supported = Array.from(fileList).filter((f) =>
      /\.(pdf|png|jpe?g|webp|txt|md|csv|json)$/i.test(f.name)
    );
    if (supported.length === 0) {
      setStatusMsg(
        "No se encontraron archivos soportados (PDF, JPG, PNG, TXT, MD, CSV)."
      );
      return;
    }

    setUploading(true);
    setUploadLog([]);
    for (const file of supported) {
      try {
        setUploadLog((prev) => [...prev, `Procesando ${file.name}...`]);
        const { fileType, pages } = await extractPagesFromFile(file);

        const res = await ragFetch("rag-ingest", {
          method: "POST",
          body: JSON.stringify({
            agentId: selectedId,
            fileName: file.webkitRelativePath || file.name,
            fileType,
            pages,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setUploadLog((prev) => [
            ...prev,
            `Error en ${file.name}: ${data.error}`,
          ]);
        } else {
          setUploadLog((prev) => [
            ...prev,
            `OK ${file.name}: ${data.chunkCount} chunks (${data.ocrPagesCount} págs. OCR)`,
          ]);
        }
      } catch (err) {
        setUploadLog((prev) => [
          ...prev,
          `Error en ${file.name}: ${err.message}`,
        ]);
      }
    }
    setUploading(false);
    loadAgentDetail(selectedId);
  };

  const handleTestChat = async (e) => {
    e.preventDefault();
    const content = chatInput.trim();
    if (!content || chatLoading || !selectedId) return;

    const next = [...chatMessages, { role: "user", content }];
    setChatMessages(next);
    setChatInput("");
    setChatLoading(true);

    try {
      const res = await ragFetch("rag-chat", {
        method: "POST",
        body: JSON.stringify({
          agentId: selectedId,
          messages: next.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      setChatMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: res.ok ? data.reply : `Error: ${data.error}`,
          sources: data.sources || [],
        },
      ]);
    } catch (err) {
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${err.message}`, sources: [] },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const scriptSnippet = selectedId
    ? `<script src="${origin}/widget.js" data-agent-id="${selectedId}" data-color="${agentForm.theme_color}" data-title="${agentForm.name}"></script>`
    : "";
  const iframeSnippet = selectedId
    ? `<iframe src="${origin}/embed/${selectedId}" width="380" height="560" style="border:0;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,0.15);"></iframe>`
    : "";

  const copyText = (key, text) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1800);
  };

  const selectedAgent = agents.find((a) => a.id === selectedId);

  const tabs = [
    {
      id: "docs",
      label: `Carpeta y PDFs (${documents.length})`,
      icon: FolderUp,
    },
    {
      id: "config",
      label: "Configurar Agente",
      icon: Settings,
    },
    {
      id: "embed",
      label: "Probar & Embebible",
      icon: Code2,
    },
  ];

  return (
    <div
      className={`${
        showSplitEmbed && selectedId ? "max-w-[1600px]" : "max-w-7xl"
      } mx-auto space-y-5 text-[#F4F4F5]`}
    >
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-[#141416] border border-[#232326] rounded-xl px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center text-[#F4F4F5]">
            <Bot className="w-5 h-5 text-blue-400" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-[#F4F4F5]">
              Rag Builder
            </h1>
            <p className="text-xs text-[#A1A1AA]">
              PDF / OCR + Supabase pgvector + DeepSeek
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {statusMsg && (
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1C1C1F] border border-[#3F3F46] text-xs text-[#E4E4E7]">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
              <span>{statusMsg}</span>
              <button
                type="button"
                onClick={() => setStatusMsg("")}
                className="text-[#A1A1AA] hover:text-[#F4F4F5] transition-colors"
                aria-label="Cerrar mensaje"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {selectedId && (
            <button
              type="button"
              onClick={() => setShowSplitEmbed((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                showSplitEmbed
                  ? "bg-blue-600 border-blue-500 text-white"
                  : "bg-[#1C1C1F] border-[#2E2E32] text-[#E4E4E7] hover:bg-[#232326]"
              }`}
            >
              <PanelRight className="w-3.5 h-3.5" />
              <span>
                {showSplitEmbed
                  ? "Cerrar vista dividida"
                  : "Vista embebida dividida"}
              </span>
            </button>
          )}
        </div>
      </header>

      <div
        className={
          showSplitEmbed && selectedId
            ? "grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch"
            : ""
        }
      >
      {/* Main Workspace */}
      <div
        className={`${
          showSplitEmbed && selectedId ? "xl:col-span-7 " : ""
        }bg-[#141416] border border-[#232326] rounded-xl overflow-hidden flex flex-col lg:flex-row min-h-[640px]`}
      >
        {/* Agents Sidebar */}
        <aside className="w-full lg:w-72 shrink-0 bg-[#141416] border-b lg:border-b-0 lg:border-r border-[#232326] p-4 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[#71717A]">
              Agentes ({agents.length})
            </span>
          </div>

          <form onSubmit={handleCreateAgent} className="flex gap-2">
            <input
              type="text"
              value={newAgentName}
              onChange={(e) => setNewAgentName(e.target.value)}
              placeholder="Nuevo agente..."
              className="flex-1 min-w-0 px-3 py-2 text-sm rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
            />
            <button
              type="submit"
              className="px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors shrink-0 flex items-center justify-center"
              title="Crear agente"
            >
              <Plus className="w-4 h-4" />
            </button>
          </form>

          <div className="flex-1 space-y-1 overflow-y-auto max-h-60 lg:max-h-none pr-0.5">
            {agents.map((a) => {
              const isActive = selectedId === a.id;
              return (
                <div
                  key={a.id}
                  onClick={() => setSelectedId(a.id)}
                  className={`group flex items-center justify-between px-3 py-2.5 rounded-lg cursor-pointer text-sm transition-colors ${
                    isActive
                      ? "bg-[#27272A] text-[#F4F4F5] font-medium border border-[#3F3F46]"
                      : "text-[#A1A1AA] hover:bg-[#1C1C1F] hover:text-[#E4E4E7] border border-transparent"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: a.theme_color || "#2563eb" }}
                    />
                    <span className="truncate">{a.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteAgent(a.id);
                    }}
                    className="text-[#71717A] hover:text-red-400 p-1 rounded transition-colors opacity-80 group-hover:opacity-100"
                    title="Eliminar agente"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}

            {agents.length === 0 && (
              <div className="rounded-lg border border-dashed border-[#2E2E32] p-4 text-center">
                <p className="text-xs text-[#71717A]">
                  Crea tu primer agente para empezar.
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Main Content Panel */}
        <section className="flex-1 bg-[#121214] p-5 md:p-6 flex flex-col min-w-0">
          {!selectedId ? (
            <div className="flex-1 flex items-center justify-center">
              <div className="max-w-md w-full bg-[#141416] border border-[#232326] rounded-xl p-8 text-center space-y-2">
                <div className="w-11 h-11 rounded-full bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center mx-auto text-[#A1A1AA]">
                  <Bot className="w-5 h-5" />
                </div>
                <h2 className="text-sm font-medium text-[#F4F4F5]">
                  Ningún agente seleccionado
                </h2>
                <p className="text-xs text-[#A1A1AA] leading-relaxed">
                  Selecciona o crea un agente en la barra lateral para subir tu
                  carpeta de PDFs o imágenes, probar el chat y generar el código
                  embebible.
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5 flex-1 flex flex-col">
              {/* Agent title + Segmented Control */}
              <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 pb-4 border-b border-[#232326]">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#F4F4F5] truncate">
                    {selectedAgent?.name || agentForm.name || "Agente RAG"}
                  </h2>
                  <p className="text-xs text-[#71717A] truncate">
                    ID: {selectedId}
                  </p>
                </div>

                <div className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[#141416] border border-[#232326]">
                  {tabs.map((t) => {
                    const Icon = t.icon;
                    const active = tab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          active
                            ? "bg-[#27272A] text-[#F4F4F5] shadow-sm border border-[#3F3F46]"
                            : "text-[#A1A1AA] hover:text-[#E4E4E7] hover:bg-[#1C1C1F] border border-transparent"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab: Documentos */}
              {tab === "docs" && (
                <div className="space-y-5">
                  <div className="bg-[#141416] border border-dashed border-[#3F3F46] rounded-xl p-6 space-y-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-semibold text-[#F4F4F5]">
                        Sube una carpeta con PDFs o imágenes
                      </h3>
                      <p className="text-xs text-[#A1A1AA] leading-relaxed">
                        Las páginas con texto se extraen directo; las páginas
                        escaneadas o imágenes se leen con Gemini OCR y se
                        indexan en Supabase pgvector.
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-3">
                      <label
                        className={`cursor-pointer px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 transition-colors ${
                          uploading
                            ? "bg-blue-600/50 text-white/70 cursor-not-allowed"
                            : "bg-blue-600 hover:bg-blue-500 text-white"
                        }`}
                      >
                        <FolderUp className="w-4 h-4" />
                        {uploading ? "Procesando..." : "Subir Carpeta"}
                        <input
                          type="file"
                          webkitdirectory=""
                          directory=""
                          multiple
                          disabled={uploading}
                          onChange={(e) => handleFilesSelected(e.target.files)}
                          className="hidden"
                        />
                      </label>

                      <label
                        className={`cursor-pointer px-4 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-2 bg-[#1C1C1F] border border-[#2E2E32] text-[#E4E4E7] hover:bg-[#232326] transition-colors ${
                          uploading ? "opacity-50 cursor-not-allowed" : ""
                        }`}
                      >
                        <FileText className="w-4 h-4 text-[#A1A1AA]" />
                        Subir Archivos Sueltos
                        <input
                          type="file"
                          multiple
                          accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv"
                          disabled={uploading}
                          onChange={(e) => handleFilesSelected(e.target.files)}
                          className="hidden"
                        />
                      </label>
                    </div>

                    {uploadLog.length > 0 && (
                      <div className="bg-[#121214] border border-[#232326] text-[#E4E4E7] rounded-lg p-3.5 text-xs font-mono space-y-1 max-h-44 overflow-y-auto">
                        {uploadLog.map((line, i) => (
                          <div
                            key={i}
                            className={
                              line.startsWith("Error")
                                ? "text-red-400"
                                : line.startsWith("OK")
                                ? "text-emerald-400"
                                : "text-[#A1A1AA]"
                            }
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-[#141416] border border-[#232326] rounded-xl p-5">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="font-semibold text-sm text-[#F4F4F5]">
                        Documentos indexados
                      </h3>
                      <span className="text-xs text-[#71717A]">
                        {documents.length} archivo(s)
                      </span>
                    </div>

                    {documents.length === 0 ? (
                      <p className="text-xs text-[#71717A] py-4 text-center">
                        Aún no hay documentos indexados en este agente.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#232326]">
                        {documents.map((doc) => (
                          <div
                            key={doc.id}
                            className="py-3 flex items-center justify-between gap-4"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-8 h-8 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] flex items-center justify-center shrink-0">
                                <FileText className="w-4 h-4 text-[#A1A1AA]" />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-medium text-[#E4E4E7] truncate">
                                  {doc.file_name}
                                </div>
                                <div className="text-xs text-[#71717A]">
                                  {doc.file_type.toUpperCase()} ·{" "}
                                  {doc.page_count} pág(s)
                                </div>
                              </div>
                            </div>
                            <span className="px-2.5 py-1 rounded-md bg-[#1C1C1F] border border-[#2E2E32] text-xs font-medium text-[#A1A1AA] shrink-0">
                              {doc.chunk_count} chunks
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Tab: Configuración */}
              {tab === "config" && (
                <form
                  onSubmit={handleSaveAgent}
                  className="bg-[#141416] border border-[#232326] rounded-xl p-5 md:p-6 space-y-5"
                >
                  <div>
                    <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      Nombre del agente
                    </label>
                    <input
                      type="text"
                      value={agentForm.name}
                      onChange={(e) =>
                        setAgentForm({ ...agentForm, name: e.target.value })
                      }
                      className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                      System Prompt (Instrucciones del agente)
                    </label>
                    <textarea
                      rows={5}
                      value={agentForm.system_prompt}
                      onChange={(e) =>
                        setAgentForm({
                          ...agentForm,
                          system_prompt: e.target.value,
                        })
                      }
                      className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Mensaje de bienvenida
                      </label>
                      <input
                        type="text"
                        value={agentForm.welcome_message}
                        onChange={(e) =>
                          setAgentForm({
                            ...agentForm,
                            welcome_message: e.target.value,
                          })
                        }
                        className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#A1A1AA] mb-1.5">
                        Color del widget
                      </label>
                      <div className="flex items-center gap-3">
                        <input
                          type="color"
                          value={agentForm.theme_color}
                          onChange={(e) =>
                            setAgentForm({
                              ...agentForm,
                              theme_color: e.target.value,
                            })
                          }
                          className="h-10 w-16 bg-[#1C1C1F] border border-[#2E2E32] rounded-lg cursor-pointer p-1"
                        />
                        <span className="text-xs font-mono text-[#A1A1AA] bg-[#1C1C1F] border border-[#2E2E32] px-2.5 py-1.5 rounded-lg">
                          {agentForm.theme_color}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium rounded-lg transition-colors"
                    >
                      Guardar Configuración
                    </button>
                  </div>
                </form>
              )}

              {/* Tab: Probar & Embebible (lado a lado) */}
              {tab === "embed" && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
                  {/* Izquierda: Prueba en vivo */}
                  <div className="bg-[#141416] border border-[#232326] rounded-xl flex flex-col h-[520px] overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#232326] bg-[#141416] flex items-center justify-between">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#F4F4F5]">
                        <MessageSquare className="w-4 h-4 text-blue-400" />
                        <span>Prueba en vivo (DeepSeek + RAG)</span>
                      </div>
                      <span className="text-[11px] text-[#71717A]">
                        {documents.length} doc(s) activos
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-[#121214]">
                      {chatMessages.map((m, idx) => (
                        <div
                          key={idx}
                          className={`flex flex-col ${
                            m.role === "user" ? "items-end" : "items-start"
                          }`}
                        >
                          <div
                            className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed ${
                              m.role === "user"
                                ? "bg-blue-600 text-white"
                                : "bg-[#1C1C1F] border border-[#2E2E32] text-[#E4E4E7]"
                            }`}
                          >
                            {m.content}
                          </div>
                          {m.sources && m.sources.length > 0 && (
                            <div className="mt-1.5 flex flex-wrap gap-1.5 max-w-[85%]">
                              {m.sources.map((s, i) => (
                                <span
                                  key={i}
                                  className="text-[11px] bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] px-2 py-0.5 rounded-md"
                                >
                                  {s.fileName} · p.{s.pageNumber}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                      {chatLoading && (
                        <div className="text-xs text-[#71717A] animate-pulse">
                          Consultando RAG...
                        </div>
                      )}
                    </div>

                    <form
                      onSubmit={handleTestChat}
                      className="p-3 border-t border-[#232326] bg-[#141416] flex gap-2"
                    >
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        placeholder="Pregunta sobre tus PDFs..."
                        className="flex-1 px-3.5 py-2 text-sm rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#F4F4F5] placeholder-[#71717A] focus:outline-none focus:border-[#3F3F46]"
                      />
                      <button
                        type="submit"
                        disabled={chatLoading || !chatInput.trim()}
                        className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg disabled:opacity-40 transition-colors flex items-center justify-center"
                        title="Enviar"
                      >
                        <Send className="w-4 h-4" />
                      </button>
                    </form>
                  </div>

                  {/* Derecha: Código Embebible */}
                  <div className="bg-[#141416] border border-[#232326] rounded-xl p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-semibold text-sm text-[#F4F4F5]">
                          Código Embebible
                        </h3>
                        <p className="text-xs text-[#71717A] mt-0.5">
                          Inserta este agente en cualquier sitio web mediante
                          script o iframe.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowSplitEmbed((v) => !v)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                          showSplitEmbed
                            ? "bg-blue-600 border-blue-500 text-white"
                            : "bg-[#1C1C1F] border-[#2E2E32] text-[#E4E4E7] hover:bg-[#232326]"
                        }`}
                      >
                        <PanelRight className="w-3.5 h-3.5" />
                        <span>
                          {showSplitEmbed
                            ? "Cerrar vista dividida"
                            : "Abrir vista embebida"}
                        </span>
                      </button>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-medium text-[#A1A1AA]">
                          1. Burbuja flotante (&lt;script&gt;)
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText("script", scriptSnippet)}
                          className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1C1C1F] border border-[#2E2E32] transition-colors"
                        >
                          {copiedKey === "script" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === "script" ? "Copiado" : "Copiar"}
                        </button>
                      </div>
                      <pre className="bg-[#121214] border border-[#232326] text-[#E4E4E7] p-3.5 rounded-lg text-xs font-mono overflow-x-auto">
                        {scriptSnippet}
                      </pre>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-xs font-medium text-[#A1A1AA]">
                          2. Contenedor (&lt;iframe&gt;)
                        </span>
                        <button
                          type="button"
                          onClick={() => copyText("iframe", iframeSnippet)}
                          className="text-xs text-blue-400 hover:text-blue-300 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#1C1C1F] border border-[#2E2E32] transition-colors"
                        >
                          {copiedKey === "iframe" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          {copiedKey === "iframe" ? "Copiado" : "Copiar"}
                        </button>
                      </div>
                      <pre className="bg-[#121214] border border-[#232326] text-[#E4E4E7] p-3.5 rounded-lg text-xs font-mono overflow-x-auto">
                        {iframeSnippet}
                      </pre>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Nueva pantalla dividida: Vista Embebida */}
      {showSplitEmbed && selectedId && (
        <aside className="xl:col-span-5 bg-[#141416] border border-[#232326] rounded-xl overflow-hidden flex flex-col min-h-[640px]">
          <div className="px-4 py-3 border-b border-[#232326] bg-[#141416] flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <PanelRight className="w-4 h-4 text-blue-400 shrink-0" />
              <span className="text-xs font-semibold text-[#F4F4F5] shrink-0">
                Vista Embebida
              </span>
              <span className="text-[11px] font-mono text-[#71717A] bg-[#1C1C1F] border border-[#2E2E32] px-2 py-0.5 rounded truncate">
                /embed/{selectedId}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setEmbedRefreshKey((k) => k + 1)}
                className="p-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
                title="Recargar vista embebida"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <a
                href={`/embed/${selectedId}`}
                target="_blank"
                rel="noreferrer"
                className="p-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
                title="Abrir en pestaña externa"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => setShowSplitEmbed(false)}
                className="p-1.5 rounded-lg bg-[#1C1C1F] border border-[#2E2E32] text-[#A1A1AA] hover:text-white transition-colors"
                title="Cerrar pantalla dividida"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <iframe
            key={`${selectedId}-${embedRefreshKey}`}
            src={`/embed/${selectedId}`}
            title="Vista embebida del agente RAG"
            className="w-full flex-1 min-h-[580px] border-0 bg-white"
          />
        </aside>
      )}
      </div>
    </div>
  );
};

export default RagStudio;
