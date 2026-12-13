const COOKIE_NAME = "dilshan_session";
const SESSION_TTL_MS = 15 * 60 * 1000;

const getCookieSameSite = () => {
  const sameSite = (process.env.AUTH_COOKIE_SAME_SITE || "strict").toLowerCase();

  if (!["strict", "lax", "none"].includes(sameSite)) {
    const error = new Error(
      "AUTH_COOKIE_SAME_SITE must be strict, lax, or none.",
    );
    error.statusCode = 503;
    throw error;
  }

  return sameSite;
};

const getJwtSecret = () => {
  const secret = process.env.JWT_SECRET;

  if (!secret || Buffer.byteLength(secret, "utf8") < 32) {
    const error = new Error(
      "Authentication is not configured. Set JWT_SECRET to at least 32 characters.",
    );
    error.statusCode = 503;
    throw error;
  }

  return secret;
};

const getCookieOptions = () => ({
  httpOnly: true,
  secure:
    process.env.NODE_ENV === "production" || getCookieSameSite() === "none",
  sameSite: getCookieSameSite(),
  path: "/",
});

module.exports = { COOKIE_NAME, SESSION_TTL_MS, getCookieOptions, getJwtSecret };
