// Cliente de Apache Superset (portado de superset_client.py de Neolchat).
// Las credenciales viven solo en variables de entorno del servidor.
const BASE_URL = () =>
  (process.env.SUPERSET_URL || "https://bi.psicofarma.tech").replace(/\/+$/, "");

const SQL_TIMEOUT_MS = 55000;
const DEFAULT_TIMEOUT_MS = 20000;
const RETRYABLE = new Set([500, 502, 503, 504]);

// Sesión en memoria (se reutiliza mientras la función siga "caliente").
let session = { token: null, csrf: null, cookies: "" };

class SupersetError extends Error {
  constructor(message, status = null, detail = "") {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

function isConfigured() {
  return Boolean(process.env.SUPERSET_USERNAME && process.env.SUPERSET_PASSWORD);
}

function mergeCookies(existing, res) {
  const setCookies =
    typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  const jar = new Map();
  existing
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .forEach((kv) => jar.set(kv.split("=")[0], kv));
  for (const sc of setCookies) {
    const kv = sc.split(";")[0].trim();
    if (kv) jar.set(kv.split("=")[0], kv);
  }
  return [...jar.values()].join("; ");
}

async function timedFetch(url, opts = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...opts, signal: ctrl.signal });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new SupersetError(`Superset no respondió en ${Math.round(timeoutMs / 1000)} s.`);
    }
    throw new SupersetError(`No se pudo conectar con Superset: ${err.message}`);
  } finally {
    clearTimeout(t);
  }
}

async function authenticate() {
  if (!isConfigured()) {
    throw new SupersetError(
      "Faltan SUPERSET_USERNAME y SUPERSET_PASSWORD en las variables de entorno."
    );
  }
  session = { token: null, csrf: null, cookies: "" };
  const base = BASE_URL();

  // .trim(): al pegar valores en Vercel suelen colarse espacios o saltos de línea.
  const loginRes = await timedFetch(`${base}/api/v1/security/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      username: String(process.env.SUPERSET_USERNAME || "").trim(),
      password: String(process.env.SUPERSET_PASSWORD || "").trim(),
      provider: "db",
      refresh: true,
    }),
  });
  if (!loginRes.ok) {
    let reason = "";
    try {
      const body = await loginRes.json();
      reason = body?.message || body?.msg || "";
    } catch {
      /* sin cuerpo JSON */
    }
    throw new SupersetError(
      `Fallo de autenticación en Superset (HTTP ${loginRes.status})${
        reason ? `: ${reason}` : ""
      }. Revisa SUPERSET_USERNAME y SUPERSET_PASSWORD en Vercel.`,
      loginRes.status
    );
  }
  const loginData = await loginRes.json().catch(() => ({}));
  if (!loginData.access_token) {
    throw new SupersetError("Superset respondió el login sin access_token.");
  }
  session.token = loginData.access_token;
  session.cookies = mergeCookies("", loginRes);

  const csrfRes = await timedFetch(`${base}/api/v1/security/csrf_token/`, {
    headers: { Authorization: `Bearer ${session.token}`, Cookie: session.cookies },
  });
  if (!csrfRes.ok) {
    throw new SupersetError(`No se pudo obtener el token CSRF (HTTP ${csrfRes.status}).`, csrfRes.status);
  }
  session.cookies = mergeCookies(session.cookies, csrfRes);
  const csrfData = await csrfRes.json().catch(() => ({}));
  session.csrf = csrfData.result || null;
}

function looksLikeAuthError(res, text) {
  if (res.status === 401) return true;
  if (res.status === 400 || res.status === 403) {
    const t = String(text || "").toLowerCase();
    return t.includes("csrf") || t.includes("token") || t.includes("expired");
  }
  return false;
}

async function request(method, path, { json, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (!session.token || !session.csrf) await authenticate();
  const url = `${BASE_URL()}${path}`;
  let reauthed = false;

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await timedFetch(
      url,
      {
        method,
        headers: {
          Authorization: `Bearer ${session.token}`,
          "X-CSRFToken": session.csrf || "",
          Cookie: session.cookies,
          Referer: BASE_URL(),
          ...(json ? { "Content-Type": "application/json" } : {}),
        },
        body: json ? JSON.stringify(json) : undefined,
      },
      timeoutMs
    );

    const text = await res.text();

    if (!reauthed && looksLikeAuthError(res, text)) {
      reauthed = true;
      await authenticate();
      continue;
    }
    if (RETRYABLE.has(res.status) && attempt < 2 && !/sql|syntax/i.test(text)) {
      await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
      continue;
    }

    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data, text };
  }
  throw new SupersetError("Superset no respondió correctamente tras varios intentos.");
}

async function getJson(path) {
  const r = await request("GET", path);
  if (!r.ok) {
    throw new SupersetError(`Superset respondió HTTP ${r.status}.`, r.status, (r.text || "").slice(0, 300));
  }
  return r.data;
}

// ---- Lecturas ----
const listDatasets = (page = 0, pageSize = 50) =>
  getJson(`/api/v1/dataset/?q=(page:${page},page_size:${pageSize})`);
const getDataset = (id) => getJson(`/api/v1/dataset/${encodeURIComponent(id)}`);
const listDashboards = (page = 0, pageSize = 25) =>
  getJson(`/api/v1/dashboard/?q=(page:${page},page_size:${pageSize})`);
const getDashboard = (idOrSlug) => getJson(`/api/v1/dashboard/${encodeURIComponent(idOrSlug)}`);
const listCharts = (page = 0, pageSize = 25) =>
  getJson(`/api/v1/chart/?q=(page:${page},page_size:${pageSize})`);

async function getChartDetails(nameOrId) {
  const key = String(nameOrId).trim();
  if (/^\d+$/.test(key)) return getJson(`/api/v1/chart/${key}`);
  const q = encodeURIComponent(
    `(filters:!((col:slice_name,opr:ct,value:'${key.replace(/'/g, "")}')),page:0,page_size:5)`
  );
  return getJson(`/api/v1/chart/?q=${q}`);
}

async function listDatabases() {
  const data = await getJson(`/api/v1/database/?q=(page:0,page_size:50)`);
  if (data?.result?.length) return data.result;
  // Si el filtro RBAC devuelve vacío, se derivan en vivo desde los datasets.
  const ds = await listDatasets(0, 100);
  const seen = new Map();
  for (const item of ds?.result || []) {
    const db = item.database || {};
    if (db.id && !seen.has(db.id)) {
      seen.set(db.id, {
        id: db.id,
        database_name: db.database_name || `db_${db.id}`,
        source: "live_datasets_catalog",
      });
    }
  }
  return [...seen.values()];
}

// ---- SQL ----
async function executeSqlRaw(sql, databaseId = 5, schema = null) {
  const r = await request(
    "POST",
    "/api/v1/sqllab/execute/",
    {
      json: { database_id: databaseId || 5, sql: String(sql || "").trim(), schema, runAsync: false },
      timeoutMs: SQL_TIMEOUT_MS,
    }
  );
  if (!r.ok) {
    return { error: true, status: r.status, details: r.data || r.text?.slice(0, 400) };
  }
  return r.data;
}

// ---- Guardrail de fuerza activa: rutas en estatus VACANTE / INCAPACIDAD ----
const FIXED_EXCLUDED_ROUTES = [
  "R43010203", "R41010305", "F21020306", "F21020307",
  "44020707", "F11030308", "F21030203",
];
const EXCLUDED_TTL_MS = 15 * 60 * 1000;
let excludedCache = { ts: 0, routes: null };

const EXCLUDED_ROUTES_SQL = `
SELECT DISTINCT TRIM(u.ruta) AS ruta
FROM biogente_vcard.user u
WHERE u.is_active = 1
  AND TRIM(COALESCE(u.ruta, '')) NOT IN ('', '0', 'GERENTE', 'VACANTE', 'INCAPACIDAD')
  AND (
      UPPER(COALESCE(u.name, '')) LIKE '%VACANT%'
      OR UPPER(COALESCE(u.lastname, '')) LIKE '%VACANT%'
      OR UPPER(COALESCE(u.name, '')) LIKE '%INCAP%'
      OR UPPER(COALESCE(u.lastname, '')) LIKE '%INCAP%'
      OR UPPER(COALESCE(u.ruta, '')) LIKE '%VACANT%'
      OR UPPER(COALESCE(u.ruta, '')) LIKE '%INCAP%'
  )
  AND NOT EXISTS (
      SELECT 1 FROM biogente_vcard.user u2
      WHERE u2.is_active = 1
        AND TRIM(COALESCE(u2.ruta, '')) = TRIM(u.ruta)
        AND UPPER(COALESCE(u2.name, '')) NOT LIKE '%VACANT%'
        AND UPPER(COALESCE(u2.lastname, '')) NOT LIKE '%VACANT%'
        AND UPPER(COALESCE(u2.name, '')) NOT LIKE '%INCAP%'
        AND UPPER(COALESCE(u2.lastname, '')) NOT LIKE '%INCAP%'
  )`;

async function getExcludedRoutes() {
  if (excludedCache.routes && Date.now() - excludedCache.ts < EXCLUDED_TTL_MS) {
    return excludedCache.routes;
  }
  const routes = new Set(FIXED_EXCLUDED_ROUTES);
  try {
    const res = await executeSqlRaw(EXCLUDED_ROUTES_SQL, 5);
    if (res && res.status === "success") {
      for (const r of res.data || []) {
        const cleaned = String(r.ruta || "").trim().replace(/[^a-zA-Z0-9_\-]/g, "");
        if (cleaned.length >= 5) routes.add(cleaned);
      }
    }
  } catch {
    // Si falla la consulta se usan solo las rutas fijas (igual que en Neolchat).
  }
  excludedCache = { ts: Date.now(), routes: [...routes].sort() };
  return excludedCache.routes;
}

const ROUTE_KEYS = new Set(["ruta", "id_repre", "clave_ruta", "route", "codigo_ruta"]);
const TEXT_KEYS = new Set([
  "nombre", "name", "lastname", "representante", "usuario",
  "gerente", "asesor", "vendedor", "ruta", "id_repre",
]);

// Quita las filas de rutas/usuarios en VACANTE o INCAPACIDAD antes de dárselas al modelo.
function filterVacanteIncapacidad(rows, excludedRoutes) {
  const excluded = new Set(excludedRoutes.map((r) => r.toUpperCase()));
  const kept = [];
  let dropped = 0;
  for (const row of rows || []) {
    if (!row || typeof row !== "object" || Array.isArray(row)) {
      kept.push(row);
      continue;
    }
    let drop = false;
    for (const [k, v] of Object.entries(row)) {
      if (v === null || v === undefined) continue;
      const kl = String(k).toLowerCase().trim();
      const vu = String(v).trim().toUpperCase();
      if (!vu) continue;
      if (ROUTE_KEYS.has(kl) && excluded.has(vu)) drop = true;
      else if (TEXT_KEYS.has(kl) && (vu.includes("VACANT") || vu.includes("INCAP"))) drop = true;
      else if (kl === "lastname" && excluded.has(vu)) drop = true;
      if (drop) break;
    }
    if (drop) dropped += 1;
    else kept.push(row);
  }
  return { rows: kept, dropped };
}

// SQL con el guardrail aplicado (lo que ve el modelo y lo que va a los reportes).
async function executeSqlGuarded(sql, databaseId = 5, schema = null) {
  const res = await executeSqlRaw(sql, databaseId, schema);
  if (!res || res.error || res.status !== "success" || !Array.isArray(res.data)) {
    return { ok: false, raw: res };
  }
  const excluded = await getExcludedRoutes();
  const { rows, dropped } = filterVacanteIncapacidad(res.data, excluded);
  return { ok: true, columns: res.columns || [], rows, dropped };
}

module.exports = {
  SupersetError,
  isConfigured,
  listDatasets,
  getDataset,
  listDatabases,
  listDashboards,
  getDashboard,
  listCharts,
  getChartDetails,
  executeSqlRaw,
  executeSqlGuarded,
  filterVacanteIncapacidad,
};
