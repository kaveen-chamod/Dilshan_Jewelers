const express = require("express");
const { param } = require("express-validator");
const {
  getCustomerInstallments,
  getOverdueInstallments,
  getTodayInstallments,
} = require("../controllers/installmentController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");

const router = express.Router();
router.use(requireAuth, authorizeRoles("admin"));

router.get("/today", getTodayInstallments);
router.get("/overdue", getOverdueInstallments);
router.get(
  "/customer/:customerId",
  [param("customerId").isMongoId().withMessage("Customer ID is invalid.")],
  validateRequest,
  getCustomerInstallments,
);

module.exports = router;
