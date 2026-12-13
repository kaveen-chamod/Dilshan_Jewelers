const PDFDocument = require("pdfkit");
const { dateKey } = require("./shopCalendar");

const formatLkr = (cents) => {
  if (!Number.isSafeInteger(cents)) {
    throw new TypeError("PDF money values must be safe integer cents.");
  }
  const amount = BigInt(cents);
  const rupees = amount / 100n;
  const remainder = (amount % 100n).toString().padStart(2, "0");
  return `LKR ${new Intl.NumberFormat("en-LK").format(Number(rupees))}.${remainder}`;
};

const collectPdf = (draw) =>
  new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: "A4", margin: 48 });
    const chunks = [];
    document.on("data", (chunk) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
    try {
      draw(document);
      document.end();
    } catch (error) {
      reject(error);
    }
  });

const businessHeading = (document, settings) => {
  document
    .font("Helvetica-Bold")
    .fontSize(18)
    .text(settings?.businessName || "Dilshan Jewelers", { align: "center" });
  document.moveDown(0.25).font("Helvetica").fontSize(9);
  const details = [
    settings?.businessAddress,
    settings?.businessPhone,
    settings?.businessEmail,
  ].filter(Boolean);
  if (details.length) document.text(details.join(" | "), { align: "center" });
  document.moveDown();
  document.moveTo(48, document.y).lineTo(547, document.y).stroke();
  document.moveDown();
};

const heading = (document, text) => {
  document.font("Helvetica-Bold").fontSize(15).text(text);
  document.moveDown(0.5).font("Helvetica").fontSize(10);
};

const detail = (document, label, value) => {
  document.font("Helvetica-Bold").text(`${label}: `, { continued: true });
  document.font("Helvetica").text(value == null ? "—" : String(value));
};

const renderLoanAgreement = ({ loan, customer, installments, settings }) =>
  collectPdf((document) => {
    businessHeading(document, settings);
    heading(document, "LOAN AGREEMENT");
    detail(document, "Agreement number", `DJ-AGR-${loan._id}`);
    detail(document, "Loan reference", loan._id.toString());
    detail(document, "Customer", customer.fullName);
    detail(document, "NIC", customer.nic);
    detail(document, "Phone", customer.phone);
    detail(document, "Principal", formatLkr(loan.principalCents));
    detail(document, "Applied monthly interest rate", `${(loan.interestRateBps / 100).toFixed(2)}%`);
    detail(document, "Interest method", "Flat monthly interest, calculated from the approved loan snapshot");
    detail(document, "Duration", `${loan.durationMonths} months`);
    detail(document, "Total interest", formatLkr(loan.interestCents));
    detail(document, "Total repayment", formatLkr(loan.totalRepaymentCents));
    detail(
      document,
      "Base daily installment amount",
      formatLkr(Math.floor(loan.totalRepaymentCents / installments.length)),
    );
    detail(
      document,
      "Approval date",
      loan.decidedAt ? dateKey(new Date(loan.decidedAt), settings) : "Not recorded",
    );
    document.moveDown();
    heading(document, "Collection schedule");
    document.text(
      `${installments.length} scheduled working-day installments. Dates follow the shop calendar and exclude configured holidays.`,
    );
    document.moveDown(0.5);
    installments.forEach((installment) => {
      document.text(
        `#${installment.installmentNumber}  ${installment.dueDate}  ${formatLkr(installment.scheduledAmountCents)}`,
      );
    });
    document.moveDown();
    heading(document, "Terms and conditions");
    document.text(
      "The customer agrees to repay the approved total repayment amount according to the saved installment schedule. Payments are applied to the oldest outstanding installment first. Changes to shop calendar settings do not alter this approved schedule. This agreement reflects the loan terms saved at approval.",
      { lineGap: 3 },
    );
    document.moveDown(3);
    document.text("____________________________", 60);
    document.text("Customer signature", 60);
    document.text("____________________________", 330, document.y - 27);
    document.text("Authorized officer signature", 330);
  });

const renderPaymentReceipt = ({ payment, loan, customer, collector, settings }) =>
  collectPdf((document) => {
    businessHeading(document, settings);
    heading(document, "PAYMENT RECEIPT");
    detail(document, "Receipt number", payment.paymentReference);
    detail(document, "Payment reference", payment.paymentReference);
    detail(document, "Customer", customer.fullName);
    detail(document, "Phone", customer.phone);
    detail(document, "Loan reference", loan._id.toString());
    detail(document, "Payment date", payment.paymentDate);
    detail(document, "Payment method", payment.paymentMethod.replaceAll("_", " "));
    detail(document, "Amount received", formatLkr(payment.amountCents));
    detail(document, "Remaining loan balance", formatLkr(payment.remainingLoanBalanceCents));
    detail(document, "Collector", collector?.name || "—");
    detail(document, "Received by", payment.createdBy?.name || "Authorized staff");
    document.moveDown();
    heading(document, "Installment allocation");
    payment.allocations.forEach((allocation) => {
      document.text(
        `Installment #${allocation.installmentNumber} (${allocation.dueDate}): ${formatLkr(allocation.amountCents)} — ${allocation.statusAfter}`,
      );
    });
    document.moveDown();
    document.font("Helvetica").fontSize(9).text(
      "This receipt records the saved payment and installment allocation. Keep it for your records.",
    );
  });

const renderReportPdf = ({
  title,
  subtitle,
  summaries = [],
  columns,
  rows,
  settings,
}) =>
  collectPdf((document) => {
    businessHeading(document, settings);
    heading(document, title);
    if (subtitle) document.text(subtitle).moveDown();
    summaries.forEach(({ label, value }) => detail(document, label, value));
    if (summaries.length) document.moveDown();
    if (!rows.length) {
      document.text("No records match the selected filters.");
      return;
    }
    heading(document, columns.map((column) => column.label).join("  |  "));
    rows.forEach((row) => {
      const text = columns.map((column) => String(row[column.key] ?? "—")).join("  |  ");
      document.text(text, { lineGap: 2 });
      if (document.y > 730) document.addPage();
    });
  });

module.exports = {
  formatLkr,
  renderLoanAgreement,
  renderPaymentReceipt,
  renderReportPdf,
};
