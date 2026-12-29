// Runs the real Firebase library, without a Firebase account.
const { test, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("http");
const https = require("https");
const { generateKeyPairSync, createSign } = require("crypto");

const SETTINGS = ["FIREBASE_PROJECT_ID", "FIREBASE_AUTH_EMULATOR_HOST", "DB_NAME"];
const saved = Object.fromEntries(SETTINGS.map((key) => [key, process.env[key]]));
const use = (settings) => {
  for (const key of SETTINGS) {
    if (settings[key] === undefined) delete process.env[key];
    else process.env[key] = settings[key];
  }
};
after(() => use(saved));

const firebase = require("../src/services/firebase");
const PROJECT = "bookswap-tests";
beforeEach(() => use({ FIREBASE_PROJECT_ID: PROJECT }));

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const claims = (extra) => {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT}`, aud: PROJECT, sub: "someone", email: "a@b.com",
    email_verified: true, iat: now - 10, exp: now + 3000, auth_time: now - 10, ...extra,
  };
};
const unsigned = (header, payload) => `${encode(header)}.${encode(payload)}.`;

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
function signed(payload, kid) {
  const body = `${encode({ alg: "RS256", kid, typ: "JWT" })}.${encode(payload)}`;
  return `${body}.${createSign("RSA-SHA256").update(body).sign(privateKey, "base64url")}`;
}

// Sends the library's request for Google's keys to this computer instead.
const answerFrom = (t, port) =>
  t.mock.method(https, "request", (...args) =>
    http.request({ host: "127.0.0.1", port }, args.find((arg) => typeof arg === "function"))
  );

test("made-up logins are refused", async () => {
  for (const token of [
    "abc",
    "a.b.c",
    unsigned({ alg: "none" }, claims()),
    unsigned({ alg: "none", kid: "x" }, claims()),
    unsigned({ alg: "HS256" }, { user_id: 1, role: "admin" }), // the kind BookSwap used to hand out
    signed(claims({ aud: "another-project" }), "x"),
    signed(claims({ iss: "https://example.com" }), "x"),
  ]) {
    assert.equal(await firebase.verify(token), null, token.slice(0, 40));
  }
});

test("if Google's keys can't be reached, that isn't mistaken for a bad login", async (t) => {
  answerFrom(t, 1);
  await assert.rejects(firebase.verify(signed(claims(), "x")), (err) => err.status === 503);
});

test("a properly signed login is accepted, but not once it expires or is changed", async (t) => {
  const keys = { real: publicKey.export({ type: "spki", format: "pem" }) };
  const server = http.createServer((_req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(keys));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => server.close());
  answerFrom(t, server.address().port);

  assert.deepEqual(await firebase.verify(signed(claims({ name: "Nadia" }), "real")), {
    uid: "someone", email: "a@b.com", emailVerified: true, name: "Nadia",
  });
  const unverified = await firebase.verify(signed(claims({ email_verified: "yes" }), "real"));
  assert.equal(unverified.emailVerified, false);

  const now = Math.floor(Date.now() / 1000);
  assert.equal(await firebase.verify(signed(claims({ iat: now - 7200, exp: now - 3600 }), "real")), null);
  assert.equal(await firebase.verify(signed(claims(), "unknown-key")), null);

  const [head, , signature] = signed(claims(), "real").split(".");
  assert.equal(await firebase.verify(`${head}.${encode(claims({ sub: "victim" }))}.${signature}`), null);
});

test("without a project ID, login is off, and nothing is let in", async () => {
  use({});
  assert.equal(firebase.isConfigured(), false);
  await assert.rejects(firebase.verify(signed(claims(), "x")), (err) => err.status === 503 && /set up/.test(err.message));
});

test("the practice service can't be used with a real project or the real database", async () => {
  const practice = {
    FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:1",
    FIREBASE_PROJECT_ID: "demo-bookswap",
    DB_NAME: "bookswap_practice",
  };
  use(practice);
  firebase.checkSettings();
  for (const wrong of [
    { FIREBASE_PROJECT_ID: PROJECT },
    { FIREBASE_PROJECT_ID: undefined },
    { DB_NAME: "bookswap" },
    { DB_NAME: undefined },
  ]) {
    use({ ...practice, ...wrong });
    assert.throws(() => firebase.checkSettings(), /practice/i, JSON.stringify(wrong));
    await assert.rejects(firebase.verify(unsigned({ alg: "none" }, claims())), /practice/i);
  }
});
