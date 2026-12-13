const ShopSettings = require("../models/ShopSettings");
const ApiError = require("../utils/ApiError");
const { DEFAULT_SHOP_TIMEZONE } = require("../config/shopCalendar");

const SETTINGS_ID = "shop";

const getOrCreateShopSettings = async ({ session } = {}) => {
  try {
    const options = {
      returnDocument: "after",
      upsert: true,
      runValidators: true,
    };
    if (session) {
      options.session = session;
    }
    return await ShopSettings.findOneAndUpdate(
      { _id: SETTINGS_ID },
      {
        $setOnInsert: {
          workingDays: [],
          holidays: [],
          timezone: DEFAULT_SHOP_TIMEZONE,
        },
      },
      options,
    );
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }

    const query = ShopSettings.findById(SETTINGS_ID);
    if (session && typeof query.session === "function") {
      query.session(session);
    }
    const settings = await query;
    if (!settings) {
      throw error;
    }
    return settings;
  }
};

const updateWorkingDays = async (workingDays, timezone, updatedBy) => {
  await getOrCreateShopSettings();
  const set = { workingDays, updatedBy };
  if (timezone !== undefined) {
    set.timezone = timezone;
  }
  return ShopSettings.findOneAndUpdate(
    { _id: SETTINGS_ID },
    { $set: set },
    { returnDocument: "after", runValidators: true },
  );
};

const updateBusinessDetails = async (details, updatedBy) => {
  await getOrCreateShopSettings();
  return ShopSettings.findOneAndUpdate(
    { _id: SETTINGS_ID },
    { $set: { ...details, updatedBy } },
    { returnDocument: "after", runValidators: true },
  );
};

const addHoliday = async (holiday, updatedBy) => {
  await getOrCreateShopSettings();
  const settings = await ShopSettings.findOneAndUpdate(
    { _id: SETTINGS_ID, "holidays.date": { $ne: holiday.date } },
    {
      $push: { holidays: holiday },
      $set: { updatedBy },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!settings) {
    throw new ApiError(409, "A holiday already exists for this date.");
  }
  return settings;
};

const updateHoliday = async (holidayId, holiday, updatedBy) => {
  await getOrCreateShopSettings();
  const update = {
    $set: {
      "holidays.$.date": holiday.date,
      "holidays.$.name": holiday.name,
      updatedBy,
    },
  };
  if (holiday.description === undefined) {
    update.$unset = { "holidays.$.description": 1 };
  } else {
    update.$set["holidays.$.description"] = holiday.description;
  }

  const settings = await ShopSettings.findOneAndUpdate(
    {
      _id: SETTINGS_ID,
      $and: [
        { holidays: { $elemMatch: { _id: holidayId } } },
        {
          holidays: {
            $not: {
              $elemMatch: {
                date: holiday.date,
                _id: { $ne: holidayId },
              },
            },
          },
        },
      ],
    },
    update,
    { returnDocument: "after", runValidators: true },
  );

  if (settings) {
    return settings;
  }

  const current = await ShopSettings.findById(SETTINGS_ID);
  const holidayExists = current?.holidays?.some(
    (item) => item._id.toString() === holidayId,
  );
  if (!holidayExists) {
    throw new ApiError(404, "Holiday not found.");
  }
  if (current.holidays.some(
    (item) => item.date === holiday.date && item._id.toString() !== holidayId,
  )) {
    throw new ApiError(409, "A holiday already exists for this date.");
  }
  throw new ApiError(404, "Holiday not found.");
};

const deleteHoliday = async (holidayId, updatedBy) => {
  await getOrCreateShopSettings();
  const settings = await ShopSettings.findOneAndUpdate(
    { _id: SETTINGS_ID, "holidays._id": holidayId },
    {
      $pull: { holidays: { _id: holidayId } },
      $set: { updatedBy },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!settings) {
    throw new ApiError(404, "Holiday not found.");
  }
  return settings;
};

module.exports = {
  addHoliday,
  deleteHoliday,
  getOrCreateShopSettings,
  updateBusinessDetails,
  updateHoliday,
  updateWorkingDays,
};
