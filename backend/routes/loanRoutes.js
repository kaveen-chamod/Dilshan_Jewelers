const express = require("express");
const { body, param, query } = require("express-validator");
const {
  createLoan,
  decideLoan,
  getLoan,
  getLoanInstallments,
  listLoans,
} = require("../controllers/loanController");
const { getLoanAgreement } = require("../controllers/documentController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const { parsePrincipalCents } = require("../services/loanCalculations");
const {
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
} = require("../config/loanRate");

const router = express.Router();
router.use(requireAuth);

router.get(
  "/:loanId/agreement.pdf",
  [
    authorizeRoles("admin", "collector"),
    param("loanId").isMongoId().withMessage("Loan ID is invalid."),
  ],
  validateRequest,
  getLoanAgreement,
);

router.get(
  "/",
  [
    authorizeRoles("admin"),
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
      .isIn(["all", "PENDING", "APPROVED", "REJECTED"])
      .withMessage("Status must be all, PENDING, APPROVED, or REJECTED."),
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
  listLoans,
);

router.get(
  "/:id/installments",
  [
    authorizeRoles("admin"),
    param("id").isMongoId().withMessage("Loan ID is invalid."),
  ],
  validateRequest,
  getLoanInstallments,
);

router.get(
  "/:id",
  [
    authorizeRoles("admin"),
    param("id").isMongoId().withMessage("Loan ID is invalid."),
  ],
  validateRequest,
  getLoan,
);

router.post(
  "/",
  [
    authorizeRoles("admin"),
    body("customerId")
      .isMongoId()
      .withMessage("Customer ID is invalid."),
    body("principal")
      .isString()
      .withMessage("Principal must be a decimal string.")
      .bail()
      .trim()
      .matches(/^\d+(?:\.\d{1,2})?$/)
      .withMessage("Principal must be a positive amount with up to two decimal places.")
      .bail()
      .custom((value) => {
        try {
          parsePrincipalCents(value);
          return true;
        } catch {
          return false;
        }
      })
      .withMessage("Principal amount is outside the supported range."),
    body("durationMonths")
      .isInt()
      .withMessage("Duration must be 3, 6, or 12 months.")
      .bail()
      .toInt()
      .isIn([3, 6, 12])
      .withMessage("Duration must be 3, 6, or 12 months."),
    body("interestRateBps")
      .optional()
      .custom(
        (value) =>
          Number.isSafeInteger(value) &&
          value >= MIN_INTEREST_RATE_BPS &&
          value <= MAX_INTEREST_RATE_BPS,
      )
      .withMessage(
        `Interest rate must be a whole basis-point value from ${MIN_INTEREST_RATE_BPS} to ${MAX_INTEREST_RATE_BPS}.`,
      ),
  ],
  validateRequest,
  createLoan,
);

const decisionParams = [
  authorizeRoles("admin"),
  param("id").isMongoId().withMessage("Loan ID is invalid."),
];

router.post(
  "/:id/approve",
  decisionParams,
  validateRequest,
  decideLoan("APPROVED"),
);
router.post(
  "/:id/reject",
  decisionParams,
  validateRequest,
  decideLoan("REJECTED"),
);

module.exports = router;
