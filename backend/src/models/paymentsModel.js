const crypto = require("crypto");
const pool = require("../db");

// How long to wait before asking SSLCommerz about the same payment again.
const RECHECK_SECONDS = 15;
const REFUND_RECHECK_SECONDS = 30;

// What a deal's payments add up to. Attempts that took no money don't count.
const DEAL_PAYMENT_STATUS = `
  SELECT pay.status FROM payments pay
   WHERE pay.transaction_id = ?
     AND pay.status IN ('released','held','review','refund_pending','refunded')
   ORDER BY FIELD(pay.status, 'released','held','review','refund_pending','refunded')
   LIMIT 1`;

const REFUND_SQL =
  "status = 'refund_pending', refund_trans_id = CONCAT('R-', tran_id), checked_at = NULL";

const tookMoney = (payment) => !["pending", "failed", "cancelled"].includes(payment.status);

// The functions taking `conn` are steps of a bigger change, and expect the
// deal's row in `transactions` to be locked already. That lock is enough, as
// long as it is the first thing the change does: later reads then see the
// latest payments. Don't lock the payments too. For a deal without any, MySQL
// locks the gap where they would go, and buyers of other books get in each
// other's way.

async function statusForLockedDeal(conn, transactionId) {
  const [rows] = await conn.query(DEAL_PAYMENT_STATUS, [transactionId]);
  return rows.length ? rows[0].status : null;
}

async function createAttempt(conn, deal) {
  const tranId = `BS-${deal.transaction_id}-${crypto.randomBytes(6).toString("hex")}`;
  await conn.query("INSERT INTO payments (transaction_id, tran_id, amount) VALUES (?, ?, ?)", [
    deal.transaction_id,
    tranId,
    deal.amount,
  ]);
  const [[buyer]] = await conn.query("SELECT name, email FROM users WHERE user_id = ?", [deal.buyer_id]);
  return { tran_id: tranId, amount: deal.amount, buyer };
}

const release = (conn, transactionId) =>
  conn.query(
    "UPDATE payments SET status = 'released', released_at = NOW() WHERE transaction_id = ? AND status = 'held'",
    [transactionId]
  );

const refundLater = (conn, transactionId) =>
  conn.query(`UPDATE payments SET ${REFUND_SQL} WHERE transaction_id = ? AND status IN ('held','review')`, [
    transactionId,
  ]);

async function findByTranId(tranId) {
  const [rows] = await pool.query("SELECT * FROM payments WHERE tran_id = ?", [tranId]);
  return rows[0] || null;
}

// Saves a payment that SSLCommerz itself has confirmed, and returns its status.
// Safe to call any number of times for the same payment.
async function recordPaid(payment, confirmed) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[deal]] = await conn.query("SELECT * FROM transactions WHERE transaction_id = ? FOR UPDATE", [
      payment.transaction_id,
    ]);
    const [attempts] = await conn.query("SELECT * FROM payments WHERE transaction_id = ?", [
      payment.transaction_id,
    ]);
    const current = attempts.find((p) => p.payment_id === payment.payment_id);

    let { status } = current;
    if (!tookMoney(current)) {
      const wanted =
        deal.status === "in_progress" &&
        deal.deal_type === "purchase" &&
        !deal.handed_over_at &&
        !attempts.some((p) => p.status === "held" || p.status === "review");
      status = "refund_pending";
      if (wanted) status = String(confirmed.risk_level) === "1" ? "review" : "held";

      await conn.query(
        `UPDATE payments
            SET ${wanted ? "status = ?" : REFUND_SQL}, val_id = ?, bank_tran_id = ?, card_type = ?, paid_at = NOW()
          WHERE payment_id = ?`,
        [
          ...(wanted ? [status] : []),
          confirmed.val_id || null,
          confirmed.bank_tran_id || null,
          confirmed.card_type || null,
          current.payment_id,
        ]
      );
    }
    await conn.commit();
    return status;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

const markUnpaid = (paymentId, status) =>
  pool.query("UPDATE payments SET status = ? WHERE payment_id = ? AND status = 'pending'", [status, paymentId]);

function scope({ userId, transactionId, paymentId }) {
  if (paymentId) return ["p.payment_id = ?", [paymentId]];
  if (transactionId) return ["p.transaction_id = ?", [transactionId]];
  return ["(t.buyer_id = ? OR t.seller_id = ?)", [userId, userId]];
}

// Attempts that may have been paid without us hearing about it. A failed or
// cancelled one can still be paid for a while, from the same payment page.
async function takeUnfinished(target, { force = false } = {}) {
  const [where, params] = scope(target);
  const [rows] = await pool.query(
    `SELECT p.*, p.created_at < NOW() - INTERVAL 1 DAY AS expired
       FROM payments p
       JOIN transactions t ON t.transaction_id = p.transaction_id
      WHERE ${where}
        AND (p.status = 'pending'
             OR (p.status IN ('failed','cancelled') AND p.created_at > NOW() - INTERVAL 1 HOUR))
        AND (? OR p.checked_at IS NULL OR p.checked_at <= NOW() - INTERVAL ? SECOND)`,
    [...params, force, RECHECK_SECONDS]
  );
  if (rows.length) {
    await pool.query("UPDATE payments SET checked_at = NOW() WHERE payment_id IN (?)", [rows.map((p) => p.payment_id)]);
  }
  return rows;
}

// Refunds that are due a check. Each is handed to only one request at a time,
// so opening the page twice never asks for the same refund twice.
async function takeRefunds(target) {
  const [where, params] = scope(target);
  const due = "p.status = 'refund_pending' AND (p.checked_at IS NULL OR p.checked_at <= NOW() - INTERVAL ? SECOND)";
  const [rows] = await pool.query(
    `SELECT p.* FROM payments p JOIN transactions t ON t.transaction_id = p.transaction_id WHERE ${where} AND ${due}`,
    [...params, REFUND_RECHECK_SECONDS]
  );
  const taken = [];
  for (const row of rows) {
    const [result] = await pool.query(`UPDATE payments p SET p.checked_at = NOW() WHERE p.payment_id = ? AND ${due}`, [
      row.payment_id,
      REFUND_RECHECK_SECONDS,
    ]);
    if (result.affectedRows) taken.push(row);
  }
  return taken;
}

const saveRefundRef = (paymentId, refId) =>
  pool.query("UPDATE payments SET refund_ref_id = ? WHERE payment_id = ?", [refId, paymentId]);

const markRefunded = (paymentId) =>
  pool.query(
    "UPDATE payments SET status = 'refunded', refunded_at = NOW() WHERE payment_id = ? AND status = 'refund_pending'",
    [paymentId]
  );

async function balanceFor(sellerId) {
  const [rows] = await pool.query(
    `SELECT p.status, SUM(p.amount) AS total
       FROM payments p
       JOIN transactions t ON t.transaction_id = p.transaction_id
      WHERE t.seller_id = ? AND p.status IN ('held','released')
      GROUP BY p.status`,
    [sellerId]
  );
  const total = (status) => Number(rows.find((row) => row.status === status)?.total || 0);
  return { on_hold: total("held"), earned: total("released") };
}

module.exports = {
  DEAL_PAYMENT_STATUS,
  tookMoney,
  statusForLockedDeal,
  createAttempt,
  release,
  refundLater,
  findByTranId,
  recordPaid,
  markUnpaid,
  takeUnfinished,
  takeRefunds,
  saveRefundRef,
  markRefunded,
  balanceFor,
};
