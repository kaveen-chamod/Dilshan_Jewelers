const express = require("express");
const { query } = require("express-validator");
const { downloadReportPdf, getReport } = require("../controllers/reportController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const { isValidDateOnly } = require("../utils/dateOnly");

const PAYMENT_METHODS = ["CASH", "BANK_TRANSFER", "CARD", "OTHER"];
const MONTHS = [
  query("month")
    .optional()
    .custom((value) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    .withMessage("Month must use YYYY-MM format."),
];
const DATE = [
  query("date")
    .optional()
    .custom(isValidDateOnly)
    .withMessage("Date must be a valid YYYY-MM-DD date."),
];
const PAYMENT_FILTERS = [
  query("collectorId").optional().isMongoId().withMessage("Collector ID is invalid."),
  query("paymentMethod")
    .optional()
    .isIn(PAYMENT_METHODS)
    .withMessage("Payment method is invalid."),
];
const DATE_RANGE = [
  query("fromDate")
    .optional()
    .custom(isValidDateOnly)
    .withMessage("From date must be a valid YYYY-MM-DD date."),
  query("toDate")
    .optional()
    .custom(isValidDateOnly)
    .withMessage("To date must be a valid YYYY-MM-DD date."),
];
const pagination = [
  query("page").optional().isInt({ min: 1, max: 100000 }).toInt(),
  query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
];

const router = express.Router();
router.use(requireAuth, authorizeRoles("admin"));

for (const type of ["daily", "monthly", "loans", "overdue", "collectors"]) {
  let validators = [];
  if (type === "daily") validators = [...DATE, ...PAYMENT_FILTERS];
  if (type === "monthly") validators = [...MONTHS, ...PAYMENT_FILTERS];
  if (type === "loans") {
    validators = [
      ...DATE_RANGE,
      query("loanStatus")
        .optional()
        .isIn(["PENDING", "APPROVED", "REJECTED"])
        .withMessage("Loan status is invalid."),
    ];
  }
  if (type === "overdue") {
    validators = [...DATE, ...pagination, query("collectorId").optional().isMongoId()];
  }
  if (type === "collectors") {
    validators = [
      ...MONTHS,
      query("collectorId").optional().isMongoId(),
    ];
  }
  router.get(`/${type}`, validators, validateRequest, (req, res) => {
    req.params.type = type;
    return getReport(req, res);
  });
  router.get(`/${type}.pdf`, validators, validateRequest, (req, res) => {
    req.params.type = type;
    return downloadReportPdf(req, res);
  });
}

module.exports = router;
