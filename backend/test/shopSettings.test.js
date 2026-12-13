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
const ShopSettings = require("../models/ShopSettings");
const User = require("../models/User");

let authUser;
let stored;
let upsertCalls;
let updateCalls;
let missingById;

const makeSettings = (values = {}) => ({
  _id: "shop",
  workingDays: [],
  holidays: [],
  timezone: "Asia/Colombo",
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
  ...values,
});

const sessionCookie = (role = "admin") => {
  authUser.role = role;
  const token = jwt.sign(
    { sub: authUser._id.toString(), ver: authUser.tokenVersion },
    getJwtSecret(),
    { algorithm: "HS256", expiresIn: "15m" },
  );
  return `${COOKIE_NAME}=${token}`;
};

const authenticated = (role = "admin") => {
  const cookie = sessionCookie(role);
  return {
    get: (path) => request(app).get(path).set("Cookie", cookie),
    post: (path) => request(app).post(path).set("Cookie", cookie),
    put: (path) => request(app).put(path).set("Cookie", cookie),
    delete: (path) => request(app).delete(path).set("Cookie", cookie),
  };
};

test.beforeEach(() => {
  authUser = {
    _id: new mongoose.Types.ObjectId(),
    role: "admin",
    isActive: true,
    tokenVersion: 0,
  };
  stored = null;
  upsertCalls = [];
  updateCalls = [];
  missingById = false;
  sinon.stub(User, "findById").returns({
    select: () => Promise.resolve(authUser),
  });
  sinon.stub(ShopSettings, "findById").callsFake(async () =>
    missingById ? null : stored,
  );
  sinon.stub(ShopSettings, "findOneAndUpdate").callsFake(async (filter, update) => {
    if (update.$setOnInsert) {
      upsertCalls.push({ filter, update });
      if (!stored) {
        stored = makeSettings(update.$setOnInsert);
      }
      return stored;
    }

    updateCalls.push({ filter, update });
    if (!stored) {
      return null;
    }
    if (update.$push) {
      if (stored.holidays.some((holiday) => holiday.date === update.$push.holidays.date)) {
        return null;
      }
      stored.holidays.push({
        ...update.$push.holidays,
        _id: new mongoose.Types.ObjectId(),
      });
    }
    if (update.$set?.workingDays) {
      stored.workingDays = update.$set.workingDays;
      if (update.$set.timezone) {
        stored.timezone = update.$set.timezone;
      }
    }
    if (update.$set?.businessName) {
      Object.assign(stored, update.$set);
    }
    if (update.$set?.["holidays.$.date"]) {
      const targetId = filter.$and[0].holidays.$elemMatch._id;
      const date = update.$set["holidays.$.date"];
      if (stored.holidays.some(
        (holiday) => holiday.date === date && holiday._id.toString() !== targetId,
      )) {
        return null;
      }
      const holiday = stored.holidays.find(
        (item) => item._id.toString() === targetId,
      );
      if (!holiday) {
        return null;
      }
      holiday.date = date;
      holiday.name = update.$set["holidays.$.name"];
      if (update.$unset) {
        delete holiday.description;
      } else {
        holiday.description = update.$set["holidays.$.description"];
      }
    }
    if (update.$pull) {
      const targetId = filter["holidays._id"];
      const index = stored.holidays.findIndex(
        (holiday) => holiday._id.toString() === targetId,
      );
      if (index < 0) {
        return null;
      }
      stored.holidays.splice(index, 1);
    }
    if (update.$set?.updatedBy) {
      stored.updatedBy = update.$set.updatedBy;
    }
    stored.updatedAt = new Date("2026-01-02T00:00:00.000Z");
    return stored;
  });
});

test.afterEach(() => sinon.restore());

test("gets safe initial shop settings without assuming working days", async () => {
  const response = await authenticated().get("/api/settings/shop");

  assert.equal(response.status, 200);
  assert.deepEqual(response.body, {
    status: "ok",
    settings: {
      workingDays: [],
      holidays: [],
      timezone: "Asia/Colombo",
      businessName: "Dilshan Jewelers",
      businessAddress: "",
      businessPhone: "",
      businessEmail: "",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
  });
  assert.equal(upsertCalls[0].update.$setOnInsert.workingDays.length, 0);
  assert.equal(upsertCalls[0].update.$setOnInsert.holidays.length, 0);
});

test("updates configured weekdays and validates timezone and uniqueness", async () => {
  const response = await authenticated()
    .put("/api/settings/shop/working-days")
    .send({ workingDays: ["MONDAY", "FRIDAY"], timezone: "Pacific/Auckland" });

  assert.equal(response.status, 200);
  assert.deepEqual(response.body.settings.workingDays, ["MONDAY", "FRIDAY"]);
  assert.equal(response.body.settings.timezone, "Pacific/Auckland");
  assert.equal(updateCalls.at(-1).update.$set.updatedBy.toString(), authUser._id.toString());

  for (const body of [
    { workingDays: ["Funday"] },
    { workingDays: ["MONDAY", "MONDAY"] },
    { workingDays: "MONDAY" },
    { workingDays: ["MONDAY"], timezone: "Not/AZone" },
  ]) {
    const invalid = await authenticated().put("/api/settings/shop/working-days").send(body);
    assert.equal(invalid.status, 400);
  }
});

test("updates business identity for document headers without exposing SMTP settings", async () => {
  const response = await authenticated()
    .put("/api/settings/business")
    .send({
      businessName: "Dilshan Jewelers",
      businessAddress: "1 Jewel Road",
      businessPhone: "+94770000000",
      businessEmail: "office@example.com",
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.settings.businessAddress, "1 Jewel Road");
  assert.equal(response.body.settings.businessEmail, "office@example.com");
  assert.equal("SMTP_PASS" in response.body.settings, false);
  assert.equal(updateCalls.at(-1).update.$set.businessName, "Dilshan Jewelers");
});

test("creates, edits, and deletes holidays while returning their date-only values", async () => {
  const created = await authenticated()
    .post("/api/settings/shop/holidays")
    .send({ date: "2024-02-29", name: "Leap Day", description: "Closed" });

  assert.equal(created.status, 201);
  const holidayId = created.body.settings.holidays[0].id;
  assert.deepEqual(created.body.settings.holidays[0], {
    id: holidayId,
    date: "2024-02-29",
    name: "Leap Day",
    description: "Closed",
  });

  const edited = await authenticated()
    .put(`/api/settings/shop/holidays/${holidayId}`)
    .send({ date: "2025-01-01", name: "New Year" });
  assert.equal(edited.status, 200);
  assert.deepEqual(edited.body.settings.holidays[0], {
    id: holidayId,
    date: "2025-01-01",
    name: "New Year",
  });

  const deleted = await authenticated().delete(`/api/settings/shop/holidays/${holidayId}`);
  assert.equal(deleted.status, 200);
  assert.deepEqual(deleted.body.settings.holidays, []);
});

test("rejects duplicate holiday dates on create and edit regardless of holiday details", async () => {
  const first = await authenticated()
    .post("/api/settings/shop/holidays")
    .send({ date: "2026-12-25", name: "Christmas" });
  const second = await authenticated()
    .post("/api/settings/shop/holidays")
    .send({ date: "2026-12-25", name: "Different description" });
  const edit = await authenticated()
    .post("/api/settings/shop/holidays")
    .send({ date: "2026-12-26", name: "Boxing Day" });
  const editId = edit.body.settings.holidays[1].id;
  const duplicateEdit = await authenticated()
    .put(`/api/settings/shop/holidays/${editId}`)
    .send({ date: "2026-12-25", name: "Different name" });
  const missingDuplicateEdit = await authenticated()
    .put(`/api/settings/shop/holidays/${new mongoose.Types.ObjectId()}`)
    .send({ date: "2026-12-25", name: "Missing holiday" });

  assert.equal(first.status, 201);
  assert.equal(second.status, 409);
  assert.equal(duplicateEdit.status, 409);
  assert.equal(missingDuplicateEdit.status, 404);
  assert.match(second.body.message, /already exists/);
  assert.equal(updateCalls.find((call) => call.update.$push)?.filter["holidays.date"].$ne, "2026-12-25");
  const atomicEditFilter = updateCalls.find(
    (call) => call.update.$set?.["holidays.$.date"] === "2026-12-25",
  ).filter;
  assert.equal(atomicEditFilter.$and[1].holidays.$not.$elemMatch.date, "2026-12-25");
});

test("rejects impossible dates and returns 404 for absent holidays", async () => {
  for (const date of ["2023-02-29", "2026-04-31", "2026-2-01"]) {
    const invalid = await authenticated()
      .post("/api/settings/shop/holidays")
      .send({ date, name: "Invalid" });
    assert.equal(invalid.status, 400);
  }

  const missing = await authenticated().delete(
    `/api/settings/shop/holidays/${new mongoose.Types.ObjectId()}`,
  );
  assert.equal(missing.status, 404);
  assert.equal(missing.body.message, "Holiday not found.");

  const missingEdit = await authenticated()
    .put(`/api/settings/shop/holidays/${new mongoose.Types.ObjectId()}`)
    .send({ date: "2026-01-01", name: "Missing" });
  assert.equal(missingEdit.status, 404);
});

test("shop settings APIs require an authenticated admin", async () => {
  const unauthenticated = await request(app).get("/api/settings/shop");
  const collector = await authenticated("collector").get("/api/settings/shop");

  assert.equal(unauthenticated.status, 401);
  assert.equal(collector.status, 403);
  assert.equal(upsertCalls.length, 0);
});
