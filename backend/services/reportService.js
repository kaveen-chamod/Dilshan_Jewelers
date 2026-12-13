const Customer = require("../models/Customer");
const Installment = require("../models/Installment");
const Loan = require("../models/Loan");
const Payment = require("../models/Payment");
const User = require("../models/User");
const mongoose = require("mongoose");
const { dateKey } = require("./shopCalendar");
const shopSettingsService = require("./shopSettings");

const safeCents = (value) => {
  const cents = Number(value || 0);
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError("Report total exceeds the supported integer-cent range.");
  }
  return cents;
};

const paymentFilter = ({ dateStart, dateEnd, collectorId, paymentMethod }) => {
  const filter = {};
  if (dateStart || dateEnd) {
    filter.paymentDate = {};
    if (dateStart) filter.paymentDate.$gte = dateStart;
    if (dateEnd) filter.paymentDate.$lte = dateEnd;
  }
  if (collectorId) filter.collector = new mongoose.Types.ObjectId(collectorId);
  if (paymentMethod) filter.paymentMethod = paymentMethod;
  return filter;
};

const paymentTotals = async (filter) => {
  const [result = {}] = await Payment.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        amountCents: { $sum: "$amountCents" },
        paymentCount: { $sum: 1 },
        customers: { $addToSet: "$customer" },
      },
    },
  ]);
  return {
    amountCents: safeCents(result.amountCents),
    paymentCount: result.paymentCount || 0,
    customerCount: result.customers?.length || 0,
  };
};

const groupedPaymentTotals = async (filter, field) => {
  const groups = await Payment.aggregate([
    { $match: filter },
    {
      $group: {
        _id: `$${field}`,
        amountCents: { $sum: "$amountCents" },
        paymentCount: { $sum: 1 },
      },
    },
    { $sort: { amountCents: -1, _id: 1 } },
  ]);
  return groups;
};

const withCollectorNames = async (groups) => {
  const ids = groups.map((group) => group._id).filter(Boolean);
  const users = ids.length
    ? await User.find({ _id: { $in: ids } }).select("_id name").lean()
    : [];
  const names = new Map(users.map((user) => [user._id.toString(), user.name]));
  return groups.map((group) => ({
    collectorId: group._id?.toString() || null,
    collectorName: names.get(group._id?.toString()) || "Admin / unassigned",
    amountCents: safeCents(group.amountCents),
    paymentCount: group.paymentCount,
  }));
};

const installmentBalance = async (match, collectorId) => {
  const pipeline = [
    { $match: { ...match, outstandingAmountCents: { $gt: 0 } } },
  ];
  if (collectorId) {
    pipeline.push(
      {
        $lookup: {
          from: Customer.collection.name,
          localField: "customer",
          foreignField: "_id",
          as: "customer",
        },
      },
      { $unwind: "$customer" },
      {
        $match: {
          "customer.assignedCollector": new mongoose.Types.ObjectId(collectorId),
          "customer.isActive": true,
        },
      },
    );
  }
  pipeline.push(
    {
      $group: {
        _id: null,
        amountCents: { $sum: "$outstandingAmountCents" },
        installmentCount: { $sum: 1 },
      },
    },
  );
  const [result = {}] = await Installment.aggregate(pipeline);
  return {
    amountCents: safeCents(result.amountCents),
    installmentCount: result.installmentCount || 0,
  };
};

const getDailyReport = async (filters) => {
  const shop = await shopSettingsService.getOrCreateShopSettings();
  const date = filters.date || dateKey(new Date(), shop);
  const payments = paymentFilter({
    dateStart: date,
    dateEnd: date,
    collectorId: filters.collectorId,
    paymentMethod: filters.paymentMethod,
  });
  const [totals, methodGroups, collectorGroups, scheduled, overdue] =
    await Promise.all([
      paymentTotals(payments),
      groupedPaymentTotals(payments, "paymentMethod"),
      groupedPaymentTotals(payments, "collector"),
      installmentBalance({ dueDate: date }, filters.collectorId),
      installmentBalance({ dueDate: { $lt: date } }, filters.collectorId),
    ]);
  return {
    reportType: "daily",
    date,
    ...totals,
    paymentMethods: methodGroups.map((group) => ({
      paymentMethod: group._id,
      amountCents: safeCents(group.amountCents),
      paymentCount: group.paymentCount,
    })),
    collectors: await withCollectorNames(collectorGroups),
    outstandingScheduledAmountCents: scheduled.amountCents,
    outstandingScheduledInstallmentCount: scheduled.installmentCount,
    overdueAmountCents: overdue.amountCents,
    overdueInstallmentCount: overdue.installmentCount,
  };
};

const getMonthlyReport = async (filters) => {
  const shop = await shopSettingsService.getOrCreateShopSettings();
  const currentDate = dateKey(new Date(), shop);
  const month = filters.month || currentDate.slice(0, 7);
  const weeklyStartDate = new Date(`${currentDate}T00:00:00.000Z`);
  weeklyStartDate.setUTCDate(weeklyStartDate.getUTCDate() - 6);
  const weeklyStart = weeklyStartDate.toISOString().slice(0, 10);
  const [year, monthNumber] = month.split("-").map(Number);
  const start = `${month}-01`;
  const nextMonthDate = new Date(Date.UTC(year, monthNumber, 1));
  const endExclusive = `${nextMonthDate.getUTCFullYear()}-${String(
    nextMonthDate.getUTCMonth() + 1,
  ).padStart(2, "0")}-01`;
  const end = new Date(Date.UTC(year, monthNumber, 0)).toISOString().slice(0, 10);
  const payments = paymentFilter({
    dateStart: start,
    dateEnd: end,
    collectorId: filters.collectorId,
    paymentMethod: filters.paymentMethod,
  });
  const weeklyPayments = paymentFilter({
    dateStart: weeklyStart,
    dateEnd: currentDate,
    collectorId: filters.collectorId,
    paymentMethod: filters.paymentMethod,
  });
  const [totals, methods, collectors, daily, weekly, scheduled, overdue] =
    await Promise.all([
      paymentTotals(payments),
      groupedPaymentTotals(payments, "paymentMethod"),
      groupedPaymentTotals(payments, "collector"),
      Payment.aggregate([
        { $match: payments },
        {
          $group: {
            _id: "$paymentDate",
            amountCents: { $sum: "$amountCents" },
            paymentCount: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Payment.aggregate([
        { $match: weeklyPayments },
        {
          $group: {
            _id: "$paymentDate",
            amountCents: { $sum: "$amountCents" },
            paymentCount: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      installmentBalance(
        { dueDate: { $gte: start, $lt: endExclusive } },
        filters.collectorId,
      ),
      installmentBalance(
        { dueDate: { $lt: currentDate } },
        filters.collectorId,
      ),
    ]);
  return {
    reportType: "monthly",
    month,
    date: currentDate,
    ...totals,
    dailyBreakdown: daily.map((item) => ({
      date: item._id,
      amountCents: safeCents(item.amountCents),
      paymentCount: item.paymentCount,
    })),
    weeklyBreakdown: weekly.map((item) => ({
      date: item._id,
      amountCents: safeCents(item.amountCents),
      paymentCount: item.paymentCount,
    })),
    paymentMethods: methods.map((group) => ({
      paymentMethod: group._id,
      amountCents: safeCents(group.amountCents),
      paymentCount: group.paymentCount,
    })),
    collectors: await withCollectorNames(collectors),
    outstandingScheduledAmountCents: scheduled.amountCents,
    outstandingScheduledInstallmentCount: scheduled.installmentCount,
    overdueAmountCents: overdue.amountCents,
    overdueInstallmentCount: overdue.installmentCount,
  };
};

const dateOnlyStartInTimezone = (date, timezone) => {
  const [year, month, day] = date.split("-").map(Number);
  const targetCivilTime = Date.UTC(year, month - 1, day);
  let instant = targetCivilTime;
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(
      formatter
        .formatToParts(new Date(instant))
        .filter((part) => part.type !== "literal")
        .map(({ type, value }) => [type, Number(value)]),
    );
    const representedCivilTime = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const correction = targetCivilTime - representedCivilTime;
    instant += correction;
    if (correction === 0) break;
  }
  return new Date(instant);
};

const nextDateOnly = (date) => {
  const next = new Date(`${date}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
};

const dateRange = (filters, field, timezone) => {
  const match = {};
  if (filters.fromDate || filters.toDate) {
    match[field] = {};
    if (filters.fromDate) {
      match[field].$gte =
        field === "createdAt"
          ? dateOnlyStartInTimezone(filters.fromDate, timezone)
          : filters.fromDate;
    }
    if (filters.toDate) {
      if (field === "createdAt") {
        match[field].$lt = dateOnlyStartInTimezone(
          nextDateOnly(filters.toDate),
          timezone,
        );
      } else {
        match[field].$lte = filters.toDate;
      }
    }
  }
  return match;
};

const getLoanReport = async (filters) => {
  const shop = await shopSettingsService.getOrCreateShopSettings();
  const match = {
    ...dateRange(filters, "createdAt", shop.timezone),
    ...(filters.loanStatus ? { status: filters.loanStatus } : {}),
  };
  const paymentPeriodConditions = [];
  if (filters.fromDate) {
    paymentPeriodConditions.push({
      $gte: ["$paymentDate", filters.fromDate],
    });
  }
  if (filters.toDate) {
    paymentPeriodConditions.push({
      $lte: ["$paymentDate", filters.toDate],
    });
  }
  const paymentInPeriod =
    paymentPeriodConditions.length === 0
      ? true
      : paymentPeriodConditions.length === 1
        ? paymentPeriodConditions[0]
        : { $and: paymentPeriodConditions };
  const [summary = {}] = await Loan.aggregate([
    { $match: match },
    {
      $lookup: {
        from: Payment.collection.name,
        let: { loanId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: ["$loan", "$$loanId"] } } },
          {
            $group: {
              _id: null,
              allTimeCents: { $sum: "$amountCents" },
              selectedPeriodCents: {
                $sum: {
                  $cond: [paymentInPeriod, "$amountCents", 0],
                },
              },
            },
          },
        ],
        as: "paymentTotals",
      },
    },
    {
      $addFields: {
        collectedCents: {
          $ifNull: [{ $first: "$paymentTotals.selectedPeriodCents" }, 0],
        },
        remainingCents: {
          $subtract: [
            "$totalRepaymentCents",
            { $ifNull: [{ $first: "$paymentTotals.allTimeCents" }, 0] },
          ],
        },
      },
    },
    {
      $group: {
        _id: null,
        totalLoans: { $sum: 1 },
        pendingApprovals: {
          $sum: { $cond: [{ $eq: ["$status", "PENDING"] }, 1, 0] },
        },
        approvedLoans: {
          $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, 1, 0] },
        },
        rejectedLoans: {
          $sum: { $cond: [{ $eq: ["$status", "REJECTED"] }, 1, 0] },
        },
        principalIssuedCents: {
          $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, "$principalCents", 0] },
        },
        expectedRepaymentCents: {
          $sum: {
            $cond: [{ $eq: ["$status", "APPROVED"] }, "$totalRepaymentCents", 0],
          },
        },
        collectedCents: {
          $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, "$collectedCents", 0] },
        },
        remainingBalanceCents: {
          $sum: { $cond: [{ $eq: ["$status", "APPROVED"] }, "$remainingCents", 0] },
        },
      },
    },
  ]);
  return {
    reportType: "loans",
    filters: {
      fromDate: filters.fromDate || null,
      toDate: filters.toDate || null,
      loanStatus: filters.loanStatus || "all",
    },
    totalLoans: summary.totalLoans || 0,
    pendingApprovals: summary.pendingApprovals || 0,
    approvedLoans: summary.approvedLoans || 0,
    rejectedLoans: summary.rejectedLoans || 0,
    principalIssuedCents: safeCents(summary.principalIssuedCents),
    expectedRepaymentCents: safeCents(summary.expectedRepaymentCents),
    collectedCents: safeCents(summary.collectedCents),
    remainingBalanceCents: safeCents(summary.remainingBalanceCents),
  };
};

const getOverdueReport = async (filters) => {
  const shop = await shopSettingsService.getOrCreateShopSettings();
  const today = filters.date || dateKey(new Date(), shop);
  const match = {
    dueDate: { $lt: today },
    outstandingAmountCents: { $gt: 0 },
  };
  const pipeline = [
    { $match: match },
    {
      $group: {
        _id: { customer: "$customer", loan: "$loan" },
        installmentCount: { $sum: 1 },
        overdueAmountCents: { $sum: "$outstandingAmountCents" },
        oldestOverdueDate: { $min: "$dueDate" },
      },
    },
    {
      $lookup: {
        from: Customer.collection.name,
        localField: "_id.customer",
        foreignField: "_id",
        as: "customer",
      },
    },
    { $unwind: "$customer" },
    ...(filters.collectorId
    ? [{ $match: { "customer.assignedCollector": new mongoose.Types.ObjectId(filters.collectorId) } }]
      : []),
    {
      $lookup: {
        from: Loan.collection.name,
        localField: "_id.loan",
        foreignField: "_id",
        as: "loan",
      },
    },
    { $unwind: "$loan" },
    {
      $lookup: {
        from: User.collection.name,
        localField: "customer.assignedCollector",
        foreignField: "_id",
        as: "collector",
      },
    },
    { $unwind: { path: "$collector", preserveNullAndEmptyArrays: true } },
    { $sort: { oldestOverdueDate: 1, "customer.fullName": 1 } },
    {
      $facet: {
        rows: [
          { $skip: ((filters.page || 1) - 1) * (filters.limit || 50) },
          { $limit: filters.limit || 50 },
          {
            $project: {
              _id: 0,
              customerId: "$customer._id",
              customerName: "$customer.fullName",
              customerPhone: "$customer.phone",
              loanId: "$loan._id",
              installmentCount: 1,
              overdueAmountCents: 1,
              oldestOverdueDate: 1,
              collectorId: "$collector._id",
              collectorName: "$collector.name",
            },
          },
        ],
        summary: [
          {
            $group: {
              _id: null,
              rowCount: { $sum: 1 },
              overdueAmountCents: { $sum: "$overdueAmountCents" },
              installmentCount: { $sum: "$installmentCount" },
            },
          },
        ],
      },
    },
  ];
  const [result = { rows: [], summary: [] }] = await Installment.aggregate(pipeline);
  const summary = result.summary[0] || {};
  return {
    reportType: "overdue",
    date: today,
    rows: result.rows.map((row) => ({
      ...row,
      customerId: row.customerId.toString(),
      loanReference: row.loanId.toString(),
      loanId: row.loanId.toString(),
      collectorId: row.collectorId?.toString() || null,
      overdueAmountCents: safeCents(row.overdueAmountCents),
    })),
    overdueAmountCents: safeCents(summary.overdueAmountCents),
    installmentCount: summary.installmentCount || 0,
    totalCount: summary.rowCount || 0,
    pagination: {
      page: filters.page || 1,
      limit: filters.limit || 50,
      totalCount: summary.rowCount || 0,
      totalPages: Math.ceil((summary.rowCount || 0) / (filters.limit || 50)),
    },
  };
};

const getCollectorReport = async (filters) => {
  const shop = await shopSettingsService.getOrCreateShopSettings();
  const today = dateKey(new Date(), shop);
  const month = filters.month || today.slice(0, 7);
  const monthStart = `${month}-01`;
  const next = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 1));
  const monthEnd = next.toISOString().slice(0, 10);
  const userFilter = { role: "collector" };
  if (filters.collectorId) userFilter._id = filters.collectorId;
  const collectors = await User.find(userFilter).select("_id name isActive").lean();
  const ids = collectors.map(({ _id }) => _id);
  if (!ids.length) {
    return { reportType: "collectors", month, date: today, rows: [] };
  }
  const [assignedGroups, paymentGroups, balanceGroups] = await Promise.all([
    Customer.aggregate([
      { $match: { assignedCollector: { $in: ids }, isActive: true } },
      { $group: { _id: "$assignedCollector", assignedCustomersCount: { $sum: 1 } } },
    ]),
    Payment.aggregate([
      { $match: { collector: { $in: ids } } },
      {
        $group: {
          _id: "$collector",
          totalCollectedCents: { $sum: "$amountCents" },
          successfulPayments: { $sum: 1 },
          todaysCollectionCents: {
            $sum: { $cond: [{ $eq: ["$paymentDate", today] }, "$amountCents", 0] },
          },
          monthlyCollectionCents: {
            $sum: {
              $cond: [
                { $and: [{ $gte: ["$paymentDate", monthStart] }, { $lt: ["$paymentDate", monthEnd] }] },
                "$amountCents",
                0,
              ],
            },
          },
        },
      },
    ]),
    Installment.aggregate([
      { $match: { outstandingAmountCents: { $gt: 0 } } },
      {
        $lookup: {
          from: Customer.collection.name,
          localField: "customer",
          foreignField: "_id",
          as: "customer",
        },
      },
      { $unwind: "$customer" },
      { $match: { "customer.assignedCollector": { $in: ids }, "customer.isActive": true } },
      {
        $group: {
          _id: "$customer.assignedCollector",
          outstandingAssignedCents: { $sum: "$outstandingAmountCents" },
        },
      },
    ]),
  ]);
  const byCollector = (groups) =>
    new Map(groups.map((group) => [group._id.toString(), group]));
  const assignedById = byCollector(assignedGroups);
  const paymentsById = byCollector(paymentGroups);
  const balanceById = byCollector(balanceGroups);
  return {
    reportType: "collectors",
    month,
    date: today,
    rows: collectors.map((collector) => {
      const id = collector._id.toString();
      const assigned = assignedById.get(id) || {};
      const payment = paymentsById.get(id) || {};
      const balance = balanceById.get(id) || {};
      return {
        collectorId: id,
        collectorName: collector.name,
        isActive: collector.isActive,
        assignedCustomersCount: assigned.assignedCustomersCount || 0,
        totalCollectedCents: safeCents(payment.totalCollectedCents),
        successfulPayments: payment.successfulPayments || 0,
        todaysCollectionCents: safeCents(payment.todaysCollectionCents),
        monthlyCollectionCents: safeCents(payment.monthlyCollectionCents),
        outstandingAssignedCents: safeCents(balance.outstandingAssignedCents),
      };
    }),
  };
};

module.exports = {
  getCollectorReport,
  getDailyReport,
  getLoanReport,
  getMonthlyReport,
  getOverdueReport,
};
