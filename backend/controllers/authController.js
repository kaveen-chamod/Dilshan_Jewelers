const jwt = require("jsonwebtoken");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const { COOKIE_NAME, SESSION_TTL_MS, getCookieOptions, getJwtSecret } =
  require("../config/auth");
const passwordService = require("../services/passwordService");
const emailService = require("../services/emailService");
const normalizeEmail = require("../services/normalizeEmail");
const { createResetToken, hashResetToken } =
  require("../services/resetTokenService");

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;
const GENERIC_RESET_MESSAGE =
  "If an active account exists, reset instructions will be attempted. If you do not receive them, contact an administrator.";

const publicUser = (user) => ({
  id: user._id.toString(),
  name: user.name,
  email: user.email,
  role: user.role,
});

const logLoginFailure = async ({ reason, email, user }) => {
  if (process.env.AUTH_LOGIN_DIAGNOSTICS !== "true") {
    return;
  }

  let adminCount = null;
  if (reason === "account_not_found") {
    try {
      adminCount = await User.countDocuments({ role: "admin" });
    } catch (error) {
      console.error(
        JSON.stringify({
          event: "auth.login_diagnostic_error",
          errorName: error.name,
        }),
      );
    }
  }

  const configuredAdminEmail = process.env.ADMIN_EMAIL;
  console.warn(
    JSON.stringify({
      event: "auth.login_failed",
      reason,
      databaseName: User.db.name || null,
      adminCount,
      configuredAdminEmailMatchesRequest: configuredAdminEmail
        ? normalizeEmail(configuredAdminEmail) === email
        : null,
      accountRole: user?.role || null,
      accountActive: user?.isActive ?? null,
    }),
  );
};

const setSessionCookie = (res, user) => {
  const token = jwt.sign(
    { sub: user._id.toString(), ver: user.tokenVersion || 0 },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "15m" },
  );

  res.cookie(COOKIE_NAME, token, {
    ...getCookieOptions(),
    maxAge: SESSION_TTL_MS,
  });
};

const login = async (req, res) => {
  getJwtSecret();

  const user = await User.findOne({ email: req.body.email }).select(
    "+passwordHash +tokenVersion",
  );

  if (!user || !user.isActive) {
    await logLoginFailure({
      reason: user ? "account_inactive" : "account_not_found",
      email: req.body.email,
      user,
    });
    await passwordService.verifyDummyPassword(req.body.password);
    throw new ApiError(401, "Invalid email or password.");
  }

  if (!(await user.verifyPassword(req.body.password))) {
    await logLoginFailure({
      reason: "password_mismatch",
      email: req.body.email,
      user,
    });
    throw new ApiError(401, "Invalid email or password.");
  }

  setSessionCookie(res, user);
  res.status(200).json({ status: "ok", user: publicUser(user) });
};

const logout = async (req, res) => {
  const token = req.cookies[COOKIE_NAME];

  if (token) {
    try {
      const claims = jwt.verify(token, getJwtSecret(), {
        algorithms: ["HS256"],
      });

      if (
        typeof claims === "object" &&
        typeof claims.sub === "string" &&
        Number.isInteger(claims.ver)
      ) {
        await User.updateOne(
          { _id: claims.sub, tokenVersion: claims.ver },
          { $inc: { tokenVersion: 1 } },
        );
      }
    } catch (error) {
      if (!(error instanceof jwt.JsonWebTokenError)) {
        throw error;
      }
    }
  }

  res.clearCookie(COOKIE_NAME, getCookieOptions());
  res.status(200).json({ status: "ok", message: "Logged out." });
};

const getCurrentUser = (req, res) => {
  res.status(200).json({ status: "ok", user: publicUser(req.user) });
};

const forgotPassword = async (req, res) => {
  emailService.assertEmailConfigured();

  const user = await User.findOne({
    email: req.body.email,
    isActive: true,
  });

  if (user) {
    const token = createResetToken();
    user.resetPasswordTokenHash = hashResetToken(token);
    user.resetPasswordExpires = new Date(Date.now() + RESET_TOKEN_TTL_MS);
    await user.save();

    try {
      await emailService.sendPasswordResetEmail({
        email: user.email,
        name: user.name,
        token,
      });
    } catch (error) {
      user.resetPasswordTokenHash = undefined;
      user.resetPasswordExpires = undefined;
      await user.save();

      console.error(
        `Password reset email delivery failed (${error.code || error.name}).`,
      );
    }
  }

  res.status(202).json({ status: "ok", message: GENERIC_RESET_MESSAGE });
};

const resetPassword = async (req, res) => {
  if (!passwordService.isValidPassword(req.body.password)) {
    throw new ApiError(
      400,
      "Password must be at least 6 characters and no more than 72 UTF-8 bytes.",
    );
  }

  const passwordHash = await passwordService.hashPassword(req.body.password);
  const user = await User.findOneAndUpdate(
    {
      resetPasswordTokenHash: hashResetToken(req.body.token),
      resetPasswordExpires: { $gt: new Date() },
      isActive: true,
    },
    {
      $set: { passwordHash },
      $unset: {
        resetPasswordTokenHash: "",
        resetPasswordExpires: "",
      },
      $inc: { tokenVersion: 1 },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!user) {
    throw new ApiError(400, "The reset link is invalid or has expired.");
  }

  res.clearCookie(COOKIE_NAME, getCookieOptions());
  res.status(200).json({
    status: "ok",
    message: "Password has been reset. Sign in with your new password.",
  });
};

module.exports = { forgotPassword, getCurrentUser, login, logout, resetPassword };
