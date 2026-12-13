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
const Payment = require("../models/Payment");
const User = require("../models/User");

let actor;
const cookieFor = (role) => {
  actor.role = role;
  const token = jwt.sign(
    { sub: actor._id.toString(), ver: actor.tokenVersion },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "15m" },
  );
  return `${COOKIE_NAME}=${token}`;
};

const queryFor = (value) => {
  const query = {
    select: sinon.stub(),
    populate: sinon.stub(),
    then: (resolve, reject) => Promise.resolve(value).then(resolve, reject),
  };
  query.select.returns(query);
  query.populate.returns(query);
  return query;
};

test.beforeEach(() => {
  actor = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    isActive: true,
    tokenVersion: 0,
  };
  sinon.stub(User, "findById").returns({
    select: () => Promise.resolve(actor),
  });
});

test.afterEach(() => sinon.restore());

test("reports and notification administration reject unauthenticated and collector requests", async () => {
  const anonymous = await request(app).get("/api/reports/daily");
  assert.equal(anonymous.status, 401);

  const report = await request(app)
    .get("/api/reports/daily")
    .set("Cookie", cookieFor("collector"));
  const notification = await request(app)
    .get("/api/notifications")
    .set("Cookie", cookieFor("collector"));

  assert.equal(report.status, 403);
  assert.equal(notification.status, 403);
});

test("rejects malformed document IDs before reading financial records", async () => {
  const cookie = cookieFor("admin");
  const agreement = await request(app)
    .get("/api/loans/not-an-id/agreement.pdf")
    .set("Cookie", cookie);
  const receipt = await request(app)
    .get("/api/payments/not-an-id/receipt.pdf")
    .set("Cookie", cookie);

  assert.equal(agreement.status, 400);
  assert.equal(receipt.status, 400);
});

test("collectors cannot download loan agreements for unassigned customers", async () => {
  const loanId = new mongoose.Types.ObjectId();
  const customerId = new mongoose.Types.ObjectId();
  const loan = {
    _id: loanId,
    customer: { _id: customerId, fullName: "Asha", nic: "200001234V" },
    status: "APPROVED",
  };
  sinon.stub(Loan, "findById").returns(queryFor(loan));
  const assignmentQuery = queryFor(null);
  const customerFind = sinon.stub(Customer, "findOne").returns(assignmentQuery);
  const installmentFind = sinon.stub(Installment, "find");

  const response = await request(app)
    .get(`/api/loans/${loanId}/agreement.pdf`)
    .set("Cookie", cookieFor("collector"));

  assert.equal(response.status, 404);
  assert.equal(customerFind.calledOnce, true);
  assert.equal(installmentFind.called, false);
});

test("collectors cannot download receipts recorded by another collector", async () => {
  const paymentId = new mongoose.Types.ObjectId();
  const ownerId = new mongoose.Types.ObjectId();
  const payment = {
    _id: paymentId,
    collector: { _id: ownerId, name: "Other collector" },
    customer: { _id: new mongoose.Types.ObjectId(), fullName: "Asha" },
    loan: { _id: new mongoose.Types.ObjectId() },
  };
  sinon.stub(Payment, "findById").returns(queryFor(payment));

  const response = await request(app)
    .get(`/api/payments/${paymentId}/receipt.pdf`)
    .set("Cookie", cookieFor("collector"));

  assert.equal(response.status, 404);
});
