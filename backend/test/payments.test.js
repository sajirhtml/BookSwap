const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

let app;
before(async () => {
  app = await startApp("payments", { payments: true });
});
after(() => app.stop());
beforeEach(() => {
  app.gateway.down = false;
  app.gateway.refundMode = "refunded";
});

const PHONE = "01712345678";

const start = (deal, user, body = {}) =>
  app.request("POST", "/payments/start", { user, body: { transaction_id: deal.transaction_id, phone: PHONE, ...body } });

const tranIdOf = (res) => decodeURIComponent(new URL(res.data.url).pathname.split("/").pop());

const startPaying = async (deal, buyer) => {
  const res = await start(deal, buyer);
  assert.equal(res.status, 201, res.error);
  return tranIdOf(res);
};

async function paidDeal() {
  const setup = await app.startDeal();
  const tranId = await startPaying(setup.deal, setup.buyer);
  const fields = app.gateway.finish(tranId);
  const back = await app.gatewayPost("return/success", fields);
  assert.equal(back.location, "http://web.test/transactions?payment=success");
  return { ...setup, tranId, fields };
}

const only = async (user) => (await app.getDeals(user))[0];

const paymentRows = async (deal) =>
  (await app.db.query("SELECT * FROM payments WHERE transaction_id = ? ORDER BY payment_id", [deal.transaction_id]))[0];

// Pretend enough time has passed for the next automatic check.
const allowRecheck = () => app.db.query("UPDATE payments SET checked_at = NOW() - INTERVAL 1 HOUR");

test("an unpaid purchase waits for payment and can't be handed over", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  assert.deepEqual(deal.actions, ["pay", "cancel"]);
  assert.equal(deal.payment_status, null);
  assert.deepEqual((await only(seller)).actions, ["cancel"]);
  assert.equal((await app.act(deal, "handover", seller)).status, 409);
  const account = await app.getAccount(buyer);
  assert.deepEqual(account.payments, { enabled: true, test_mode: true });
});

test("a swap needs no payment", async () => {
  const { seller, buyer, deal } = await app.startDeal({ offer_type: "swap", swap_item_description: "Physics" });
  assert.deepEqual(deal.actions, ["cancel"]);
  assert.equal((await start(deal, buyer)).status, 409);
  assert.equal((await app.act(deal, "handover", seller)).status, 200);
});

test("the amount comes from the deal, whatever the browser sends", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = tranIdOf(await start(deal, buyer, { amount: 1, total_amount: 1 }));
  const { params } = app.gateway.sessions.get(tranId);
  assert.equal(params.total_amount, "450.00");
  assert.equal(params.currency, "BDT");
  assert.equal(params.cus_phone, PHONE);
  assert.ok(tranId.length <= 30);
});

test("only the buyer can pay, and needs a valid Bangladeshi mobile number", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  const stranger = await app.register("stranger");
  assert.equal((await start(deal, undefined)).status, 401);
  assert.equal((await start(deal, stranger)).status, 404);
  assert.equal((await start({ transaction_id: "x" }, buyer)).status, 404);
  assert.equal((await start(deal, seller)).status, 409);
  for (const phone of ["", "12345", "01212345678", "0171234567x", undefined]) {
    assert.equal((await start(deal, buyer, { phone })).status, 400, String(phone));
  }
  assert.equal((await start(deal, buyer, { phone: "+880 1712-345678" })).status, 201);
});

test("money is held after paying and goes to the seller when the buyer confirms", async () => {
  const { seller, buyer, deal } = await paidDeal();
  assert.equal((await only(buyer)).payment_status, "held");
  assert.deepEqual((await only(buyer)).actions, ["cancel"]);
  assert.deepEqual((await only(seller)).actions, ["handover", "cancel"]);
  assert.deepEqual((await app.getAccount(seller)).balance, { on_hold: 450, earned: 0 });
  assert.equal((await start(deal, buyer)).status, 409);

  await app.act(deal, "handover", seller);
  const done = await app.act(deal, "receive", buyer);
  assert.equal(done.data.payment_status, "released");
  assert.deepEqual((await app.getAccount(seller)).balance, { on_hold: 0, earned: 450 });
  assert.deepEqual((await app.getAccount(buyer)).balance, { on_hold: 0, earned: 0 });
});

test("a faked success message doesn't count as payment", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  for (const fields of [
    { tran_id: tranId, status: "VALID" },
    { tran_id: tranId, status: "VALID", val_id: "made-up", amount: "450.00", currency: "BDT" },
    { tran_id: "unknown", val_id: "made-up" },
    {},
  ]) {
    const back = await app.gatewayPost("return/success", fields);
    assert.equal(back.status, 303);
    assert.doesNotMatch(back.location, /payment=success/);
    await app.gatewayPost("ipn", { status: "VALID", ...fields });
  }
  assert.equal((await only(buyer)).payment_status, null);
});

test("one buyer's payment can't be used for another deal", async () => {
  const paid = await paidDeal();
  const other = await app.startDeal();
  const tranId = await startPaying(other.deal, other.buyer);
  await app.gatewayPost("return/success", { ...paid.fields, tran_id: tranId });
  assert.equal((await only(other.buyer)).payment_status, null);
  assert.equal((await only(paid.buyer)).payment_status, "held");

  // Their own payment is still found, even next to the wrong ID.
  app.gateway.finish(tranId);
  const back = await app.gatewayPost("return/success", { ...paid.fields, tran_id: tranId });
  assert.match(back.location, /payment=success$/);
});

for (const [name, wrong] of [
  ["amount", { amount: "10.00", currency_amount: "10.00" }],
  ["currency", { currency: "USD" }],
  ["original currency", { currency_type: "USD" }],
]) {
  test(`a payment with the wrong ${name} is not accepted`, async () => {
    const { buyer, deal } = await app.startDeal();
    const fields = app.gateway.finish(await startPaying(deal, buyer), wrong);
    const back = await app.gatewayPost("return/success", fields);
    assert.doesNotMatch(back.location, /payment=success/);
    assert.equal((await only(buyer)).payment_status, null);
  });
}

test("the same payment reported many times counts once", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  const fields = app.gateway.finish(await startPaying(deal, buyer));
  await Promise.all([
    app.gatewayPost("return/success", fields),
    app.gatewayPost("ipn", fields),
    app.gatewayPost("ipn", fields),
    app.getDeals(buyer),
  ]);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["held"]);
  assert.deepEqual((await app.getAccount(seller)).balance, { on_hold: 450, earned: 0 });
  assert.equal(app.gateway.refunds.size, 0);
});

test("the server-to-server notice alone is enough", async () => {
  const { buyer, deal } = await app.startDeal();
  const fields = app.gateway.finish(await startPaying(deal, buyer));
  assert.equal((await app.gatewayPost("ipn", fields)).status, 200);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["held"]);
  assert.equal((await only(buyer)).payment_status, "held");
});

test("after a failed or cancelled payment the buyer can try again", async () => {
  const { buyer, deal } = await app.startDeal();

  const first = await startPaying(deal, buyer);
  const failed = app.gateway.finish(first, { status: "FAILED", val_id: "", bank_tran_id: "" });
  assert.match((await app.gatewayPost("return/fail", failed)).location, /payment=failed$/);

  const second = await startPaying(deal, buyer);
  assert.match((await app.gatewayPost("return/cancel", { tran_id: second })).location, /payment=cancelled$/);

  const third = await startPaying(deal, buyer);
  await app.gatewayPost("return/success", app.gateway.finish(third));
  assert.equal(new Set([first, second, third]).size, 3);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["failed", "cancelled", "held"]);
  assert.equal((await only(buyer)).payment_status, "held");
});

test("a card that fails first and then works on the same page still counts", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  app.gateway.finish(tranId, { status: "FAILED", val_id: "", bank_tran_id: "" });
  assert.equal((await only(buyer)).payment_status, null);
  app.gateway.finish(tranId);
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "held");
});

test("a faked 'failed' message can't undo a real payment", async () => {
  const { buyer, tranId } = await paidDeal();
  await app.gatewayPost("return/fail", { tran_id: tranId, status: "FAILED" });
  await app.gatewayPost("ipn", { tran_id: tranId, status: "CANCELLED" });
  assert.equal((await only(buyer)).payment_status, "held");
});

test("paying and then closing the tab is noticed when the deal is opened", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  app.gateway.finish(await startPaying(deal, buyer));
  assert.equal((await only(seller)).payment_status, "held");
});

test("a buyer who already paid isn't charged again", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  await app.getDeals(buyer); // checked a moment ago, when it wasn't paid yet
  app.gateway.finish(tranId);
  const again = await start(deal, buyer);
  assert.equal(again.status, 409);
  assert.match(again.error, /already paid/i);
  assert.equal((await paymentRows(deal)).length, 1);
});

test("cancelling a paid deal refunds the buyer", async () => {
  const { seller, buyer, deal, fields, listing } = await paidDeal();
  const res = await app.act(deal, "cancel", buyer);
  assert.equal(res.status, 200);
  assert.equal(res.data.payment_status, "refunded");
  assert.equal((await app.getListing(listing)).status, "active");
  assert.deepEqual((await app.getAccount(seller)).balance, { on_hold: 0, earned: 0 });

  const refund = [...app.gateway.refunds.values()].find((r) => r.bank_tran_id === fields.bank_tran_id);
  assert.equal(refund.amount, "450.00");
});

test("cancelling right after paying in another tab still refunds", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  await app.getDeals(buyer); // checked a moment ago, when it wasn't paid yet
  app.gateway.finish(tranId);
  assert.equal((await app.act(deal, "cancel", buyer)).data.payment_status, "refunded");
});

test("after 'I didn't receive it', the seller's cancel refunds the buyer", async () => {
  const { seller, buyer, deal } = await paidDeal();
  await app.act(deal, "handover", seller);
  await app.act(deal, "problem", buyer);
  assert.equal((await only(buyer)).payment_status, "held");
  assert.equal((await app.act(deal, "cancel", seller)).data.payment_status, "refunded");
});

test("a payment that arrives after the deal was cancelled is refunded", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  await app.act(deal, "cancel", buyer);
  const back = await app.gatewayPost("return/success", app.gateway.finish(tranId));
  assert.match(back.location, /payment=refunded$/);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["refunded"]);
});

test("paying twice for one deal keeps one payment and refunds the other", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  const first = await startPaying(deal, buyer);
  const second = await startPaying(deal, buyer);
  await Promise.all([
    app.gatewayPost("return/success", app.gateway.finish(first)),
    app.gatewayPost("return/success", app.gateway.finish(second)),
  ]);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status).sort(), ["held", "refunded"]);
  assert.equal((await only(buyer)).payment_status, "held");
  assert.deepEqual((await app.getAccount(seller)).balance, { on_hold: 450, earned: 0 });
});

test("a refund that fails stays pending, and is tried again later", async () => {
  const { buyer, deal } = await paidDeal();
  app.gateway.refundMode = "failed";
  assert.equal((await app.act(deal, "cancel", buyer)).data.payment_status, "refund_pending");
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "refund_pending");

  app.gateway.refundMode = "processing";
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "refund_pending");

  app.gateway.refundMode = "refunded";
  assert.equal((await only(buyer)).payment_status, "refund_pending", "not checked again straight away");
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "refunded");
  assert.ok((await paymentRows(deal))[0].refunded_at);
});

test("the site keeps working while SSLCommerz is down", async () => {
  const { seller, buyer, deal } = await paidDeal();
  const other = await app.startDeal();
  app.gateway.down = true;

  assert.equal((await start(other.deal, other.buyer)).status, 502);
  assert.equal((await only(seller)).payment_status, "held");
  assert.equal((await app.act(deal, "cancel", buyer)).data.payment_status, "refund_pending");

  app.gateway.down = false;
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "refunded");
  assert.equal((await start(other.deal, other.buyer)).status, 201);
});

test("returning while SSLCommerz can't be reached says pending, then sorts itself out", async () => {
  const { buyer, deal } = await app.startDeal();
  const fields = app.gateway.finish(await startPaying(deal, buyer));
  app.gateway.down = true;
  assert.match((await app.gatewayPost("return/success", fields)).location, /payment=pending$/);
  assert.equal((await app.gatewayPost("ipn", fields)).status, 500);
  app.gateway.down = false;
  await allowRecheck();
  assert.equal((await only(buyer)).payment_status, "held");
});

test("a risky payment blocks hand-over until the deal is cancelled", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  const fields = app.gateway.finish(await startPaying(deal, buyer), { risk_level: "1", risk_title: "Risky" });
  assert.match((await app.gatewayPost("return/success", fields)).location, /payment=review$/);
  assert.deepEqual((await only(seller)).actions, ["cancel"]);
  assert.deepEqual((await only(buyer)).actions, ["cancel"]);
  assert.equal((await app.act(deal, "handover", seller)).status, 409);
  assert.equal((await start(deal, buyer)).status, 409);
  assert.equal((await app.act(deal, "cancel", seller)).data.payment_status, "refunded");
});

test("automatic completion after 7 days releases the money", async () => {
  const { seller, deal } = await paidDeal();
  await app.act(deal, "handover", seller);
  await app.db.query("UPDATE transactions SET handed_over_at = NOW() - INTERVAL 8 DAY WHERE transaction_id = ?", [
    deal.transaction_id,
  ]);
  const account = await app.getAccount(seller);
  assert.equal(account.deals[0].payment_status, "released");
  assert.deepEqual(account.balance, { on_hold: 0, earned: 450 });
});

test("a deal handed over before payments existed finishes without one", async () => {
  const { buyer, deal } = await app.startDeal();
  await app.db.query("UPDATE transactions SET handed_over_at = NOW() WHERE transaction_id = ?", [deal.transaction_id]);
  assert.deepEqual((await only(buyer)).actions, ["receive", "problem"]);
  assert.equal((await start(deal, buyer)).status, 409);
  assert.equal((await app.act(deal, "receive", buyer)).data.status, "completed");
});

test("paying and cancelling at the same moment never keeps the money on a dead deal", async () => {
  for (let i = 0; i < 6; i += 1) {
    const { seller, buyer, deal } = await app.startDeal();
    const fields = app.gateway.finish(await startPaying(deal, buyer));
    await Promise.all([app.gatewayPost("return/success", fields), app.act(deal, "cancel", seller)]);
    const after = await only(buyer);
    assert.equal(after.status, "cancelled");
    assert.equal(after.payment_status, "refunded");
  }
});

test("an attempt nobody finished is given up after a day, but not if SSLCommerz can't be asked", async () => {
  const { buyer, deal } = await app.startDeal();
  await startPaying(deal, buyer);
  await app.db.query("UPDATE payments SET created_at = NOW() - INTERVAL 2 DAY WHERE transaction_id = ?", [
    deal.transaction_id,
  ]);
  app.gateway.down = true;
  await app.getDeals(buyer);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["pending"]);
  app.gateway.down = false;
  await allowRecheck();
  await app.getDeals(buyer);
  assert.deepEqual((await paymentRows(deal)).map((p) => p.status), ["failed"]);
});

test("the return address itself says which payment it was, in case no fields are sent", async () => {
  const { buyer, deal } = await app.startDeal();
  const tranId = await startPaying(deal, buyer);
  const address = app.gateway.sessions.get(tranId).params.success_url;
  app.gateway.finish(tranId);
  const back = await app.gatewayPost(address.split("/api/payments/")[1], {});
  assert.match(back.location, /payment=success$/);
  assert.equal((await only(buyer)).payment_status, "held");
});

test("two people opening a cancelled deal at once ask for one refund", async () => {
  const { seller, buyer, deal, fields } = await paidDeal();
  app.gateway.refundMode = "failed";
  await app.act(deal, "cancel", buyer);
  app.gateway.refundMode = "refunded";
  await allowRecheck();
  const before = app.gateway.refundRequests;
  await Promise.all([app.getDeals(buyer), app.getDeals(seller), app.getDeals(buyer), app.getDeals(seller)]);
  assert.equal(app.gateway.refundRequests - before, 1);
  assert.equal([...app.gateway.refunds.values()].filter((r) => r.bank_tran_id === fields.bank_tran_id).length, 1);
  assert.equal((await only(buyer)).payment_status, "refunded");
});

test("buyers of different books can start paying at the same moment", async () => {
  for (let round = 0; round < 4; round += 1) {
    const setups = [];
    for (let i = 0; i < 6; i += 1) setups.push(await app.startDeal());
    const started = await Promise.all(setups.map(({ deal, buyer }) => start(deal, buyer)));
    assert.deepEqual(started.map((res) => res.error), Array(6).fill(null));
    await Promise.all(
      started.map((res) => app.gatewayPost("return/success", app.gateway.finish(tranIdOf(res))))
    );
    for (const { buyer } of setups) assert.equal((await only(buyer)).payment_status, "held");
  }
});
