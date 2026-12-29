const sslcommerz = require("./sslcommerz");
const paymentsModel = require("../models/paymentsModel");

// How long a page waits for SSLCommerz before showing what we already know.
const PAGE_WAIT_MS = 4000;

const report = (what, err) => console.error(`${what}: ${err.detail || err.message}`);

const apiUrl = () => process.env.PUBLIC_API_URL || `http://localhost:${process.env.PORT || 4000}`;

// Opens the SSLCommerz page for an attempt that is already saved.
async function openPage({ attempt, title, phone }) {
  const back = (result) => `${apiUrl()}/api/payments/return/${result}/${attempt.tran_id}`;
  const { name, email } = attempt.buyer;
  try {
    return await sslcommerz.startSession({
      total_amount: attempt.amount,
      currency: "BDT",
      tran_id: attempt.tran_id,
      success_url: back("success"),
      fail_url: back("fail"),
      cancel_url: back("cancel"),
      ipn_url: `${apiUrl()}/api/payments/ipn`,
      emi_option: "0",
      product_name: title.slice(0, 255),
      product_category: "Textbook",
      product_profile: "physical-goods",
      shipping_method: "NO",
      num_of_item: "1",
      cus_name: name.slice(0, 50),
      // SSLCommerz takes 50 characters. A shortened address could be someone else's.
      cus_email: email.length <= 50 ? email : "no-reply@example.com",
      cus_phone: phone,
      cus_add1: "Campus pickup",
      cus_city: "Dhaka",
      cus_postcode: "1000",
      cus_country: "Bangladesh",
    });
  } catch (err) {
    const payment = await paymentsModel.findByTranId(attempt.tran_id);
    await paymentsModel.markUnpaid(payment.payment_id, "failed");
    report("Couldn't open a payment page", err);
    throw err;
  }
}

function matches(payment, confirmed) {
  return (
    confirmed.tran_id === payment.tran_id &&
    Number(confirmed.amount) === Number(payment.amount) &&
    confirmed.currency === "BDT" &&
    (confirmed.currency_type || "BDT") === "BDT"
  );
}

// Asks SSLCommerz whether an attempt was paid, and returns its status.
// What the browser or a notice claims is only ever a reason to ask.
async function confirm(payment, valId) {
  if (paymentsModel.tookMoney(payment)) return payment.status;

  let confirmed = valId ? await sslcommerz.validate(valId) : null;
  if (!confirmed || confirmed.tran_id !== payment.tran_id) confirmed = await sslcommerz.findPaid(payment.tran_id);
  if (!confirmed) return payment.status;
  if (!matches(payment, confirmed)) {
    console.error(`Payment ${payment.tran_id} doesn't match what was asked for, so it was not accepted.`);
    return payment.status;
  }

  const status = await paymentsModel.recordPaid(payment, confirmed);
  if (status === "refund_pending") await settleRefunds({ paymentId: payment.payment_id });
  return status;
}

// Finds payments we never heard about, such as when the buyer closed the tab.
async function checkUnfinished(target, options) {
  const unfinished = await paymentsModel.takeUnfinished(target, options);
  await Promise.all(
    unfinished.map(async (payment) => {
      try {
        const status = await confirm(payment);
        if (status === "pending" && payment.expired) await paymentsModel.markUnpaid(payment.payment_id, "failed");
      } catch (err) {
        report("Couldn't check a payment", err);
      }
    })
  );
}

async function settleRefund(payment) {
  let refId = payment.refund_ref_id;
  if (!refId) {
    const reply = await sslcommerz.refund({
      bankTranId: payment.bank_tran_id,
      refundTransId: payment.refund_trans_id,
      amount: payment.amount,
    });
    refId = reply.refund_ref_id;
    if (!["success", "processing"].includes(reply.status) || !refId) {
      throw new Error(`refund of ${payment.tran_id} not accepted: ${reply.errorReason || reply.status}`);
    }
    await paymentsModel.saveRefundRef(payment.payment_id, refId);
  }
  if ((await sslcommerz.refundStatus(refId)) === "refunded") await paymentsModel.markRefunded(payment.payment_id);
}

// Moves refunds forward. One that can't go through stays "refund pending" and
// is tried again the next time either person opens their deals.
async function settleRefunds(target) {
  const refunds = await paymentsModel.takeRefunds(target);
  await Promise.all(
    refunds.map((payment) => settleRefund(payment).catch((err) => report("Couldn't finish a refund", err)))
  );
}

// Brings a user's payments up to date without letting a slow SSLCommerz hold up
// the page. Anything unfinished carries on in the background.
async function refreshForUser(userId) {
  if (!sslcommerz.isConfigured()) return;
  const work = checkUnfinished({ userId })
    .then(() => settleRefunds({ userId }))
    .catch((err) => report("Couldn't refresh payments", err));
  let timer;
  await Promise.race([work, new Promise((resolve) => (timer = setTimeout(resolve, PAGE_WAIT_MS)))]);
  clearTimeout(timer);
}

module.exports = { openPage, confirm, checkUnfinished, settleRefunds, refreshForUser };
