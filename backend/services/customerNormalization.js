const normalizeNic = (value) =>
  typeof value === "string"
    ? value.trim().replace(/[\s-]/g, "").toUpperCase()
    : value;

const normalizePhone = (value) =>
  typeof value === "string" ? value.trim().replace(/[\s()-]/g, "") : value;

module.exports = { normalizeNic, normalizePhone };
