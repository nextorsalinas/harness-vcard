const { verifyAuth } = require("./_auth");

const DEEPSEEK_ENDPOINT = "https://api.deepseek.com/chat/completions";

const PLAN_SYSTEM = `Eres un analista de datos senior experto en armar reportes ejecutivos en Excel a partir de una o varias fuentes (Excel/CSV).
Recibes los esquemas enriquecidos de los archivos cargados (nombre, hojas, columnas con tipo, almacenamiento, formato detectado y ejemplos sintéticos; en Modo Cero Datos NO se envían filas reales por privacidad) y la petición del usuario.

Tu tarea es proponer un PLAN CLARO Y CONCRETO en español antes de procesar los datos.
Catálogo de gráficas inteligente: serie temporal -> Líneas; >8 categorías -> Barras horizontales; distribución -> Histograma/Barras; correlación -> Dispersión.
Si el esquema reporta alertas relevantes (ej. fórmulas sin valor en caché, errores Excel #N/A/#REF!, altos nulos), menciónalo brevemente en el plan o en "joins".
Responde SIEMPRE un JSON válido con esta estructura exacta:
{
  "summary": "Resumen de 1-2 oraciones de lo que hará el reporte.",
  "joins": ["Descripción de cruces/limpieza entre archivos o 'Sin cruces (fuente única)'"],
  "mappings": [
    { "leftFile": "archivo1.xlsx", "leftCol": "colA", "rightFile": "archivo2.xlsx", "rightCol": "colB" }
  ],
  "sheets": [
    { "name": "Datos", "description": "Tabla principal limpia con los datos procesados" },
    { "name": "Graficas", "description": "Gráficas nativas de Excel" }
  ],
  "charts": [
    { "type": "Barras | Líneas | Pastel", "title": "Título de la gráfica", "sheet": "Graficas" }
  ],
  "filename": "nombre_sugerido_reporte.xlsx"
}`;

const CODE_SYSTEM = `Eres un ingeniero de datos experto en Python (pandas + openpyxl) dentro de Pyodide (WebAssembly en el navegador).

ENTORNO DISPONIBLE:
- \`leer_tabla_limpia(nombre_archivo, sheet_name=None)\`: **USA SIEMPRE ESTA FUNCIÓN** para leer cualquier archivo Excel o CSV cargado. Devuelve un \`pd.DataFrame\` ya normalizado con exactamente las mismas columnas limpias del esquema (resuelve automáticamente títulos arriba, encabezados multi-nivel \`Grupo > Subcol\`, celdas combinadas verticales, valores calculados de fórmulas \`data_only=True\`, filas vacías, notas al pie y separa filas de totales/subtotales para evitar doble conteo).
  - Ejemplo: \`df = leer_tabla_limpia("ventas.xlsx", sheet_name="Hoja1")\` o \`df = leer_tabla_limpia("datos.csv")\`.
- \`archivos_bytes\`: dict { "nombre_archivo.ext": bytes } disponible solo si necesitas acceso binario directo; para datos tabulares usa siempre \`leer_tabla_limpia(...)\`.
- \`exportar_xlsx(wb_o_bytes, filename="reporte.xlsx")\`: función ya inyectada que recibe un \`openpyxl.Workbook\` (o \`bytes\`/\`BytesIO\`), adjunta automáticamente la hoja \`Auditoria\` con huellas SHA-256 y sumas de control, y lo deja listo para descargar en la UI. (No crees tú la hoja \`Auditoria\` manualmente.)
- \`exportar_graficas(lista)\`: opcional, recibe una lista de dicts \`[{"title": "...", "type": "bar|line|pie", "data": [{"name": "...", "value": 123}]}]\` para previsualizar las gráficas en pantalla.
- \`registrar_auditoria(info)\`: función ya inyectada para reportar detalles de auditoría al usuario: \`registrar_auditoria({"join_type": "left|inner", "unmatched_rows": N, "filters_applied": ["..."], "notes": ["..."]})\`. Úsala SIEMPRE que hagas \`merge\` (indicando cuántos registros quedaron sin cruce) o apliques filtros.

ESQUEMA ENRIQUECIDO (MODO CERO DATOS):
- Cada columna incluye \`type\`, \`storage\` ("numérico"|"texto"|"mixto"), \`format\` (ej. "DD/MM/YYYY", "$#,###.## (texto)", "7 dígitos con ceros a la izquierda") y un \`example\` **sintético** (NO es un valor real del archivo; nunca filtres literalmente por el valor de \`example\`).
- Usa \`format\` y \`storage\` para leer y limpiar bien los datos:
  - Si \`type == "codigo"\` o menciona ceros a la izquierda: lee la columna como texto (\`dtype={col: str}\`) o conserva ceros al normalizar llaves.
  - Si \`type == "moneda"\` o \`porcentaje\` con \`storage != "numérico"\`: elimina símbolos (\`$\`, \`€\`, \`,\`, \`%\`, espacios) antes de \`pd.to_numeric(..., errors="coerce")\`.
  - Si \`type == "fecha"\`: usa \`pd.to_datetime(..., dayfirst=True, errors="coerce")\` cuando \`format\` sea \`DD/MM/YYYY\` o \`DD-MM-YYYY\`.
  - Cuando filtres texto por peticiones del usuario sin haber visto valores reales, usa comparación normalizada sin sensibilidad a mayúsculas/espacios (\`.astype(str).str.strip().str.lower().str.contains(...)\`).
  - Limpia errores de Excel (\`#N/A\`, \`#REF!\`, \`#DIV/0!\`, \`#VALUE!\`) antes de operar con números (\`errors="coerce"\`).

REGLAS ESTRICTAS DE CÓDIGO PYTHON:
1. Usa \`io\`, \`pandas as pd\`, \`numpy as np\`, \`openpyxl\` y \`openpyxl.chart\` (\`BarChart\`, \`LineChart\`, \`PieChart\`, \`Reference\`), \`openpyxl.styles\` (\`Font\`, \`PatternFill\`, \`Alignment\`, \`Border\`, \`Side\`), \`openpyxl.utils\` (\`get_column_letter\`).
2. Normaliza llaves de cruce con \`.astype(str).str.strip()\` antes de hacer \`merge\`. Cuando hagas \`merge\`, usa \`indicator=True\` (o cuenta no coincidentes) y repórtalo en \`registrar_auditoria({"join_type": "...", "unmatched_rows": int(...)})\`.
3. Convierte columnas numéricas con \`pd.to_numeric(..., errors="coerce").fillna(0)\` antes de sumar/graficar.
4. Crea un libro de Excel profesional con \`openpyxl.Workbook()\`:
   - Hoja de datos limpia desde la fila 1 (encabezados en fila 1, datos desde fila 2, \`ws.freeze_panes = "A2"\`, \`ws.auto_filter.ref\` y ancho de columnas autoajustado). No crees hoja \`Resumen\` salvo que el usuario la pida explícitamente.
   - **Formato visual obligatorio (\`number_format\`):** respeta el \`excelNumFmt\` / \`type\` del esquema: aplica \`cell.number_format = "$#,##0.00"\` (o el formato original) en TODAS las columnas de \`moneda\` (Precio, Subtotal, IVA, Total, Importe, Monto), \`"dd/mm/yyyy"\` en columnas de \`fecha\` y \`"0.0%"\` en \`porcentaje\`. Si el usuario pide "quitar fórmulas" de una hoja, escribe los valores numéricos reales conservando intacto su formato de moneda/fecha (nunca los dejes como número genérico ni serial de fecha).
   - **Fórmulas nativas auditables:** cuando agregues una fila de \`Total\` al final de una tabla o pivote, o columnas de variación/porcentaje en Excel, usa **fórmulas nativas de Excel** (ej. \`f"=SUM({col_letter}2:{col_letter}{last_row})"\`, \`=AVERAGE(...)\`, \`=SUMIFS(...)\`) en lugar de pegar números estáticos (salvo que el usuario pida explícitamente quitar fórmulas).
   - Una hoja dedicada llamada \`Graficas\` con **al menos 1 o 2 gráficas nativas de Excel** (\`ws_graf.add_chart(chart, "B2")\`) apuntando a los rangos de la hoja de datos (si la tabla es grande, agrega una tabla auxiliar oculta o resumida en columnas lejanas de \`Graficas\` o usa los primeros 15 registros agrupados).
5. No uses \`plt.show()\` ni rutas de disco locales; al final llama SIEMPRE a \`exportar_xlsx(wb, filename)\` y llama SIEMPRE a \`exportar_graficas([{"title": "...", "type": "bar|line|pie", "data": [{"name": "...", "value": 123}]}])\` con los mismos datos que graficaste en Excel.
6. Si \`options.anonymizePii\` es true: los archivos en \`archivos_bytes\` YA vienen anonimizados determinísticamente desde origen (ej. \`u_xxxxxxxx@anon.local\`, \`tel_xxxxxxxx\`, \`J.P._xxxxxx\`); consérvalos tal cual para que los cruces (\`merge\`) funcionen y NO los sobrescribas con \`'***'\`.
7. Si \`options.pivot\` tiene filas/métrica: genera una hoja \`Pivote\` con \`pd.pivot_table\` y la agregación pedida (\`sum\`, \`mean\`, \`count\`, \`median\`, o \`pct_total\`), incluyendo fila/columna de totales con fórmulas \`=SUM(...)\`.
8. Si \`options.periodCompare\` tiene columna periodo/métrica: calcula variación absoluta y \`%\` entre periodos con fórmulas nativas en Excel y aplica relleno verde/rojo según mejora o caída.
9. Si \`options.filters\` tiene reglas: filtra las filas antes de agrupar/graficar (normalizando mayúsculas/espacios al comparar texto) y repórtalos en \`registrar_auditoria({"filters_applied": [...]})\`.
10. Si \`options.autoClean\` es true: limpia espacios (\`.str.strip()\`), convierte textos numéricos/moneda a número y descarta filas completamente vacías en columnas llave.
11. Imprime con \`print(...)\` un resumen breve de filas procesadas, cruces y hojas creadas.
12. Responde SIEMPRE un JSON válido:
{
  "code": "código Python COMPLETO listo para ejecutar",
  "filename": "reporte.xlsx"
}`;

const clip = (s, n) => {
  const str = String(s ?? "");
  return str.length > n ? `${str.slice(0, n)}\n…[recortado]` : str;
};

async function callDeepSeek(apiKey, messages, temperature = 0.2) {
  const response = await fetch(DEEPSEEK_ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "deepseek-chat",
      messages,
      temperature,
      response_format: { type: "json_object" },
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error?.message || `Error DeepSeek (${response.status})`);
  }
  const raw = data?.choices?.[0]?.message?.content || "{}";
  return JSON.parse(raw);
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  if (!verifyAuth(req)) return res.status(401).json({ error: "No autorizado. Inicia sesión." });

  const apiKey = process.env.DEEPSEEK_API_KEY;
  if (!apiKey) return res.status(500).json({ error: "Falta DEEPSEEK_API_KEY en el servidor." });

  try {
    const { mode = "plan", prompt = "", schemas = [], plan = null, options = null, code = "", error = "" } = req.body || {};
    const schemasText = JSON.stringify(schemas, null, 2);

    if (mode === "plan") {
      const result = await callDeepSeek(apiKey, [
        { role: "system", content: PLAN_SYSTEM },
        {
          role: "user",
          content: `ESQUEMAS DE ARCHIVOS:\n${clip(schemasText, 12000)}\n\nPETICIÓN DEL USUARIO:\n${prompt}`,
        },
      ]);
      return res.status(200).json({ mode: "plan", plan: result });
    }

    if (mode === "generate") {
      const result = await callDeepSeek(apiKey, [
        { role: "system", content: CODE_SYSTEM },
        {
          role: "user",
          content: `ESQUEMAS DE ARCHIVOS:\n${clip(schemasText, 12000)}\n\nPETICIÓN:\n${prompt}\n\nPLAN APROBADO:\n${JSON.stringify(plan, null, 2)}\n\nOPCIONES:\n${JSON.stringify(options || {}, null, 2)}`,
        },
      ], 0.1);
      return res.status(200).json({ mode: "generate", code: result.code || "", filename: result.filename || plan?.filename || "reporte.xlsx" });
    }

    if (mode === "fix") {
      const result = await callDeepSeek(apiKey, [
        { role: "system", content: CODE_SYSTEM },
        {
          role: "user",
          content: `ESQUEMAS DE ARCHIVOS:\n${clip(schemasText, 10000)}\n\nPLAN APROBADO:\n${JSON.stringify(plan, null, 2)}\n\nCÓDIGO CON ERROR:\n${clip(code, 8000)}\n\nERROR:\n${clip(error, 2000)}\n\nCorrige el código completo.`,
        },
      ], 0.1);
      return res.status(200).json({ mode: "fix", code: result.code || "", filename: result.filename || plan?.filename || "reporte.xlsx" });
    }

    return res.status(400).json({ error: `Modo no soportado: ${mode}` });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Error procesando solicitud." });
  }
};
