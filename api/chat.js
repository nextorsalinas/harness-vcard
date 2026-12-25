const { getOpenAITools, executeTool } = require("./tools");
const { denyCreator, verifyAuth, getRole } = require("./_auth");
const { getAgent } = require("./_agents");
const { toOpenAITools, executeAgentTool } = require("./_agent-tools");

const DEEPSEEK_ENDPOINT = "https://api.deepseek.com/chat/completions";

const SYSTEM_PROMPT = `Eres el asistente de IA de Harness VCard.
Tienes acceso a herramientas reales para:
1. Generar códigos QR de VCard (psicofarma / biogentec) con generate_vcard_qr.
2. Generar tarjetas de acceso a doctorcercademi.com.mx con generate_access_card.
3. Generar códigos QR personalizados (WhatsApp, Web o VCard 3.0) con generate_custom_qr.
4. Buscar modelos en el catálogo de cheques digitales con search_cheque_catalog.
5. Validar lotes de códigos de barras CODE128 con prepare_barcode_batch.
6. Generar archivos de contacto .vcf (vCard 3.0 corporativo) descargables con generate_vcf_file.
7. Ejecutar código JavaScript o Python en el sandbox aislado NesCode para cálculos exactos, análisis o procesamiento de datos con run_sandbox_code.

También conoces las herramientas web de Arnes para orientar al usuario cuando lo necesite:
- Arqueo (/reportes-excel): subir uno o varios Excel/CSV, confirmar el plan y generar un nuevo .xlsx con resúmenes, auditoría y gráficas nativas.
- Python Notebook (/notebook): análisis interactivo de datos en Python en el navegador.
- Video Studio (/video): creación y edición de videos con clips, voz y música.
- NesCode Sandbox (/sandbox): ejecución directa de código JS o Python.

Responde siempre en español de forma clara y concisa. Cuando el usuario pida generar un QR, tarjeta, archivo .vcf, buscar un cheque o ejecutar/calcular código, invoca la herramienta correspondiente.`;

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado. Inicia sesión." });
  }
  if (denyCreator(req, res)) return;

  const { messages = [], apiKey: clientApiKey, agentId = null } = req.body || {};
  let { model = "deepseek-chat" } = req.body || {};

  // Agente especializado (opcional). Los que manejan datos corporativos exigen rol admin.
  let agent = null;
  if (agentId) {
    agent = getAgent(agentId);
    if (!agent) {
      return res.status(400).json({ error: "Agente no encontrado." });
    }
    if (agent.role === "admin" && getRole(req) !== "admin") {
      return res.status(403).json({
        error: "Este agente requiere la contraseña de administrador.",
      });
    }
    model = agent.model || model;
  }
  const apiKey = process.env.DEEPSEEK_API_KEY || clientApiKey;

  if (!apiKey) {
    return res.status(400).json({
      error:
        "Falta DEEPSEEK_API_KEY. Configúrala en las variables de entorno de Vercel o ingrésala en la interfaz.",
    });
  }

  const conversation = [
    { role: "system", content: agent ? agent.systemPrompt : SYSTEM_PROMPT },
    ...messages.map((m) => ({ role: m.role, content: m.content })),
  ];

  const tools = agent ? toOpenAITools() : getOpenAITools();
  const runTool = agent ? executeAgentTool : executeTool;
  const maxSteps = agent?.maxSteps || 5;
  const toolEvents = [];
  const artifacts = [];

  try {
    for (let step = 0; step < maxSteps; step++) {
      const response = await fetch(DEEPSEEK_ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          messages: conversation,
          tools,
          tool_choice: "auto",
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        return res.status(response.status).json({
          error: data.error?.message || "Error al consultar la API de DeepSeek.",
        });
      }

      const choice = data.choices?.[0];
      const message = choice?.message;
      if (!message) {
        return res.status(500).json({ error: "Respuesta vacía de DeepSeek." });
      }

      conversation.push(message);

      const toolCalls = message.tool_calls;
      if (!toolCalls || toolCalls.length === 0) {
        return res.status(200).json({
          reply: message.content || "",
          toolEvents,
          artifacts,
        });
      }

      for (const tc of toolCalls) {
        const fnName = tc.function?.name;
        let parsedArgs = {};
        try {
          parsedArgs = JSON.parse(tc.function?.arguments || "{}");
        } catch {
          parsedArgs = {};
        }

        const result = await runTool(fnName, parsedArgs);
        if (result && result.artifact) {
          artifacts.push(result.artifact);
        }

        // Strip large base64 data URL before sending back to DeepSeek context
        const sanitizedForModel = { ...result };
        if (sanitizedForModel.qrDataUrl) {
          sanitizedForModel.qrDataUrl = "[QR PNG generado y mostrado al usuario]";
        }
        if (sanitizedForModel.artifact?.type === "file") {
          // Archivos generados (Excel/PDF/PPTX): el contenido solo viaja al navegador.
          const { title, filename, size } = sanitizedForModel.artifact;
          sanitizedForModel.artifact = { type: "file", title, filename, size };
        } else if (sanitizedForModel.artifact) {
          sanitizedForModel.artifact = {
            ...sanitizedForModel.artifact,
            imageDataUrl: "[QR PNG generado]",
          };
        }

        toolEvents.push({
          name: fnName,
          arguments: parsedArgs,
          result: sanitizedForModel,
        });

        conversation.push({
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(sanitizedForModel),
        });
      }
    }

    return res.status(200).json({
      reply: "Se completó el límite de pasos de herramientas.",
      toolEvents,
      artifacts,
    });
  } catch (err) {
    return res.status(500).json({
      error: err.message || "Error interno ejecutando el harness de IA.",
    });
  }
};
