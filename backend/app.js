const cors = require("cors");
const express = require("express");

const authRoutes = require("./routes/authRoutes");
const customerRoutes = require("./routes/customerRoutes");
const collectorManagementRoutes = require("./routes/collectorManagementRoutes");
const collectorRoutes = require("./routes/collectorRoutes");
const healthRoutes = require("./routes/healthRoutes");
const installmentRoutes = require("./routes/installmentRoutes");
const loanRoutes = require("./routes/loanRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const paymentRoutes = require("./routes/paymentRoutes");
const reportRoutes = require("./routes/reportRoutes");
const settingsRoutes = require("./routes/settingsRoutes");
const { errorHandler, notFoundHandler } = require("./middleware/errorMiddleware");
const cookieParser = require("cookie-parser");
const { isAllowedClientOrigin } = require("./config/clientOrigins");

const app = express();

app.set("trust proxy", 1);

app.use(
  cors({
    origin: (origin, callback) =>
      callback(null, !origin || isAllowedClientOrigin(origin)),
    credentials: true,
  }),
);
app.use(express.json({ limit: "10kb" }));
app.use(cookieParser());

app.use("/api/health", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/customers", customerRoutes);
app.use("/api/collectors", collectorManagementRoutes);
app.use("/api/collector", collectorRoutes);
app.use("/api/loans", loanRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/installments", installmentRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/settings", settingsRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
