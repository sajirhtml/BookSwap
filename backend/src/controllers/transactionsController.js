const transactionsModel = require("../models/transactionsModel");
const paymentsModel = require("../models/paymentsModel");
const payments = require("../services/payments");
const sslcommerz = require("../services/sslcommerz");

async function mine(req, res, next) {
  try {
    const userId = req.user.user_id;
    await payments.refreshForUser(userId);
    const deals = await transactionsModel.listForUser(userId);
    const balance = await paymentsModel.balanceFor(userId);
    const settings = { enabled: sslcommerz.isConfigured(), test_mode: sslcommerz.isTestMode() };
    res.json({ success: true, data: { deals, balance, payments: settings }, error: null });
  } catch (err) {
    next(err);
  }
}

// Catches a payment made a moment ago in another tab, then cancels and refunds.
async function cancelAndRefund({ transactionId, userId }) {
  if (sslcommerz.isConfigured() && (await transactionsModel.findForUser(transactionId, userId))) {
    await payments.checkUnfinished({ transactionId }, { force: true });
  }
  const result = await transactionsModel.applyAction({ transactionId, userId, action: "cancel" });
  if (result.outcome === "ok" && result.deal.payment_status === "refund_pending") {
    await payments.settleRefunds({ transactionId });
    result.deal = await transactionsModel.findForUser(transactionId, userId);
  }
  return result;
}

function perform(action, run = (request) => transactionsModel.applyAction({ ...request, action })) {
  return async (req, res, next) => {
    try {
      const transactionId = Number(req.params.id);
      const result = Number.isInteger(transactionId)
        ? await run({ transactionId, userId: req.user.user_id })
        : { outcome: "not_found" };

      if (result.outcome === "not_found") {
        return res.status(404).json({ success: false, data: null, error: "Deal not found" });
      }
      if (result.outcome === "not_allowed") {
        const error =
          result.status === "in_progress"
            ? "You can't do that at this stage of the deal"
            : `This deal is already ${result.status}`;
        return res.status(409).json({ success: false, data: null, error });
      }

      res.json({ success: true, data: result.deal, error: null });
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  mine,
  handover: perform("handover"),
  receive: perform("receive"),
  problem: perform("problem"),
  cancel: perform("cancel", cancelAndRefund),
};
