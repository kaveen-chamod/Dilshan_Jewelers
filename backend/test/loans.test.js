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
const LoanSettings = require("../models/LoanSettings");
const User = require("../models/User");
const shopSettingsService = require("../services/shopSettings");
const notificationService = require("../services/notificationService");

const createQuery = (result) => {
  const query = {
    select: sinon.stub(),
    populate: sinon.stub(),
    sort: sinon.stub(),
    skip: sinon.stub(),
    limit: sinon.stub(),
    session: sinon.stub(),
    then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
  };
  for (const method of ["select", "populate", "sort", "skip", "limit", "session"]) {
    query[method].returns(query);
  }
  return query;
};

const customer = {
  _id: new mongoose.Types.ObjectId(),
  fullName: "Asha Perera",
  nic: "200001234V",
};

const loanRecord = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  customer,
  principalCents: 10000,
  interestCents: 700,
  totalRepaymentCents: 10700,
  durationMonths: 3,
  interestRateBps: 700,
  status: "PENDING",
  appliedAt: new Date("2026-01-01T00:00:00.000Z"),
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  decidedAt: null,
  ...overrides,
});

let authUser;
let customerLookup;
let storedRate;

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
    put: (path) => request(app).put(path).set("Cookie", cookie),
  };
};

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
  customerLookup = sinon.stub(Customer, "findOne");
  customerLookup.returns(createQuery(customer));
  storedRate = undefined;
  sinon.stub(LoanSettings, "findOneAndUpdate").callsFake(
    async (filter, update, options) => {
      assert.equal(filter._id, "loan");
      assert.equal(Boolean(options.upsert), update.$setOnInsert !== undefined);
      if (storedRate === undefined) {
        storedRate = update.$setOnInsert.defaultInterestRateBps;
      }
      if (update.$set) {
        storedRate = update.$set.defaultInterestRateBps;
      }
      return { _id: "loan", defaultInterestRateBps: storedRate };
    },
  );
  sinon
    .stub(notificationService, "enqueueLoanApproval")
    .resolves({ _id: new mongoose.Types.ObjectId() });
  sinon
    .stub(notificationService, "dispatchNotification")
    .resolves({ status: "FAILED", lastFailureReason: "Customer email is missing." });
});

test.afterEach(() => {
  sinon.restore();
});

test("creates pending loans using the persisted default for every duration", async () => {
  const create = sinon.stub(Loan, "create").callsFake(async (data) => ({
    ...loanRecord(data),
    _id: new mongoose.Types.ObjectId(),
    customer,
    populate: async function () {
      return this;
    },
  }));

  for (const durationMonths of [3, 6, 12]) {
    const response = await adminRequest()
      .post("/api/loans")
      .send({
        customerId: customer._id.toString(),
        principal: "100.00",
        durationMonths,
      });

    assert.equal(response.status, 201);
    assert.equal(response.body.status, "ok");
    assert.equal(response.body.loan.principalCents, 10000);
    assert.equal(response.body.loan.interestCents, 700 * durationMonths);
    assert.equal(response.body.loan.totalRepaymentCents, 10000 + 700 * durationMonths);
    assert.equal(response.body.loan.interestRateBps, 700);
    assert.equal(response.body.loan.durationMonths, durationMonths);
    assert.equal(response.body.loan.status, "PENDING");
    assert.equal(create.lastCall.args[0].createdBy.toString(), authUser._id.toString());
  }
});

test("uses a valid per-loan rate override instead of the current default", async () => {
  const create = sinon.stub(Loan, "create").callsFake(async (data) => ({
    ...loanRecord(data),
    _id: new mongoose.Types.ObjectId(),
    customer,
    populate: async function () {
      return this;
    },
  }));
  const response = await adminRequest()
    .post("/api/loans")
    .send({
      customerId: customer._id.toString(),
      principal: "100.00",
      durationMonths: 6,
      interestRateBps: 1000,
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.loan.interestRateBps, 1000);
  assert.equal(response.body.loan.interestCents, 6000);
  assert.equal(create.firstCall.args[0].interestRateBps, 1000);
});

test("uses the latest persisted default when creating a loan without an override", async () => {
  const updated = await adminRequest()
    .put("/api/settings/loan")
    .send({ defaultInterestRateBps: 1250 });
  assert.equal(updated.status, 200);

  const create = sinon.stub(Loan, "create").callsFake(async (data) => ({
    ...loanRecord(data),
    _id: new mongoose.Types.ObjectId(),
    customer,
    populate: async function () {
      return this;
    },
  }));
  const response = await adminRequest()
    .post("/api/loans")
    .send({
      customerId: customer._id.toString(),
      principal: "100.00",
      durationMonths: 3,
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.loan.interestRateBps, 1250);
  assert.equal(response.body.loan.interestCents, 3750);
  assert.equal(create.firstCall.args[0].interestRateBps, 1250);
});

test("rejects loan rate overrides outside the supported integer range without writing", async () => {
  const create = sinon.stub(Loan, "create");

  for (const interestRateBps of [0, 25001, 1.5, "700", null]) {
    const response = await adminRequest()
      .post("/api/loans")
      .send({
        customerId: customer._id.toString(),
        principal: "10.00",
        durationMonths: 3,
        interestRateBps,
      });
    assert.equal(response.status, 400);
  }

  assert.equal(customerLookup.called, false);
  assert.equal(create.called, false);
  assert.equal(LoanSettings.findOneAndUpdate.called, false);
});

test("rejects repayments that exceed safe integer cents", async () => {
  const create = sinon.stub(Loan, "create");
  const response = await adminRequest()
    .post("/api/loans")
    .send({
      customerId: customer._id.toString(),
      principal: "90071992547409.91",
      durationMonths: 12,
      interestRateBps: 25000,
    });

  assert.equal(response.status, 400);
  assert.equal(response.body.message, "Loan amount is outside the supported range.");
  assert.equal(create.called, false);
});

test("rejects malformed, non-positive, over-precision, and unsafe principal values", async () => {
  const create = sinon.stub(Loan, "create");

  for (const principal of ["", "0", "-1", "1.234", "one", "1e2", "90071992547409.92"]) {
    const response = await adminRequest()
      .post("/api/loans")
      .send({
        customerId: customer._id.toString(),
        principal,
        durationMonths: 3,
      });

    assert.equal(response.status, 400, `principal ${JSON.stringify(principal)}`);
  }

  assert.equal(customerLookup.called, false);
  assert.equal(create.called, false);
});

test("rejects unsupported loan durations without writing", async () => {
  const create = sinon.stub(Loan, "create");

  for (const durationMonths of [0, 4, 24, "6.5", "invalid"]) {
    const response = await adminRequest()
      .post("/api/loans")
      .send({
        customerId: customer._id.toString(),
        principal: "10.00",
        durationMonths,
      });

    assert.equal(response.status, 400);
  }

  assert.equal(customerLookup.called, false);
  assert.equal(create.called, false);
});

test("validates loan and customer Mongo IDs before database access", async () => {
  const findById = sinon.stub(Loan, "findById");
  const update = sinon.stub(Loan, "findOneAndUpdate");
  const create = sinon.stub(Loan, "create");

  const invalidLoan = await adminRequest().get("/api/loans/not-an-id");
  const invalidCustomer = await adminRequest()
    .post("/api/loans")
    .send({ customerId: "not-an-id", principal: "10.00", durationMonths: 3 });
  const invalidDecision = await adminRequest().post("/api/loans/not-an-id/approve");

  assert.equal(invalidLoan.status, 400);
  assert.equal(invalidCustomer.status, 400);
  assert.equal(invalidDecision.status, 400);
  assert.equal(findById.called, false);
  assert.equal(update.called, false);
  assert.equal(customerLookup.called, false);
  assert.equal(create.called, false);
});

test("does not create loans for missing or inactive customers", async () => {
  customerLookup.onFirstCall().returns(createQuery(null));
  customerLookup.onSecondCall().returns(createQuery(null));
  const create = sinon.stub(Loan, "create");

  for (let index = 0; index < 2; index += 1) {
    const response = await adminRequest()
      .post("/api/loans")
      .send({
        customerId: customer._id.toString(),
        principal: "10.00",
        durationMonths: 3,
      });
    assert.equal(response.status, 404);
    assert.equal(response.body.message, "Active customer not found.");
  }

  assert.equal(customerLookup.firstCall.args[0].isActive, true);
  assert.equal(create.called, false);
});

test("requires authentication and admin role for loan APIs", async () => {
  const find = sinon.stub(Loan, "find");
  const unauthenticated = await request(app).get("/api/loans");
  const collector = await request(app)
    .get("/api/loans")
    .set("Cookie", sessionCookie("collector"));

  assert.equal(unauthenticated.status, 401);
  assert.equal(collector.status, 403);
  assert.equal(find.called, false);
});

test("persists and returns the initial default and permits admins to update it", async () => {
  const getResponse = await adminRequest().get("/api/settings/loan");
  assert.equal(getResponse.status, 200);
  assert.deepEqual(getResponse.body, {
    status: "ok",
    settings: { defaultInterestRateBps: 700 },
  });
  assert.equal(storedRate, 700);

  const updateResponse = await adminRequest()
    .put("/api/settings/loan")
    .send({ defaultInterestRateBps: 1250 });
  assert.equal(updateResponse.status, 200);
  assert.deepEqual(updateResponse.body, {
    status: "ok",
    settings: { defaultInterestRateBps: 1250 },
  });

  const subsequentGet = await adminRequest().get("/api/settings/loan");
  assert.equal(subsequentGet.body.settings.defaultInterestRateBps, 1250);
});

test("accepts both inclusive settings-rate boundaries", async () => {
  for (const defaultInterestRateBps of [1, 25000]) {
    const response = await adminRequest()
      .put("/api/settings/loan")
      .send({ defaultInterestRateBps });
    assert.equal(response.status, 200);
    assert.equal(response.body.settings.defaultInterestRateBps, defaultInterestRateBps);
  }
});

test("settings endpoints require authentication and admin role", async () => {
  const unauthenticatedGet = await request(app).get("/api/settings/loan");
  const unauthenticatedPut = await request(app)
    .put("/api/settings/loan")
    .send({ defaultInterestRateBps: 700 });
  const collectorGet = await request(app)
    .get("/api/settings/loan")
    .set("Cookie", sessionCookie("collector"));
  const collectorPut = await request(app)
    .put("/api/settings/loan")
    .set("Cookie", sessionCookie("collector"))
    .send({ defaultInterestRateBps: 700 });

  assert.equal(unauthenticatedGet.status, 401);
  assert.equal(unauthenticatedPut.status, 401);
  assert.equal(collectorGet.status, 403);
  assert.equal(collectorPut.status, 403);
  assert.equal(LoanSettings.findOneAndUpdate.called, false);
});

test("rejects invalid settings rates at both supported boundaries", async () => {
  for (const defaultInterestRateBps of [0, 25001, 0.5, "700", null]) {
    const response = await adminRequest()
      .put("/api/settings/loan")
      .send({ defaultInterestRateBps });
    assert.equal(response.status, 400);
  }

  assert.equal(LoanSettings.findOneAndUpdate.called, false);
});

test("updating the global default never changes existing loan terms", async () => {
  const existingLoan = loanRecord({
    interestRateBps: 700,
    interestCents: 2100,
    totalRepaymentCents: 12100,
    durationMonths: 3,
  });
  const originalTerms = {
    interestRateBps: existingLoan.interestRateBps,
    principalCents: existingLoan.principalCents,
    interestCents: existingLoan.interestCents,
    totalRepaymentCents: existingLoan.totalRepaymentCents,
  };
  const loanUpdates = sinon.stub(Loan, "updateOne");
  const loanConditionalUpdates = sinon.stub(Loan, "findOneAndUpdate");
  const loanIdUpdates = sinon.stub(Loan, "findByIdAndUpdate");
  const loanBulkUpdates = sinon.stub(Loan, "updateMany");
  const response = await adminRequest()
    .put("/api/settings/loan")
    .send({ defaultInterestRateBps: 1500 });

  assert.equal(response.status, 200);
  assert.deepEqual(
    {
      interestRateBps: existingLoan.interestRateBps,
      principalCents: existingLoan.principalCents,
      interestCents: existingLoan.interestCents,
      totalRepaymentCents: existingLoan.totalRepaymentCents,
    },
    originalTerms,
  );
  assert.equal(loanUpdates.called, false);
  assert.equal(loanConditionalUpdates.called, false);
  assert.equal(loanIdUpdates.called, false);
  assert.equal(loanBulkUpdates.called, false);
});

test("approves or rejects a pending loan only once using conditional updates", async () => {
  for (const [action, expectedStatus] of [
    ["approve", "APPROVED"],
    ["reject", "REJECTED"],
  ]) {
    const transaction = {
      withTransaction: sinon.stub(),
      endSession: sinon.stub().resolves(),
    };
    transaction.withTransaction.callsFake((callback) => callback(transaction));
    sinon.stub(mongoose, "startSession").resolves(transaction);
    sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
      workingDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
      holidays: [],
      timezone: "UTC",
    });
    const existsQuery = createQuery(null);
    sinon.stub(Installment, "exists").returns(existsQuery);
    const insertedSchedule = sinon.stub(Installment, "insertMany").resolves([]);
    let currentStatus = "PENDING";
    const record = loanRecord();
    const updates = sinon.stub(Loan, "findOneAndUpdate").callsFake(
      (filter, update) => {
        assert.equal(filter.status, "PENDING");
        if (currentStatus !== "PENDING") {
          return createQuery(null);
        }
        currentStatus = update.$set.status;
        return createQuery({ ...record, status: currentStatus, decidedAt: update.$set.decidedAt });
      },
    );
    const findById = sinon.stub(Loan, "findById").callsFake(() =>
      createQuery({ status: currentStatus }),
    );
    const endpoint = `/api/loans/${record._id}/${action}`;

    const first = await adminRequest().post(endpoint);
    const second = await adminRequest().post(endpoint);

    assert.equal(first.status, 200);
    assert.equal(first.body.loan.status, expectedStatus);
    assert.equal(first.body.loan.decidedAt !== null, true);
    assert.equal(second.status, 409);
    assert.equal(updates.callCount, 2);
    assert.equal(findById.calledOnce, true);
    assert.equal(insertedSchedule.calledOnce, action === "approve");
    if (action === "approve") {
      assert.equal(insertedSchedule.firstCall.args[0].length > 0, true);
      assert.equal(insertedSchedule.firstCall.args[1].session, transaction);
    }

    sinon.restore();
    sinon.stub(User, "findById").returns({
      select: () => Promise.resolve(authUser),
    });
  }
});

test("rolls back approval when installment schedule generation fails", async () => {
  let currentStatus = "PENDING";
  const record = loanRecord();
  const session = {
    endSession: sinon.stub().resolves(),
    withTransaction: sinon.stub(),
  };
  session.withTransaction.callsFake(async (callback) => {
    const originalStatus = currentStatus;
    try {
      await callback(session);
    } catch (error) {
      currentStatus = originalStatus;
      throw error;
    }
  });
  sinon.stub(mongoose, "startSession").resolves(session);
  sinon.stub(shopSettingsService, "getOrCreateShopSettings").resolves({
    workingDays: [],
    holidays: [],
    timezone: "UTC",
  });
  const insertSchedule = sinon.stub(Installment, "insertMany");
  sinon.stub(Installment, "exists").returns(createQuery(null));
  sinon.stub(Loan, "findOneAndUpdate").callsFake((filter, update) => {
    assert.equal(filter.status, "PENDING");
    currentStatus = update.$set.status;
    return createQuery({
      ...record,
      status: currentStatus,
      decidedAt: update.$set.decidedAt,
    });
  });

  const response = await adminRequest().post(`/api/loans/${record._id}/approve`);

  assert.equal(response.status, 400);
  assert.equal(
    response.body.message,
    "Configure at least one shop working day before approving a loan.",
  );
  assert.equal(currentStatus, "PENDING");
  assert.equal(insertSchedule.called, false);
});

test("returns the frontend list envelope and paginated loan fields", async () => {
  const record = loanRecord();
  const query = createQuery([record]);
  sinon.stub(Loan, "find").returns(query);
  sinon.stub(Loan, "countDocuments").resolves(1);
  const response = await adminRequest().get("/api/loans?status=PENDING&page=1&limit=5");

  assert.equal(response.status, 200);
  assert.equal(response.body.status, "ok");
  assert.equal(response.body.loans[0].id, record._id.toString());
  assert.equal(response.body.loans[0].customer.id, customer._id.toString());
  assert.equal(response.body.pagination.totalCount, 1);
  assert.equal(query.limit.calledOnceWithExactly(5), true);
});
