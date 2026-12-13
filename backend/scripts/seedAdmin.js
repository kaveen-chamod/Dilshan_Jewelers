require("dotenv").config();

const mongoose = require("mongoose");
const connectDB = require("../config/db");
const User = require("../models/User");
const normalizeEmail = require("../services/normalizeEmail");
const { hashPassword, isValidPassword } = require("../services/passwordService");

const seedAdmin = async () => {
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;

  if (
    !ADMIN_NAME ||
    ADMIN_NAME.trim().length < 2 ||
    ADMIN_NAME.trim().length > 80 ||
    !ADMIN_EMAIL ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ADMIN_EMAIL) ||
    !isValidPassword(ADMIN_PASSWORD)
  ) {
    throw new Error(
      "Set valid ADMIN_NAME, ADMIN_EMAIL, and an ADMIN_PASSWORD with at least 6 characters (maximum 72 UTF-8 bytes) in the environment.",
    );
  }

  await connectDB();

  if (await User.exists({ role: "admin" })) {
    throw new Error("An administrator already exists; first-admin seeding is disabled.");
  }

  await User.create({
    name: ADMIN_NAME.trim(),
    email: normalizeEmail(ADMIN_EMAIL),
    passwordHash: await hashPassword(ADMIN_PASSWORD),
    role: "admin",
  });

  console.log("Initial administrator account created.");
};

seedAdmin()
  .catch((error) => {
    console.error(`Admin seed failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
