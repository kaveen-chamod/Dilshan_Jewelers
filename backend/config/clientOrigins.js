const DEFAULT_CLIENT_URL = "http://localhost:5173";

const normalizeOrigin = (value) => {
  if (typeof value !== "string") {
    return null;
  }

  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol)) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
};

const getAllowedClientOrigins = () =>
  (process.env.CLIENT_URL || DEFAULT_CLIENT_URL)
    .split(",")
    .map((origin) => normalizeOrigin(origin))
    .filter(Boolean);

const isAllowedClientOrigin = (origin) => {
  const normalizedOrigin = normalizeOrigin(origin);
  return (
    normalizedOrigin !== null &&
    getAllowedClientOrigins().includes(normalizedOrigin)
  );
};

module.exports = { getAllowedClientOrigins, isAllowedClientOrigin };
