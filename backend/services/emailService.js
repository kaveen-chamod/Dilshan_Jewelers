const nodemailer = require("nodemailer");
const ApiError = require("../utils/ApiError");

let cachedTransport;

const getMailConfiguration = () => {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, EMAIL_FROM } = process.env;
  const SMTP_PASS = process.env.SMTP_PASS || process.env.SMTP_PASSWORD;
  const port = Number(SMTP_PORT);
  const secureSetting = process.env.SMTP_SECURE;
  const secure =
    secureSetting === undefined || secureSetting === ""
      ? port === 465
      : secureSetting.toLowerCase() === "true"
        ? true
        : secureSetting.toLowerCase() === "false"
          ? false
          : null;

  if (
    !SMTP_HOST ||
    !Number.isInteger(port) ||
    port < 1 ||
    port > 65535 ||
    !SMTP_USER ||
    !SMTP_PASS ||
    !EMAIL_FROM ||
    secure === null
  ) {
    throw new ApiError(
      503,
      "Email delivery is not configured. Contact an administrator.",
    );
  }

  return {
    host: SMTP_HOST,
    port,
    secure,
    requireTLS: !secure,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
    from: EMAIL_FROM,
  };
};

const getFrontendUrl = () => {
  const frontendUrl = process.env.FRONTEND_URL || process.env.CLIENT_URL;

  if (!frontendUrl) {
    throw new ApiError(
      503,
      "Password reset is temporarily unavailable. Contact an administrator.",
    );
  }

  try {
    const url = new URL(frontendUrl);

    if (
      !["http:", "https:"].includes(url.protocol) ||
      (process.env.NODE_ENV === "production" && url.protocol !== "https:")
    ) {
      throw new Error("Invalid frontend URL protocol.");
    }

    return url;
  } catch {
    throw new ApiError(
      503,
      "Password reset is temporarily unavailable. Contact an administrator.",
    );
  }
};

const getTransport = () => {
  const configuration = getMailConfiguration();
  const cacheKey = [
    configuration.host,
    configuration.port,
    configuration.auth.user,
    configuration.auth.pass,
    configuration.requireTLS,
  ].join("|");

  if (cachedTransport?.cacheKey !== cacheKey) {
    cachedTransport = {
      cacheKey,
      transport: nodemailer.createTransport({
        host: configuration.host,
        port: configuration.port,
        secure: configuration.secure,
        requireTLS: configuration.requireTLS,
        auth: configuration.auth,
      }),
    };
  }

  return { transport: cachedTransport.transport, from: configuration.from };
};

const assertEmailConfigured = () => {
  getMailConfiguration();
  getFrontendUrl();
};

const sendPasswordResetEmail = async ({ email, name, token }) => {
  const { transport, from } = getTransport();
  const resetUrl = new URL("/reset-password", getFrontendUrl());

  resetUrl.hash = new URLSearchParams({ token }).toString();

  await transport.sendMail({
    from,
    to: email,
    subject: "Reset your Dilshan Jewelers password",
    text: [
      `Hello ${name},`,
      "",
      "A password reset was requested for your Dilshan Jewelers account.",
      `Use this one-time link within 15 minutes: ${resetUrl.toString()}`,
      "",
      "If you did not request this, you can ignore this email.",
    ].join("\n"),
  });
};

const sendEmail = async ({ to, subject, text, attachments = [], messageId }) => {
  const { transport, from } = getTransport();
  await transport.sendMail({
    from,
    to,
    subject,
    text,
    messageId,
    attachments: attachments.map((attachment) => ({
      filename: attachment.filename,
      content: attachment.content,
      contentType: attachment.contentType || "application/pdf",
    })),
  });
};

module.exports = {
  assertEmailConfigured,
  sendEmail,
  sendPasswordResetEmail,
};
