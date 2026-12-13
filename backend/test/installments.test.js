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
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const User = require("../models/User");
const shopSettingsService = require("../services/shopSettings");

const createQuery = (result) => {
  const query = {
    select: sinon.stub(),
    populate: sinon.stub(),
    sort: sinon.stub(),
    session: sinon.stub(),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  for (const method of ["select", "populate", "sort", "session"]) {
    query[method].returns(query);
  }
  return query;
};

const customer = {
  _id: new mongoose.Types.ObjectId(),
  fullName: "Asha Perera",
  nic: "200001234V",
};
const loan = {
  _id: new mongoose.Types.ObjectId(),
  durationMonths: 3,
  totalRepaymentCents: 101,
  status: "APPROVED",
};
const installment = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  loan,
  customer,
  installmentNumber: 1,
  dueDate: "2026-01-05",
  scheduledAmountCents: 51,
  paidAmountCents: 0,
  outstandingAmountCents: 51,
  status: "PENDING",
  ...overrides,
});

let authUser;

const sessionCookie = (role = "admin") => {
  authUser.role = role;
  const token = jwt.sign(
    { sub: authUser._id.toString(), ver: authUser.tokenVersion },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "15m" },
  );
  return `${COOKIE_NAME}=${token}`;
};

const adminGet = (path) =>
  request(app).get(path).set("Cookie", sessionCookie("admin"));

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

test("today endpoint returns shop-local due installments", async () => {
  const query = createQuery([installment()]);
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    workingDays: [],
    holidays: [],
    timezone: "UTC",
  });
  const find = sinon.stub(Installment, "find").returns(query);

  const response = await adminGet("/api/installments/today");

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
  assert.match(response.body.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(find.firstCall.args[0], { dueDate: response.body.date });
  assert.equal(response.body.installments[0].customer.fullName, customer.fullName);
});

test("overdue endpoint excludes paid installments and presents overdue status", async () => {
  const pastDue = installment({
    dueDate: "2020-01-01",
    status: "PENDING",
  });
  const query = createQuery([pastDue]);
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    workingDays: [],
    holidays: [],
    timezone: "UTC",
  });
  const find = sinon.stub(Installment, "find").returns(query);

  const response = await adminGet("/api/installments/overdue");

  assert.equal(response.status, 200);
  assert.deepEqual(find.firstCall.args[0].status.$in, ["PENDING", "PARTIAL", "OVERDUE"]);
  assert.equal(find.firstCall.args[0].outstandingAmountCents.$gt, 0);
  assert.equal(response.body.installments[0].status, "OVERDUE");
});

test("loan schedule endpoint returns all installments and exact summary totals", async () => {
  const records = [
    installment({ scheduledAmountCents: 51, outstandingAmountCents: 51 }),
    installment({
      installmentNumber: 2,
      dueDate: "2026-01-06",
      scheduledAmountCents: 50,
      outstandingAmountCents: 50,
    }),
  ];
  sinon.stub(Loan, "findById").returns(createQuery({ _id: loan._id }));
  sinon.stub(Installment, "find").returns(createQuery(records));
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    workingDays: [],
    holidays: [],
    timezone: "UTC",
  });

  const response = await adminGet(`/api/loans/${loan._id}/installments`);

  assert.equal(response.status, 200);
  assert.equal(response.body.installments.length, 2);
  assert.deepEqual(response.body.summary, {
    installmentCount: 2,
    totalScheduledAmountCents: 101,
    totalPaidAmountCents: 0,
    totalOutstandingAmountCents: 101,
  });
});

test("customer schedule endpoint validates and returns the customer's schedule", async () => {
  const customerQuery = createQuery(customer);
  const installmentsQuery = createQuery([installment()]);
  sinon.stub(Customer, "findById").returns(customerQuery);
  sinon.stub(Installment, "find").returns(installmentsQuery);
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    workingDays: [],
    holidays: [],
    timezone: "UTC",
  });

  const response = await adminGet(
    `/api/installments/customer/${customer._id}`,
  );

  assert.equal(response.status, 200);
  assert.equal(response.body.customer.fullName, customer.fullName);
  assert.equal(response.body.installments.length, 1);
});

test("all installment endpoints require an authenticated Admin", async () => {
  const customerId = new mongoose.Types.ObjectId();
  const loanId = new mongoose.Types.ObjectId();
  const installmentFind = sinon.stub(Installment, "find");
  const loanFindById = sinon.stub(Loan, "findById");
  const customerFindById = sinon.stub(Customer, "findById");
  const paths = [
    "/api/installments/today",
    "/api/installments/overdue",
    `/api/installments/customer/${customerId}`,
    `/api/loans/${loanId}/installments`,
  ];

  for (const path of paths) {
    const unauthenticated = await request(app).get(path);
    const collector = await request(app)
      .get(path)
      .set("Cookie", sessionCookie("collector"));
    assert.equal(unauthenticated.status, 401, path);
    assert.equal(collector.status, 403, path);
  }

  assert.equal(installmentFind.called, false);
  assert.equal(loanFindById.called, false);
  assert.equal(customerFindById.called, false);
});

test("invalid loan and customer IDs are rejected before database access", async () => {
  const installmentFind = sinon.stub(Installment, "find");
  const loanFindById = sinon.stub(Loan, "findById");
  const customerFindById = sinon.stub(Customer, "findById");
  const loanResponse = await adminGet("/api/loans/invalid/installments");
  const customerResponse = await adminGet("/api/installments/customer/invalid");

  assert.equal(loanResponse.status, 400);
  assert.equal(customerResponse.status, 400);
  assert.equal(installmentFind.called, false);
  assert.equal(loanFindById.called, false);
  assert.equal(customerFindById.called, false);
});
