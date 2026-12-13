const { matchedData } = require("express-validator");
const NotificationOutbox = require("../models/NotificationOutbox");
const ApiError = require("../utils/ApiError");
const { dispatchNotification } = require("../services/notificationService");

const listNotifications = async (req, res) => {
  const filters = matchedData(req, { locations: ["query"] });
  const filter = {};
  if (filters.status) filter.status = filters.status;
  if (filters.type) filter.type = filters.type;
  const page = filters.page || 1;
  const limit = filters.limit || 20;
  const [notifications, totalCount] = await Promise.all([
    NotificationOutbox.find(filter)
      .select("type customer status attempts lastFailureReason leaseExpiresAt createdAt sentAt updatedAt")
      .populate("customer", "_id fullName")
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    NotificationOutbox.countDocuments(filter),
  ]);
  res.status(200).json({
    status: "ok",
    notifications: notifications.map((item) => ({
      id: item._id.toString(),
      type: item.type,
      customer: item.customer
        ? { id: item.customer._id.toString(), fullName: item.customer.fullName }
        : null,
      deliveryStatus: item.status,
      attempts: item.attempts,
      lastFailureReason: item.lastFailureReason,
      leaseExpiresAt: item.leaseExpiresAt,
      createdAt: item.createdAt,
      sentAt: item.sentAt,
      updatedAt: item.updatedAt,
    })),
    pagination: {
      page,
      limit,
      totalCount,
      totalPages: Math.ceil(totalCount / limit),
    },
  });
};

const retryNotification = async (req, res) => {
  const notification = await NotificationOutbox.findById(req.params.id)
    .select("status leaseExpiresAt");
  if (!notification) throw new ApiError(404, "Notification not found.");
  if (
    notification.status === "SENT" ||
    (notification.status === "PROCESSING" &&
      notification.leaseExpiresAt > new Date())
  ) {
    throw new ApiError(409, "Only pending or failed notifications can be retried.");
  }
  const result = await dispatchNotification(notification._id);
  res.status(200).json({
    status: "ok",
    notification: {
      deliveryStatus: result?.status || "PENDING",
      attempts: result?.attempts || 0,
      lastFailureReason: result?.lastFailureReason || null,
      sentAt: result?.sentAt || null,
    },
  });
};

module.exports = { listNotifications, retryNotification };
