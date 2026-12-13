const express = require("express");
const { param, query } = require("express-validator");
const {
  listNotifications,
  retryNotification,
} = require("../controllers/notificationController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");

const router = express.Router();
router.use(requireAuth, authorizeRoles("admin"));

router.get(
  "/",
  [
    query("status")
      .optional()
      .isIn(["PENDING", "PROCESSING", "SENT", "FAILED"])
      .withMessage("Notification status is invalid."),
    query("type")
      .optional()
      .isIn(["LOAN_APPROVED", "PAYMENT_RECORDED"])
      .withMessage("Notification type is invalid."),
    query("page").optional().isInt({ min: 1, max: 100000 }).toInt(),
    query("limit").optional().isInt({ min: 1, max: 100 }).toInt(),
  ],
  validateRequest,
  listNotifications,
);
router.post(
  "/:id/retry",
  [param("id").isMongoId().withMessage("Notification ID is invalid.")],
  validateRequest,
  retryNotification,
);

module.exports = router;
