const crypto = require("crypto");

const COOKIE_NAME = "arnes_session";
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function getSecret() {
  return (
    process.env.AUTH_SECRET ||
    process.env.ARNES_ACCESS_PASSWORD ||
    "arnes-dev-fallback-secret"
  );
}

function signToken(payloadObj) {
  const data = Buffer.from(JSON.stringify(payloadObj)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");
  return `${data}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [data, sig] = token.split(".");
  if (!data || !sig) return null;

  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(data)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader = "") {
  const out = {};
  cookieHeader.split(";").forEach((part) => {
    const idx = part.indexOf("=");
    if (idx > -1) {
      const k = part.slice(0, idx).trim();
      const v = part.slice(idx + 1).trim();
      if (k) out[k] = decodeURIComponent(v);
    }
  });
  return out;
}

// Devuelve el contenido de la sesión válida (con su rol) o null.
function getSession(req) {
  if (!process.env.ARNES_ACCESS_PASSWORD) {
    return null;
  }
  const cookies = parseCookies(req.headers?.cookie || "");
  const fromCookie = verifyToken(cookies[COOKIE_NAME]);
  if (fromCookie) return fromCookie;

  const authHeader = req.headers?.authorization || "";
  if (authHeader.startsWith("Bearer ")) {
    const fromBearer = verifyToken(authHeader.slice(7).trim());
    if (fromBearer) return fromBearer;
  }
  return null;
}

function verifyAuth(req) {
  return Boolean(getSession(req));
}

// "admin": ARNES_ADMIN_PASSWORD · "creator": ARNES_CREATOR_PASSWORD (solo QR, Notebook y Video)
// · "user": ARNES_ACCESS_PASSWORD.
function getRole(req) {
  const s = getSession(req);
  if (!s) return null;
  if (s.role === "admin") return "admin";
  if (s.role === "creator") return "creator";
  return "user";
}

// Responde 403 y devuelve true si la sesión es de "creator" (acceso limitado).
function denyCreator(req, res) {
  if (getRole(req) === "creator") {
    res.status(403).json({ error: "Tu acceso no incluye esta herramienta." });
    return true;
  }
  return false;
}

function safeEqualPassword(input, expected) {
  const a = Buffer.from(String(input || ""), "utf8");
  const b = Buffer.from(String(expected || ""), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  COOKIE_NAME,
  SESSION_TTL_MS,
  signToken,
  verifyAuth,
  getSession,
  getRole,
  denyCreator,
  safeEqualPassword,
};
