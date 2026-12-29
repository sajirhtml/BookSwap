const { test } = require("node:test");
const assert = require("node:assert/strict");
const { createTestDatabase } = require("./helpers");
const { migrate } = require("../db/migrate");

// The tables as they were before deals had an "in progress" stage.
const OLD_SCHEMA = `
CREATE DATABASE IF NOT EXISTS bookswap CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE bookswap;
CREATE TABLE users (
  user_id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(150) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL, role ENUM('student','admin') NOT NULL DEFAULT 'student',
  avg_rating DECIMAL(2,1) NOT NULL DEFAULT 0.0, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;
CREATE TABLE listings (
  listing_id INT AUTO_INCREMENT PRIMARY KEY, seller_id INT NOT NULL, title VARCHAR(200) NOT NULL,
  status ENUM('active','reserved','sold','withdrawn') NOT NULL DEFAULT 'active',
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (seller_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE offers (
  offer_id INT AUTO_INCREMENT PRIMARY KEY, listing_id INT NOT NULL, buyer_id INT NOT NULL,
  offer_type ENUM('purchase','swap') NOT NULL, offer_amount DECIMAL(10,2) NULL,
  status ENUM('pending','accepted','declined','cancelled') NOT NULL DEFAULT 'pending',
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id), FOREIGN KEY (buyer_id) REFERENCES users(user_id)
) ENGINE=InnoDB;
CREATE TABLE transactions (
  transaction_id INT AUTO_INCREMENT PRIMARY KEY, listing_id INT NOT NULL, offer_id INT NOT NULL,
  buyer_id INT NOT NULL, seller_id INT NOT NULL,
  status ENUM('completed','cancelled') NOT NULL DEFAULT 'completed',
  completed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (listing_id) REFERENCES listings(listing_id), FOREIGN KEY (offer_id) REFERENCES offers(offer_id),
  FOREIGN KEY (buyer_id) REFERENCES users(user_id), FOREIGN KEY (seller_id) REFERENCES users(user_id)
  __UNIQUE__
) ENGINE=InnoDB;
INSERT INTO users (name, email, password_hash) VALUES
  ('Seller', 's@old.com', 'hash1'), ('Buyer', 'b@old.com', 'hash2'), ('Other', 'o@old.com', 'hash3');
INSERT INTO listings (seller_id, title, status, updated_at) VALUES
  (1, 'Reserved book', 'reserved', '2026-09-01 10:00:00'), (1, 'Sold book', 'sold', '2026-09-01 10:00:00'),
  (1, 'Withdrawn book', 'withdrawn', '2026-09-01 10:00:00'), (1, 'Free book', 'active', '2026-09-01 10:00:00');
INSERT INTO offers (listing_id, buyer_id, offer_type, offer_amount, status) VALUES
  (1, 2, 'purchase', 300, 'accepted'), (2, 2, 'swap', NULL, 'accepted'), (3, 3, 'purchase', 120, 'accepted'),
  (4, 3, 'purchase', 50, 'pending');
INSERT INTO transactions (listing_id, offer_id, buyer_id, seller_id, completed_at) VALUES
  (1, 1, 2, 1, '2026-09-02 12:00:00'), (2, 2, 2, 1, '2026-09-03 12:00:00'), (3, 3, 3, 1, '2026-09-04 12:00:00');
`;
const oldSchema = ({ unique }) =>
  OLD_SCHEMA.replace("__UNIQUE__", unique ? ", UNIQUE KEY uniq_transaction_offer (offer_id)" : "");

const quiet = () => {};

for (const unique of [true, false]) {
  test(`old deals are converted (${unique ? "with" : "without"} the Sprint 2 unique key)`, async (t) => {
    const { db, drop } = await createTestDatabase(`migrate_${unique}`, oldSchema({ unique }));
    t.after(drop);
    await migrate(db, quiet);

    const [deals] = await db.query("SELECT * FROM transactions ORDER BY transaction_id");
    assert.deepEqual(deals.map((d) => d.status), ["in_progress", "completed", "in_progress"]);
    assert.deepEqual(deals.map((d) => d.deal_type), ["purchase", "swap", "purchase"]);
    assert.deepEqual(deals.map((d) => d.amount && Number(d.amount)), [300, null, 120]);
    assert.deepEqual(deals.map((d) => Boolean(d.completed_at)), [false, true, false]);
    const [[first]] = await db.query("SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day FROM transactions LIMIT 1");
    assert.equal(first.day, "2026-09-02");

    const [listings] = await db.query(
      "SELECT status, DATE_FORMAT(updated_at, '%Y-%m-%d') AS day FROM listings ORDER BY listing_id"
    );
    assert.deepEqual(listings.map((l) => l.status), ["reserved", "sold", "reserved", "active"]);
    assert.ok(listings.every((l) => l.day === "2026-09-01"), "updated_at is left alone");

    await assert.rejects(
      db.query("INSERT INTO transactions (listing_id, offer_id, buyer_id, seller_id, deal_type) VALUES (1, 1, 2, 1, 'swap')"),
      /Duplicate entry/
    );

    const before = JSON.stringify(deals);
    await migrate(db, quiet);
    const [again] = await db.query("SELECT * FROM transactions ORDER BY transaction_id");
    assert.equal(JSON.stringify(again), before, "running it twice changes nothing");
  });
}

test("the login update keeps accounts and passwords, and the previous code still works", async (t) => {
  const { db, drop } = await createTestDatabase("migrate_login", oldSchema({ unique: true }));
  t.after(drop);
  await migrate(db, quiet);
  const [users] = await db.query("SELECT email, password_hash, firebase_uid FROM users ORDER BY user_id");
  assert.deepEqual(users.map((u) => u.password_hash), ["hash1", "hash2", "hash3"]);
  assert.ok(users.every((u) => u.firebase_uid === null));
  await db.query("INSERT INTO users (name, email, password_hash) VALUES ('X', 'x@old.com', 'hash4')");
  await db.query("INSERT INTO users (name, email, firebase_uid) VALUES ('Y', 'y@new.com', 'uid1')");
});

test("a book sold twice stops the update before anything changes", async (t) => {
  const { db, drop } = await createTestDatabase("migrate_double", oldSchema({ unique: true }));
  t.after(drop);
  await db.query("INSERT INTO transactions (listing_id, offer_id, buyer_id, seller_id) VALUES (1, 4, 3, 1)");

  await assert.rejects(migrate(db, quiet), /Reserved book/);
  const [columns] = await db.query("SHOW COLUMNS FROM transactions");
  assert.ok(!columns.some((c) => c.Field === "deal_type"));
  const [listings] = await db.query("SELECT status FROM listings ORDER BY listing_id");
  assert.deepEqual(listings.map((l) => l.status), ["reserved", "sold", "withdrawn", "active"]);
});

test("a fresh database from the schema file needs no update, and ends up with the same tables", async (t) => {
  const fresh = await createTestDatabase("migrate_fresh");
  t.after(fresh.drop);
  const old = await createTestDatabase("migrate_compare", oldSchema({ unique: true }));
  t.after(old.drop);

  const applied = [];
  await migrate(fresh.db, (line) => applied.push(line));
  assert.match(applied.join("\n"), /up to date/i);
  await migrate(old.db, quiet);

  const describe = async (db, table) => {
    const [columns] = await db.query(`SHOW COLUMNS FROM ${table}`);
    const [keys] = await db.query(`SHOW INDEX FROM ${table}`);
    return [
      ...columns.map((c) => `${c.Field} ${c.Type} ${c.Null} ${c.Default}`),
      ...keys.map((k) => `key ${k.Column_name} ${k.Non_unique}`),
    ].sort();
  };
  for (const table of ["users", "transactions", "payments"]) {
    assert.deepEqual(await describe(old.db, table), await describe(fresh.db, table));
  }
});
