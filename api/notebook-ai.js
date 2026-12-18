const { verifyAuth } = require("./_auth");

const DEEPSEEK_ENDPOINT = "https://api.deepseek.com/chat/completions";

const BASE_SYSTEM = `Eres un experto en Python para análisis y cruce de datos en un entorno Python 3 (Pyodide WebAssembly en el navegador, con librería estándar + pandas y numpy disponibles).

VARIABLES GLOBALES YA INYECTADAS EN EL NOTEBOOK:
- datos: lista de diccionarios (filas del último archivo cargado).
- columnas: lista de nombres de columnas del último archivo.
- archivos: diccionario { "nombre_archivo.ext": [ {...}, ... ] } con TODOS los archivos cargados.
- exportar_csv(filas_o_df, filename="resultado.csv"): genera un CSV descargable directo en la UI a partir de un pandas.DataFrame o de una lista de diccionarios.
- exportar_json(obj, filename="resultado.json"): genera un JSON descargable directo en la UI (acepta DataFrame o lista/dict).

REGLAS ESTRICTAS PARA CÓDIGO PYTHON:
1. Puedes usar librería estándar (csv, json, collections, datetime, statistics, math, re, itertools) para scripts rápidos y ligeros, o pandas / numpy cuando ayude a hacer cruces (merge), agrupaciones (groupby) o limpieza avanzada de tablas.
2. Al cruzar/unificar dos tablas por un campo llave, normaliza la llave con str(...).strip() para evitar fallos por espacios o tipos mixtos (int vs str).
3. Imprime un resumen claro con print(...) (conteo de filas, coincidencias, primeras filas de muestra).
4. Si el usuario pide crear/generar/exportar un CSV o archivo descargable, SIEMPRE llama a exportar_csv(resultado, "nombre.csv").
5. Responde SIEMPRE en JSON válido.`;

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

  const { mode = "generate", prompt = "", schemas = [], commonColumns = [] } =
    req.body || {};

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

  let userInstruction = "";
  if (mode === "suggest") {
    userInstruction = `Analiza los esquemas de los archivos cargados y devuelve un JSON con exactamente esta forma:
{
  "summary": "Resumen breve en español (1-2 líneas) describiendo las tablas y si tienen columnas en común útiles para cruzarlas.",
  "suggestions": [
    { "title": "Título corto (máx 5 palabras)", "prompt": "Instrucción clara de lo que debe hacer el script usando los nombres exactos de archivos y columnas." }
  ]
}
Genera entre 3 y 4 sugerencias prácticas y específicas para estos archivos. Si hay 2 o más archivos, prioriza sugerir su unificación/cruce por la columna en común o llave más evidente y exportar CSV.

ESQUEMAS:
${schemaSummary}`;
  } else {
    if (!String(prompt || "").trim()) {
      return res.status(400).json({ error: "Escribe qué necesitas hacer con los datos." });
    }
    userInstruction = `Genera el script de Python 3 (librería estándar o pandas/numpy según convenga) para cumplir esta solicitud del usuario y devuelve un JSON con exactamente esta forma:
{
  "explanation": "Explicación breve en español de qué hace el script (1-2 líneas).",
  "code": "código python listo para ejecutar en una celda"
}

SOLICITUD DEL USUARIO:
${prompt}

ESQUEMAS DISPONIBLES:
${schemaSummary}`;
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
        temperature: 0.2,
        messages: [
          { role: "system", content: BASE_SYSTEM },
          { role: "user", content: userInstruction },
        ],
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
    return res.status(200).json(parsed);
  } catch (err) {
    return res.status(500).json({
      error: err?.message || "Error procesando la respuesta de IA.",
    });
  }
};
