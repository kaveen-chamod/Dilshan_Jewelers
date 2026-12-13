require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const normalizeEmail = require("../services/normalizeEmail");
const { hashPassword, isValidPassword } = require("../services/passwordService");

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

class AdminPasswordUpdateError extends Error {}

const updateAdminPassword = async (
  { email, password },
  {
    connect = connectDB,
    UserModel = User,
    hash = hashPassword,
  } = {},
) => {
  const normalizedEmail =
    typeof email === "string" ? normalizeEmail(email) : "";

  if (
    !normalizedEmail ||
    normalizedEmail.length > 254 ||
    !emailPattern.test(normalizedEmail)
  ) {
    throw new AdminPasswordUpdateError("ADMIN_EMAIL must be a valid email address.");
  }

  if (!isValidPassword(password)) {
    throw new AdminPasswordUpdateError(
      "ADMIN_PASSWORD must be at least 6 characters and no more than 72 UTF-8 bytes.",
    );
  }

  await connect();

  const passwordHash = await hash(password);
  const existingAdmin = await UserModel.findOneAndUpdate(
    { email: normalizedEmail, role: "admin" },
    {
      $set: { passwordHash },
      $inc: { tokenVersion: 1 },
    },
    { runValidators: true, upsert: false },
  ).select("_id");

  if (!existingAdmin) {
    throw new AdminPasswordUpdateError(
      "No existing administrator matched ADMIN_EMAIL; no account was changed.",
    );
  }
};

const main = async () => {
  let exitCode = 0;

  try {
    await updateAdminPassword({
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
    });
    console.log(
      "Administrator password updated successfully; existing sessions have been revoked.",
    );
  } catch (error) {
    const message =
      error instanceof AdminPasswordUpdateError
        ? error.message
        : "A database or internal error occurred; no credentials or account data were logged.";
    console.error(`Admin password update failed: ${message}`);
    exitCode = 1;
  } finally {
    if (mongoose.connection.readyState !== 0) {
      try {
        await mongoose.disconnect();
      } catch {
        console.error(
          "Admin password update failed: the database connection could not be closed.",
        );
        exitCode = 1;
      }
    }
  }

  process.exitCode = exitCode;
};

if (require.main === module) {
  main();
}

module.exports = { updateAdminPassword };
