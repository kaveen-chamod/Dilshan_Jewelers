const assert = require("node:assert/strict");
const test = require("node:test");
const {
  addMonthsToDate,
  countWorkingDaysBetween,
  findNextWorkingDay,
  isHoliday,
  isWorkingDay,
} = require("../services/shopCalendar");

test("adds calendar months without shifting dates across month, year, and leap boundaries", () => {
  assert.equal(addMonthsToDate("2025-11-30", 3, { timezone: "UTC" }), "2026-02-28");
  assert.equal(addMonthsToDate("2023-11-30", 3, { timezone: "UTC" }), "2024-02-29");
  assert.equal(addMonthsToDate("2024-01-31", 1, { timezone: "UTC" }), "2024-02-29");
  assert.equal(addMonthsToDate("2024-02-29", 12, { timezone: "UTC" }), "2025-02-28");
});

test("treats holidays as closed days and returns the next configured working day", () => {
  const settings = {
    workingDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
    holidays: [{ date: "2026-01-05", name: "Holiday" }],
    timezone: "Asia/Colombo",
  };

  assert.equal(isHoliday("2026-01-05", settings), true);
  assert.equal(isWorkingDay("2026-01-05", settings), false);
  assert.equal(isWorkingDay("2026-01-06", settings), true);
  assert.equal(findNextWorkingDay("2026-01-02", settings), "2026-01-06");
  assert.equal(findNextWorkingDay("2026-01-05", settings, { includeStart: true }), "2026-01-06");
});

test("findNextWorkingDay includes the start only when explicitly requested", () => {
  const settings = { workingDays: ["MONDAY"], holidays: [], timezone: "UTC" };

  assert.equal(findNextWorkingDay("2026-01-05", settings), "2026-01-12");
  assert.equal(
    findNextWorkingDay("2026-01-05", settings, { includeStart: true }),
    "2026-01-05",
  );
});

test("working-day counting includes both endpoints and handles month and year boundaries", () => {
  const settings = {
    workingDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
    holidays: [{ date: "2026-01-01", name: "New Year" }],
    timezone: "UTC",
  };

  assert.equal(countWorkingDaysBetween("2025-12-31", "2026-01-02", settings), 2);
  assert.equal(countWorkingDaysBetween("2026-01-02", "2026-01-02", settings), 1);
  assert.equal(countWorkingDaysBetween("2026-01-03", "2026-01-04", settings), 0);
  assert.throws(
    () => countWorkingDaysBetween("2026-01-02", "2026-01-01", settings),
    RangeError,
  );
});

test("uses valid leap days and rejects impossible date-only values", () => {
  const settings = { workingDays: ["THURSDAY"], holidays: [], timezone: "UTC" };

  assert.equal(isWorkingDay("2024-02-29", settings), true);
  for (const invalidDate of ["2023-02-29", "2026-04-31", "2026-2-01", "0000-01-01"]) {
    assert.throws(() => isHoliday(invalidDate, settings));
  }
});

test("converts Date instants into the configured shop timezone without shifting date strings", () => {
  const settings = {
    workingDays: ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY"],
    holidays: [{ date: "2026-01-01", name: "New Year" }],
    timezone: "Asia/Colombo",
  };
  const instant = new Date("2025-12-31T20:00:00.000Z");

  assert.equal(isHoliday(instant, settings), true);
  assert.equal(isHoliday("2026-01-01", settings), true);
  assert.equal(isHoliday(new Date("2025-12-31T20:00:00.000Z"), {
    ...settings,
    timezone: "UTC",
  }), false);
});

test("requires configured working days to find the next day", () => {
  const settings = { workingDays: [], holidays: [], timezone: "UTC" };

  assert.equal(isWorkingDay("2026-01-05", settings), false);
  assert.throws(() => findNextWorkingDay("2026-01-05", settings), /No working days are configured/);
});
