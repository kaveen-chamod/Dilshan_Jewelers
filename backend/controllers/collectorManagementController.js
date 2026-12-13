const { matchedData } = require("express-validator");
const mongoose = require("mongoose");
const Customer = require("../models/Customer");
const User = require("../models/User");
const ApiError = require("../utils/ApiError");
const normalizeEmail = require("../services/normalizeEmail");
const { normalizePhone } = require("../services/customerNormalization");
const passwordService = require("../services/passwordService");

const COLLECTOR_FIELDS =
  "_id name email phone employeeReference isActive createdAt updatedAt";
const CUSTOMER_FIELDS =
  "_id fullName phone isActive assignedCollector createdAt";

const safeError = (error) => {
  if (error instanceof ApiError) return error;
  if (
    error?.code === 20 ||
    /Transaction numbers are only allowed on a replica set member or mongos/i.test(
      error?.message || "",
    )
  ) {
    return new ApiError(
      503,
      "MongoDB transactions are required to update customer assignments.",
    );
  }
  if (error?.code === 11000) {
    return new ApiError(409, "A collector with that email or employee reference already exists.");
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Collector details are invalid.");
  }
  return new Error("Collector data operation failed.");
};

const withErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeError(error));
  }
};

const serializeCollector = (user, assignedCustomerCount = 0) => ({
  id: user._id.toString(),
  fullName: user.name,
  email: user.email,
  phone: user.phone || "",
  employeeReference: user.employeeReference || "",
  isActive: user.isActive,
  assignedCustomerCount,
  createdAt: user.createdAt,
});

const serializeCustomer = (customer) => ({
  id: customer._id.toString(),
  fullName: customer.fullName,
  phone: customer.phone,
  isActive: customer.isActive,
});

const listCollectors = withErrors(async (req, res) => {
  const { search = "", status = "all", page = 1, limit = 10 } =
    matchedData(req, { locations: ["query"] });
  const filter = { role: "collector" };
  if (status === "active") filter.isActive = true;
  if (status === "inactive") filter.isActive = false;
  if (search) {
    const escaped = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const expression = new RegExp(escaped, "i");
    filter.$or = [
      { name: expression },
      { email: expression },
      { employeeReference: expression },
      { phone: expression },
    ];
  }

  const offset = (page - 1) * limit;
  const [users, totalCount] = await Promise.all([
    User.find(filter)
      .select(COLLECTOR_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(offset)
      .limit(limit),
    User.countDocuments(filter),
  ]);
  const userIds = users.map((user) => user._id);
  const customerCounts = userIds.length
    ? await Customer.aggregate([
        { $match: { assignedCollector: { $in: userIds } } },
        { $group: { _id: "$assignedCollector", count: { $sum: 1 } } },
      ])
    : [];
  const countsByCollector = new Map(
    customerCounts.map(({ _id, count }) => [_id.toString(), count]),
  );

  res.status(200).json({
    status: "ok",
    collectors: users.map((user) =>
      serializeCollector(user, countsByCollector.get(user._id.toString()) || 0),
    ),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

const createCollector = withErrors(async (req, res) => {
  const data = matchedData(req, { locations: ["body"] });
  if (!passwordService.isValidPassword(data.password)) {
    throw new ApiError(
      400,
      "Password must be at least 6 characters and no more than 72 UTF-8 bytes.",
    );
  }

  const user = await User.create({
    name: data.fullName,
    email: normalizeEmail(data.email),
    phone: normalizePhone(data.phone),
    employeeReference: data.employeeReference,
    passwordHash: await passwordService.hashPassword(data.password),
    role: "collector",
    isActive: true,
  });
  res.status(201).json({ status: "ok", collector: serializeCollector(user) });
});

const getCollector = withErrors(async (req, res) => {
  const user = await User.findOne({
    _id: req.params.id,
    role: "collector",
  }).select(COLLECTOR_FIELDS);
  if (!user) throw new ApiError(404, "Collector not found.");

  const { page = 1, limit = 10 } = matchedData(req, {
    locations: ["query"],
  });
  const filter = { assignedCollector: user._id };
  const offset = (page - 1) * limit;
  const [customers, totalCount] = await Promise.all([
    Customer.find(filter)
      .select(CUSTOMER_FIELDS)
      .sort({ fullName: 1, _id: 1 })
      .skip(offset)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);
  res.status(200).json({
    status: "ok",
    collector: serializeCollector(user, totalCount),
    customers: customers.map(serializeCustomer),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

const updateCollector = withErrors(async (req, res) => {
  const data = matchedData(req, { locations: ["body"] });
  const update = {
    name: data.fullName,
    email: normalizeEmail(data.email),
    phone: normalizePhone(data.phone),
    employeeReference: data.employeeReference,
  };
  const user = await User.findOneAndUpdate(
    { _id: req.params.id, role: "collector" },
    { $set: update },
    { returnDocument: "after", runValidators: true },
  ).select(COLLECTOR_FIELDS);
  if (!user) throw new ApiError(404, "Collector not found.");
  res.status(200).json({ status: "ok", collector: serializeCollector(user) });
});

const updateCollectorStatus = withErrors(async (req, res) => {
  const { isActive } = matchedData(req, { locations: ["body"] });
  const update = { $set: { isActive } };
  if (!isActive) update.$inc = { tokenVersion: 1 };
  const user = await User.findOneAndUpdate(
    { _id: req.params.id, role: "collector" },
    update,
    { returnDocument: "after", runValidators: true },
  ).select(COLLECTOR_FIELDS);
  if (!user) throw new ApiError(404, "Collector not found.");
  res.status(200).json({ status: "ok", collector: serializeCollector(user) });
});

const updateCollectorCustomers = withErrors(async (req, res) => {
  const { customerIds, removeCustomerIds = [] } = matchedData(req, {
    locations: ["body"],
  });
  const customerObjectIds = customerIds.map(
    (customerId) => new mongoose.Types.ObjectId(customerId),
  );
  const removeObjectIds = removeCustomerIds.map(
    (customerId) => new mongoose.Types.ObjectId(customerId),
  );
  const allIds = [...customerIds, ...removeCustomerIds];
  if (new Set(allIds).size !== allIds.length) {
    throw new ApiError(400, "A customer cannot be assigned and removed together.");
  }
  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const collector = await User.findOneAndUpdate(
        {
          _id: req.params.id,
          role: "collector",
          isActive: true,
        },
        { $set: { updatedAt: new Date() } },
        { returnDocument: "after", session },
      ).select("_id");
      if (!collector) {
        throw new ApiError(409, "An active collector is required for assignments.");
      }

      const activeCustomers = await Customer.find({
        _id: { $in: customerObjectIds },
        isActive: true,
      })
        .select("_id")
        .session(session);
      if (activeCustomers.length !== customerObjectIds.length) {
        throw new ApiError(400, "All assigned customers must exist and be active.");
      }

      if (removeObjectIds.length) {
        await Customer.updateMany(
          {
            _id: { $in: removeObjectIds },
            assignedCollector: collector._id,
          },
          {
            $unset: { assignedCollector: "" },
            $inc: { assignmentVersion: 1 },
          },
          { session },
        );
      }
      if (customerObjectIds.length) {
        const assignmentResult = await Customer.updateMany(
          { _id: { $in: customerObjectIds }, isActive: true },
          {
            $set: { assignedCollector: collector._id },
            $inc: { assignmentVersion: 1 },
          },
          { session, runValidators: true },
        );
        if (assignmentResult.matchedCount !== customerObjectIds.length) {
          throw new ApiError(
            409,
            "Customer availability changed during assignment. Retry the request.",
          );
        }
      }
    });
  } finally {
    await session.endSession();
  }

  const collector = await User.findOne({
    _id: req.params.id,
    role: "collector",
  }).select(COLLECTOR_FIELDS);
  const customers = collector
    ? await Customer.find({ assignedCollector: collector._id })
        .select(CUSTOMER_FIELDS)
        .sort({ fullName: 1, _id: 1 })
    : [];
  if (!collector) throw new ApiError(404, "Collector not found.");
  res.status(200).json({
    status: "ok",
    collector: serializeCollector(collector, customers.length),
    customers: customers.map(serializeCustomer),
  });
});

module.exports = {
  createCollector,
  getCollector,
  listCollectors,
  updateCollector,
  updateCollectorCustomers,
  updateCollectorStatus,
};
