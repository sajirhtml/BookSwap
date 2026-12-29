// Brings an existing BookSwap database up to date without losing data.
// Run it with: npm run migrate
// New databases made from bookswap_schema.sql are already up to date.

async function hasColumn(conn, table, column) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?",
    [table, column]
  );
  return rows.length > 0;
}

async function hasIndex(conn, table, index) {
  const [rows] = await conn.query(
    "SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?",
    [table, index]
  );
  return rows.length > 0;
}

// Table changes can't be rolled back, so every step below is safe to run again
// if an earlier attempt stopped halfway.
async function addDealStages(conn) {
  const [doubled] = await conn.query(
    `SELECT l.listing_id, l.title, COUNT(*) AS deals
       FROM transactions t
       JOIN listings l ON l.listing_id = t.listing_id
      WHERE t.status <> 'cancelled'
      GROUP BY l.listing_id, l.title
     HAVING COUNT(*) > 1`
  );
  if (doubled.length) {
    const list = doubled.map((d) => `  - "${d.title}" (listing ${d.listing_id}): ${d.deals} deals`).join("\n");
    throw new Error(
      `These books were sold more than once:\n${list}\n` +
        "Nothing was changed. Mark the wrong deals as 'cancelled' in the transactions table, then run this again."
    );
  }

  if (!(await hasColumn(conn, "transactions", "deal_type"))) {
    await conn.query(
      `ALTER TABLE transactions
         MODIFY status ENUM('in_progress','completed','cancelled') NOT NULL DEFAULT 'in_progress',
         MODIFY completed_at TIMESTAMP NULL DEFAULT NULL,
         ADD COLUMN deal_type ENUM('purchase','swap') NULL,
         ADD COLUMN amount DECIMAL(10,2) NULL,
         ADD COLUMN created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
         ADD COLUMN handed_over_at TIMESTAMP NULL DEFAULT NULL,
         ADD COLUMN problem_reported_at TIMESTAMP NULL DEFAULT NULL,
         ADD COLUMN cancelled_at TIMESTAMP NULL DEFAULT NULL,
         ADD COLUMN cancelled_by INT NULL,
         ADD CONSTRAINT fk_transaction_cancelled_by
           FOREIGN KEY (cancelled_by) REFERENCES users(user_id) ON DELETE SET NULL`
    );
  }

  // Until now every accepted offer was saved as "completed" straight away.
  // Unless the book was actually marked as sold, those deals are still open.
  await conn.beginTransaction();
  try {
    await conn.query(
      `UPDATE listings l
         JOIN transactions t ON t.listing_id = l.listing_id
          SET l.status = 'reserved', l.updated_at = l.updated_at
        WHERE t.deal_type IS NULL AND t.status = 'completed' AND l.status <> 'sold'`
    );
    await conn.query(
      "UPDATE transactions SET created_at = completed_at WHERE deal_type IS NULL AND completed_at IS NOT NULL"
    );
    await conn.query(
      "UPDATE transactions SET cancelled_at = completed_at WHERE deal_type IS NULL AND status = 'cancelled'"
    );
    await conn.query(
      `UPDATE transactions t
         JOIN listings l ON l.listing_id = t.listing_id
          SET t.status = 'in_progress'
        WHERE t.deal_type IS NULL AND t.status = 'completed' AND l.status <> 'sold'`
    );
    await conn.query(
      "UPDATE transactions SET completed_at = NULL WHERE deal_type IS NULL AND status <> 'completed'"
    );
    await conn.query(
      `UPDATE transactions t
         JOIN offers o ON o.offer_id = t.offer_id
          SET t.deal_type = o.offer_type, t.amount = o.offer_amount
        WHERE t.deal_type IS NULL`
    );
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  }

  await conn.query("ALTER TABLE transactions MODIFY deal_type ENUM('purchase','swap') NOT NULL");
  if (!(await hasIndex(conn, "transactions", "uniq_transaction_offer"))) {
    await conn.query("ALTER TABLE transactions ADD UNIQUE KEY uniq_transaction_offer (offer_id)");
  }
}

async function addPayments(conn) {
  await conn.query(
    `CREATE TABLE IF NOT EXISTS payments (
       payment_id       INT AUTO_INCREMENT PRIMARY KEY,
       transaction_id   INT NOT NULL,
       tran_id          VARCHAR(30) NOT NULL COMMENT 'our order ID at SSLCommerz',
       amount           DECIMAL(10,2) NOT NULL,
       status           ENUM('pending','held','review','released','failed','cancelled','refund_pending','refunded')
                          NOT NULL DEFAULT 'pending',
       val_id           VARCHAR(100) NULL,
       bank_tran_id     VARCHAR(100) NULL,
       card_type        VARCHAR(100) NULL,
       refund_trans_id  VARCHAR(30) NULL,
       refund_ref_id    VARCHAR(100) NULL,
       created_at       TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
       checked_at       TIMESTAMP NULL DEFAULT NULL COMMENT 'last time we asked SSLCommerz about it',
       paid_at          TIMESTAMP NULL DEFAULT NULL,
       released_at      TIMESTAMP NULL DEFAULT NULL,
       refunded_at      TIMESTAMP NULL DEFAULT NULL,
       FOREIGN KEY (transaction_id) REFERENCES transactions(transaction_id) ON DELETE CASCADE,
       UNIQUE KEY uniq_payment_tran (tran_id),
       UNIQUE KEY uniq_payment_refund (refund_trans_id)
     ) ENGINE=InnoDB`
  );
}

// Old password hashes stay for now, so the previous version keeps working.
async function addFirebaseLogin(conn) {
  if (await hasColumn(conn, "users", "firebase_uid")) return;
  await conn.query(
    `ALTER TABLE users
       ADD COLUMN firebase_uid VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NULL
         COMMENT 'who this is in Firebase' AFTER email,
       MODIFY password_hash VARCHAR(255) NULL COMMENT 'from before Firebase, no longer used',
       ADD UNIQUE KEY uniq_user_firebase (firebase_uid)`
  );
}

// Add new steps to the end, and never renumber old ones.
const STEPS = [
  { id: 1, name: "deal stages", run: addDealStages },
  { id: 2, name: "payments", run: addPayments },
  { id: 3, name: "Firebase login", run: addFirebaseLogin },
];

async function migrate(conn, log = console.log) {
  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       id INT PRIMARY KEY,
       applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB`
  );
  const [rows] = await conn.query("SELECT id FROM schema_migrations");
  const done = new Set(rows.map((row) => row.id));
  const waiting = STEPS.filter((step) => !done.has(step.id));

  if (!waiting.length) log("Database is already up to date.");
  for (const step of waiting) {
    await step.run(conn);
    await conn.query("INSERT INTO schema_migrations (id) VALUES (?)", [step.id]);
    log(`Applied update ${step.id}: ${step.name}`);
  }
}

async function main() {
  require("dotenv").config();
  const pool = require("../src/db");
  const conn = await pool.getConnection();
  try {
    await migrate(conn);
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    conn.release();
    await pool.end();
  }
}

if (require.main === module) main();

module.exports = { migrate };
