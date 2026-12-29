const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

let app;
before(async () => {
  app = await startApp("deals");
});
after(() => app.stop());

const SWAP = { offer_type: "swap", swap_item_description: "Physics textbook" };

test("accepting an offer starts a deal that is in progress, not completed", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();

  assert.equal(deal.status, "in_progress");
  assert.equal(deal.deal_type, "purchase");
  assert.equal(Number(deal.amount), 450);
  assert.equal(deal.completed_at, null);
  assert.equal(deal.role, "buyer");
  assert.equal(deal.seller_name, seller.name);
  assert.equal((await app.getDeals(seller))[0].role, "seller");
  assert.equal((await app.getListing(listing, buyer)).status, "reserved");
});

test("a purchase goes from hand-over to received, and the book becomes sold", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  assert.deepEqual(deal.actions, ["cancel"]);
  assert.deepEqual((await app.getDeals(seller))[0].actions, ["handover", "cancel"]);

  const handed = await app.act(deal, "handover", seller);
  assert.equal(handed.status, 200);
  assert.deepEqual(handed.data.actions, []);
  assert.deepEqual((await app.getDeals(buyer))[0].actions, ["receive", "problem"]);

  const received = await app.act(deal, "receive", buyer);
  assert.equal(received.status, 200);
  assert.equal(received.data.status, "completed");
  assert.ok(received.data.completed_at);
  assert.deepEqual(received.data.actions, []);
  assert.equal((await app.getListing(listing)).status, "sold");
});

test("a swap follows the same steps and has no amount", async () => {
  const { seller, buyer, deal } = await app.startDeal(SWAP);
  assert.equal(deal.deal_type, "swap");
  assert.equal(deal.amount, null);
  assert.equal(deal.swap_item_description, "Physics textbook");
  assert.equal((await app.act(deal, "handover", seller)).status, 200);
  assert.equal((await app.act(deal, "receive", buyer)).data.status, "completed");
});

test("steps are refused for the wrong person or in the wrong order", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  const stranger = await app.register("stranger");

  assert.equal((await app.act(deal, "handover")).status, 401);
  assert.equal((await app.act(deal, "handover", stranger)).status, 404);
  assert.equal((await app.act({ transaction_id: 999999 }, "cancel", buyer)).status, 404);
  assert.equal((await app.act({ transaction_id: "abc" }, "cancel", buyer)).status, 404);
  assert.equal((await app.act(deal, "explode", buyer)).status, 404);

  assert.equal((await app.act(deal, "handover", buyer)).status, 409);
  assert.equal((await app.act(deal, "receive", buyer)).status, 409);
  assert.equal((await app.act(deal, "problem", buyer)).status, 409);

  await app.act(deal, "handover", seller);
  assert.equal((await app.act(deal, "handover", seller)).status, 409);
  assert.equal((await app.act(deal, "receive", seller)).status, 409);
  assert.equal((await app.act(deal, "cancel", buyer)).status, 409);
  assert.equal((await app.act(deal, "cancel", seller)).status, 409);
  assert.equal((await app.getDeals(buyer))[0].status, "in_progress");

  assert.deepEqual(await app.getDeals(stranger), []);
  assert.equal((await app.request("GET", "/transactions")).status, 401);
});

for (const who of ["buyer", "seller"]) {
  test(`the ${who} can cancel before hand-over, and the book goes back on sale`, async () => {
    const { listing, offer, deal, ...people } = await app.startDeal();
    const res = await app.act(deal, "cancel", people[who]);

    assert.equal(res.status, 200);
    assert.equal(res.data.status, "cancelled");
    assert.equal(res.data.cancelled_by, people[who].user_id);
    assert.ok(res.data.cancelled_at);
    assert.equal((await app.getListing(listing)).status, "active");

    const offers = (await app.request("GET", "/offers/mine", { user: people.buyer })).data;
    assert.equal(offers.find((o) => o.offer_id === offer.offer_id).status, "cancelled");
    assert.equal((await app.act(deal, "cancel", people[who])).status, 409);
  });
}

test("after a cancel the same book can be sold again, and both deals stay in the history", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  await app.act(deal, "cancel", buyer);

  const second = await app.makeOffer(buyer, listing);
  const accepted = await app.request("PATCH", `/offers/${second.offer_id}/accept`, { user: seller });
  assert.equal(accepted.status, 200);
  assert.deepEqual((await app.getDeals(seller)).map((d) => d.status), ["in_progress", "cancelled"]);
});

test("a book with a cancelled deal can be withdrawn and relisted, but not deleted", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  await app.act(deal, "cancel", buyer);
  const url = `/listings/${listing.listing_id}`;

  assert.equal((await app.request("PATCH", `${url}/status`, { user: seller, body: { status: "withdrawn" } })).status, 200);
  assert.equal((await app.request("PATCH", `${url}/status`, { user: seller, body: { status: "active" } })).status, 200);
  assert.equal((await app.request("DELETE", url, { user: seller })).status, 409);
});

test("'I didn't receive it' stops auto-completion and lets the seller cancel", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  await app.act(deal, "handover", seller);

  const reported = await app.act(deal, "problem", buyer);
  assert.equal(reported.status, 200);
  assert.deepEqual(reported.data.actions, ["receive"]);
  assert.equal((await app.act(deal, "problem", buyer)).status, 409);

  await app.db.query("UPDATE transactions SET handed_over_at = NOW() - INTERVAL 30 DAY WHERE transaction_id = ?", [
    deal.transaction_id,
  ]);
  const [sellerView] = await app.getDeals(seller);
  assert.equal(sellerView.status, "in_progress");
  assert.deepEqual(sellerView.actions, ["cancel"]);

  assert.equal((await app.act(deal, "cancel", seller)).data.status, "cancelled");
  assert.equal((await app.getListing(listing)).status, "active");
});

test("the buyer can still confirm receipt after reporting a problem", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  await app.act(deal, "handover", seller);
  await app.act(deal, "problem", buyer);
  assert.equal((await app.act(deal, "receive", buyer)).data.status, "completed");
});

test("a deal completes by itself 7 days after hand-over, and not before", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  await app.act(deal, "handover", seller);
  const age = (interval) =>
    app.db.query(`UPDATE transactions SET handed_over_at = NOW() - INTERVAL ${interval} WHERE transaction_id = ?`, [
      deal.transaction_id,
    ]);

  await age("167 HOUR");
  assert.equal((await app.getDeals(seller))[0].status, "in_progress");

  await age("169 HOUR");
  assert.equal((await app.act(deal, "problem", buyer)).status, 409);
  const [done] = await app.getDeals(seller);
  assert.equal(done.status, "completed");
  assert.equal(new Date(done.completed_at) - new Date(done.handed_over_at), 7 * 24 * 60 * 60 * 1000);
  assert.equal((await app.getListing(listing)).status, "sold");
});

test("the seller can't change the book's status during or after a deal, but can edit the rest", async () => {
  const { seller, buyer, listing, deal } = await app.startDeal();
  const url = `/listings/${listing.listing_id}`;

  for (const status of ["active", "sold", "withdrawn"]) {
    const patch = await app.request("PATCH", `${url}/status`, { user: seller, body: { status } });
    assert.equal(patch.status, 409, status);
    assert.match(patch.error, /cancel the deal/i);
    const put = await app.request("PUT", url, { user: seller, form: app.listingForm({ title: "Nope", status }) });
    assert.equal(put.status, 409, status);
  }

  const edit = await app.request("PUT", url, {
    user: seller,
    form: app.listingForm({ title: "New title", status: "reserved" }),
  });
  assert.equal(edit.status, 200);
  assert.equal(edit.data.title, "New title");
  assert.equal((await app.getListing(listing, seller)).has_deal, true);

  await app.act(deal, "handover", seller);
  await app.act(deal, "receive", buyer);
  const relist = await app.request("PATCH", `${url}/status`, { user: seller, body: { status: "active" } });
  assert.equal(relist.status, 409);
  assert.match(relist.error, /sold/i);
});

test("a second offer can't be accepted while a deal is live, even if the book is wrongly active", async () => {
  const { seller, listing } = await app.startDeal();
  await app.db.query("UPDATE listings SET status = 'active' WHERE listing_id = ?", [listing.listing_id]);
  const other = await app.register("other");
  const offer = await app.makeOffer(other, listing);
  assert.equal((await app.request("PATCH", `/offers/${offer.offer_id}/accept`, { user: seller })).status, 409);
});

test("a price change during a deal doesn't change what the buyer agreed to pay", async () => {
  const { seller, buyer, listing } = await app.startDeal();
  await app.request("PUT", `/listings/${listing.listing_id}`, { user: seller, form: app.listingForm({ price: "9999" }) });
  assert.equal(Number((await app.getDeals(buyer))[0].amount), 450);
});

test("purchase offers must be between 10 and 500000 taka", async () => {
  const seller = await app.register("seller");
  const buyer = await app.register("buyer");
  const listing = await app.createListing(seller);
  const offer = (offer_amount) =>
    app.request("POST", "/offers", { user: buyer, body: { listing_id: listing.listing_id, offer_type: "purchase", offer_amount } });

  assert.equal((await offer(9.99)).status, 400);
  assert.equal((await offer(500000.01)).status, 400);
  assert.equal((await offer("abc")).status, 400);
  assert.equal((await offer(10)).status, 201);
});

test("when both people click at the same moment, only one wins", async () => {
  for (let i = 0; i < 5; i += 1) {
    const { seller, buyer, listing, deal } = await app.startDeal();
    const results = await Promise.all([app.act(deal, "handover", seller), app.act(deal, "cancel", buyer)]);
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);

    const [after] = await app.getDeals(buyer);
    const listed = await app.getListing(listing);
    assert.equal(listed.status, after.status === "cancelled" ? "active" : "reserved");
  }
});

test("without SSLCommerz settings, payments are off and purchases skip that step", async () => {
  const { seller, buyer, deal } = await app.startDeal();
  assert.equal((await app.request("GET", "/transactions", { user: buyer })).data.payments.enabled, false);
  assert.deepEqual((await app.getDeals(seller))[0].actions, ["handover", "cancel"]);
  const res = await app.request("POST", "/payments/start", {
    user: buyer,
    body: { transaction_id: deal.transaction_id, phone: "01712345678" },
  });
  assert.equal(res.status, 503);
});
