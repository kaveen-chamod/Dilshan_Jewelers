const mongoose = require("mongoose");
const { DEFAULT_SHOP_TIMEZONE, WEEKDAYS } = require("../config/shopCalendar");
const { isValidDateOnly } = require("../utils/dateOnly");

const holidaySchema = new mongoose.Schema(
  {
    date: {
      type: String,
      required: true,
      validate: {
        validator: isValidDateOnly,
        message: "Holiday date must be a valid YYYY-MM-DD date.",
      },
    },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500 },
  },
  { _id: true },
);

const shopSettingsSchema = new mongoose.Schema(
  {
    _id: { type: String, default: "shop" },
    workingDays: {
      type: [{ type: String, enum: WEEKDAYS }],
      default: [],
      validate: {
        validator: (days) => new Set(days).size === days.length,
        message: "Working days must not contain duplicates.",
      },
    },
    holidays: {
      type: [holidaySchema],
      default: [],
      validate: {
        validator: (holidays) =>
          new Set(holidays.map((holiday) => holiday.date)).size === holidays.length,
        message: "Holiday dates must be unique.",
      },
    },
    timezone: {
      type: String,
      default: DEFAULT_SHOP_TIMEZONE,
      required: true,
      validate: {
        validator: (timezone) => {
          try {
            new Intl.DateTimeFormat("en-US", { timeZone: timezone });
            return true;
          } catch {
            return false;
          }
        },
        message: "Timezone must be a valid IANA timezone.",
      },
    },
    businessName: {
      type: String,
      trim: true,
      minlength: 1,
      maxlength: 120,
      default: "Dilshan Jewelers",
    },
    businessAddress: { type: String, trim: true, maxlength: 500, default: "" },
    businessPhone: { type: String, trim: true, maxlength: 40, default: "" },
    businessEmail: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 254,
      default: "",
      validate: {
        validator: (value) => !value || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
        message: "Business email is invalid.",
      },
    },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true },
);

module.exports = mongoose.model("ShopSettings", shopSettingsSchema);
