const { matchedData } = require("express-validator");
const ShopSettings = require("../models/ShopSettings");
const ApiError = require("../utils/ApiError");
const reportService = require("../services/reportService");
const { formatLkr, renderReportPdf } = require("../services/pdfService");

const REPORTS = {
  daily: reportService.getDailyReport,
  monthly: reportService.getMonthlyReport,
  loans: reportService.getLoanReport,
  overdue: reportService.getOverdueReport,
  collectors: reportService.getCollectorReport,
};

const reportFilters = (req) => {
  const filters = matchedData(req, { locations: ["query"] });
  if (
    filters.fromDate &&
    filters.toDate &&
    filters.fromDate > filters.toDate
  ) {
    throw new ApiError(400, "From date must not be after to date.");
  }
  return filters;
};

const getReportData = (type, filters) => {
  const getReport = REPORTS[type];
  if (!getReport) throw new ApiError(404, "Report not found.");
  return getReport(filters);
};

const getReport = async (req, res) => {
  const filters = reportFilters(req);
  const report = await getReportData(req.params.type, filters);
  res.status(200).json({ status: "ok", report });
};

const reportPresentation = (type, report) => {
  if (type === "daily") {
    return {
      title: "Daily Collection Report",
      subtitle: `Collection date: ${report.date}`,
      summaries: [
        { label: "Amount actually collected", value: formatLkr(report.amountCents) },
        { label: "Payments", value: report.paymentCount },
        { label: "Customers who paid", value: report.customerCount },
        { label: "Outstanding scheduled amount", value: formatLkr(report.outstandingScheduledAmountCents) },
        { label: "Overdue installment balance", value: formatLkr(report.overdueAmountCents) },
      ],
      columns: [
        { key: "category", label: "Category" },
        { key: "count", label: "Payments" },
        { key: "amount", label: "Amount" },
      ],
      rows: [
        ...report.paymentMethods.map((item) => ({
          category: `Method: ${item.paymentMethod}`,
          count: item.paymentCount,
          amount: formatLkr(item.amountCents),
        })),
        ...report.collectors.map((item) => ({
          category: `Collector: ${item.collectorName}`,
          count: item.paymentCount,
          amount: formatLkr(item.amountCents),
        })),
      ],
    };
  }
  if (type === "monthly") {
    return {
      title: "Monthly Collection Report",
      subtitle: `Month: ${report.month}`,
      summaries: [
        { label: "Amount actually collected", value: formatLkr(report.amountCents) },
        { label: "Payments", value: report.paymentCount },
        { label: "Customers who paid", value: report.customerCount },
        { label: "Outstanding scheduled amount", value: formatLkr(report.outstandingScheduledAmountCents) },
        { label: "Overdue installment balance", value: formatLkr(report.overdueAmountCents) },
      ],
      columns: [
        { key: "category", label: "Date / group" },
        { key: "count", label: "Payments" },
        { key: "amount", label: "Amount" },
      ],
      rows: [
        ...report.dailyBreakdown.map((item) => ({
          category: item.date,
          count: item.paymentCount,
          amount: formatLkr(item.amountCents),
        })),
        ...report.collectors.map((item) => ({
          category: `Collector: ${item.collectorName}`,
          count: item.paymentCount,
          amount: formatLkr(item.amountCents),
        })),
        ...report.paymentMethods.map((item) => ({
          category: `Method: ${item.paymentMethod}`,
          count: item.paymentCount,
          amount: formatLkr(item.amountCents),
        })),
      ],
    };
  }
  if (type === "loans") {
    return {
      title: "Loan Report",
      subtitle: `Loan status filter: ${report.filters.loanStatus}`,
      summaries: [
        { label: "Total loans", value: report.totalLoans },
        { label: "Pending approvals", value: report.pendingApprovals },
        { label: "Approved loans", value: report.approvedLoans },
        { label: "Rejected loans", value: report.rejectedLoans },
        { label: "Principal issued", value: formatLkr(report.principalIssuedCents) },
        { label: "Expected repayment", value: formatLkr(report.expectedRepaymentCents) },
        { label: "Collected in selected period", value: formatLkr(report.collectedCents) },
        { label: "Current remaining loan balance", value: formatLkr(report.remainingBalanceCents) },
      ],
      columns: [{ key: "metric", label: "Metric" }, { key: "value", label: "Value" }],
      rows: [],
    };
  }
  if (type === "overdue") {
    return {
      title: "Overdue Installment Report",
      subtitle: `Overdue as of ${report.date}`,
      summaries: [
        { label: "Overdue installment count", value: report.installmentCount },
        { label: "Total overdue balance", value: formatLkr(report.overdueAmountCents) },
      ],
      columns: [
        { key: "customer", label: "Customer / phone" },
        { key: "loan", label: "Loan" },
        { key: "count", label: "Installments" },
        { key: "amount", label: "Overdue" },
        { key: "oldest", label: "Oldest due" },
        { key: "collector", label: "Collector" },
      ],
      rows: report.rows.map((item) => ({
        customer: `${item.customerName} / ${item.customerPhone}`,
        loan: item.loanReference,
        count: item.installmentCount,
        amount: formatLkr(item.overdueAmountCents),
        oldest: item.oldestOverdueDate,
        collector: item.collectorName || "Unassigned",
      })),
    };
  }
  return {
    title: "Collector Performance Report",
    subtitle: `Month: ${report.month}; daily totals as of ${report.date}`,
    columns: [
      { key: "collector", label: "Collector" },
      { key: "customers", label: "Assigned customers" },
      { key: "payments", label: "Payments" },
      { key: "total", label: "Total collected" },
      { key: "today", label: "Today" },
      { key: "monthly", label: "Month" },
      { key: "outstanding", label: "Assigned outstanding" },
    ],
    rows: report.rows.map((item) => ({
      collector: item.collectorName,
      customers: item.assignedCustomersCount,
      payments: item.successfulPayments,
      total: formatLkr(item.totalCollectedCents),
      today: formatLkr(item.todaysCollectionCents),
      monthly: formatLkr(item.monthlyCollectionCents),
      outstanding: formatLkr(item.outstandingAssignedCents),
    })),
  };
};

const downloadReportPdf = async (req, res) => {
  const type = req.params.type;
  const filters = reportFilters(req);
  if (type === "overdue") {
    filters.page = 1;
    filters.limit = 1000;
  }
  const report = await getReportData(type, filters);
  const presentation = reportPresentation(type, report);
  const settings = await ShopSettings.findById("shop");
  const pdf = await renderReportPdf({ ...presentation, settings });
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": `attachment; filename="${type}-report.pdf"`,
    "Cache-Control": "private, no-store",
    "Content-Length": pdf.length,
  });
  res.status(200).send(pdf);
};

module.exports = { downloadReportPdf, getReport };
