const ApiError = require("../utils/ApiError");

const requireTrustedOrigin = (req, res, next) => {
  const requestOrigin = req.get("origin");

  if (req.get("sec-fetch-site") === "cross-site") {
    return next(new ApiError(403, "Cross-site requests are not allowed."));
  }

  if (!requestOrigin) {
    return next();
  }

  const configuredOrigin = process.env.CLIENT_URL || "http://localhost:5173";

  try {
    if (new URL(requestOrigin).origin !== new URL(configuredOrigin).origin) {
      return next(new ApiError(403, "Request origin is not allowed."));
    }
  } catch {
    return next(new ApiError(403, "Request origin is not allowed."));
  }

  return next();
};

module.exports = requireTrustedOrigin;
