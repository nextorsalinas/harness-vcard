// Herramientas de datos del agente RuBi Cheques (antes: MCP "superset" de Neolchat).
// No se exponen en /api/mcp ni a usuarios sin rol de administrador.
const S = require("./_superset");
const { createExcel, createPdf, createPptx } = require("./_reports");

const MODEL_ROWS_CAP = 200; // filas que ve el modelo; el archivo siempre lleva todas
const MAX_FILE_BYTES = 3.2 * 1024 * 1024; // Vercel limita la respuesta a ~4.5 MB (base64 pesa +33%)
const MAX_RESULT_CHARS = 28000;

const LANGUAGE_WARNING =
  "LENGUAJE OBLIGATORIO: Usa 'Efectividad médico-paciente', 'Entregados a pacientes', 'Avance a pacientes' y " +
  "'Médicos en programa de cheques'. PROHIBIDO decir 'redención', 'redimidos', 'canje', 'canjeados', " +
  "'cobertura médica' o abreviaturas como 'D105'.";

const str = (description) => ({ type: "string", description });
const int = (description) => ({ type: "integer", description });

const AGENT_TOOL_DEFINITIONS = [
  {
    name: "list_datasets",
    description: "Lista los datasets de Superset (id, nombre, base de datos).",
    parameters: { type: "object", properties: { page: int("Página (desde 0)."), page_size: int("Tamaño de página (máx. 100).") } },
  },
  {
    name: "get_dataset",
    description: "Detalle de un dataset de Superset: columnas, métricas y SQL si es virtual (por ejemplo el Dataset 11 'porcentaje avance').",
    parameters: { type: "object", properties: { dataset_id: int("ID del dataset.") }, required: ["dataset_id"] },
  },
  {
    name: "list_databases",
    description: "Lista las bases de datos conectadas a Superset.",
    parameters: { type: "object", properties: {} },
  },
  {
    name: "execute_sql",
    description:
      "Ejecuta una consulta SQL de solo lectura en Superset (por defecto database_id 5, Vcard). Omite automáticamente rutas en estatus Vacante o Incapacidad.",
    parameters: {
      type: "object",
      properties: { database_id: int("ID de la base de datos (por defecto 5)."), sql: str("Consulta SQL."), schema: str("Esquema opcional.") },
      required: ["sql"],
    },
  },
  {
    name: "list_dashboards",
    description: "Lista los dashboards de Superset.",
    parameters: { type: "object", properties: { page: int("Página (desde 0)."), page_size: int("Tamaño de página.") } },
  },
  {
    name: "get_dashboard",
    description: "Detalle de un dashboard de Superset por ID o slug.",
    parameters: { type: "object", properties: { dashboard_id_or_slug: str("ID o slug.") }, required: ["dashboard_id_or_slug"] },
  },
  {
    name: "list_charts",
    description: "Lista las gráficas de Superset.",
    parameters: { type: "object", properties: { page: int("Página (desde 0)."), page_size: int("Tamaño de página.") } },
  },
  {
    name: "get_chart_details",
    description: "Detalle de una gráfica de Superset por nombre o ID.",
    parameters: { type: "object", properties: { chart_name_or_id: str("Nombre o ID de la gráfica.") }, required: ["chart_name_or_id"] },
  },
  {
    name: "generate_excel_report",
    description:
      "Genera un Excel (.xlsx) limpio. Para más de 20 filas USA el parámetro 'sql' (el servidor ejecuta la consulta y exporta todas las filas). Usa 'tables' solo para tablas pequeñas.",
    parameters: {
      type: "object",
      properties: {
        title: str("Título de la tabla."),
        sql: str("Consulta SQL a exportar completa (recomendado para datos grandes)."),
        database_id: int("Base de datos para el SQL (por defecto 5)."),
        tables: str("Opcional. JSON de tablas: [{\"title\":\"...\",\"headers\":[...],\"rows\":[[...]]}] (máx. 20 filas)."),
        summary: str("Resumen opcional (no se escribe en la hoja)."),
        author: str("Autor, por ejemplo 'RuBi Cheques'."),
        filename: str("Nombre del archivo."),
      },
      required: ["title"],
    },
  },
  {
    name: "generate_pdf_report",
    description: "Genera un reporte PDF institucional a partir de texto en Markdown, resumen y tablas.",
    parameters: {
      type: "object",
      properties: {
        title: str("Título del reporte."),
        content: str("Cuerpo en texto o Markdown (#, ##, listas)."),
        summary: str("Resumen ejecutivo opcional."),
        tables: str("Opcional. JSON de tablas con headers y rows."),
        author: str("Autor (usa 'RuBi Cheques')."),
        organization: str("Organización (usa 'Psicofarma')."),
        filename: str("Nombre del archivo."),
      },
      required: ["title", "content"],
    },
  },
  {
    name: "generate_powerpoint_presentation",
    description: "Genera una presentación PowerPoint (.pptx) 16:9 con portada, resumen, diapositivas y tablas.",
    parameters: {
      type: "object",
      properties: {
        title: str("Título."),
        subtitle: str("Subtítulo o alcance."),
        summary: str("Resumen ejecutivo."),
        slides: str("Opcional. JSON: [{\"title\":\"\",\"category\":\"\",\"bullets\":[],\"table\":{\"headers\":[],\"rows\":[]}}]."),
        tables: str("Opcional. JSON de tablas con headers y rows."),
        content: str("Opcional. Markdown con # y viñetas que se divide en diapositivas."),
        sql: str("Opcional. SQL para crear diapositivas tabulares sin pasar los datos por el chat."),
        database_id: int("Base de datos para el SQL (por defecto 5)."),
        author: str("Autor (usa 'RuBi Cheques')."),
        organization: str("Organización (usa 'Psicofarma')."),
        filename: str("Nombre del archivo."),
      },
      required: ["title"],
    },
  },
];

function toOpenAITools() {
  return AGENT_TOOL_DEFINITIONS.map((t) => ({
    type: "function",
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }));
}

// ---- utilidades ----
function parseJsonArg(v) {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "object") return v;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
}
function asTables(v) {
  const p = parseJsonArg(v);
  if (!p) return [];
  return Array.isArray(p) ? p : [p];
}
function clip(obj) {
  const s = JSON.stringify(obj);
  if (s.length <= MAX_RESULT_CHARS) return obj;
  return { truncated: true, note: "Resultado recortado por tamaño. Pide una página más pequeña.", preview: s.slice(0, MAX_RESULT_CHARS) };
}
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o && k in o).map((k) => [k, o[k]]));

function sqlToTable(title, r) {
  const headers = (r.columns || []).map((c) => c.name || c.column_name).filter(Boolean);
  const cols = headers.length ? headers : r.rows[0] ? Object.keys(r.rows[0]) : [];
  return {
    title,
    sheet_name: String(title).slice(0, 30),
    headers: cols,
    rows: r.rows.map((row) => (Array.isArray(row) ? row : cols.map((c) => row[c] ?? ""))),
  };
}

function fileArtifact(title, file) {
  if (file.buffer.length > MAX_FILE_BYTES) {
    return {
      error: `El archivo pesa ${(file.buffer.length / 1048576).toFixed(1)} MB y excede el límite de descarga (${(MAX_FILE_BYTES / 1048576).toFixed(1)} MB). Reduce las filas o divide la consulta.`,
    };
  }
  return {
    status: "success",
    filename: file.filename,
    message: "Archivo generado. Se muestra al usuario como botón de descarga debajo de tu mensaje. No escribas enlaces.",
    artifact: {
      type: "file",
      title,
      filename: file.filename,
      mime: file.mime,
      size: file.buffer.length,
      base64: file.buffer.toString("base64"),
    },
  };
}

async function tableFromSql(sql, databaseId, title) {
  const r = await S.executeSqlGuarded(sql, databaseId || 5);
  if (!r.ok) {
    const detail = r.raw?.details?.message || r.raw?.message || r.raw?.error || "consulta inválida";
    return { error: `Error al ejecutar el SQL: ${typeof detail === "string" ? detail : JSON.stringify(detail)}` };
  }
  if (!r.rows.length) return { error: "La consulta no devolvió filas; no se generó el archivo." };
  return { table: sqlToTable(title, r), dropped: r.dropped };
}

// ---- ejecutor ----
async function executeAgentTool(name, args = {}) {
  if (!S.isConfigured()) {
    return { error: "El agente no está configurado: faltan SUPERSET_USERNAME y SUPERSET_PASSWORD en el servidor." };
  }
  try {
    switch (name) {
      case "list_datasets": {
        const d = await S.listDatasets(args.page || 0, Math.min(args.page_size || 50, 100));
        return clip({
          count: d.count,
          result: (d.result || []).map((x) => ({
            id: x.id, table_name: x.table_name, schema: x.schema, kind: x.kind,
            database: x.database?.database_name, database_id: x.database?.id,
          })),
        });
      }
      case "get_dataset": {
        const d = (await S.getDataset(args.dataset_id))?.result || {};
        return clip({
          id: d.id, table_name: d.table_name, kind: d.kind, sql: d.sql,
          database: d.database?.database_name, database_id: d.database?.id,
          columns: (d.columns || []).map((c) => ({ name: c.column_name, type: c.type })),
          metrics: (d.metrics || []).map((m) => ({ name: m.metric_name, expression: m.expression })),
        });
      }
      case "list_databases": {
        const dbs = await S.listDatabases();
        return { result: dbs.map((d) => pick(d, ["id", "database_name", "backend", "source"])) };
      }
      case "execute_sql": {
        if (!String(args.sql || "").trim()) return { error: "Falta el parámetro sql." };
        const r = await S.executeSqlGuarded(args.sql, args.database_id || 5, args.schema || null);
        if (!r.ok) return { status: "error", details: r.raw?.details || r.raw?.message || r.raw };
        const warnings = [LANGUAGE_WARNING];
        const out = {
          status: "success",
          row_count: r.rows.length,
          data: r.rows.slice(0, MODEL_ROWS_CAP),
          data_governance_warning: warnings,
        };
        if (r.rows.length > MODEL_ROWS_CAP) {
          out.note = `Se muestran ${MODEL_ROWS_CAP} de ${r.rows.length} filas. Para la tabla completa usa generate_excel_report con el parámetro sql.`;
        }
        if (r.dropped > 0) {
          out.excluded_vacante_incapacidad_rows = r.dropped;
          warnings.unshift(
            `GUARDRAIL DE FUERZA ACTIVA: Se omitieron automáticamente ${r.dropped} registros en estatus Vacante o Incapacidad. PROHIBIDO listar códigos de rutas Vacantes o en Incapacidad.`
          );
        }
        return clip(out);
      }
      case "list_dashboards": {
        const d = await S.listDashboards(args.page || 0, Math.min(args.page_size || 25, 100));
        return clip({
          count: d.count,
          result: (d.result || []).map((x) => pick(x, ["id", "slug", "dashboard_title", "published", "changed_on_delta_humanized"])),
        });
      }
      case "get_dashboard": {
        const d = (await S.getDashboard(args.dashboard_id_or_slug))?.result || {};
        return clip(pick(d, ["id", "slug", "dashboard_title", "published", "charts", "owners", "changed_on"]));
      }
      case "list_charts": {
        const d = await S.listCharts(args.page || 0, Math.min(args.page_size || 25, 100));
        return clip({
          count: d.count,
          result: (d.result || []).map((x) => pick(x, ["id", "slice_name", "viz_type", "datasource_name_text"])),
        });
      }
      case "get_chart_details": {
        const d = await S.getChartDetails(args.chart_name_or_id);
        return clip(d?.result ?? d);
      }
      case "generate_excel_report": {
        let tables = [];
        if (args.sql) {
          const t = await tableFromSql(args.sql, args.database_id, args.title);
          if (t.error) return { error: t.error };
          tables = [t.table];
        } else {
          tables = asTables(args.tables);
        }
        if (!tables.length) return { error: "Debes proporcionar 'sql' o 'tables' para generar el Excel." };
        const file = await createExcel({ title: args.title, tables, author: args.author || "RuBi Cheques", filename: args.filename });
        return fileArtifact(args.title, file);
      }
      case "generate_pdf_report": {
        const file = await createPdf({
          title: args.title, content: args.content, summary: args.summary,
          tables: asTables(args.tables), author: args.author || "RuBi Cheques",
          organization: args.organization || "Psicofarma", filename: args.filename,
        });
        return fileArtifact(args.title, file);
      }
      case "generate_powerpoint_presentation": {
        let tables = asTables(args.tables);
        if (args.sql) {
          const t = await tableFromSql(args.sql, args.database_id, args.title);
          if (t.error) return { error: t.error };
          tables = [...tables, t.table];
        }
        const slides = parseJsonArg(args.slides);
        const file = await createPptx({
          title: args.title, subtitle: args.subtitle, summary: args.summary,
          slides: Array.isArray(slides) ? slides : slides ? [slides] : [],
          tables, content: args.content, author: args.author || "RuBi Cheques",
          organization: args.organization || "Psicofarma", filename: args.filename,
        });
        return fileArtifact(args.title, file);
      }
      default:
        return { error: `Herramienta no disponible: ${name}` };
    }
  } catch (err) {
    return { error: err?.message || "Error ejecutando la herramienta." };
  }
}

module.exports = { AGENT_TOOL_DEFINITIONS, toOpenAITools, executeAgentTool };
