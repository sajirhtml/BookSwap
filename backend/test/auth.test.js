const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { startApp } = require("./helpers");

let app;
before(async () => {
  app = await startApp("auth", { payments: true });
});
after(() => app.stop());

const session = (user, body) => app.request("POST", "/auth/session", { user, body: body || {} });

const userRows = async (email) => (await app.db.query("SELECT * FROM users WHERE email = ?", [email]))[0];

const addOldAccount = async (email, extra = {}) => {
  const row = { name: "Old Name", email, password_hash: "$2a$10$abc", ...extra };
  const [result] = await app.db.query("INSERT INTO users SET ?", [row]);
  return result.insertId;
};

test("every page that needs a login refuses people without one", async () => {
  const strangers = [undefined, { token: "nonsense" }, { token: "eyJhbGciOiJIUzI1NiJ9.eyJ1c2VyX2lkIjoxfQ.x" }];
  for (const user of strangers) {
    for (const [method, url] of [
      ["GET", "/auth/me"], ["POST", "/auth/session"], ["GET", "/listings/mine"], ["POST", "/listings"],
      ["GET", "/offers/mine"], ["POST", "/offers"], ["GET", "/transactions"], ["GET", "/wishlist"],
      ["POST", "/payments/start"],
    ]) {
      const res = await app.request(method, url, { user, body: method === "POST" ? {} : undefined });
      assert.equal(res.status, 401, `${method} ${url}`);
    }
    assert.equal((await app.request("GET", "/listings", { user })).status, 200);
  }
});

test("the old login addresses are gone", async () => {
  const body = { name: "A", email: "afifa@example.com", password: "anything" };
  assert.equal((await app.request("POST", "/auth/login", { body })).status, 404);
  assert.equal((await app.request("POST", "/auth/register", { body })).status, 404);
});

test("a first login creates a student account, and later ones find it", async () => {
  const user = app.identity({ email: "New.Person@Mail.com" });
  const first = await session(user, { name: "  Nadia Islam ", role: "admin", user_id: 1, email: "other@mail.com" });
  assert.equal(first.status, 200, first.error);
  assert.deepEqual(
    { name: first.data.name, email: first.data.email, role: first.data.role },
    { name: "Nadia Islam", email: "new.person@mail.com", role: "student" }
  );
  const again = await session(user, { name: "Someone Else" });
  assert.equal(again.data.user_id, first.data.user_id);
  assert.equal(again.data.name, "Nadia Islam");
  assert.equal((await app.request("GET", "/auth/me", { user })).data.user_id, first.data.user_id);
});

test("the name comes from the form, then Google, then the email", async () => {
  const named = async (identity, body) => (await session(app.identity(identity), body)).data.name;
  assert.equal(await named({ email: "n1@mail.com", name: "Google Name" }), "Google Name");
  assert.equal(await named({ email: "n2@mail.com" }), "n2");
  assert.equal(await named({ email: "n3@mail.com" }, { name: { a: 1 } }), "n3");
  assert.equal((await named({ email: "n4@mail.com" }, { name: "x".repeat(300) })).length, 100);
});

test("until the email is verified: browsing and wishlist work, selling, offering and paying don't", async () => {
  const seller = await app.register("seller");
  const listing = await app.createListing(seller);
  const user = await app.register("newbie", { verified: false });

  assert.equal((await app.request("GET", "/listings", { user })).status, 200);
  const save = await app.request("POST", "/wishlist", { user, body: { listing_id: listing.listing_id } });
  assert.equal(save.status, 201, save.error);
  assert.equal((await app.request("GET", "/offers/mine", { user })).status, 200);

  const blocked = [
    await app.request("POST", "/listings", { user, form: app.listingForm() }),
    await app.request("POST", "/offers", {
      user, body: { listing_id: listing.listing_id, offer_type: "purchase", offer_amount: 100 },
    }),
    await app.request("POST", "/payments/start", { user, body: { transaction_id: 1, phone: "01712345678" } }),
  ];
  for (const res of blocked) {
    assert.equal(res.status, 403);
    assert.match(res.error, /verify your email/i);
    assert.equal(res.data.reason, "verify_email");
  }

  user.identity.emailVerified = true;
  assert.equal((await app.request("POST", "/listings", { user, form: app.listingForm() })).status, 201);
});

test("an old account connects once the email is verified, and keeps its history", async () => {
  const oldId = await addOldAccount("old@mail.com");
  const user = app.identity({ email: "old@mail.com", verified: false });

  const early = await session(user, { name: "Impostor" });
  assert.equal(early.status, 403);
  assert.equal(early.data.reason, "verify_email");
  assert.equal((await app.request("GET", "/transactions", { user })).status, 403);
  assert.equal((await userRows("old@mail.com"))[0].firebase_uid, null);

  user.identity.emailVerified = true;
  const res = await session(user, { name: "New Name" });
  assert.equal(res.status, 200, res.error);
  assert.equal(res.data.user_id, oldId);
  assert.equal(res.data.name, "Old Name");
  assert.equal((await userRows("old@mail.com")).length, 1);
});

test("an account that's already connected is never handed to another login", async () => {
  const user = app.identity({ email: "taken@mail.com" });
  const { data } = await session(user);
  const thief = app.identity({ email: "taken@mail.com" });
  assert.equal((await session(thief)).status, 409);
  assert.equal((await app.request("GET", "/auth/me", { user: thief })).status, 403);
  assert.equal((await session(user)).data.user_id, data.user_id);
});

test("nobody can log in as a sample seller or an unconnected admin", async () => {
  await addOldAccount("boss@mail.com", { role: "admin" });
  for (const email of ["afifa@example.com", "ADMIN@example.com", "brand-new@example.com", "boss@mail.com"]) {
    const res = await session(app.identity({ email }));
    assert.equal(res.status, 403, email);
    assert.notEqual(res.data?.reason, "verify_email");
  }
  const [linked] = await app.db.query(
    "SELECT * FROM users WHERE firebase_uid IS NOT NULL AND (role = 'admin' OR email LIKE '%@example.com')"
  );
  assert.equal(linked.length, 0);
});

test("a lookalike email doesn't open someone else's account", async () => {
  await addOldAccount("jose@mail.com");
  const res = await session(app.identity({ email: "josé@mail.com" }));
  assert.equal(res.status, 409);
  assert.equal((await userRows("jose@mail.com"))[0].firebase_uid, null);
});

test("login IDs that differ only in capitals are different people", async () => {
  const a = await session(app.identity({ uid: "AbC", email: "caps1@mail.com" }));
  const b = await session(app.identity({ uid: "aBc", email: "caps2@mail.com" }));
  assert.equal(b.status, 200, b.error);
  assert.notEqual(a.data.user_id, b.data.user_id);
});

test("several tabs finishing the same first login make one account", async () => {
  await addOldAccount("tabs-old@mail.com");
  for (const email of ["tabs@mail.com", "tabs-old@mail.com"]) {
    const user = app.identity({ email });
    const all = await Promise.all(Array.from({ length: 6 }, () => session(user)));
    assert.deepEqual(all.map((res) => res.status), Array(6).fill(200));
    assert.equal(new Set(all.map((res) => res.data.user_id)).size, 1);
    assert.equal((await userRows(email)).length, 1);
  }
});

test("many people joining at the same moment all get in", async () => {
  const people = Array.from({ length: 8 }, (_, i) => app.identity({ email: `crowd${i}@mail.com` }));
  const all = await Promise.all(people.map((user) => session(user)));
  assert.deepEqual(all.map((res) => res.error), Array(8).fill(null));
});

test("a login without an email is refused", async () => {
  assert.equal((await session(app.identity({ email: "" }))).status, 400);
});

test("while Firebase is down, people aren't told they're logged out, and browsing works", async () => {
  const user = await app.register("patient");
  app.loginDown = true;
  try {
    assert.equal((await app.request("GET", "/transactions", { user })).status, 503);
    assert.equal((await app.request("GET", "/listings", { user })).status, 200);
  } finally {
    app.loginDown = false;
  }
  assert.equal((await app.request("GET", "/transactions", { user })).status, 200);
});

test("verifying a different email doesn't count for the one on the account", async () => {
  const user = await app.register("switcher", { verified: false });
  user.identity.email = "somewhere-else@mail.com";
  user.identity.emailVerified = true;

  const opened = await session(user);
  assert.equal(opened.data.user_id, user.user_id);
  assert.equal(opened.data.email_verified, false);
  assert.equal((await app.request("GET", "/auth/me", { user })).data.email_verified, false);
  assert.equal((await app.request("POST", "/listings", { user, form: app.listingForm() })).status, 403);

  user.identity.email = user.email.toUpperCase();
  assert.equal((await session(user)).data.email_verified, true);
  assert.equal((await app.request("POST", "/listings", { user, form: app.listingForm() })).status, 201);
});
