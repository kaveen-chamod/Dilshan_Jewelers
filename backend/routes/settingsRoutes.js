const express = require("express");
const { body, param } = require("express-validator");
const {
  createShopHoliday,
  editShopHoliday,
  getLoanSettings,
  getShopSettings,
  removeShopHoliday,
  updateBusinessDetails,
  updateLoanSettings,
  updateShopWorkingDays,
} = require("../controllers/settingsController");
const { authorizeRoles, requireAuth } = require("../middleware/authMiddleware");
const validateRequest = require("../middleware/validateRequest");
const {
  MAX_INTEREST_RATE_BPS,
  MIN_INTEREST_RATE_BPS,
} = require("../config/loanRate");
const { WEEKDAYS } = require("../config/shopCalendar");
const { isValidDateOnly } = require("../utils/dateOnly");

const router = express.Router();
router.use(requireAuth, authorizeRoles("admin"));

router.get("/loan", getLoanSettings);
router.put(
  "/loan",
  [
    body("defaultInterestRateBps")
      .custom(
        (value) =>
          Number.isSafeInteger(value) &&
          value >= MIN_INTEREST_RATE_BPS &&
          value <= MAX_INTEREST_RATE_BPS,
      )
      .withMessage(
        `Default interest rate must be a whole basis-point value from ${MIN_INTEREST_RATE_BPS} to ${MAX_INTEREST_RATE_BPS}.`,
      ),
  ],
  validateRequest,
  updateLoanSettings,
);

const isValidTimezone = (timezone) => {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
    return true;
  } catch {
    return false;
  }
};

const workingDaysValidator = body("workingDays")
  .isArray()
  .withMessage("Working days must be an array of weekdays.")
  .bail()
  .custom((days) =>
    days.every((day) => WEEKDAYS.includes(day)) &&
    new Set(days).size === days.length,
  )
  .withMessage("Working days must contain unique weekday names.");

const timezoneValidator = body("timezone")
  .optional()
  .isString()
  .bail()
  .isLength({ min: 1, max: 100 })
  .withMessage("Timezone must be no more than 100 characters.")
  .bail()
  .custom(isValidTimezone)
  .withMessage("Timezone must be a valid IANA timezone.");

const holidayBodyValidators = [
  body("date")
    .custom(isValidDateOnly)
    .withMessage("Holiday date must be a valid YYYY-MM-DD date."),
  body("name")
    .isString()
    .withMessage("Holiday name is required.")
    .bail()
    .trim()
    .isLength({ min: 1, max: 120 })
    .withMessage("Holiday name must be between 1 and 120 characters."),
  body("description")
    .optional()
    .isString()
    .withMessage("Holiday description must be text.")
    .bail()
    .trim()
    .isLength({ max: 500 })
    .withMessage("Holiday description must be at most 500 characters."),
];

router.get("/shop", getShopSettings);
router.put(
  "/business",
  [
    body("businessName")
      .isString()
      .withMessage("Business name is required.")
      .bail()
      .trim()
      .isLength({ min: 1, max: 120 })
      .withMessage("Business name must be between 1 and 120 characters."),
    body("businessAddress")
      .optional()
      .isString()
      .bail()
      .trim()
      .isLength({ max: 500 })
      .withMessage("Business address must be no more than 500 characters."),
    body("businessPhone")
      .optional()
      .isString()
      .bail()
      .trim()
      .isLength({ max: 40 })
      .withMessage("Business phone must be no more than 40 characters."),
    body("businessEmail")
      .optional()
      .isEmail()
      .withMessage("Business email must be valid.")
      .bail()
      .normalizeEmail(),
  ],
  validateRequest,
  updateBusinessDetails,
);
router.put(
  "/shop/working-days",
  [workingDaysValidator, timezoneValidator],
  validateRequest,
  updateShopWorkingDays,
);
router.post(
  "/shop/holidays",
  holidayBodyValidators,
  validateRequest,
  createShopHoliday,
);
router.put(
  "/shop/holidays/:holidayId",
  [param("holidayId").isMongoId().withMessage("Holiday ID is invalid."), ...holidayBodyValidators],
  validateRequest,
  editShopHoliday,
);
router.delete(
  "/shop/holidays/:holidayId",
  [param("holidayId").isMongoId().withMessage("Holiday ID is invalid.")],
  validateRequest,
  removeShopHoliday,
);

module.exports = router;
