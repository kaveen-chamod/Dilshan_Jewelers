const express = require("express");
const { body } = require("express-validator");
const {
  forgotPassword,
  getCurrentUser,
  login,
  logout,
  resetPassword,
} = require("../controllers/authController");
const { createAuthRateLimit } = require("../middleware/authRateLimit");
const { requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const requireTrustedOrigin = require("../middleware/trustedOrigin");
const normalizeEmail = require("../services/normalizeEmail");
const { isValidPassword } = require("../services/passwordService");

const router = express.Router();
const loginLimiter = createAuthRateLimit(10);
const forgotPasswordLimiter = createAuthRateLimit(5);
const resetPasswordLimiter = createAuthRateLimit(10);

const emailField = () =>
  body("email")
    .isString()
    .withMessage("A valid email address is required.")
    .bail()
    .trim()
    .isEmail()
    .withMessage("A valid email address is required.")
    .customSanitizer(normalizeEmail);

const passwordField = (fieldName = "password") =>
  body(fieldName)
    .isString()
    .withMessage("Password is required.")
    .bail()
    .custom(isValidPassword)
    .withMessage("Password must be at least 6 characters and no more than 72 UTF-8 bytes.");

router.post(
  "/login",
  requireTrustedOrigin,
  loginLimiter,
  [
    emailField(),
    body("password")
      .isString()
      .withMessage("Password is required.")
      .bail()
      .notEmpty()
      .withMessage("Password is required.")
      .bail()
      .custom((value) => Buffer.byteLength(value, "utf8") <= 72)
      .withMessage("Password is invalid."),
  ],
  validateRequest,
  login,
);

router.post("/logout", requireTrustedOrigin, logout);

router.get("/me", requireAuth, getCurrentUser);

router.post(
  "/forgot-password",
  requireTrustedOrigin,
  forgotPasswordLimiter,
  [emailField()],
  validateRequest,
  forgotPassword,
);

router.post(
  "/reset-password",
  requireTrustedOrigin,
  resetPasswordLimiter,
  [
    body("token")
      .isString()
      .withMessage("A valid reset token is required.")
      .bail()
      .isHexadecimal()
      .isLength({ min: 64, max: 64 })
      .withMessage("A valid reset token is required."),
    passwordField(),
  ],
  validateRequest,
  resetPassword,
);

module.exports = router;
