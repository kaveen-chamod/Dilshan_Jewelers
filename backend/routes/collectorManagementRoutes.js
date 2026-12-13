const express = require("express");
const { body, param, query } = require("express-validator");
const {
  createCollector,
  getCollector,
  listCollectors,
  updateCollector,
  updateCollectorCustomers,
  updateCollectorStatus,
} = require("../controllers/collectorManagementController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const normalizeEmail = require("../services/normalizeEmail");
const { normalizePhone } = require("../services/customerNormalization");

const router = express.Router();
router.use(requireAuth, authorizeRoles("admin"));

const identityFields = () => [
  body("fullName")
    .isString()
    .withMessage("Full name is required.")
    .bail()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage("Full name must be between 2 and 80 characters."),
  body("email")
    .trim()
    .isEmail()
    .withMessage("Enter a valid email address.")
    .bail()
    .isLength({ max: 254 })
    .withMessage("Email address is too long.")
    .customSanitizer(normalizeEmail),
  body("phone")
    .isString()
    .withMessage("Phone number is required.")
    .bail()
    .customSanitizer(normalizePhone)
    .matches(/^\+?[0-9]{7,15}$/)
    .withMessage("Enter a valid phone number."),
  body("employeeReference")
    .isString()
    .withMessage("Employee reference is required.")
    .bail()
    .trim()
    .isLength({ min: 1, max: 40 })
    .withMessage("Employee reference must be 1–40 characters.")
    .bail()
    .matches(/^[A-Za-z0-9._-]+$/)
    .withMessage("Employee reference contains invalid characters."),
];

const pagination = [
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
];
const collectorId = param("id").isMongoId().withMessage("Collector ID is invalid.");

router.post(
  "/",
  [
    ...identityFields(),
    body("password")
      .isString()
      .withMessage("Password is required.")
      .bail()
      .custom((value) =>
        Buffer.byteLength(value, "utf8") <= 72 && value.length >= 6,
      )
      .withMessage("Password must be at least 6 characters and no more than 72 UTF-8 bytes."),
  ],
  validateRequest,
  createCollector,
);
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
    ...pagination,
  ],
  validateRequest,
  listCollectors,
);
router.get(
  "/:id",
  [collectorId, ...pagination],
  validateRequest,
  getCollector,
);
router.put(
  "/:id",
  [collectorId, ...identityFields()],
  validateRequest,
  updateCollector,
);
router.patch(
  "/:id/status",
  [
    collectorId,
    body("isActive")
      .isBoolean({ strict: true })
      .withMessage("Status must be a boolean.")
      .toBoolean(),
  ],
  validateRequest,
  updateCollectorStatus,
);
router.put(
  "/:id/customers",
  [
    collectorId,
    body("customerIds")
      .isArray({ max: 1000 })
      .withMessage("Customer IDs must be an array of at most 1000 IDs.")
      .bail()
      .custom((ids) => new Set(ids).size === ids.length)
      .withMessage("Customer IDs must not contain duplicates."),
    body("customerIds.*")
      .isMongoId()
      .withMessage("A customer ID is invalid."),
    body("removeCustomerIds")
      .optional()
      .isArray({ max: 1000 })
      .withMessage("Customer IDs to remove must be an array of at most 1000 IDs.")
      .bail()
      .custom((ids) => new Set(ids).size === ids.length)
      .withMessage("Customer IDs to remove must not contain duplicates."),
    body("removeCustomerIds.*")
      .optional()
      .isMongoId()
      .withMessage("A customer ID to remove is invalid."),
  ],
  validateRequest,
  updateCollectorCustomers,
);

module.exports = router;
