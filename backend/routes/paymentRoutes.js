const express = require("express");
const { body, param, query } = require("express-validator");
const {
  getCustomerPayments,
  getLoanPayments,
  getPayment,
  listPayments,
  recordPayment,
} = require("../controllers/paymentController");
const { getPaymentReceipt } = require("../controllers/documentController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const { isValidDateOnly } = require("../utils/dateOnly");

const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CARD", "OTHER"];
const paginationValidators = [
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

const router = express.Router();
router.use(requireAuth);

router.post(
  "/",
  authorizeRoles("admin", "collector"),
  [
    body("loanId").isMongoId().withMessage("Loan ID is invalid."),
    body("amountCents")
      .custom((value) => Number.isSafeInteger(value) && value > 0)
      .withMessage("Payment amount must be a positive whole number of cents."),
    body("paymentDate")
      .custom(isValidDateOnly)
      .withMessage("Payment date must be a valid YYYY-MM-DD date."),
    body("paymentMethod")
      .isIn(PAYMENT_METHODS)
      .withMessage("Payment method is invalid."),
    body("referenceNumber")
      .optional()
      .isString()
      .withMessage("Reference number must be text.")
      .bail()
      .trim()
      .isLength({ max: 120 })
      .withMessage("Reference number must be at most 120 characters."),
    body("notes")
      .optional()
      .isString()
      .withMessage("Notes must be text.")
      .bail()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Notes must be at most 500 characters."),
    body("idempotencyKey")
      .isString()
      .withMessage("Idempotency key is required.")
      .bail()
      .trim()
      .matches(/^[A-Za-z0-9._:-]{8,128}$/)
      .withMessage("Idempotency key must be 8–128 safe characters."),
  ],
  validateRequest,
  recordPayment,
);

router.get(
  "/",
  authorizeRoles("admin"),
  [
    ...paginationValidators,
    query("paymentMethod")
      .optional()
      .isIn(PAYMENT_METHODS)
      .withMessage("Payment method is invalid."),
    query("loanId").optional().isMongoId().withMessage("Loan ID is invalid."),
    query("customerId")
      .optional()
      .isMongoId()
      .withMessage("Customer ID is invalid."),
    query("fromDate")
      .optional()
      .custom(isValidDateOnly)
      .withMessage("From date must be a valid YYYY-MM-DD date."),
    query("toDate")
      .optional()
      .custom(isValidDateOnly)
      .withMessage("To date must be a valid YYYY-MM-DD date."),
  ],
  validateRequest,
  listPayments,
);

router.get(
  "/loan/:loanId",
  authorizeRoles("admin", "collector"),
  [
    param("loanId").isMongoId().withMessage("Loan ID is invalid."),
    ...paginationValidators,
  ],
  validateRequest,
  getLoanPayments,
);
router.get(
  "/customer/:customerId",
  authorizeRoles("admin", "collector"),
  [
    param("customerId").isMongoId().withMessage("Customer ID is invalid."),
    ...paginationValidators,
  ],
  validateRequest,
  getCustomerPayments,
);
router.get(
  "/:paymentId/receipt.pdf",
  authorizeRoles("admin", "collector"),
  [
    param("paymentId").isMongoId().withMessage("Payment ID is invalid."),
  ],
  validateRequest,
  getPaymentReceipt,
);

router.get(
  "/:id",
  authorizeRoles("admin", "collector"),
  [
    param("id").isMongoId().withMessage("Payment ID is invalid."),
  ],
  validateRequest,
  getPayment,
);

module.exports = router;
