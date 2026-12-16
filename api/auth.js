const {
  COOKIE_NAME,
  SESSION_TTL_MS,
  signToken,
  verifyAuth,
  safeEqualPassword,
} = require("./_auth");

module.exports = async function handler(req, res) {
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL === "1";
  const secureFlag = isProd ? "; Secure" : "";

  if (req.method === "GET") {
    const authenticated = verifyAuth(req);
    return res.status(200).json({
      authenticated,
      configured: Boolean(process.env.ARNES_ACCESS_PASSWORD),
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
    if (!safeEqualPassword(password, expected)) {
      return res.status(401).json({ error: "Contraseña incorrecta." });
    }

    const token = signToken({
      sub: "arnes-user",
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
