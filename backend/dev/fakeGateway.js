// A stand-in for SSLCommerz, for automated tests and for trying payments without
// a sandbox account. It answers the same requests in the documented format, but
// no real gateway is involved. Run it with: npm run fake-gateway
const crypto = require("crypto");
const express = require("express");

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const page = (body) => `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fake payment gateway</title>
<style>
  body { font-family: system-ui, sans-serif; background: #f3f4f6; color: #111827; margin: 0; padding: 48px 16px; }
  main { max-width: 420px; margin: auto; background: #fff; border: 1px solid #d1d5db; border-radius: 12px; padding: 24px; }
  .banner { background: #fef3c7; border: 1px solid #f59e0b; border-radius: 8px; padding: 10px 12px; font-size: 14px; }
  .amount { font-size: 32px; font-weight: 700; margin: 4px 0 20px; }
  button { display: block; width: 100%; padding: 12px; margin-top: 10px; border-radius: 8px; border: 1px solid #9ca3af; background: #fff; font-size: 15px; cursor: pointer; }
  button.main { background: #111827; border-color: #111827; color: #fff; }
</style></head><body><main>${body}</main></body></html>`;

function createFakeGateway({ storeId = "fake_store", storePassword = "fake_password" } = {}) {
  const app = express();
  app.use(express.urlencoded({ extended: false }));

  const sessions = new Map(); // tran_id -> { params, outcome }
  const refunds = new Map(); // refund_trans_id -> refund

  const gateway = {
    app,
    storeId,
    storePassword,
    sessions,
    refunds,
    down: false, // true: every request fails, as if SSLCommerz were offline
    refundRequests: 0,
    refundMode: "refunded", // "refunded", "processing" or "failed"

    // Decides how a payment ended and returns the fields SSLCommerz would send back.
    finish(tranId, overrides = {}) {
      const session = sessions.get(tranId);
      const id = crypto.randomBytes(8).toString("hex");
      session.outcome = {
        status: "VALID",
        tran_id: tranId,
        val_id: `val${id}`,
        amount: session.params.total_amount,
        store_amount: (Number(session.params.total_amount) * 0.975).toFixed(2),
        currency: "BDT",
        currency_type: "BDT",
        currency_amount: session.params.total_amount,
        bank_tran_id: `bank${id}`,
        card_type: "VISA-Fake Bank",
        risk_level: "0",
        risk_title: "Safe",
        ...overrides,
      };
      return { ...session.outcome, store_id: storeId };
    },
  };

  app.use((req, res, next) => (gateway.down ? res.status(503).send("Down") : next()));

  const authorised = (params) => params.store_id === storeId && params.store_passwd === storePassword;

  app.post("/gwprocess/v4/api.php", (req, res) => {
    const params = req.body;
    const required = [
      "total_amount", "currency", "tran_id", "success_url", "fail_url", "cancel_url", "product_name", "product_category",
      "product_profile", "emi_option", "cus_name", "cus_email", "cus_add1", "cus_city", "cus_postcode", "cus_country",
      "cus_phone", "shipping_method", "num_of_item",
    ];
    const missing = required.filter((name) => !params[name]);
    const amount = Number(params.total_amount);
    let reason = "";
    if (!authorised(params)) reason = "Store Credential Error Or Store is De-active";
    else if (missing.length) reason = `Missing: ${missing.join(", ")}`;
    else if (!(amount >= 10 && amount <= 500000)) reason = "Invalid amount";
    else if (params.tran_id.length > 30 || sessions.has(params.tran_id)) reason = "Invalid tran_id";
    if (reason) return res.json({ status: "FAILED", failedreason: reason, sessionkey: "", GatewayPageURL: "" });

    sessions.set(params.tran_id, { params, outcome: null });
    res.json({
      status: "SUCCESS",
      failedreason: "",
      sessionkey: crypto.randomBytes(16).toString("hex"),
      GatewayPageURL: `${req.protocol}://${req.get("host")}/pay/${encodeURIComponent(params.tran_id)}`,
    });
  });

  app.get("/validator/api/validationserverAPI.php", (req, res) => {
    if (!authorised(req.query)) return res.json({ APIConnect: "FAILED" });
    const found = [...sessions.values()].find((s) => s.outcome && s.outcome.val_id === req.query.val_id);
    if (!found) return res.json({ status: "INVALID_TRANSACTION", APIConnect: "DONE" });
    const answer = { ...found.outcome, APIConnect: "DONE" };
    if (found.outcome.status === "VALID") found.outcome.status = "VALIDATED";
    res.json(answer);
  });

  // The real gateway uses one address for payment lookups, refunds and refund lookups.
  app.get("/validator/api/merchantTransIDvalidationAPI.php", (req, res) => {
    const { tran_id, bank_tran_id, refund_trans_id, refund_ref_id, refund_amount } = req.query;
    if (!authorised(req.query)) return res.json({ APIConnect: "FAILED" });

    if (refund_ref_id) {
      const refund = [...refunds.values()].find((r) => r.refund_ref_id === refund_ref_id);
      return res.json({
        APIConnect: "DONE",
        refund_ref_id,
        status: gateway.refundMode === "refunded" ? "refunded" : "processing",
        errorReason: refund ? "" : "Unknown refund",
      });
    }

    if (bank_tran_id) {
      gateway.refundRequests += 1;
      const paid = [...sessions.values()].find((s) => s.outcome && s.outcome.bank_tran_id === bank_tran_id);
      if (!paid || !refund_trans_id || gateway.refundMode === "failed") {
        return res.json({ APIConnect: "DONE", bank_tran_id, status: "failed", errorReason: "Refund not possible" });
      }
      const already = refunds.get(refund_trans_id);
      if (!already) {
        refunds.set(refund_trans_id, {
          refund_ref_id: crypto.randomBytes(6).toString("hex"),
          bank_tran_id,
          tran_id: paid.params.tran_id,
          amount: refund_amount,
        });
      }
      return res.json({
        APIConnect: "DONE",
        bank_tran_id,
        trans_id: paid.params.tran_id,
        refund_ref_id: refunds.get(refund_trans_id).refund_ref_id,
        status: already ? "processing" : "success",
        errorReason: "",
      });
    }

    const session = sessions.get(tran_id);
    if (!session || !session.outcome) return res.json({ APIConnect: "DONE", no_of_trans_found: 0 });
    res.json({ APIConnect: "DONE", no_of_trans_found: 1, element: [session.outcome] });
  });

  app.get("/pay/:tranId", (req, res) => {
    const session = sessions.get(req.params.tranId);
    if (!session) return res.status(404).send(page("<h1>Unknown payment</h1>"));
    res.send(
      page(`<p class="banner"><strong>Fake gateway for development.</strong> No real money or cards.</p>
        <p>${escapeHtml(session.params.product_name)}</p>
        <p class="amount">৳${escapeHtml(session.params.total_amount)}</p>
        <form method="post">
          <button class="main" name="choice" value="success">Pay now</button>
          <button name="choice" value="fail">Card is declined</button>
          <button name="choice" value="cancel">Cancel and go back</button>
          <button name="choice" value="risky">Pay with a suspicious card</button>
          <button name="choice" value="closed">Pay, then lose connection before returning</button>
        </form>`)
    );
  });

  app.post("/pay/:tranId", (req, res) => {
    const { tranId } = req.params;
    const session = sessions.get(tranId);
    if (!session) return res.status(404).send(page("<h1>Unknown payment</h1>"));

    const { choice } = req.body;
    if (choice === "closed") {
      gateway.finish(tranId);
      return res.send(page("<h1>Paid</h1><p>The shop was not told. Open BookSwap yourself to see what happens.</p>"));
    }

    let fields = { tran_id: tranId, status: "CANCELLED" };
    if (choice === "success") fields = gateway.finish(tranId);
    if (choice === "risky") fields = gateway.finish(tranId, { risk_level: "1", risk_title: "Risky" });
    if (choice === "fail") fields = gateway.finish(tranId, { status: "FAILED", val_id: "", bank_tran_id: "" });

    const target = { success: "success_url", risky: "success_url", fail: "fail_url" }[choice] || "cancel_url";
    const inputs = Object.entries(fields)
      .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}">`)
      .join("");
    // SSLCommerz also returns the buyer with a form sent from its own site.
    res.send(
      page(`<form id="back" method="post" action="${escapeHtml(session.params[target])}">${inputs}
        <button class="main">Return to BookSwap</button></form>
        <script>document.getElementById("back").submit();</script>`)
    );
  });

  return gateway;
}

if (require.main === module) {
  const port = Number(process.env.FAKE_GATEWAY_PORT || 9100);
  const gateway = createFakeGateway();
  gateway.app.listen(port, "127.0.0.1", () => {
    console.log(`Fake payment gateway on http://localhost:${port}`);
    console.log("Put these in backend/.env, then restart the backend:");
    console.log(`  SSLCZ_STORE_ID=${gateway.storeId}`);
    console.log(`  SSLCZ_STORE_PASSWORD=${gateway.storePassword}`);
    console.log(`  SSLCZ_BASE_URL=http://localhost:${port}`);
  });
}

module.exports = { createFakeGateway };
