const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");

require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const SCHEMA = path.join(__dirname, "..", "db", "bookswap_schema.sql");

function connect(options = {}) {
  return mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
    multipleStatements: true,
    ...options,
  });
}

// Every test file gets its own throwaway database, so files can run side by side
// and nothing ever touches the real `bookswap` database.
async function createTestDatabase(name, sql = fs.readFileSync(SCHEMA, "utf8")) {
  const database = `bookswap_test_${name}`;
  const db = await connect();
  await db.query(`DROP DATABASE IF EXISTS ${database}`);
  await db.query(sql.replace(/(CREATE DATABASE IF NOT EXISTS|USE) bookswap\b/g, `$1 ${database}`));
  await db.changeUser({ database });
  return {
    db,
    database,
    async drop() {
      await db.query(`DROP DATABASE IF EXISTS ${database}`);
      await db.end();
    },
  };
}

// Starts the real API on a free port against a throwaway database.
async function startApp(name) {
  const testDb = await createTestDatabase(name);
  process.env.DB_NAME = testDb.database;

  const pool = require("../src/db");
  const server = require("../src/app").listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(method, url, { user, body, form } = {}) {
    const headers = {};
    if (user) headers.Authorization = `Bearer ${user.token}`;
    if (body) headers["Content-Type"] = "application/json";
    const res = await fetch(`${base}/api${url}`, { method, headers, body: form || (body && JSON.stringify(body)) });
    const json = await res.json();
    return { status: res.status, data: json.data, error: json.error };
  }

  async function must(promise) {
    const res = await promise;
    if (res.status >= 400) throw new Error(`Setup request failed: ${res.status} ${res.error}`);
    return res.data;
  }

  let counter = 0;
  async function register(label) {
    counter += 1;
    const data = await must(
      request("POST", "/auth/register", {
        body: { name: label, email: `${label}${counter}@test.com`, password: "secret1" },
      })
    );
    return { ...data.user, token: data.token };
  }

  function listingForm(values) {
    const form = new FormData();
    for (const [key, value] of Object.entries({ title: "Test book", condition: "good", price: "500", ...values })) {
      form.append(key, value);
    }
    return form;
  }

  const createListing = (user, values) =>
    must(request("POST", "/listings", { user, form: listingForm(values) }));

  const makeOffer = (user, listing, body = { offer_type: "purchase", offer_amount: 450 }) =>
    must(request("POST", "/offers", { user, body: { listing_id: listing.listing_id, ...body } }));

  const getDeals = async (user) => (await must(request("GET", "/transactions", { user }))).deals;

  const getListing = (listing, user) => must(request("GET", `/listings/${listing.listing_id}`, { user }));

  const act = (deal, action, user) =>
    request("PATCH", `/transactions/${deal.transaction_id}/${action}`, { user });

  // A listing with an accepted offer, ready to hand over.
  async function startDeal(offerBody) {
    const seller = await register("seller");
    const buyer = await register("buyer");
    const listing = await createListing(seller);
    const offer = await makeOffer(buyer, listing, offerBody);
    await must(request("PATCH", `/offers/${offer.offer_id}/accept`, { user: seller }));
    const [deal] = await getDeals(buyer);
    return { seller, buyer, listing, offer, deal };
  }

  return {
    db: testDb.db,
    request,
    register,
    listingForm,
    createListing,
    makeOffer,
    getDeals,
    getListing,
    act,
    startDeal,
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await pool.end();
      await testDb.drop();
    },
  };
}

module.exports = { createTestDatabase, startApp, connect };
