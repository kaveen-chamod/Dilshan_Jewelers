const { matchedData } = require("express-validator");
const loanSettingsService = require("../services/loanSettings");
const shopSettingsService = require("../services/shopSettings");
const ApiError = require("../utils/ApiError");

const serializeSettings = (settings) => ({
  defaultInterestRateBps: settings.defaultInterestRateBps,
});

const getLoanSettings = async (req, res) => {
  const settings = await loanSettingsService.getOrCreateLoanSettings();
  res.status(200).json({ status: "ok", settings: serializeSettings(settings) });
};

const updateLoanSettings = async (req, res) => {
  const { defaultInterestRateBps } = matchedData(req, { locations: ["body"] });
  const settings = await loanSettingsService.updateDefaultInterestRate(
    defaultInterestRateBps,
  );
  res.status(200).json({ status: "ok", settings: serializeSettings(settings) });
};

const serializeShopSettings = (settings) => ({
  workingDays: settings.workingDays,
  holidays: settings.holidays.map((holiday) => ({
    id: holiday._id.toString(),
    date: holiday.date,
    name: holiday.name,
    ...(holiday.description === undefined
      ? {}
      : { description: holiday.description }),
  })),
  timezone: settings.timezone,
  businessName: settings.businessName || "Dilshan Jewelers",
  businessAddress: settings.businessAddress || "",
  businessPhone: settings.businessPhone || "",
  businessEmail: settings.businessEmail || "",
  updatedAt: settings.updatedAt,
});

const safeShopSettingsError = (error) => {
  if (error instanceof ApiError) {
    return error;
  }
  if (error?.name === "ValidationError" || error?.name === "CastError") {
    return new ApiError(400, "Shop settings are invalid.");
  }
  return new Error("Shop settings operation failed.");
};

const withShopSettingsErrors = (handler) => async (req, res, next) => {
  try {
    await handler(req, res);
  } catch (error) {
    next(safeShopSettingsError(error));
  }
};

const getShopSettings = withShopSettingsErrors(async (req, res) => {
  const settings = await shopSettingsService.getOrCreateShopSettings();
  res.status(200).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

const updateShopWorkingDays = withShopSettingsErrors(async (req, res) => {
  const { workingDays, timezone } = matchedData(req, { locations: ["body"] });
  const settings = await shopSettingsService.updateWorkingDays(
    workingDays,
    timezone,
    req.user._id,
  );
  res.status(200).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

const updateBusinessDetails = withShopSettingsErrors(async (req, res) => {
  const details = matchedData(req, { locations: ["body"] });
  const settings = await shopSettingsService.updateBusinessDetails(
    details,
    req.user._id,
  );
  res.status(200).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

const createShopHoliday = withShopSettingsErrors(async (req, res) => {
  const holiday = matchedData(req, { locations: ["body"] });
  const settings = await shopSettingsService.addHoliday(holiday, req.user._id);
  res.status(201).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

const editShopHoliday = withShopSettingsErrors(async (req, res) => {
  const { holidayId } = matchedData(req, { locations: ["params"] });
  const holiday = matchedData(req, { locations: ["body"] });
  const settings = await shopSettingsService.updateHoliday(
    holidayId,
    holiday,
    req.user._id,
  );
  res.status(200).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

const removeShopHoliday = withShopSettingsErrors(async (req, res) => {
  const { holidayId } = matchedData(req, { locations: ["params"] });
  const settings = await shopSettingsService.deleteHoliday(
    holidayId,
    req.user._id,
  );
  res.status(200).json({
    status: "ok",
    settings: serializeShopSettings(settings),
  });
});

module.exports = {
  createShopHoliday,
  editShopHoliday,
  getLoanSettings,
  getShopSettings,
  removeShopHoliday,
  updateBusinessDetails,
  updateLoanSettings,
  updateShopWorkingDays,
};
