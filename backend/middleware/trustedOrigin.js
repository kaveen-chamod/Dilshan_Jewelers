const ApiError = require("../utils/ApiError");
const { isAllowedClientOrigin } = require("../config/clientOrigins");

const requireTrustedOrigin = (req, res, next) => {
  const requestOrigin = req.get("origin");
  const isCrossSite = req.get("sec-fetch-site") === "cross-site";

  if (!requestOrigin) {
    if (isCrossSite) {
      return next(new ApiError(403, "Request origin is not allowed."));
    }

    return next();
  }

  if (!isAllowedClientOrigin(requestOrigin)) {
    return next(new ApiError(403, "Request origin is not allowed."));
  }

  return next();
};

module.exports = requireTrustedOrigin;
