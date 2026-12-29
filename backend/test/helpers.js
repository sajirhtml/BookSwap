const fs = require("fs");
const path = require("path");
const mysql = require("mysql2/promise");
const { createFakeGateway } = require("../dev/fakeGateway");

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

const listen = async (app) => {
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}` };
};

const close = (server) => {
  server.closeAllConnections();
  return new Promise((resolve) => server.close(resolve));
};

// Starts the real API on a free port against a throwaway database. Payments are
// off unless a test asks for them, and then only ever use the fake gateway.
async function startApp(name, { payments = false } = {}) {
  const testDb = await createTestDatabase(name);
  process.env.DB_NAME = testDb.database;

  // Stands in for Firebase, so tests need no account and no internet. Only the
  // tests can swap it: the real check is covered in firebase.test.js.
  for (const key of ["FIREBASE_PROJECT_ID", "FIREBASE_AUTH_EMULATOR_HOST"]) delete process.env[key];
  const identities = new Map();
  const firebase = require("../src/services/firebase");
  firebase.verify = async (token) => {
    if (helpers.loginDown) throw new firebase.LoginUnavailable();
    return identities.get(token) || null;
  };

  const pool = require("../src/db");
  const { server, url: base } = await listen(require("../src/app"));

  for (const key of ["SSLCZ_STORE_ID", "SSLCZ_STORE_PASSWORD", "SSLCZ_BASE_URL"]) delete process.env[key];
  const gateway = payments ? createFakeGateway() : null;
  const gatewayServer = payments ? await listen(gateway.app) : null;
  if (payments) {
    process.env.SSLCZ_STORE_ID = gateway.storeId;
    process.env.SSLCZ_STORE_PASSWORD = gateway.storePassword;
    process.env.SSLCZ_BASE_URL = gatewayServer.url;
    process.env.PUBLIC_API_URL = base;
    process.env.PUBLIC_WEB_URL = "http://web.test";
  }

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

  // Someone who has logged in to Firebase, but not to BookSwap yet.
  function identity({ email, name = "", verified = true, uid } = {}) {
    counter += 1;
    const token = `test-login-${counter}`;
    const details = { uid: uid || `uid-${counter}`, email, name, emailVerified: verified };
    identities.set(token, details);
    return { token, identity: details };
  }

  async function register(label, { verified = true } = {}) {
    const login = identity({ email: `${label}${counter + 1}@test.com`, verified });
    const user = await must(request("POST", "/auth/session", { user: login, body: { name: label } }));
    return { ...user, ...login };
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

  const getAccount = (user) => must(request("GET", "/transactions", { user }));

  // What SSLCommerz does to the API: a form sent from another website.
  async function gatewayPost(url, fields) {
    const res = await fetch(`${base}/api/payments/${url}`, {
      method: "POST",
      redirect: "manual",
      headers: { Origin: "https://sandbox.sslcommerz.com" },
      body: new URLSearchParams(fields),
    });
    return { status: res.status, location: res.headers.get("location") };
  }

  // A listing with an accepted offer.
  async function startDeal(offerBody) {
    const seller = await register("seller");
    const buyer = await register("buyer");
    const listing = await createListing(seller);
    const offer = await makeOffer(buyer, listing, offerBody);
    await must(request("PATCH", `/offers/${offer.offer_id}/accept`, { user: seller }));
    const [deal] = await getDeals(buyer);
    return { seller, buyer, listing, offer, deal };
  }

  const helpers = {
    loginDown: false,
    db: testDb.db,
    request,
    identity,
    register,
    listingForm,
    createListing,
    makeOffer,
    getDeals,
    getListing,
    act,
    startDeal,
    getAccount,
    gatewayPost,
    gateway,
    async stop() {
      await close(server);
      if (gatewayServer) await close(gatewayServer.server);
      await pool.end();
      await testDb.drop();
    },
  };
  return helpers;
}

module.exports = { createTestDatabase, startApp, connect };
