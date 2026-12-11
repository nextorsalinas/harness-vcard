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
            content: data.agent.welcome_message || "¡Hola! Pregúntame sobre los documentos.",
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
    if (!window.confirm("¿Eliminar este agente y todos sus documentos RAG?")) return;
    await ragFetch(`rag-agents?id=${encodeURIComponent(id)}`, { method: "DELETE" });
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
      setStatusMsg("No se encontraron archivos soportados (PDF, JPG, PNG, TXT, MD, CSV).");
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
          setUploadLog((prev) => [...prev, `Error en ${file.name}: ${data.error}`]);
        } else {
          setUploadLog((prev) => [
            ...prev,
            `OK ${file.name}: ${data.chunkCount} chunks (${data.ocrPagesCount} págs. OCR)`,
          ]);
        }
      } catch (err) {
        setUploadLog((prev) => [...prev, `Error en ${file.name}: ${err.message}`]);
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

  return (
    <div className="bg-white border rounded-xl shadow-sm overflow-hidden flex flex-col md:flex-row min-h-[600px]">
      <aside className="w-full md:w-72 bg-slate-50 border-r p-4 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-blue-600 text-white rounded-lg">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-sm text-slate-900">RAG Builder</h1>
            <p className="text-[11px] text-slate-500">PDF/OCR + Supabase + DeepSeek</p>
          </div>
        </div>

        <form onSubmit={handleCreateAgent} className="flex gap-1.5">
          <input
            type="text"
            value={newAgentName}
            onChange={(e) => setNewAgentName(e.target.value)}
            placeholder="Nuevo agente..."
            className="flex-1 px-2.5 py-1.5 text-sm border rounded-lg bg-white"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            title="Crear agente"
          >
            <Plus className="w-4 h-4" />
          </button>
        </form>

        <div className="flex-1 space-y-1 overflow-y-auto">
          {agents.map((a) => (
            <div
              key={a.id}
              onClick={() => setSelectedId(a.id)}
              className={`flex items-center justify-between px-3 py-2 rounded-lg cursor-pointer text-sm ${
                selectedId === a.id
                  ? "bg-blue-100 text-blue-800 font-medium"
                  : "hover:bg-slate-200/60 text-slate-700"
              }`}
            >
              <span className="truncate">{a.name}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteAgent(a.id);
                }}
                className="text-slate-400 hover:text-red-600 p-1"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
          {agents.length === 0 && (
            <p className="text-xs text-slate-400">Crea tu primer agente para empezar.</p>
          )}
        </div>
      </aside>

      <div className="flex-1 p-5">
        {statusMsg && (
          <div className="mb-4 px-3 py-2 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-lg flex justify-between">
            <span>{statusMsg}</span>
            <button onClick={() => setStatusMsg("")} className="font-bold">
              ×
            </button>
          </div>
        )}

        {!selectedId ? (
          <div className="border rounded-xl p-10 text-center text-slate-500 text-sm">
            Selecciona o crea un agente en la barra lateral para subir tu carpeta de PDFs/imágenes y generar el chat embebible.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 border-b pb-2">
              <button
                onClick={() => setTab("docs")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm ${
                  tab === "docs" ? "bg-blue-600 text-white" : "bg-white border text-slate-700"
                }`}
              >
                <FolderUp className="w-4 h-4" />
                Carpeta y PDFs ({documents.length})
              </button>
              <button
                onClick={() => setTab("config")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm ${
                  tab === "config" ? "bg-blue-600 text-white" : "bg-white border text-slate-700"
                }`}
              >
                <Settings className="w-4 h-4" />
                Configurar Agente
              </button>
              <button
                onClick={() => setTab("embed")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm ${
                  tab === "embed" ? "bg-blue-600 text-white" : "bg-white border text-slate-700"
                }`}
              >
                <Code2 className="w-4 h-4" />
                Probar & Embebible
              </button>
            </div>

            {tab === "docs" && (
              <div className="space-y-4">
                <div className="border rounded-xl p-5 space-y-3">
                  <h2 className="font-semibold text-sm">
                    Sube una carpeta con PDFs (lectura o escaneados) o imágenes
                  </h2>
                  <p className="text-xs text-slate-500">
                    Las páginas con texto se extraen directo; las páginas escaneadas o imágenes se leen con Gemini OCR y se indexan en Supabase pgvector.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <label className="cursor-pointer px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700 inline-flex items-center gap-2">
                      <FolderUp className="w-4 h-4" />
                      Subir Carpeta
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
                    <label className="cursor-pointer px-4 py-2 bg-white border text-slate-700 text-sm rounded-lg hover:bg-slate-50 inline-flex items-center gap-2">
                      <FileText className="w-4 h-4" />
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
                    <div className="bg-slate-900 text-slate-100 rounded-lg p-3 text-xs font-mono space-y-1 max-h-40 overflow-y-auto">
                      {uploadLog.map((line, i) => (
                        <div key={i}>{line}</div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border rounded-xl p-5">
                  <h3 className="font-semibold text-sm mb-3">Documentos indexados</h3>
                  {documents.length === 0 ? (
                    <p className="text-xs text-slate-400">Aún no hay documentos en este agente.</p>
                  ) : (
                    <div className="divide-y text-sm">
                      {documents.map((doc) => (
                        <div key={doc.id} className="py-2 flex items-center justify-between">
                          <div>
                            <div className="font-medium text-slate-800">{doc.file_name}</div>
                            <div className="text-xs text-slate-400">
                              {doc.file_type.toUpperCase()} · {doc.page_count} pág(s) · {doc.chunk_count} chunks
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {tab === "config" && (
              <form onSubmit={handleSaveAgent} className="border rounded-xl p-5 space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Nombre</label>
                  <input
                    type="text"
                    value={agentForm.name}
                    onChange={(e) => setAgentForm({ ...agentForm, name: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    System Prompt (Instrucciones del agente)
                  </label>
                  <textarea
                    rows={5}
                    value={agentForm.system_prompt}
                    onChange={(e) => setAgentForm({ ...agentForm, system_prompt: e.target.value })}
                    className="w-full px-3 py-2 text-sm border rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Mensaje de bienvenida
                    </label>
                    <input
                      type="text"
                      value={agentForm.welcome_message}
                      onChange={(e) =>
                        setAgentForm({ ...agentForm, welcome_message: e.target.value })
                      }
                      className="w-full px-3 py-2 text-sm border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Color del widget
                    </label>
                    <input
                      type="color"
                      value={agentForm.theme_color}
                      onChange={(e) => setAgentForm({ ...agentForm, theme_color: e.target.value })}
                      className="h-10 w-20 border rounded-lg cursor-pointer"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700"
                >
                  Guardar Configuración
                </button>
              </form>
            )}

            {tab === "embed" && (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="border rounded-xl flex flex-col h-[460px]">
                  <div className="px-4 py-3 border-b flex items-center gap-2 text-sm font-semibold">
                    <MessageSquare className="w-4 h-4 text-blue-600" />
                    Prueba en vivo (DeepSeek + RAG)
                  </div>
                  <div className="flex-1 overflow-y-auto p-3 space-y-3 bg-slate-50">
                    {chatMessages.map((m, idx) => (
                      <div
                        key={idx}
                        className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap ${
                            m.role === "user"
                              ? "bg-blue-600 text-white"
                              : "bg-white border text-slate-800"
                          }`}
                        >
                          {m.content}
                        </div>
                        {m.sources && m.sources.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {m.sources.map((s, i) => (
                              <span
                                key={i}
                                className="text-[10px] bg-slate-200 text-slate-700 px-1.5 py-0.5 rounded"
                              >
                                {s.fileName} p.{s.pageNumber}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                    {chatLoading && <div className="text-xs text-slate-400">Consultando RAG...</div>}
                  </div>
                  <form onSubmit={handleTestChat} className="p-2.5 border-t flex gap-2">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      placeholder="Pregunta sobre tus PDFs..."
                      className="flex-1 px-3 py-1.5 text-sm border rounded-lg"
                    />
                    <button
                      type="submit"
                      disabled={chatLoading || !chatInput.trim()}
                      className="px-3 py-1.5 bg-blue-600 text-white rounded-lg disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </div>

                <div className="border rounded-xl p-5 space-y-4">
                  <h3 className="font-semibold text-sm">Código Embebible</h3>
                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs font-medium text-slate-700">
                        1. Burbuja flotante (&lt;script&gt;)
                      </span>
                      <button
                        onClick={() => copyText("script", scriptSnippet)}
                        className="text-xs text-blue-600 inline-flex items-center gap-1"
                      >
                        {copiedKey === "script" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === "script" ? "Copiado" : "Copiar"}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 p-3 rounded-lg text-xs overflow-x-auto">
                      {scriptSnippet}
                    </pre>
                  </div>

                  <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-xs font-medium text-slate-700">
                        2. Contenedor (&lt;iframe&gt;)
                      </span>
                      <button
                        onClick={() => copyText("iframe", iframeSnippet)}
                        className="text-xs text-blue-600 inline-flex items-center gap-1"
                      >
                        {copiedKey === "iframe" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedKey === "iframe" ? "Copiado" : "Copiar"}
                      </button>
                    </div>
                    <pre className="bg-slate-900 text-slate-100 p-3 rounded-lg text-xs overflow-x-auto">
                      {iframeSnippet}
                    </pre>
                  </div>

                  <a
                    href={`/embed/${selectedId}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs text-blue-600 underline"
                  >
                    Abrir vista embebida en nueva pestaña →
                  </a>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default RagStudio;
