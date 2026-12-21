const {
  COOKIE_NAME,
  SESSION_TTL_MS,
  signToken,
  verifyAuth,
  getRole,
  safeEqualPassword,
} = require("./_auth");
const { listAgentsForRole } = require("./_agents");

module.exports = async function handler(req, res) {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  const secureFlag = isProd ? "; Secure" : "";

  if (req.method === "GET") {
    const authenticated = verifyAuth(req);
    const role = authenticated ? getRole(req) : null;
    return res.status(200).json({
      authenticated,
      configured: Boolean(process.env.ARNES_ACCESS_PASSWORD),
      role,
      agents: authenticated ? listAgentsForRole(role) : [],
    });
  }

  if (req.method === "POST") {
    const expected = process.env.ARNES_ACCESS_PASSWORD;
    if (!expected) {
      return res.status(500).json({
        error: "Falta configurar ARNES_ACCESS_PASSWORD en las variables de entorno de Vercel.",
      });
    }

    const { password = "" } = req.body || {};
    // Contraseña de administrador (opcional): da acceso a los agentes con datos corporativos.
    const adminPassword = process.env.ARNES_ADMIN_PASSWORD;
    const isAdmin = Boolean(adminPassword) && safeEqualPassword(password, adminPassword);
    // Contraseña de creador (opcional): solo Creador de QR, Notebook y Video Studio.
    const creatorPassword = process.env.ARNES_CREATOR_PASSWORD;
    const isCreator =
      !isAdmin && Boolean(creatorPassword) && safeEqualPassword(password, creatorPassword);
    if (!isAdmin && !isCreator && !safeEqualPassword(password, expected)) {
      return res.status(401).json({ error: "Contraseña incorrecta." });
    }

    const role = isAdmin ? "admin" : isCreator ? "creator" : "user";
    const token = signToken({
      sub: `arnes-${role}`,
      role,
      exp: Date.now() + SESSION_TTL_MS,
    });

    const maxAge = Math.floor(SESSION_TTL_MS / 1000);
    res.setHeader(
      "Set-Cookie",
      `${COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secureFlag}`
    );

    return res.status(200).json({ ok: true });
  }

  if (req.method === "DELETE") {
    res.setHeader(
      "Set-Cookie",
      `${COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0${secureFlag}`
    );
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
};
