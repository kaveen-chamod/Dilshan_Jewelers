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
const notificationService = require("../services/notificationService");

const createQuery = (result) => {
  const resolved = () => (typeof result === "function" ? result() : result);
  const query = {
    select: sinon.stub(),
    populate: sinon.stub(),
    skip: sinon.stub(),
    limit: sinon.stub(),
    session: sinon.stub(),
    sort: sinon.stub(),
    then: (resolve, reject) => Promise.resolve(resolved()).then(resolve, reject),
  };
  for (const method of ["select", "populate", "skip", "limit", "session"]) {
    query[method].returns(query);
  }
  query.sort.callsFake((specification) => {
    const records = resolved();
    if (Array.isArray(records)) {
      records.sort((left, right) => {
        for (const [field, direction] of Object.entries(specification)) {
          const leftValue = String(left[field]);
          const rightValue = String(right[field]);
          const comparison =
            leftValue < rightValue ? -1 : leftValue > rightValue ? 1 : 0;
          if (comparison !== 0) return comparison * direction;
        }
        return 0;
      });
    }
    return query;
  });
  return query;
};

const customer = {
  _id: new mongoose.Types.ObjectId(),
  fullName: "Asha Perera",
  nic: "200001234V",
};
const loan = {
  _id: new mongoose.Types.ObjectId(),
  customer: customer._id,
  status: "APPROVED",
  totalRepaymentCents: 1000,
};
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

const adminRequest = () => {
  const cookie = sessionCookie("admin");
  return {
    get: (path) => request(app).get(path).set("Cookie", cookie),
    post: (path) => request(app).post(path).set("Cookie", cookie),
  };
};

const collectorRequest = () => {
  const cookie = sessionCookie("collector");
  return {
    get: (path) => request(app).get(path).set("Cookie", cookie),
    post: (path) => request(app).post(path).set("Cookie", cookie),
  };
};

const newInstallment = (number, date, outstandingCents, overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  loan: loan._id,
  customer: customer._id,
  installmentNumber: number,
  dueDate: date,
  scheduledAmountCents: outstandingCents,
  paidAmountCents: 0,
  outstandingAmountCents: outstandingCents,
  status: "PENDING",
  ...overrides,
});

const createHarness = (options = {}) => {
  const state = {
    loan: { ...loan },
    installments: options.installments || [
      newInstallment(2, "2026-01-02", 500),
      newInstallment(1, "2026-01-01", 500),
    ],
    payments: [],
    updateCount: 0,
    failUpdateNumber: options.failUpdateNumber || 0,
    duplicateReference: Boolean(options.duplicateReference),
  };
  const session = {
    endSession: sinon.stub().resolves(),
    withTransaction: sinon.stub(),
  };
  session.withTransaction.callsFake(async (callback) => {
    const installmentsSnapshot = state.installments.map((item) => ({ ...item }));
    const paymentCount = state.payments.length;
    try {
      return await callback(session);
    } catch (error) {
      state.installments = installmentsSnapshot;
      state.payments.length = paymentCount;
      throw error;
    }
  });
  sinon.stub(mongoose, "startSession").resolves(session);
  sinon.stub(Loan, "findById").callsFake((id) =>
    createQuery(
      id.toString() === state.loan._id.toString() ? state.loan : null,
    ),
  );
  sinon.stub(Customer, "findById").callsFake((id) =>
    createQuery(
      id.toString() === customer._id.toString() ? customer : null,
    ),
  );
  sinon.stub(Customer, "updateOne").callsFake((filter) => ({
    matchedCount:
      filter._id.toString() === customer._id.toString() &&
      filter.isActive === true &&
      customer.isActive === true &&
      String(customer.assignedCollector) === String(filter.assignedCollector)
        ? 1
        : 0,
  }));
  sinon.stub(Installment, "find").callsFake((filter) =>
    createQuery(
      state.installments
        .filter(
          (item) =>
            item.loan.toString() === filter.loan.toString() &&
            item.outstandingAmountCents > 0 &&
            filter.status.$in.includes(item.status),
        )
        .map((item) => ({ ...item })),
    ),
  );
  const updateOne = sinon.stub(Installment, "updateOne").callsFake(
    async (filter, update) => {
      state.updateCount += 1;
      const item = state.installments.find(
        (candidate) =>
          candidate._id.toString() === filter._id.toString(),
      );
      if (
        !item ||
        item.paidAmountCents !== filter.paidAmountCents ||
        item.outstandingAmountCents !== filter.outstandingAmountCents ||
        item.status !== filter.status ||
        state.updateCount === state.failUpdateNumber
      ) {
        return { matchedCount: 0 };
      }
      Object.assign(item, update.$set);
      return { matchedCount: 1 };
    },
  );
  sinon.stub(Payment, "findOne").callsFake(({ idempotencyKey }) =>
    createQuery(
      state.payments.find(
        (payment) => payment.idempotencyKey === idempotencyKey,
      ) || null,
    ),
  );
  sinon.stub(Payment, "create").callsFake(async ([data]) => {
    if (state.duplicateReference) {
      const error = new Error("duplicate key");
      error.code = 11000;
      error.keyPattern = { paymentReference: 1 };
      throw error;
    }
    const payment = {
      ...data,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date("2026-12-13T00:00:00.000Z"),
      toObject() {
        return { ...this };
      },
    };
    state.payments.push(payment);
    return [payment];
  });

  return { state, session, updateOne };
};

const paymentRequest = (overrides = {}) => ({
  loanId: loan._id.toString(),
  amountCents: 300,
  paymentDate: "2026-12-13",
  paymentMethod: "CASH",
  idempotencyKey: "test-key-0001",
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
  sinon
    .stub(notificationService, "enqueuePayment")
    .resolves({ _id: new mongoose.Types.ObjectId() });
  sinon
    .stub(notificationService, "dispatchNotification")
    .resolves({ status: "FAILED", lastFailureReason: "Customer email is missing." });
});

test.afterEach(() => {
  sinon.restore();
});

test("allocates oldest-first and handles partial, complete, and multi-installment payments", async () => {
  const { state, updateOne } = createHarness();

  const first = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest());
  assert.equal(first.status, 201);
  assert.equal(first.body.payment.allocations.length, 1);
  assert.equal(first.body.payment.allocations[0].installmentNumber, 1);
  assert.equal(first.body.payment.allocations[0].amountCents, 300);
  assert.equal(
    first.body.payment.allocations.reduce((sum, item) => sum + BigInt(item.amountCents), 0n),
    300n,
  );
  assert.equal(first.body.payment.allocations[0].statusAfter, "PARTIAL");
  assert.equal(first.body.payment.remainingLoanBalanceCents, 700);
  const firstInstallment = state.installments.find(
    (item) => item.installmentNumber === 1,
  );
  const secondInstallment = state.installments.find(
    (item) => item.installmentNumber === 2,
  );
  assert.equal(firstInstallment.paidAmountCents, 300);
  assert.equal(firstInstallment.outstandingAmountCents, 200);
  assert.equal(firstInstallment.status, "PARTIAL");
  assert.equal(secondInstallment.paidAmountCents, 0);

  const second = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest({ amountCents: 400, idempotencyKey: "test-key-0002" }));
  assert.equal(second.status, 201);
  assert.deepEqual(
    second.body.payment.allocations.map((item) => [
      item.installmentNumber,
      item.amountCents,
      item.statusAfter,
    ]),
    [
      [1, 200, "PAID"],
      [2, 200, "PARTIAL"],
    ],
  );
  assert.equal(
    second.body.payment.allocations.reduce((sum, item) => sum + BigInt(item.amountCents), 0n),
    400n,
  );
  assert.equal(second.body.payment.remainingLoanBalanceCents, 300);
  assert.equal(second.body.payment.customer.fullName, customer.fullName);
  assert.equal(second.body.payment.loan.totalRepaymentCents, 1000);
  assert.equal(second.body.payment.paymentReference.startsWith("DJ-PAY-"), true);
  assert.equal(updateOne.firstCall.args[2].session !== undefined, true);
  assert.equal(state.payments.length, 2);
});

test("replays an identical idempotency key and rejects reuse for different data", async () => {
  const { state, updateOne } = createHarness();
  const input = paymentRequest();

  const first = await adminRequest().post("/api/payments").send(input);
  const replay = await adminRequest().post("/api/payments").send(input);
  const mismatch = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest({ amountCents: 301 }));

  assert.equal(first.status, 201);
  assert.equal(replay.status, 200);
  assert.equal(replay.body.payment.id, first.body.payment.id);
  assert.equal(mismatch.status, 409);
  assert.equal(state.payments.length, 1);
  assert.equal(updateOne.callCount, 1);
});

test("rejects zero, negative, fractional, and overpayment amounts without writes", async () => {
  const { state } = createHarness();
  const startSession = mongoose.startSession;
  const invalidAmounts = [0, -1, 1.5, "300"];

  for (const amountCents of invalidAmounts) {
    const response = await adminRequest()
      .post("/api/payments")
      .send(paymentRequest({ amountCents, idempotencyKey: `invalid-${String(amountCents).replace(".", "-")}` }));
    assert.equal(response.status, 400);
  }
  assert.equal(startSession.called, false);

  const overpayment = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest({ amountCents: 1001 }));
  assert.equal(overpayment.status, 409);
  assert.match(overpayment.body.message, /exceeds the loan's remaining balance/);
  assert.equal(state.payments.length, 0);
  assert.equal(state.installments.every((item) => item.paidAmountCents === 0), true);
});

test("rejects payments for pending and rejected loans", async () => {
  const { state, updateOne } = createHarness();
  for (const status of ["PENDING", "REJECTED"]) {
    state.loan.status = status;
    const response = await adminRequest()
      .post("/api/payments")
      .send(paymentRequest({ idempotencyKey: `status-${status}-key` }));
    assert.equal(response.status, 409);
    assert.match(response.body.message, /approved loans/);
  }
  assert.equal(updateOne.called, false);
  assert.equal(state.payments.length, 0);
});

test("rejects a stale installment balance to protect concurrent payment allocation", async () => {
  const { state, updateOne } = createHarness({ failUpdateNumber: 1 });
  const response = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest());

  assert.equal(response.status, 409);
  assert.match(response.body.message, /balances changed during payment allocation/);
  assert.equal(updateOne.calledOnce, true);
  assert.equal(state.payments.length, 0);
  assert.equal(state.installments.every((item) => item.paidAmountCents === 0), true);
});

test("rolls back installment updates if a later allocation fails", async () => {
  const { state } = createHarness({ failUpdateNumber: 2 });
  const response = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest({ amountCents: 700 }));

  assert.equal(response.status, 409);
  assert.equal(state.payments.length, 0);
  assert.equal(state.installments.every((item) => item.paidAmountCents === 0), true);
  assert.equal(state.installments.every((item) => item.outstandingAmountCents === 500), true);
});

test("rolls back allocations and rejects duplicate payment references", async () => {
  const { state } = createHarness({ duplicateReference: true });
  const response = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest());

  assert.equal(response.status, 409);
  assert.match(response.body.message, /unique payment reference conflict/);
  assert.equal(state.payments.length, 0);
  assert.equal(state.installments.every((item) => item.paidAmountCents === 0), true);
});

test("fails safely when MongoDB transactions are unavailable", async () => {
  const { state } = createHarness();
  mongoose.startSession.resolves({
    withTransaction: async () => {
      const error = new Error("Transaction numbers are only allowed on a replica set member or mongos");
      error.code = 20;
      throw error;
    },
    endSession: sinon.stub().resolves(),
  });

  const response = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest());

  assert.equal(response.status, 503);
  assert.match(response.body.message, /transactions are required/);
  assert.equal(state.payments.length, 0);
});

test("lists payment history with pagination and supported filters", async () => {
  const record = {
    _id: new mongoose.Types.ObjectId(),
    paymentReference: "DJ-PAY-TEST-0001",
    loan: { _id: loan._id, totalRepaymentCents: 1000, status: "APPROVED" },
    customer,
    amountCents: 300,
    paymentDate: "2026-12-01",
    paymentMethod: "CASH",
    allocations: [],
    remainingLoanBalanceCents: 700,
    createdBy: authUser,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
  };
  const query = createQuery([record]);
  const find = sinon.stub(Payment, "find").returns(query);
  sinon.stub(Payment, "countDocuments").resolves(1);
  const response = await adminRequest().get(
    `/api/payments?page=2&limit=5&fromDate=2026-12-01&toDate=2026-12-31&paymentMethod=CASH&loanId=${loan._id}&customerId=${customer._id}`,
  );

  assert.equal(response.status, 200);
  assert.deepEqual(find.firstCall.args[0], {
    loan: loan._id.toString(),
    customer: customer._id.toString(),
    paymentMethod: "CASH",
    paymentDate: { $gte: "2026-12-01", $lte: "2026-12-31" },
  });
  assert.equal(query.skip.calledOnceWithExactly(5), true);
  assert.equal(query.limit.calledOnceWithExactly(5), true);
  assert.equal(response.body.pagination.totalCount, 1);
  assert.equal(response.body.payments[0].paymentReference, record.paymentReference);
});

test("rejects invalid date ranges and invalid request fields", async () => {
  const startSession = sinon.stub(mongoose, "startSession");
  const reversedRange = await adminRequest().get(
    "/api/payments?fromDate=2026-12-31&toDate=2026-12-01",
  );
  assert.equal(reversedRange.status, 400);

  const invalidInput = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest({
      paymentDate: "2026-02-30",
      paymentMethod: "CRYPTO",
      idempotencyKey: "short",
    }));
  assert.equal(invalidInput.status, 400);
  assert.equal(startSession.called, false);
});

test("rejects payment creation when the loan's customer record is missing", async () => {
  const { state, updateOne } = createHarness();
  Customer.findById.returns(createQuery(null));

  const response = await adminRequest()
    .post("/api/payments")
    .send(paymentRequest());

  assert.equal(response.status, 409);
  assert.match(response.body.message, /customer record is unavailable/);
  assert.equal(updateOne.called, false);
  assert.equal(state.payments.length, 0);
});

test("gets payment detail, loan history, and customer history", async () => {
  const record = {
    _id: new mongoose.Types.ObjectId(),
    paymentReference: "DJ-PAY-TEST-0001",
    loan: { _id: loan._id, totalRepaymentCents: 1000, status: "APPROVED" },
    customer,
    amountCents: 300,
    paymentDate: "2026-12-01",
    paymentMethod: "CASH",
    allocations: [],
    remainingLoanBalanceCents: 700,
    createdBy: authUser,
    createdAt: new Date("2026-12-01T00:00:00.000Z"),
  };
  sinon.stub(Payment, "findById").returns(createQuery(record));
  sinon.stub(Payment, "find").returns(createQuery([record]));
  sinon.stub(Payment, "countDocuments").resolves(1);
  sinon.stub(Loan, "findById").returns(createQuery(loan));
  sinon.stub(Customer, "findById").returns(createQuery(customer));

  const [detail, loanHistory, customerHistory] = await Promise.all([
    adminRequest().get(`/api/payments/${record._id}`),
    adminRequest().get(`/api/payments/loan/${loan._id}`),
    adminRequest().get(`/api/payments/customer/${customer._id}`),
  ]);

  assert.equal(detail.status, 200);
  assert.equal(detail.body.payment.paymentReference, record.paymentReference);
  assert.equal(loanHistory.status, 200);
  assert.equal(loanHistory.body.payments.length, 1);
  assert.equal(customerHistory.status, 200);
  assert.equal(customerHistory.body.payments.length, 1);
});

test("payment and idempotency keys have unique database indexes", () => {
  const indexes = Payment.schema.indexes();
  assert.ok(indexes.some(([keys, options]) =>
    keys.paymentReference === 1 && options.unique === true,
  ));
  assert.ok(indexes.some(([keys, options]) =>
    keys.idempotencyKey === 1 && options.unique === true,
  ));
});

test("payment list remains Admin-only while authenticated Collectors can submit validated payments", async () => {
  const find = sinon.stub(Payment, "find");
  const create = sinon.stub(Payment, "create");
  const unauthenticated = await request(app).get("/api/payments");
  const collectorList = await collectorRequest().get("/api/payments");
  const invalidCollectorPayment = await collectorRequest()
    .post("/api/payments")
    .send(paymentRequest({ amountCents: 0 }));

  assert.equal(unauthenticated.status, 401);
  assert.equal(collectorList.status, 403);
  assert.equal(invalidCollectorPayment.status, 400);
  assert.equal(find.called, false);
  assert.equal(create.called, false);
});

test("collector payments require an active assigned customer and preserve collector attribution", async () => {
  const { state } = createHarness();
  customer.isActive = true;
  customer.assignedCollector = authUser._id;

  const response = await collectorRequest()
    .post("/api/payments")
    .send(paymentRequest());

  assert.equal(response.status, 201);
  assert.equal(state.payments.length, 1);
  assert.equal(state.payments[0].collector.toString(), authUser._id.toString());
  assert.equal(state.payments[0].createdBy.toString(), authUser._id.toString());

  sinon.restore();
  authUser = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    isActive: true,
    tokenVersion: 0,
  };
  sinon.stub(User, "findById").returns({
    select: () => Promise.resolve(authUser),
  });
  const unassignedHarness = createHarness();
  customer.assignedCollector = new mongoose.Types.ObjectId();
  customer.isActive = true;

  const forbidden = await collectorRequest()
    .post("/api/payments")
    .send(paymentRequest({ idempotencyKey: "test-key-unassigned" }));

  assert.equal(forbidden.status, 403);
  assert.equal(unassignedHarness.state.payments.length, 0);
});
