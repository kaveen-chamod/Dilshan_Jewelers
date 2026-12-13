const assert = require("node:assert/strict");
const test = require("node:test");
const sinon = require("sinon");
const { updateAdminPassword } = require("../scripts/updateAdminPassword");

test("updates only the matching admin and increments its session token version", async () => {
  const connect = sinon.stub().resolves();
  const hash = sinon.stub().resolves("test-password-hash");
  const select = sinon.stub().resolves({ _id: "existing-admin-id" });
  const findOneAndUpdate = sinon.stub().returns({ select });

  await updateAdminPassword(
    {
      email: "  ADMIN@Example.com ",
      password: "valid-test-password",
    },
    {
      connect,
      hash,
      UserModel: { findOneAndUpdate },
    },
  );

  assert.equal(connect.calledOnce, true);
  assert.equal(hash.calledOnceWithExactly("valid-test-password"), true);
  assert.deepEqual(findOneAndUpdate.firstCall.args, [
    { email: "admin@example.com", role: "admin" },
    {
      $set: { passwordHash: "test-password-hash" },
      $inc: { tokenVersion: 1 },
    },
    { runValidators: true, upsert: false },
  ]);
  assert.equal(select.calledOnceWithExactly("_id"), true);
});

test("does not create an account when no matching admin exists", async () => {
  const findOneAndUpdate = sinon.stub().returns({
    select: sinon.stub().resolves(null),
  });

  await assert.rejects(
    updateAdminPassword(
      { email: "admin@example.com", password: "valid-test-password" },
      {
        connect: sinon.stub().resolves(),
        hash: sinon.stub().resolves("test-password-hash"),
        UserModel: { findOneAndUpdate },
      },
    ),
    /No existing administrator matched ADMIN_EMAIL/,
  );

  assert.equal(findOneAndUpdate.calledOnce, true);
});

test("rejects invalid passwords before connecting to the database", async () => {
  const connect = sinon.stub();

  for (const password of ["short", "😀".repeat(19)]) {
    await assert.rejects(
      updateAdminPassword(
        { email: "admin@example.com", password },
        { connect },
      ),
      /ADMIN_PASSWORD must be at least 6 characters/,
    );
  }

  assert.equal(connect.called, false);
});
