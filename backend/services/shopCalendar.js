const { DEFAULT_SHOP_TIMEZONE } = require("../config/shopCalendar");
const { isValidDateOnly } = require("../utils/dateOnly");
const WEEKDAY_NAMES = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

const isValidCivilDate = (year, month, day) => {
  if (
    !Number.isInteger(year) ||
    year < 1 ||
    year > 9999 ||
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12
  ) {
    return false;
  }
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1];
  return Number.isInteger(day) && day >= 1 && day <= daysInMonth;
};

const formatCivilDate = (year, month, day) =>
  `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;

const parseDateOnly = (value) => {
  if (!isValidDateOnly(value)) {
    throw new TypeError("Date must be a valid YYYY-MM-DD string or Date.");
  }
  const [year, month, day] = value.split("-").map(Number);
  if (!isValidCivilDate(year, month, day)) {
    throw new RangeError("Date is not a valid calendar date.");
  }
  return { year, month, day };
};

const getTimezone = (settings) =>
  settings?.timezone || DEFAULT_SHOP_TIMEZONE;

const getCivilDate = (date, settings) => {
  if (typeof date === "string") {
    return parseDateOnly(date);
  }
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError("Date must be a valid YYYY-MM-DD string or Date.");
  }

  let parts;
  try {
    parts = new Intl.DateTimeFormat("en-US", {
      timeZone: getTimezone(settings),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
  } catch {
    throw new RangeError("Settings contain an invalid timezone.");
  }
  const values = Object.fromEntries(
    parts
      .filter(({ type }) => ["year", "month", "day"].includes(type))
      .map(({ type, value }) => [type, Number(value)]),
  );
  if (!isValidCivilDate(values.year, values.month, values.day)) {
    throw new RangeError("Date is outside the supported calendar range.");
  }
  return values;
};

const dateKey = (date, settings) => {
  const { year, month, day } = getCivilDate(date, settings);
  return formatCivilDate(year, month, day);
};

const dateFromKey = (key) => parseDateOnly(key);

const addMonthsToDate = (date, months, settings) => {
  if (!Number.isSafeInteger(months)) {
    throw new TypeError("Months must be a whole number.");
  }
  const civilDate = getCivilDate(date, settings);
  const monthIndex = civilDate.year * 12 + civilDate.month - 1 + months;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  if (year < 1 || year > 9999) {
    throw new RangeError("Date is outside the supported calendar range.");
  }
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [
    31,
    leapYear ? 29 : 28,
    31,
    30,
    31,
    30,
    31,
    31,
    30,
    31,
    30,
    31,
  ][month - 1];
  return formatCivilDate(year, month, Math.min(civilDate.day, daysInMonth));
};

const shiftCivilDate = (date, amount) => {
  const next = new Date(0);
  next.setUTCFullYear(date.year, date.month - 1, date.day + amount);
  next.setUTCHours(0, 0, 0, 0);
  const shifted = {
    year: next.getUTCFullYear(),
    month: next.getUTCMonth() + 1,
    day: next.getUTCDate(),
  };
  if (!isValidCivilDate(shifted.year, shifted.month, shifted.day)) {
    throw new RangeError("Date is outside the supported calendar range.");
  }
  return shifted;
};

const weekdayFor = (date) => {
  const midnight = new Date(0);
  midnight.setUTCFullYear(date.year, date.month - 1, date.day);
  midnight.setUTCHours(0, 0, 0, 0);
  return WEEKDAY_NAMES[midnight.getUTCDay()];
};

const holidaysFor = (settings) => settings?.holidays || [];

const isHoliday = (date, settings) => {
  const key = dateKey(date, settings);
  return holidaysFor(settings).some((holiday) => holiday.date === key);
};

const isWorkingDay = (date, settings) => {
  const key = dateKey(date, settings);
  const civilDate = dateFromKey(key);
  return (
    (settings?.workingDays || []).includes(weekdayFor(civilDate)) &&
    !holidaysFor(settings).some((holiday) => holiday.date === key)
  );
};

// Exclusive by default; pass { includeStart: true } to test the input date first.
const findNextWorkingDay = (date, settings, options = {}) => {
  if (!Array.isArray(settings?.workingDays) || settings.workingDays.length === 0) {
    throw new RangeError("No working days are configured.");
  }
  let civilDate = getCivilDate(date, settings);
  if (!options.includeStart) {
    civilDate = shiftCivilDate(civilDate, 1);
  }
  while (true) {
    const key = formatCivilDate(civilDate.year, civilDate.month, civilDate.day);
    if (
      settings.workingDays.includes(weekdayFor(civilDate)) &&
      !holidaysFor(settings).some((holiday) => holiday.date === key)
    ) {
      return key;
    }
    civilDate = shiftCivilDate(civilDate, 1);
  }
};

// Counts working days on both endpoints (inclusive).
const countWorkingDaysBetween = (start, end, settings) => {
  let current = getCivilDate(start, settings);
  const finish = getCivilDate(end, settings);
  const currentKey = formatCivilDate(current.year, current.month, current.day);
  const finishKey = formatCivilDate(finish.year, finish.month, finish.day);
  if (currentKey > finishKey) {
    throw new RangeError("Start date must not be after end date.");
  }

  let count = 0;
  while (true) {
    const key = formatCivilDate(current.year, current.month, current.day);
    if (isWorkingDay(key, settings)) {
      count += 1;
    }
    if (key === finishKey) {
      return count;
    }
    current = shiftCivilDate(current, 1);
  }
};

module.exports = {
  addMonthsToDate,
  countWorkingDaysBetween,
  dateKey,
  findNextWorkingDay,
  isHoliday,
  isWorkingDay,
};
