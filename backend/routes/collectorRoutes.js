const express = require("express");
const { param, query } = require("express-validator");
const {
  getAssignedCustomer,
  getDashboard,
  listAssignedCustomers,
} = require("../controllers/collectorController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");

const router = express.Router();
router.use(requireAuth, authorizeRoles("collector"));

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

router.get("/dashboard", getDashboard);
router.get(
  "/customers",
  [
    query("search")
      .optional()
      .isString()
      .withMessage("Search must be text.")
      .bail()
      .trim()
      .isLength({ max: 100 })
      .withMessage("Search must be no more than 100 characters."),
    ...pagination,
  ],
  validateRequest,
  listAssignedCustomers,
);
router.get(
  "/customers/:customerId",
  [param("customerId").isMongoId().withMessage("Customer ID is invalid.")],
  validateRequest,
  getAssignedCustomer,
);

module.exports = router;
