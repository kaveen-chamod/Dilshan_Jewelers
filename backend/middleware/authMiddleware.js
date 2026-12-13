const jwt = require("jsonwebtoken");
const ApiError = require("../utils/ApiError");
const User = require("../models/User");
const { COOKIE_NAME, getJwtSecret } = require("../config/auth");

const requireAuth = async (req, res, next) => {
  const token = req.cookies[COOKIE_NAME];

  if (!token) {
    return next(new ApiError(401, "Authentication is required."));
  }

  let secret;
  try {
    secret = getJwtSecret();
  } catch (error) {
    return next(error);
  }

  let claims;
  try {
    claims = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch {
    return next(new ApiError(401, "Authentication is required."));
  }

  if (
    typeof claims !== "object" ||
    typeof claims.sub !== "string" ||
    !Number.isInteger(claims.ver)
  ) {
    return next(new ApiError(401, "Authentication is required."));
  }

  try {
    const user = await User.findById(claims.sub).select("+tokenVersion");

    if (
      !user ||
      !user.isActive ||
      user.tokenVersion !== claims.ver
    ) {
      return next(new ApiError(401, "Authentication is required."));
    }

    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

const authorizeRoles =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, "Authentication is required."));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new ApiError(403, "You are not allowed to access this resource."));
    }

    return next();
  };

module.exports = { authorizeRoles, requireAuth };
