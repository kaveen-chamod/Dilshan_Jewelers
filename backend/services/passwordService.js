const { randomBytes } = require("node:crypto");
const bcrypt = require("bcryptjs");

const PASSWORD_MIN_LENGTH = 6;
const PASSWORD_MAX_BYTES = 72;
const BCRYPT_ROUNDS = 12;
const dummyPasswordHash = bcrypt.hash(
  randomBytes(32).toString("hex"),
  BCRYPT_ROUNDS,
);

const isValidPassword = (password) =>
  typeof password === "string" &&
  password.length >= PASSWORD_MIN_LENGTH &&
  Buffer.byteLength(password, "utf8") <= PASSWORD_MAX_BYTES;

const hashPassword = (password) =>
  bcrypt.hash(password, BCRYPT_ROUNDS);

const verifyDummyPassword = async (password) =>
  bcrypt.compare(password, await dummyPasswordHash);

module.exports = { hashPassword, isValidPassword, verifyDummyPassword };
