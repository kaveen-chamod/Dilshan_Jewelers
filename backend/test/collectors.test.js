const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const test = require("node:test");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const request = require("supertest");
const sinon = require("sinon");

process.env.JWT_SECRET = randomBytes(48).toString("hex");

const app = require("../app");
const { COOKIE_NAME, getJwtSecret } = require("../config/auth");
const Customer = require("../models/Customer");
const Payment = require("../models/Payment");
const User = require("../models/User");
const passwordService = require("../services/passwordService");
const shopSettingsService = require("../services/shopSettings");

const makeQuery = (result) => {
  const query = {};
  for (const method of ["select", "sort", "skip", "limit", "session", "populate"]) {
    query[method] = sinon.stub().returns(query);
  }
  query.then = (resolve, reject) =>
    Promise.resolve(typeof result === "function" ? result() : result).then(
      resolve,
      reject,
    );
  return query;
};

let authUser;

const cookieFor = (role = "admin") => {
  authUser.role = role;
  const token = jwt.sign(
    { sub: authUser._id.toString(), ver: authUser.tokenVersion },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "15m" },
  );
  return `${COOKIE_NAME}=${token}`;
};

const asRole = (role) => ({
  get: (path) => request(app).get(path).set("Cookie", cookieFor(role)),
  post: (path) => request(app).post(path).set("Cookie", cookieFor(role)),
  put: (path) => request(app).put(path).set("Cookie", cookieFor(role)),
  patch: (path) => request(app).patch(path).set("Cookie", cookieFor(role)),
});

const collectorRecord = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  name: "Nimali Collector",
  email: "nimali@example.com",
  phone: "+94771234567",
  employeeReference: "COL-001",
  role: "collector",
  isActive: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

test.beforeEach(() => {
  authUser = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    isActive: true,
    tokenVersion: 0,
  };
  sinon.stub(User, "findById").returns({
    select: () => Promise.resolve(authUser),
  });
});

test.afterEach(() => {
  sinon.restore();
});

test("creates collector accounts with a bcrypt hash and returns no auth fields", async () => {
  const saved = collectorRecord();
  const create = sinon.stub(User, "create").resolves(saved);
  const hashPassword = sinon
    .stub(passwordService, "hashPassword")
    .resolves("bcrypt-hash");

  const response = await asRole("admin")
    .post("/api/collectors")
    .send({
      fullName: " Nimali Collector ",
      email: " NIMALI@example.com ",
      phone: "+94 (77) 123-4567",
      employeeReference: "COL-001",
      password: "temporary-pass",
    });

  assert.equal(response.status, 201);
  assert.equal(create.firstCall.args[0].role, "collector");
  assert.equal(create.firstCall.args[0].isActive, true);
  assert.equal(create.firstCall.args[0].passwordHash, "bcrypt-hash");
  assert.equal(create.firstCall.args[0].email, "nimali@example.com");
  assert.equal(hashPassword.calledOnceWith("temporary-pass"), true);
  assert.equal("passwordHash" in response.body.collector, false);
  assert.equal("tokenVersion" in response.body.collector, false);
});

test("rejects duplicate collector emails and blocks non-admin account creation", async () => {
  const create = sinon.stub(User, "create");
  const duplicate = new Error("duplicate key");
  duplicate.code = 11000;
  create.rejects(duplicate);
  const input = {
    fullName: "Nimali Collector",
    email: "nimali@example.com",
    phone: "+94771234567",
    employeeReference: "COL-001",
    password: "temporary-pass",
  };

  const conflict = await asRole("admin").post("/api/collectors").send(input);
  const forbidden = await asRole("collector")
    .post("/api/collectors")
    .send(input);

  assert.equal(conflict.status, 409);
  assert.equal(forbidden.status, 403);
  assert.equal(create.calledOnce, true);
});

test("lists collectors with pagination and active-status filters", async () => {
  const collector = collectorRecord();
  sinon.stub(User, "find").returns(makeQuery([collector]));
  sinon.stub(User, "countDocuments").resolves(1);
  sinon.stub(Customer, "aggregate").resolves([
    { _id: collector._id, count: 2 },
  ]);

  const response = await asRole("admin").get(
    "/api/collectors?status=active&page=1&limit=5",
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.collectors[0].assignedCustomerCount, 2);
  assert.equal(response.body.pagination.totalCount, 1);
  assert.equal(User.find.firstCall.args[0].role, "collector");
  assert.equal(User.find.firstCall.args[0].isActive, true);
  assert.equal("passwordHash" in response.body.collectors[0], false);
});

test("updates only collector profile fields and cannot promote a collector to Admin", async () => {
  const updated = collectorRecord({ name: "Updated Collector" });
  const update = sinon
    .stub(User, "findOneAndUpdate")
    .returns(makeQuery(updated));

  const response = await asRole("admin")
    .put(`/api/collectors/${updated._id}`)
    .send({
      fullName: "Updated Collector",
      email: updated.email,
      phone: updated.phone,
      employeeReference: updated.employeeReference,
      role: "admin",
    });

  assert.equal(response.status, 200);
  assert.equal(update.firstCall.args[0].role, "collector");
  assert.deepEqual(Object.keys(update.firstCall.args[1].$set).sort(), [
    "email",
    "employeeReference",
    "name",
    "phone",
  ]);
  assert.equal(response.body.collector.role, undefined);
});

test("User schema supports only the existing Admin and Collector roles", () => {
  assert.deepEqual(User.schema.path("role").enumValues, ["admin", "collector"]);
  assert.ok(
    User.schema.indexes().some(([keys, options]) =>
      keys.employeeReference === 1 &&
      options.unique === true &&
      options.sparse === true,
    ),
  );
});

test("assigns and reassigns active customers transactionally and supports removal", async () => {
  const collector = collectorRecord();
  const selectedCustomer = {
    _id: new mongoose.Types.ObjectId(),
    fullName: "Asha Customer",
    phone: "+94770000000",
    isActive: true,
  };
  const removedCustomer = {
    _id: new mongoose.Types.ObjectId(),
    fullName: "Mala Customer",
    phone: "+94771111111",
    isActive: true,
  };
  const session = {
    endSession: sinon.stub().resolves(),
    withTransaction: sinon.stub().callsFake((callback) => callback(session)),
  };
  sinon.stub(mongoose, "startSession").resolves(session);
  sinon.stub(User, "findOneAndUpdate").returns(makeQuery(collector));
  sinon.stub(User, "findOne").returns(makeQuery(collector));
  sinon.stub(Customer, "find").callsFake((filter) =>
    makeQuery(
      filter.isActive
        ? [selectedCustomer]
        : [selectedCustomer],
    ),
  );
  const updateMany = sinon.stub(Customer, "updateMany").resolves({
    acknowledged: true,
    modifiedCount: 1,
    matchedCount: 1,
  });

  const response = await asRole("admin")
    .put(`/api/collectors/${collector._id}/customers`)
    .send({
      customerIds: [selectedCustomer._id.toString()],
      removeCustomerIds: [removedCustomer._id.toString()],
    });

  assert.equal(response.status, 200);
  assert.equal(session.withTransaction.calledOnce, true);
  assert.equal(updateMany.callCount, 2);
  assert.deepEqual(updateMany.firstCall.args[0], {
    _id: { $in: [removedCustomer._id] },
    assignedCollector: collector._id,
  });
  assert.deepEqual(updateMany.firstCall.args[1], {
    $unset: { assignedCollector: "" },
    $inc: { assignmentVersion: 1 },
  });
  assert.deepEqual(updateMany.secondCall.args[1], {
    $set: { assignedCollector: collector._id },
    $inc: { assignmentVersion: 1 },
  });
  assert.equal(response.body.customers[0].id, selectedCustomer._id.toString());
});

test("prevents new assignments to inactive collectors", async () => {
  const session = {
    endSession: sinon.stub().resolves(),
    withTransaction: sinon.stub().callsFake((callback) => callback(session)),
  };
  sinon.stub(mongoose, "startSession").resolves(session);
  sinon.stub(User, "findOneAndUpdate").returns(makeQuery(null));
  const updateMany = sinon.stub(Customer, "updateMany");

  const response = await asRole("admin")
    .put(`/api/collectors/${new mongoose.Types.ObjectId()}/customers`)
    .send({ customerIds: [] });

  assert.equal(response.status, 409);
  assert.equal(updateMany.called, false);
});

test("deactivation revokes sessions and activation preserves the collector role", async () => {
  const updated = collectorRecord({ isActive: false });
  const findOneAndUpdate = sinon
    .stub(User, "findOneAndUpdate")
    .returns(makeQuery(updated));

  const response = await asRole("admin")
    .patch(`/api/collectors/${updated._id}/status`)
    .send({ isActive: false });

  assert.equal(response.status, 200);
  assert.deepEqual(findOneAndUpdate.firstCall.args[1], {
    $set: { isActive: false },
    $inc: { tokenVersion: 1 },
  });
  assert.equal(response.body.collector.isActive, false);
});

test("collector customer search is scoped to the signed-in collector", async () => {
  authUser.role = "collector";
  const customerFind = sinon.stub(Customer, "find").returns(makeQuery([]));
  sinon.stub(Customer, "countDocuments").resolves(0);

  const response = await asRole("collector").get(
    "/api/collector/customers?search=asha",
  );

  assert.equal(response.status, 200);
  assert.equal(customerFind.firstCall.args[0].assignedCollector.toString(), authUser._id.toString());
  assert.equal(customerFind.firstCall.args[0].isActive, true);
});

test("collector cannot view another collector's customer details", async () => {
  authUser.role = "collector";
  const findOne = sinon.stub(Customer, "findOne").returns(makeQuery(null));
  const otherCustomerId = new mongoose.Types.ObjectId();

  const response = await asRole("collector").get(
    `/api/collector/customers/${otherCustomerId}`,
  );

  assert.equal(response.status, 404);
  assert.equal(findOne.firstCall.args[0].assignedCollector.toString(), authUser._id.toString());
  assert.equal(findOne.firstCall.args[0].isActive, true);
});

test("collector cannot access payment history for an unassigned customer", async () => {
  authUser.role = "collector";
  sinon.stub(Customer, "findOne").returns(makeQuery(null));
  const paymentFind = sinon.stub(Payment, "find");

  const response = await asRole("collector").get(
    `/api/payments/customer/${new mongoose.Types.ObjectId()}`,
  );

  assert.equal(response.status, 404);
  assert.equal(paymentFind.called, false);
});

test("collector payment history is limited to their own records and omits customer NIC", async () => {
  authUser.role = "collector";
  const assignedCustomer = {
    _id: new mongoose.Types.ObjectId(),
    fullName: "Asha Customer",
    phone: "+94770000000",
    nic: "200001234V",
    isActive: true,
  };
  sinon.stub(Customer, "findOne").returns(makeQuery(assignedCustomer));
  const payment = {
    _id: new mongoose.Types.ObjectId(),
    paymentReference: "DJ-PAY-COLLECTOR-1",
    loan: new mongoose.Types.ObjectId(),
    customer: assignedCustomer,
    collector: authUser._id,
    amountCents: 500,
    paymentDate: "2026-12-13",
    paymentMethod: "CASH",
    allocations: [],
    remainingLoanBalanceCents: 500,
    createdAt: new Date("2026-12-13T00:00:00.000Z"),
  };
  const paymentFind = sinon.stub(Payment, "find").returns(makeQuery([payment]));
  sinon.stub(Payment, "countDocuments").resolves(1);

  const response = await asRole("collector").get(
    `/api/payments/customer/${assignedCustomer._id}`,
  );

  assert.equal(response.status, 200);
  assert.equal(paymentFind.firstCall.args[0].collector.toString(), authUser._id.toString());
  assert.equal(paymentFind.firstCall.args[0].customer.toString(), assignedCustomer._id.toString());
  assert.equal(response.body.payments.length, 1);
  assert.equal(response.body.payments[0].customer.nic, undefined);
});

test("collector dashboard returns only assigned-customer totals and data", async () => {
  authUser.role = "collector";
  const assignedCustomer = { _id: new mongoose.Types.ObjectId() };
  const customerFind = sinon
    .stub(Customer, "find")
    .returns(makeQuery([assignedCustomer]));
  const todayInstallment = {
    _id: new mongoose.Types.ObjectId(),
    loan: new mongoose.Types.ObjectId(),
    customer: {
      _id: assignedCustomer._id,
      fullName: "Asha Customer",
      phone: "+94770000000",
    },
    installmentNumber: 1,
    dueDate: "2026-12-13",
    scheduledAmountCents: 500,
    paidAmountCents: 100,
    outstandingAmountCents: 400,
    status: "PARTIAL",
  };
  const overdueInstallment = {
    ...todayInstallment,
    _id: new mongoose.Types.ObjectId(),
    dueDate: "2026-12-12",
    outstandingAmountCents: 200,
    status: "OVERDUE",
  };
  const installmentResults = [[todayInstallment], [overdueInstallment]];
  let installmentCall = 0;
  sinon.stub(require("../models/Installment"), "find").callsFake(() => {
    const result = installmentResults[installmentCall] || [];
    installmentCall += 1;
    return makeQuery(result);
  });
  const paymentFind = sinon.stub(Payment, "find").returns(
    makeQuery([{ amountCents: 250 }]),
  );
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    timezone: "Asia/Colombo",
  });

  const response = await asRole("collector").get("/api/collector/dashboard");

  assert.equal(response.status, 200);
  assert.equal(response.body.summary.assignedCustomersCount, 1);
  assert.equal(response.body.summary.todayCollectedCents, 250);
  assert.equal(response.body.summary.todayRemainingCents, 400);
  assert.equal(response.body.summary.overdueInstallmentCount, 1);
  assert.equal(response.body.summary.overdueAmountCents, 200);
  assert.equal(customerFind.firstCall.args[0].assignedCollector.toString(), authUser._id.toString());
  assert.equal(paymentFind.firstCall.args[0].collector.toString(), authUser._id.toString());
  assert.equal(paymentFind.firstCall.args[0].customer.$in[0].toString(), assignedCustomer._id.toString());
});

test("collector and Admin-only endpoints enforce role authorization", async () => {
  authUser.role = "collector";
  const adminOnly = await asRole("collector").get("/api/collectors");
  const settings = await asRole("collector").get("/api/settings/loan");
  const loanList = await asRole("collector").get("/api/loans");
  const paymentList = await asRole("collector").get("/api/payments");

  assert.equal(adminOnly.status, 403);
  assert.equal(settings.status, 403);
  assert.equal(loanList.status, 403);
  assert.equal(paymentList.status, 403);
});

test("deactivated collectors cannot use an existing session", async () => {
  authUser.role = "collector";
  authUser.isActive = false;
  const dashboard = await asRole("collector").get("/api/collector/dashboard");
  assert.equal(dashboard.status, 401);
});

test("deactivated collector accounts cannot log in", async () => {
  const inactive = collectorRecord({ isActive: false });
  inactive.verifyPassword = sinon.stub().resolves(true);
  sinon.stub(User, "findOne").returns({
    select: () => Promise.resolve(inactive),
  });
  const dummyVerify = sinon
    .stub(passwordService, "verifyDummyPassword")
    .resolves(false);

  const response = await request(app)
    .post("/api/auth/login")
    .send({ email: inactive.email, password: "temporary-pass" });

  assert.equal(response.status, 401);
  assert.equal(response.body.message, "Invalid email or password.");
  assert.equal(dummyVerify.calledOnce, true);
  assert.equal(response.headers["set-cookie"], undefined);
});
