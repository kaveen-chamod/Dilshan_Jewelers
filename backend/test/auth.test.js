const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const test = require("node:test");
const express = require("express");
const request = require("supertest");
const sinon = require("sinon");

process.env.JWT_SECRET = randomBytes(48).toString("hex");

const app = require("../app");
const { COOKIE_NAME } = require("../config/auth");
const User = require("../models/User");
const { hashPassword } = require("../services/passwordService");
const emailService = require("../services/emailService");
const passwordService = require("../services/passwordService");
const { hashResetToken } = require("../services/resetTokenService");
const { authorizeRoles } = require("../middleware/authMiddleware");
const { createAuthRateLimit } = require("../middleware/authRateLimit");

const createUser = () => ({
  _id: randomBytes(12).toString("hex"),
  name: "Authentication Test",
  email: `test-${randomBytes(8).toString("hex")}@example.invalid`,
  role: "admin",
  isActive: true,
  tokenVersion: 0,
  passwordHash: "not-returned",
  resetPasswordTokenHash: undefined,
  resetPasswordExpires: undefined,
  verifyPassword: sinon.stub().resolves(true),
  save: sinon.stub().resolves(),
});

let user;
let resetEmail;

test.beforeEach(() => {
  user = createUser();
  resetEmail = sinon
    .stub(emailService, "sendPasswordResetEmail")
    .callsFake(async ({ token }) => {
      resetEmail.token = token;
    });

  sinon.stub(emailService, "assertEmailConfigured");
  sinon.stub(passwordService, "verifyDummyPassword").resolves(false);
  sinon.stub(User, "findOne").callsFake((criteria) => {
    if (criteria.isActive) {
      return Promise.resolve(criteria.email === user.email ? user : null);
    }

    return {
      select: () =>
        Promise.resolve(criteria.email === user.email ? user : null),
    };
  });
  sinon.stub(User, "findById").returns({
    select: () => Promise.resolve(user),
  });
  sinon.stub(User, "findOneAndUpdate").resolves(user);
  sinon.stub(User, "updateOne").resolves({ acknowledged: true, modifiedCount: 1 });
});

test.afterEach(() => {
  sinon.restore();
});

test("login sets an HTTP-only cookie and /me returns only safe user fields", async () => {
  const password = randomBytes(24).toString("base64url");
  user.verifyPassword.resolves(true);

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password });

  assert.equal(loginResponse.status, 200);
  assert.equal(loginResponse.body.user.role, "admin");
  assert.equal("passwordHash" in loginResponse.body.user, false);
  assert.equal("token" in loginResponse.body, false);
  assert.match(loginResponse.headers["set-cookie"][0], /HttpOnly/i);
  assert.match(loginResponse.headers["set-cookie"][0], /SameSite=Strict/i);

  const cookie = loginResponse.headers["set-cookie"][0].split(";")[0];
  const meResponse = await request(app)
    .get("/api/auth/me")
    .set("Cookie", cookie);

  assert.equal(meResponse.status, 200);
  assert.equal(meResponse.body.user.email, user.email);
  assert.equal("passwordHash" in meResponse.body.user, false);
});

test("configured cross-site frontend can establish and use a secure session", async () => {
  const frontendOrigin = "https://dilshan-jewelers-6fnp-one.vercel.app";
  const environment = {
    CLIENT_URL: process.env.CLIENT_URL,
    NODE_ENV: process.env.NODE_ENV,
    AUTH_COOKIE_SAME_SITE: process.env.AUTH_COOKIE_SAME_SITE,
  };
  process.env.CLIENT_URL = `${frontendOrigin}/`;
  process.env.NODE_ENV = "production";
  process.env.AUTH_COOKIE_SAME_SITE = "none";
  user.verifyPassword.resolves(true);

  try {
    const preflight = await request(app)
      .options("/api/auth/login")
      .set("Origin", frontendOrigin)
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    assert.equal(preflight.status, 204);
    assert.equal(
      preflight.headers["access-control-allow-origin"],
      frontendOrigin,
    );
    assert.equal(
      preflight.headers["access-control-allow-credentials"],
      "true",
    );

    const loginResponse = await request(app)
      .post("/api/auth/login")
      .set("Origin", frontendOrigin)
      .set("Sec-Fetch-Site", "cross-site")
      .send({
        email: user.email,
        password: randomBytes(24).toString("base64url"),
      });

    assert.equal(loginResponse.status, 200);
    const sessionCookie = loginResponse.headers["set-cookie"][0];
    assert.match(sessionCookie, /HttpOnly/i);
    assert.match(sessionCookie, /Secure/i);
    assert.match(sessionCookie, /SameSite=None/i);
    assert.doesNotMatch(sessionCookie, /Domain=/i);

    const meResponse = await request(app)
      .get("/api/auth/me")
      .set("Origin", frontendOrigin)
      .set("Sec-Fetch-Site", "cross-site")
      .set("Cookie", sessionCookie.split(";")[0]);

    assert.equal(meResponse.status, 200);
    assert.equal(meResponse.body.user.email, user.email);
  } finally {
    for (const [key, value] of Object.entries(environment)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  }
});

test("CORS allows configured production and preview origins only", async () => {
  const productionOrigin = "https://dilshan-jewelers-6fnp-one.vercel.app";
  const previewOrigin =
    "https://dilshan-jewelers-6fnp-p7y7cvsh2-team-1-b89d.vercel.app";
  const environment = process.env.CLIENT_URL;
  process.env.CLIENT_URL = `${productionOrigin},${previewOrigin}/`;

  try {
    for (const origin of [productionOrigin, previewOrigin]) {
      const response = await request(app)
        .options("/api/auth/login")
        .set("Origin", origin)
        .set("Access-Control-Request-Method", "POST")
        .set("Access-Control-Request-Headers", "content-type");

      assert.equal(response.headers["access-control-allow-origin"], origin);
      assert.equal(
        response.headers["access-control-allow-credentials"],
        "true",
      );
    }

    const unlistedOrigin = await request(app)
      .options("/api/auth/login")
      .set("Origin", "https://unlisted.example")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    assert.equal(
      unlistedOrigin.headers["access-control-allow-origin"],
      undefined,
    );
  } finally {
    if (environment === undefined) {
      delete process.env.CLIENT_URL;
    } else {
      process.env.CLIENT_URL = environment;
    }
  }
});

test("login uses seed email normalization and the User model password verifier", async () => {
  const seededEmail = "first.last+tag@gmail.com";
  const password = randomBytes(24).toString("base64url");
  const seededAdmin = new User({
    name: "Authentication Test",
    email: seededEmail,
    passwordHash: await hashPassword(password),
    role: "admin",
  });
  User.findOne.callsFake((criteria) => ({
    select: async () => (criteria.email === seededEmail ? seededAdmin : null),
  }));

  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: ` ${seededEmail.toUpperCase()} `, password });

  assert.equal(response.status, 200);
  assert.equal(User.findOne.firstCall.args[0].email, seededEmail);
  assert.equal(response.body.user.role, "admin");
  assert.match(response.headers["set-cookie"][0], /HttpOnly/i);
});

test("invalid credentials and unauthenticated access use consistent errors", async () => {
  user.verifyPassword.resolves(false);
  const unknownEmail = `missing-${randomBytes(8).toString("hex")}@example.invalid`;

  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({
      email: user.email,
      password: randomBytes(24).toString("base64url"),
    });
  const unknownUserResponse = await request(app)
    .post("/api/auth/login")
    .send({
      email: unknownEmail,
      password: randomBytes(24).toString("base64url"),
    });
  const meResponse = await request(app).get("/api/auth/me");
  const registrationResponse = await request(app).post("/api/auth/register");

  assert.equal(loginResponse.status, 401);
  assert.equal(loginResponse.body.message, "Invalid email or password.");
  assert.equal(unknownUserResponse.status, 401);
  assert.equal(unknownUserResponse.body.message, loginResponse.body.message);
  assert.equal(passwordService.verifyDummyPassword.calledOnce, true);
  assert.equal(meResponse.status, 401);
  assert.equal(meResponse.body.status, "error");
  assert.equal(registrationResponse.status, 404);
});

test("inactive accounts cannot log in and receive the generic credential error", async () => {
  user.isActive = false;

  const response = await request(app)
    .post("/api/auth/login")
    .send({
      email: user.email,
      password: randomBytes(24).toString("base64url"),
    });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Invalid email or password.");
  assert.equal(passwordService.verifyDummyPassword.calledOnce, true);
  assert.equal(user.verifyPassword.called, false);
});

test("opt-in login diagnostics report cause without logging credentials", async () => {
  const originalSettings = {
    diagnostics: process.env.AUTH_LOGIN_DIAGNOSTICS,
    adminEmail: process.env.ADMIN_EMAIL,
  };
  const submittedEmail = `missing-${randomBytes(8).toString("hex")}@example.invalid`;
  const submittedPassword = randomBytes(24).toString("base64url");
  process.env.AUTH_LOGIN_DIAGNOSTICS = "true";
  process.env.ADMIN_EMAIL = user.email;
  sinon.stub(User, "countDocuments").resolves(1);
  const warning = sinon.stub(console, "warn");

  try {
    const response = await request(app)
      .post("/api/auth/login")
      .send({ email: submittedEmail, password: submittedPassword });

    assert.equal(response.status, 401);
    const diagnostic = warning.firstCall.args[0];
    const parsedDiagnostic = JSON.parse(diagnostic);
    assert.equal(parsedDiagnostic.event, "auth.login_failed");
    assert.equal(parsedDiagnostic.reason, "account_not_found");
    assert.equal(parsedDiagnostic.adminCount, 1);
    assert.equal(parsedDiagnostic.configuredAdminEmailMatchesRequest, false);
    assert.equal(diagnostic.includes(submittedEmail), false);
    assert.equal(diagnostic.includes(submittedPassword), false);
  } finally {
    if (originalSettings.diagnostics === undefined) {
      delete process.env.AUTH_LOGIN_DIAGNOSTICS;
    } else {
      process.env.AUTH_LOGIN_DIAGNOSTICS = originalSettings.diagnostics;
    }
    if (originalSettings.adminEmail === undefined) {
      delete process.env.ADMIN_EMAIL;
    } else {
      process.env.ADMIN_EMAIL = originalSettings.adminEmail;
    }
  }
});

test("request validation rejects malformed email and oversized bcrypt input", async () => {
  const invalidEmail = await request(app)
    .post("/api/auth/login")
    .send({ email: "not-an-email", password: randomBytes(24).toString("base64url") });
  const oversizedPassword = await request(app)
    .post("/api/auth/login")
    .send({
      email: user.email,
      password: randomBytes(80).toString("hex"),
    });

  assert.equal(invalidEmail.status, 400);
  assert.equal(Array.isArray(invalidEmail.body.errors), true);
  assert.equal(oversizedPassword.status, 400);
});

test("authentication endpoints reject an untrusted browser origin", async () => {
  const response = await request(app)
    .post("/api/auth/login")
    .set("Origin", "https://untrusted.example")
    .send({ email: user.email, password: randomBytes(24).toString("base64url") });

  assert.equal(response.status, 403);
  assert.equal(response.body.status, "error");
  assert.equal(User.findOne.called, false);
});

test("cross-site authentication writes without an Origin header are rejected", async () => {
  const response = await request(app)
    .post("/api/auth/login")
    .set("Sec-Fetch-Site", "cross-site")
    .send({
      email: user.email,
      password: randomBytes(24).toString("base64url"),
    });

  assert.equal(response.status, 403);
  assert.equal(response.body.status, "error");
  assert.equal(User.findOne.called, false);
});

test("logout clears the cookie and revokes its token version", async () => {
  const password = randomBytes(24).toString("base64url");
  const loginResponse = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password });
  const cookie = loginResponse.headers["set-cookie"][0].split(";")[0];

  const logoutResponse = await request(app)
    .post("/api/auth/logout")
    .set("Cookie", cookie);

  assert.equal(logoutResponse.status, 200);
  assert.match(logoutResponse.headers["set-cookie"][0], /Expires=/i);
  assert.equal(User.updateOne.calledOnce, true);
  assert.deepEqual(User.updateOne.firstCall.args[1], { $inc: { tokenVersion: 1 } });
});

test("forgot-password response does not reveal whether an account exists", async () => {
  const existing = await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: user.email });
  const unknown = await request(app)
    .post("/api/auth/forgot-password")
    .send({ email: `unknown-${randomBytes(8).toString("hex")}@example.invalid` });

  assert.equal(existing.status, 202);
  assert.equal(unknown.status, 202);
  assert.equal(existing.body.message, unknown.body.message);
  assert.equal("token" in existing.body, false);
  assert.equal(resetEmail.calledOnce, true);
  assert.equal(resetEmail.token.length, 64);
  assert.equal(user.resetPasswordTokenHash, hashResetToken(resetEmail.token));
  assert.notEqual(user.resetPasswordTokenHash, resetEmail.token);
  assert.ok(user.resetPasswordExpires > new Date());
});

test("reset-password atomically consumes a one-time token", async () => {
  const token = randomBytes(32).toString("hex");
  User.findOneAndUpdate.onSecondCall().resolves(null);

  const response = await request(app)
    .post("/api/auth/reset-password")
    .send({
      token,
      password: randomBytes(3).toString("hex"),
    });

  assert.equal(response.status, 200);
  assert.equal("token" in response.body, false);
  assert.equal(
    User.findOneAndUpdate.firstCall.args[0].resetPasswordTokenHash,
    hashResetToken(token),
  );
  assert.deepEqual(User.findOneAndUpdate.firstCall.args[1].$inc, {
    tokenVersion: 1,
  });
  assert.equal(
    User.findOneAndUpdate.firstCall.args[1].$unset.resetPasswordTokenHash,
    "",
  );
  assert.equal(User.findOneAndUpdate.firstCall.args[2].returnDocument, "after");
  assert.equal("new" in User.findOneAndUpdate.firstCall.args[2], false);

  const replay = await request(app)
    .post("/api/auth/reset-password")
    .send({ token, password: randomBytes(24).toString("base64url") });

  assert.equal(replay.status, 400);
  assert.equal(replay.body.message, "The reset link is invalid or has expired.");
});

test("reset-password rejects weak passwords before consuming a token", async () => {
  const response = await request(app)
    .post("/api/auth/reset-password")
    .send({
      token: randomBytes(32).toString("hex"),
      password: randomBytes(3).toString("hex").slice(0, 5),
    });

  assert.equal(response.status, 400);
  assert.equal(User.findOneAndUpdate.called, false);
});

test("reset-password enforces the 72-byte bcrypt maximum", async () => {
  const response = await request(app)
    .post("/api/auth/reset-password")
    .send({
      token: randomBytes(32).toString("hex"),
      password: "a".repeat(73),
    });

  assert.equal(response.status, 400);
  assert.equal(User.findOneAndUpdate.called, false);
});

test("role authorization denies users without the required role", () => {
  const next = sinon.spy();
  authorizeRoles("admin")({ user: { role: "collector" } }, {}, next);

  assert.equal(next.calledOnce, true);
  assert.equal(next.firstCall.args[0].statusCode, 403);
});

test("authentication rate limiter returns the standard API error shape", async () => {
  const limitedApp = express();
  limitedApp.post("/limited", createAuthRateLimit(1), (req, res) =>
    res.json({ status: "ok" }),
  );

  const first = await request(limitedApp).post("/limited");
  const second = await request(limitedApp).post("/limited");

  assert.equal(first.status, 200);
  assert.equal(second.status, 429);
  assert.equal(second.body.status, "error");
  assert.equal(typeof second.body.message, "string");
});

test("Render proxy trust is one hop and rate limits by the forwarded client IP", async () => {
  assert.equal(app.get("trust proxy"), 1);

  const proxyAwareApp = express();
  proxyAwareApp.set("trust proxy", app.get("trust proxy"));
  proxyAwareApp.post("/limited", createAuthRateLimit(1), (req, res) =>
    res.json({ ip: req.ip }),
  );

  const first = await request(proxyAwareApp)
    .post("/limited")
    .set("X-Forwarded-For", "198.51.100.99, 203.0.113.10");
  const repeatedClient = await request(proxyAwareApp)
    .post("/limited")
    .set("X-Forwarded-For", "192.0.2.55, 203.0.113.10");
  const differentClient = await request(proxyAwareApp)
    .post("/limited")
    .set("X-Forwarded-For", "198.51.100.99, 203.0.113.11");

  assert.equal(first.status, 200);
  assert.equal(first.body.ip, "203.0.113.10");
  assert.equal(repeatedClient.status, 429);
  assert.equal(differentClient.status, 200);
  assert.equal(differentClient.body.ip, "203.0.113.11");
});
