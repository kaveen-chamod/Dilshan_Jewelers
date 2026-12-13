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
const User = require("../models/User");

const validCustomer = {
  fullName: "Asha Perera",
  nic: "200001234V",
  phone: "+94771234567",
  email: "asha@example.com",
  address: "1 Jewel Road",
};

const customerRecord = (overrides = {}) => ({
  _id: new mongoose.Types.ObjectId(),
  ...validCustomer,
  dateOfBirth: new Date("1994-02-20T00:00:00.000Z"),
  isActive: true,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...overrides,
});

const createQuery = (result) => ({
  select: sinon.stub().returnsThis(),
  sort: sinon.stub().returnsThis(),
  skip: sinon.stub().returnsThis(),
  limit: sinon.stub().returnsThis(),
  then: (resolve, reject) => Promise.resolve(result).then(resolve, reject),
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
});

test.afterEach(() => {
  sinon.restore();
});

test("creates a customer with normalized NIC and phone", async () => {
  const customerDocument = new Customer({
    ...validCustomer,
    nic: " 20000-1234v ",
    phone: " +94 (77) 123-4567 ",
  });
  const customer = customerRecord({
    nic: "200001234V",
    phone: "+94771234567",
  });
  const create = sinon.stub(Customer, "create").resolves(customer);

  const response = await adminRequest()
    .post("/api/customers")
    .send({
      ...validCustomer,
      fullName: "  Asha Perera  ",
      nic: " 20000-1234v ",
      phone: " +94 (77) 123-4567 ",
      email: " ASHA@EXAMPLE.COM ",
      address: " 1 Jewel Road ",
      dateOfBirth: "1994-02-20",
    });

  assert.equal(response.status, 201);
  assert.equal(response.body.status, "ok");
  assert.equal(response.body.customer.nic, "200001234V");
  assert.equal(response.body.customer.phone, "+94771234567");
  assert.equal(response.body.customer.email, "asha@example.com");
  assert.equal(customerDocument.nic, "200001234V");
  assert.equal(customerDocument.phone, "+94771234567");
  assert.equal(create.firstCall.args[0].fullName, "Asha Perera");
  assert.equal(create.firstCall.args[0].nic, "200001234V");
  assert.equal(create.firstCall.args[0].phone, "+94771234567");
  assert.equal(create.firstCall.args[0].dateOfBirth instanceof Date, true);
});

test("only sends notifications to customer emails explicitly verified by Admin", async () => {
  const create = sinon.stub(Customer, "create").callsFake(async (data) =>
    customerRecord(data),
  );
  const verified = await adminRequest()
    .post("/api/customers")
    .send({ ...validCustomer, emailVerified: true });
  const unaddressed = await adminRequest()
    .post("/api/customers")
    .send({
      ...validCustomer,
      email: "",
      emailVerified: true,
    });

  assert.equal(verified.status, 201);
  assert.equal(verified.body.customer.emailVerified, true);
  assert.equal(create.firstCall.args[0].emailVerified, true);
  assert.equal(unaddressed.status, 400);
});

test("a newly created customer appears in the next list request", async () => {
  const customers = [];
  sinon.stub(Customer, "create").callsFake(async (customerData) => {
    const customer = customerRecord({
      ...customerData,
      _id: new mongoose.Types.ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    customers.unshift(customer);
    return customer;
  });
  sinon.stub(Customer, "find").callsFake(() => createQuery(customers));
  sinon.stub(Customer, "countDocuments").callsFake(async () => customers.length);

  const createdResponse = await adminRequest()
    .post("/api/customers")
    .send(validCustomer);
  const listResponse = await adminRequest().get("/api/customers");

  assert.equal(createdResponse.status, 201);
  assert.equal(listResponse.status, 200);
  assert.equal(listResponse.body.pagination.totalCount, 1);
  assert.equal(listResponse.body.customers.length, 1);
  assert.equal(
    listResponse.body.customers[0].id,
    createdResponse.body.customer.id,
  );
});

test("rejects missing required customer fields", async () => {
  const create = sinon.stub(Customer, "create");

  const response = await adminRequest()
    .post("/api/customers")
    .send({ fullName: "Asha Perera" });

  assert.equal(response.status, 400);
  assert.equal(response.body.status, "error");
  assert.equal(Array.isArray(response.body.errors), true);
  assert.equal(create.called, false);
});

test("rejects invalid NIC and phone inputs", async () => {
  const create = sinon.stub(Customer, "create");
  const invalidNic = await adminRequest()
    .post("/api/customers")
    .send({ ...validCustomer, nic: "not-a-valid-nic" });
  const invalidPhone = await adminRequest()
    .post("/api/customers")
    .send({ ...validCustomer, phone: "phone-number" });

  assert.equal(invalidNic.status, 400);
  assert.equal(invalidNic.body.errors[0].field, "nic");
  assert.equal(invalidPhone.status, 400);
  assert.equal(invalidPhone.body.errors[0].field, "phone");
  assert.equal(create.called, false);
});

test("returns a safe conflict response for duplicate NIC records", async () => {
  sinon
    .stub(Customer, "create")
    .rejects(Object.assign(new Error("duplicate key"), { code: 11000 }));

  const response = await adminRequest()
    .post("/api/customers")
    .send(validCustomer);

  assert.equal(response.status, 409);
  assert.equal(response.body.message, "A customer with this NIC already exists.");
  assert.equal(JSON.stringify(response.body).includes(validCustomer.nic), false);
});

test("searches customers and returns pagination and active-status filters", async () => {
  const customer = customerRecord();
  const query = createQuery([customer]);
  sinon.stub(Customer, "find").returns(query);
  sinon.stub(Customer, "countDocuments").resolves(11);

  const response = await adminRequest().get(
    "/api/customers?search=Asha.*&status=inactive&page=2&limit=5",
  );

  const filter = Customer.find.firstCall.args[0];
  assert.equal(response.status, 200);
  assert.equal(filter.isActive, false);
  assert.equal(filter.$or[0].fullName.test("Asha.* Perera"), true);
  assert.equal(filter.$or[0].fullName.test("Asha anything Perera"), false);
  assert.equal(query.skip.calledOnceWithExactly(5), true);
  assert.equal(query.limit.calledOnceWithExactly(5), true);
  assert.deepEqual(response.body.pagination, {
    page: 2,
    limit: 5,
    totalCount: 11,
    totalPages: 3,
  });

});

test("Admin customer listings can be filtered by assigned collector", async () => {
  const collectorId = new mongoose.Types.ObjectId();
  const find = sinon.stub(Customer, "find").returns(createQuery([]));
  sinon.stub(Customer, "countDocuments").resolves(0);

  const response = await adminRequest().get(
    `/api/customers?collectorId=${collectorId}`,
  );

  assert.equal(response.status, 200);
  assert.equal(
    find.firstCall.args[0].assignedCollector.toString(),
    collectorId.toString(),
  );
});

test("searches normalized NIC and phone values", async () => {
  const queries = [createQuery([]), createQuery([])];
  const find = sinon
    .stub(Customer, "find")
    .onFirstCall()
    .returns(queries[0])
    .onSecondCall()
    .returns(queries[1]);
  sinon.stub(Customer, "countDocuments").resolves(0);

  const nicResponse = await adminRequest()
    .get("/api/customers")
    .query({ search: "20000-1234v" });
  const phoneResponse = await adminRequest()
    .get("/api/customers")
    .query({ search: "+94 (77)" });

  assert.equal(nicResponse.status, 200);
  assert.equal(
    find.firstCall.args[0].$or[1].nic.test("200001234V"),
    true,
  );
  assert.equal(phoneResponse.status, 200);
  assert.equal(
    find.secondCall.args[0].$or[2].phone.test("+94771234567"),
    true,
  );
});

test("updates a customer and can clear optional details", async () => {
  const updatedCustomer = customerRecord({
    nic: "200001234V",
    phone: "+94771234567",
    email: undefined,
    dateOfBirth: undefined,
    isActive: false,
  });
  const select = sinon.stub().resolves(updatedCustomer);
  const findByIdAndUpdate = sinon
    .stub(Customer, "findByIdAndUpdate")
    .returns({ select });

  const response = await adminRequest()
    .put(`/api/customers/${updatedCustomer._id}`)
    .send({
      ...validCustomer,
      nic: "200001234v",
      phone: "077 123 4567",
      email: "",
      address: "2 Jewel Road",
      dateOfBirth: "",
      isActive: false,
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.customer.isActive, false);
  assert.equal(findByIdAndUpdate.firstCall.args[0], updatedCustomer._id.toString());
  assert.deepEqual(findByIdAndUpdate.firstCall.args[1].$unset, {
    email: 1,
    dateOfBirth: 1,
  });
  assert.equal(findByIdAndUpdate.firstCall.args[1].$set.nic, "200001234V");
  assert.equal(findByIdAndUpdate.firstCall.args[1].$set.phone, "0771234567");
});

test("returns not found for a valid customer ID with no record", async () => {
  const validId = new mongoose.Types.ObjectId().toString();
  const select = sinon.stub().resolves(null);
  sinon.stub(Customer, "findById").returns({ select });

  const response = await adminRequest().get(`/api/customers/${validId}`);

  assert.equal(response.status, 404);
  assert.equal(response.body.message, "Customer not found.");
});

test("returns a customer profile with optional details", async () => {
  const customer = customerRecord();
  const select = sinon.stub().resolves(customer);
  const findById = sinon.stub(Customer, "findById").returns({ select });

  const response = await adminRequest().get(`/api/customers/${customer._id}`);

  assert.equal(response.status, 200);
  assert.equal(response.body.customer.id, customer._id.toString());
  assert.equal(response.body.customer.address, customer.address);
  assert.equal(response.body.customer.dateOfBirth, customer.dateOfBirth.toISOString());
  assert.equal(findById.firstCall.args[0], customer._id.toString());
});

test("rejects invalid customer IDs", async () => {
  const findById = sinon.stub(Customer, "findById");
  const response = await adminRequest().get("/api/customers/not-an-id");

  assert.equal(response.status, 400);
  assert.equal(findById.called, false);
});

test("rejects unauthenticated and Collector access", async () => {
  const find = sinon.stub(Customer, "find");
  const unauthenticated = await request(app).get("/api/customers");
  const collector = await request(app)
    .get("/api/customers")
    .set("Cookie", sessionCookie("collector"));

  assert.equal(unauthenticated.status, 401);
  assert.equal(collector.status, 403);
  assert.equal(find.called, false);
});
