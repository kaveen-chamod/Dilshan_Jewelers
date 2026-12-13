const { rateLimit } = require("express-rate-limit");

const createAuthRateLimit = (limit) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        status: "error",
        message: "Too many authentication requests. Try again later.",
      }),
  });

module.exports = { createAuthRateLimit };
