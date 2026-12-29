const sslcommerz = require("../services/sslcommerz");
const payments = require("../services/payments");
const paymentsModel = require("../models/paymentsModel");
const transactionsModel = require("../models/transactionsModel");

const PHONE = /^(\+?88)?01[3-9]\d{8}$/;

// What the website is told after the buyer comes back.
const RETURN_MESSAGE = {
  held: "success",
  released: "success",
  review: "review",
  refund_pending: "refunded",
  refunded: "refunded",
};

const text = (value) => (typeof value === "string" ? value : "");
const refuse = (res, status, error) => res.status(status).json({ success: false, data: null, error });

async function start(req, res, next) {
  try {
    if (!sslcommerz.isConfigured()) return refuse(res, 503, "Online payment isn't set up yet");

    const transactionId = Number(req.body.transaction_id);
    const userId = req.user.user_id;
    const deal = Number.isInteger(transactionId) && (await transactionsModel.findForUser(transactionId, userId));
    if (!deal) return refuse(res, 404, "Deal not found");

    const phone = text(req.body.phone).replace(/[\s-]/g, "");
    if (deal.actions.includes("pay") && !PHONE.test(phone)) {
      return refuse(res, 400, "Enter a Bangladeshi mobile number, like 01712345678");
    }

    // They may have paid already and closed the tab before coming back.
    await payments.checkUnfinished({ transactionId }, { force: true });
    const result = await transactionsModel.applyAction({ transactionId, userId, action: "pay" });
    if (result.outcome !== "ok") {
      const paid = ["held", "review", "released"].includes(result.payment_status);
      return refuse(res, 409, paid ? "This deal is already paid" : "This deal can't be paid for right now");
    }

    const url = await payments.openPage({ attempt: result.extra, title: deal.listing_title, phone });
    res.status(201).json({ success: true, data: { url }, error: null });
  } catch (err) {
    next(err);
  }
}

// The buyer's browser arrives here from SSLCommerz. Nothing it says is trusted.
async function comeBack(req, res, next) {
  try {
    const { result } = req.params;
    const fields = { ...req.query, ...req.body };
    const unpaid = { fail: "failed", cancel: "cancelled" }[result];
    const payment = await paymentsModel.findByTranId(req.params.tranId || text(fields.tran_id));

    let message = unpaid || "pending";
    if (payment) {
      try {
        const status = await payments.confirm(payment, text(fields.val_id));
        message = RETURN_MESSAGE[status] || message;
        if (!RETURN_MESSAGE[status] && unpaid) await paymentsModel.markUnpaid(payment.payment_id, unpaid);
      } catch (err) {
        if (!(err instanceof sslcommerz.GatewayError)) throw err;
        console.error(`Couldn't confirm a payment: ${err.detail}`);
        message = "pending";
      }
    }

    const webUrl = process.env.PUBLIC_WEB_URL || "http://localhost:5173";
    res.redirect(303, `${webUrl}/transactions?payment=${message}`);
  } catch (err) {
    next(err);
  }
}

// SSLCommerz's own server reports here, even if the buyer closed the tab.
async function notice(req, res) {
  try {
    const payment = await paymentsModel.findByTranId(text(req.body.tran_id));
    if (payment) await payments.confirm(payment, text(req.body.val_id));
    res.send("OK");
  } catch (err) {
    console.error(`Couldn't handle a payment notice: ${err.detail || err.message}`);
    res.status(500).send("Try again");
  }
}

module.exports = { start, comeBack, notice };
