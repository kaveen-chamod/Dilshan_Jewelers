const express = require("express");
const { body, param, query } = require("express-validator");
const {
  createCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} = require("../controllers/customerController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const normalizeEmail = require("../services/normalizeEmail");
const {
  normalizeNic,
  normalizePhone,
} = require("../services/customerNormalization");

const router = express.Router();
const nicPattern = /^(?:\d{9}[VX]|\d{12})$/;
const phonePattern = /^\+?[0-9]{7,15}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const getColomboToday = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(
    new Date(),
  );
const isValidDateOnly = (value) => {
  if (!datePattern.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

router.use(requireAuth, authorizeRoles("admin"));

const customerFields = () => [
  body("fullName")
    .isString()
    .withMessage("Customer name is required.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Customer name is required.")
    .bail()
    .isLength({ min: 2, max: 120 })
    .withMessage("Customer name must be between 2 and 120 characters.")
    .bail()
    .custom((value) => !/[\u0000-\u001f\u007f]/.test(value))
    .withMessage("Customer name contains invalid characters."),
  body("nic")
    .isString()
    .withMessage("A valid NIC is required.")
    .bail()
    .isLength({ max: 30 })
    .withMessage("A valid NIC is required.")
    .bail()
    .customSanitizer(normalizeNic)
    .matches(nicPattern)
    .withMessage("Enter a valid NIC."),
  body("phone")
    .isString()
    .withMessage("A valid phone number is required.")
    .bail()
    .isLength({ max: 40 })
    .withMessage("A valid phone number is required.")
    .bail()
    .customSanitizer(normalizePhone)
    .matches(phonePattern)
    .withMessage("Enter a valid phone number."),
  body("email")
    .optional({ values: "undefined" })
    .isString()
    .withMessage("Enter a valid email address.")
    .bail()
    .trim()
    .isLength({ max: 254 })
    .withMessage("Enter a valid email address.")
    .bail()
    .custom((value) => value === "" || emailPattern.test(value))
    .withMessage("Enter a valid email address.")
    .customSanitizer((value) => (value === "" ? "" : normalizeEmail(value))),
  body("emailVerified")
    .optional()
    .isBoolean({ strict: true })
    .withMessage("Email verification status must be a boolean.")
    .toBoolean()
    .bail()
    .custom(
      (value, { req }) =>
        !value ||
        (typeof req.body.email === "string" &&
          emailPattern.test(req.body.email.trim())),
    )
    .withMessage("A valid customer email is required before verification."),
  body("address")
    .isString()
    .withMessage("Address is required.")
    .bail()
    .trim()
    .notEmpty()
    .withMessage("Address is required.")
    .bail()
    .isLength({ max: 500 })
    .withMessage("Address must be no more than 500 characters.")
    .bail()
    .custom((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/i.test(value))
    .withMessage("Address contains invalid characters."),
  body("dateOfBirth")
    .optional({ values: "undefined" })
    .isString()
    .withMessage("Enter a valid date of birth.")
    .bail()
    .trim()
    .custom((value) => value === "" || isValidDateOnly(value))
    .withMessage("Enter a valid date of birth.")
    .bail()
    .custom((value) => value === "" || value <= getColomboToday())
    .withMessage("Date of birth cannot be in the future.")
    .bail()
    .customSanitizer((value) =>
      value === "" ? "" : new Date(`${value}T00:00:00.000Z`),
    ),
];

router.get(
  "/",
  [
    query("search")
      .optional()
      .isString()
      .withMessage("Search must be text.")
      .bail()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Search must be no more than 100 characters."),
    query("status")
      .optional()
      .isIn(["all", "active", "inactive"])
      .withMessage("Status must be all, active, or inactive."),
    query("collectorId")
      .optional()
      .isMongoId()
      .withMessage("Collector ID is invalid."),
    query("page")
      .optional()
      .isInt({ min: 1, max: 100000 })
      .withMessage("Page must be a positive integer.")
      .toInt(),
    query("limit")
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage("Limit must be between 1 and 100.")
      .toInt(),
  ],
  validateRequest,
  listCustomers,
);

router.get(
  "/:id",
  [param("id").isMongoId().withMessage("Customer ID is invalid.")],
  validateRequest,
  getCustomer,
);

router.post("/", [...customerFields()], validateRequest, createCustomer);

router.put(
  "/:id",
  [
    param("id").isMongoId().withMessage("Customer ID is invalid."),
    ...customerFields(),
    body("isActive")
      .optional()
      .isBoolean({ strict: true })
      .withMessage("Status must be active or inactive.")
      .toBoolean(),
  ],
  validateRequest,
  updateCustomer,
);

module.exports = router;
