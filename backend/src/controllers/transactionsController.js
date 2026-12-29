const transactionsModel = require("../models/transactionsModel");

async function mine(req, res, next) {
  try {
    const deals = await transactionsModel.listForUser(req.user.user_id);
    res.json({ success: true, data: { deals }, error: null });
  } catch (err) {
    next(err);
  }
}

function perform(action) {
  return async (req, res, next) => {
    try {
      const transactionId = Number(req.params.id);
      const result = Number.isInteger(transactionId)
        ? await transactionsModel.applyAction({ transactionId, userId: req.user.user_id, action })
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
  cancel: perform("cancel"),
};
