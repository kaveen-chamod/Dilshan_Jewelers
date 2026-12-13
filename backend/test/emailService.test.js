const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const test = require("node:test");
const nodemailer = require("nodemailer");
const sinon = require("sinon");
const emailService = require("../services/emailService");

const environmentKeys = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "SMTP_PASS",
  "SMTP_SECURE",
  "EMAIL_FROM",
  "FRONTEND_URL",
  "NODE_ENV",
];

test("password reset email puts the one-time token in the URL fragment", async () => {
  const previousEnvironment = Object.fromEntries(
    environmentKeys.map((key) => [key, process.env[key]]),
  );
  const token = randomBytes(32).toString("hex");
  const sendMail = sinon.stub().resolves();
  const createTransport = sinon
    .stub(nodemailer, "createTransport")
    .returns({ sendMail });

  Object.assign(process.env, {
    SMTP_HOST: "smtp.example.invalid",
    SMTP_PORT: "587",
    SMTP_SECURE: "false",
    SMTP_USER: `test-${randomBytes(8).toString("hex")}`,
    SMTP_PASSWORD: randomBytes(32).toString("hex"),
    EMAIL_FROM: "security@example.invalid",
    FRONTEND_URL: "https://jewelers.example.invalid",
    NODE_ENV: "production",
  });

  try {
    emailService.assertEmailConfigured();
    await emailService.sendPasswordResetEmail({
      email: `user-${randomBytes(8).toString("hex")}@example.invalid`,
      name: "Test User",
      token,
    });

    const resetLink = sendMail.firstCall.args[0].text
      .split("\n")
      .find((line) => line.includes("/reset-password"));
    const resetUrl = new URL(resetLink.split(": ").slice(1).join(": "));

    assert.equal(resetUrl.pathname, "/reset-password");
    assert.equal(resetUrl.hash, `#token=${token}`);
    assert.equal(createTransport.firstCall.args[0].requireTLS, true);
  } finally {
    sinon.restore();
    for (const key of environmentKeys) {
      if (previousEnvironment[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previousEnvironment[key];
      }
    }
  }
});
