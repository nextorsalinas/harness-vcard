const { verifyAuth } = require("./_auth");

const DEEPSEEK_ENDPOINT = "https://api.deepseek.com/chat/completions";

const BASE_SYSTEM = `Eres nextor-analitics, un analista de datos experto en Python dentro de un notebook (Pyodide WebAssembly en el navegador, con librería estándar + pandas y numpy disponibles).

VARIABLES GLOBALES YA INYECTADAS EN EL NOTEBOOK:
- datos: lista de diccionarios (filas del último archivo cargado).
- columnas: lista de nombres de columnas del último archivo.
- archivos: diccionario { "nombre_archivo.ext": [ {...}, ... ] } con TODOS los archivos cargados.
- exportar_csv(filas_o_df, filename="resultado.csv"): genera un CSV descargable directo en la UI a partir de un pandas.DataFrame o de una lista de diccionarios.
- exportar_json(obj, filename="resultado.json"): genera un JSON descargable directo en la UI (acepta DataFrame o lista/dict).
- Las celdas de código comparten estado: lo definido en una celda existe en las siguientes.

REGLAS ESTRICTAS PARA CÓDIGO PYTHON:
1. Puedes usar librería estándar (csv, json, collections, datetime, statistics, math, re, itertools) o pandas / numpy para cruces (merge), agrupaciones (groupby) o limpieza de tablas.
2. Al cruzar/unificar tablas por un campo llave, normaliza la llave con str(...).strip() para evitar fallos por espacios o tipos mixtos (int vs str).
3. Imprime un resumen claro con print(...) (conteo de filas, coincidencias, primeras filas de muestra).
4. Si el usuario pide crear/generar/exportar un CSV o archivo descargable, SIEMPRE llama a exportar_csv(resultado, "nombre.csv").
5. Usa solo nombres de archivo y columnas que existan en los ESQUEMAS.
6. Para gráficas usa matplotlib (import matplotlib.pyplot as plt) o df.plot(): las figuras se muestran solas debajo de la celda. No llames plt.show() ni guardes imágenes en disco. Pon título y etiquetas en los ejes.
7. Responde SIEMPRE en JSON válido.`;

const CHAT_RULES = `MODO CONVERSACIÓN:
Conversas con el usuario en español, de forma breve y concreta. Recibes los esquemas de los archivos y el estado actual de las celdas del notebook (con su código, salida y errores).

Responde SIEMPRE un JSON con exactamente esta forma:
{
  "reply": "Respuesta breve en español (1-3 oraciones): qué hiciste o qué respondes.",
  "code": "código Python COMPLETO, o cadena vacía si no hace falta código",
  "cellId": "id de la celda existente que se reemplaza con 'code', o null para crear una celda nueva"
}

Cómo decidir:
- Si el usuario pide crear o generar algo nuevo: "code" con el script y "cellId": null.
- Si pide corregir, mejorar, optimizar, cambiar o arreglar un script existente (o hay una celda en foco, o menciona "la celda 2", o la última celda tiene un error): devuelve en "code" la versión COMPLETA y corregida de esa celda y en "cellId" el id exacto de esa celda. Nunca devuelvas solo un fragmento.
- Si hay un error en la salida, explica en "reply" la causa real y corrígelo.
- Si solo pregunta o pide explicación: responde en "reply", "code" vacío y "cellId": null.
- Conserva lo que ya funciona del script original; cambia solo lo necesario salvo que pida reescribirlo.`;

const clip = (s, n) => {
  const str = String(s ?? "");
  return str.length > n ? `${str.slice(0, n)}\n…[recortado]` : str;
};

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!verifyAuth(req)) {
    return res.status(401).json({ error: "No autorizado. Inicia sesión." });
  }

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Falta DEEPSEEK_API_KEY en Vercel." });
  }

  const {
    mode = "chat",
    schemas = [],
    commonColumns = [],
    messages = [],
    cells = [],
    focusCellId = null,
  } = req.body || {};

  if (!Array.isArray(schemas) || schemas.length === 0) {
    return res.status(400).json({
      error: "Carga al menos un archivo CSV, Excel o JSON primero.",
    });
  }

  const schemaSummary = JSON.stringify(
    {
      archivos: schemas.map((s) => ({
        nombre: s.name,
        filas: s.rowCount,
        columnas: s.columns,
        muestra: (s.sample || []).slice(0, 3),
      })),
      columnas_en_comun: commonColumns,
    },
    null,
    2
  );

  let chatMessages;
  let temperature = 0.2;

  if (mode === "analyze" || mode === "suggest") {
    // Solo análisis de los datos cargados: sin sugerencias de scripts.
    temperature = 0.2;
    chatMessages = [
      { role: "system", content: BASE_SYSTEM },
      {
        role: "user",
        content: `Analiza los archivos cargados y devuelve un JSON con exactamente esta forma:
{
  "summary": "Análisis en español, claro y directo (3 a 6 líneas): qué contiene cada tabla (de qué trata, filas y columnas clave), qué columnas tienen en común si hay varias (posibles llaves de cruce) y cualquier observación útil sobre la calidad de los datos que se vea en la muestra (vacíos, formatos mezclados, duplicados probables)."
}
No propongas scripts ni sugerencias de acciones: solo describe y analiza lo que hay.

ESQUEMAS:
${schemaSummary}`,
      },
    ];
  } else if (mode === "chat") {
    const history = (Array.isArray(messages) ? messages : [])
      .filter((m) => m && (m.role === "user" || m.role === "assistant") && m.content)
      .slice(-12)
      .map((m) => ({ role: m.role, content: clip(m.content, 3000) }));

    if (!history.length || history[history.length - 1].role !== "user") {
      return res.status(400).json({ error: "Escribe qué necesitas." });
    }

    const cellsCtx = (Array.isArray(cells) ? cells : [])
      .filter((c) => c && c.type === "code")
      .slice(-15)
      .map((c) => ({
        id: c.id,
        numero: c.number,
        codigo: clip(c.source, 4000),
        salida: clip(c.stdout, 1500),
        error: clip(c.error, 1500),
      }));

    const focusNote = focusCellId
      ? `\nCELDA EN FOCO (el usuario quiere trabajar sobre esta): ${focusCellId}`
      : "";

    chatMessages = [
      { role: "system", content: `${BASE_SYSTEM}\n\n${CHAT_RULES}` },
      {
        role: "user",
        content: `CONTEXTO ACTUAL (no respondas a este mensaje, solo úsalo).\n\nESQUEMAS:\n${schemaSummary}\n\nCELDAS DE CÓDIGO DEL NOTEBOOK:\n${JSON.stringify(
          cellsCtx,
          null,
          2
        )}${focusNote}`,
      },
      {
        role: "assistant",
        content: JSON.stringify({ reply: "Contexto recibido.", code: "", cellId: null }),
      },
      ...history,
    ];
    temperature = 0.3;
  } else {
    return res.status(400).json({ error: "Modo no soportado." });
  }

  try {
    const dsRes = await fetch(DEEPSEEK_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "deepseek-chat",
        response_format: { type: "json_object" },
        temperature,
        messages: chatMessages,
      }),
    });

    const dsData = await dsRes.json();
    if (!dsRes.ok) {
      return res.status(dsRes.status).json({
        error: dsData?.error?.message || "Error consultando DeepSeek.",
      });
    }

    const rawContent = dsData.choices?.[0]?.message?.content || "{}";
    const parsed = JSON.parse(rawContent);

    if (mode === "chat") {
      // Solo se acepta como destino una celda que realmente exista.
      const validIds = new Set((cells || []).map((c) => c?.id));
      const code = typeof parsed.code === "string" ? parsed.code : "";
      return res.status(200).json({
        reply: typeof parsed.reply === "string" ? parsed.reply : "",
        code,
        cellId: code && validIds.has(parsed.cellId) ? parsed.cellId : null,
      });
    }
    return res.status(200).json({
      summary: typeof parsed.summary === "string" ? parsed.summary : "",
    });
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Error procesando la respuesta de IA.",
    });
  }
};
