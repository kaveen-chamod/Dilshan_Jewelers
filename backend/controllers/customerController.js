const { matchedData } = require("express-validator");
const Customer = require("../models/Customer");
const ApiError = require("../utils/ApiError");
const { normalizeNic, normalizePhone } = require("../services/customerNormalization");

const CUSTOMER_FIELDS =
  "_id fullName nic phone email emailVerified address dateOfBirth isActive createdAt updatedAt";
const CUSTOMER_SUMMARY_FIELDS =
  "_id fullName nic phone email emailVerified isActive assignedCollector createdAt updatedAt";

const serializeCustomer = (customer) => ({
  id: customer._id.toString(),
  fullName: customer.fullName,
  nic: customer.nic,
  phone: customer.phone,
  email: customer.email || "",
  emailVerified: Boolean(customer.email && customer.emailVerified),
  address: customer.address,
  dateOfBirth: customer.dateOfBirth || null,
  isActive: customer.isActive,
  createdAt: customer.createdAt,
  updatedAt: customer.updatedAt,
});

const serializeCustomerSummary = (customer) => ({
  id: customer._id.toString(),
  fullName: customer.fullName,
  nic: customer.nic,
  phone: customer.phone,
  email: customer.email || "",
  emailVerified: Boolean(customer.email && customer.emailVerified),
  isActive: customer.isActive,
  assignedCollectorId: customer.assignedCollector?.toString() || null,
  createdAt: customer.createdAt,
  updatedAt: customer.updatedAt,
});

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const isBlankString = (value) =>
  typeof value === "string" && value.trim() === "";

const getCustomerFilter = ({ search, status, collectorId }) => {
  const filter = {};

  if (collectorId) {
    filter.assignedCollector = collectorId;
  }
  if (status === "active") {
    filter.isActive = true;
  } else if (status === "inactive") {
    filter.isActive = false;
  }

  if (search) {
    const alternatives = [
      { fullName: new RegExp(escapeRegex(search), "i") },
    ];
    const nicSearch = normalizeNic(search);
    const phoneSearch = normalizePhone(search);

    if (nicSearch) {
      alternatives.push({ nic: new RegExp(escapeRegex(nicSearch), "i") });
    }

    if (phoneSearch) {
      alternatives.push({ phone: new RegExp(escapeRegex(phoneSearch), "i") });
    }

    filter.$or = alternatives;
  }

  return filter;
};

const safeCustomerError = (error) => {
  if (error instanceof ApiError) {
    return error;
  }

  if (error && error.code === 11000) {
    return new ApiError(409, "A customer with this NIC already exists.");
  }

  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Customer details are invalid.");
  }

  return new Error("Customer data operation failed.");
};

const withCustomerErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeCustomerError(error));
  }
};

const listCustomers = withCustomerErrors(async (req, res) => {
  const {
    search = "",
    status = "all",
    collectorId,
    page = 1,
    limit = 10,
  } = matchedData(req, { locations: ["query"] });
  const filter = getCustomerFilter({ search, status, collectorId });
  const offset = (page - 1) * limit;
  const [customers, totalCount] = await Promise.all([
    Customer.find(filter)
      .select(CUSTOMER_SUMMARY_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip(offset)
      .limit(limit),
    Customer.countDocuments(filter),
  ]);

  res.status(200).json({
    status: "ok",
    customers: customers.map(serializeCustomerSummary),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
});

const getCustomer = withCustomerErrors(async (req, res) => {
  const customer = await Customer.findById(req.params.id)
    .select(CUSTOMER_FIELDS);

  if (!customer) {
    throw new ApiError(404, "Customer not found.");
  }

  res.status(200).json({ status: "ok", customer: serializeCustomer(customer) });
});

const createCustomer = withCustomerErrors(async (req, res) => {
  const customerData = matchedData(req, { locations: ["body"] });

  for (const field of ["email", "dateOfBirth"]) {
    if (isBlankString(req.body[field])) {
      delete customerData[field];
    }
  }

  const customer = await Customer.create(customerData);

  res.status(201).json({ status: "ok", customer: serializeCustomer(customer) });
});

const updateCustomer = withCustomerErrors(async (req, res) => {
  const customerData = matchedData(req, { locations: ["body"] });
  const unsetFields = {};
  for (const field of ["email", "dateOfBirth"]) {
    if (isBlankString(req.body[field])) {
      delete customerData[field];
      unsetFields[field] = 1;
    }
  }
  if (isBlankString(req.body.email)) {
    customerData.emailVerified = false;
  } else if (customerData.email !== undefined) {
    customerData.emailVerified = customerData.emailVerified === true;
  } else if (customerData.emailVerified === true) {
    throw new ApiError(
      400,
      "A customer email must be provided before verification.",
    );
  }

  const update = { $set: customerData };
  if (Object.keys(unsetFields).length > 0) {
    update.$unset = unsetFields;
  }

  const customer = await Customer.findByIdAndUpdate(req.params.id, update, {
    returnDocument: "after",
    runValidators: true,
  }).select(CUSTOMER_FIELDS);

  if (!customer) {
    throw new ApiError(404, "Customer not found.");
  }

  res.status(200).json({ status: "ok", customer: serializeCustomer(customer) });
});

module.exports = { createCustomer, getCustomer, listCustomers, updateCustomer };
