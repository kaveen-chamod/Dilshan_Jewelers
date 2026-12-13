const { createHash, randomBytes } = require("node:crypto");

const createResetToken = () => randomBytes(32).toString("hex");

const hashResetToken = (token) =>
  createHash("sha256").update(token).digest("hex");

module.exports = { createResetToken, hashResetToken };
