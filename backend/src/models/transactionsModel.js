const pool = require("../db");
const paymentsModel = require("./paymentsModel");
const { isConfigured: paymentsOn } = require("../services/sslcommerz");

// Once the seller hands the book over, the deal completes by itself after this
// many days unless the buyer reports a problem.
const AUTO_COMPLETE_DAYS = 7;

const SELECT_DEAL = `
  SELECT t.*,
         l.title AS listing_title, l.status AS listing_status,
         (SELECT p.photo_url FROM listing_photos p
           WHERE p.listing_id = t.listing_id ORDER BY p.photo_id LIMIT 1) AS photo_url,
         o.swap_item_description,
         (${paymentsModel.DEAL_PAYMENT_STATUS.replace("?", "t.transaction_id")}) AS payment_status,
         buyer.name AS buyer_name,
         seller.name AS seller_name
    FROM transactions t
    JOIN listings l ON l.listing_id = t.listing_id
    JOIN offers o ON o.offer_id = t.offer_id
    JOIN users buyer ON buyer.user_id = t.buyer_id
    JOIN users seller ON seller.user_id = t.seller_id`;

// The one place that decides who can do what next. The website shows a button
// for each action listed here, and the API refuses everything else.
function allowedActions(deal, userId) {
  if (deal.status !== "in_progress") return [];
  const selling = userId === deal.seller_id;

  if (!deal.handed_over_at) {
    // A payment SSLCommerz calls risky is held, but the book must not change hands.
    if (deal.payment_status === "review") return ["cancel"];
    const unpaid = deal.deal_type === "purchase" && deal.payment_status !== "held" && paymentsOn();
    if (selling) return unpaid ? ["cancel"] : ["handover", "cancel"];
    return unpaid ? ["pay", "cancel"] : ["cancel"];
  }

  if (selling) return deal.problem_reported_at ? ["cancel"] : [];
  return deal.problem_reported_at ? ["receive"] : ["receive", "problem"];
}

function present(deal, userId) {
  return {
    ...deal,
    role: userId === deal.seller_id ? "seller" : "buyer",
    actions: allowedActions(deal, userId),
    auto_complete_days: AUTO_COMPLETE_DAYS,
  };
}

async function completeOverdueDeals(userId) {
  await pool.query(
    `UPDATE transactions t
       JOIN listings l ON l.listing_id = t.listing_id
       LEFT JOIN payments p ON p.transaction_id = t.transaction_id AND p.status = 'held'
        SET t.status = 'completed',
            t.completed_at = t.handed_over_at + INTERVAL ? DAY,
            l.status = 'sold',
            p.status = 'released',
            p.released_at = NOW()
      WHERE (t.buyer_id = ? OR t.seller_id = ?)
        AND t.status = 'in_progress'
        AND t.problem_reported_at IS NULL
        AND t.handed_over_at <= NOW() - INTERVAL ? DAY`,
    [AUTO_COMPLETE_DAYS, userId, userId, AUTO_COMPLETE_DAYS]
  );
}

async function listForUser(userId) {
  await completeOverdueDeals(userId);
  const [rows] = await pool.query(
    `${SELECT_DEAL}
      WHERE t.buyer_id = ? OR t.seller_id = ?
      ORDER BY t.created_at DESC, t.transaction_id DESC`,
    [userId, userId]
  );
  return rows.map((deal) => present(deal, userId));
}

async function findForUser(transactionId, userId) {
  const [rows] = await pool.query(
    `${SELECT_DEAL} WHERE t.transaction_id = ? AND (t.buyer_id = ? OR t.seller_id = ?)`,
    [transactionId, userId, userId]
  );
  return rows.length ? present(rows[0], userId) : null;
}

const APPLY = {
  // Only saves the attempt. The money moves on SSLCommerz's own page.
  pay: (conn, deal) => paymentsModel.createAttempt(conn, deal),

  async handover(conn, deal) {
    await conn.query("UPDATE transactions SET handed_over_at = NOW() WHERE transaction_id = ?", [deal.transaction_id]);
  },

  async problem(conn, deal) {
    await conn.query("UPDATE transactions SET problem_reported_at = NOW() WHERE transaction_id = ?", [
      deal.transaction_id,
    ]);
  },

  async receive(conn, deal) {
    await conn.query("UPDATE transactions SET status = 'completed', completed_at = NOW() WHERE transaction_id = ?", [
      deal.transaction_id,
    ]);
    await conn.query("UPDATE listings SET status = 'sold' WHERE listing_id = ?", [deal.listing_id]);
    await paymentsModel.release(conn, deal.transaction_id);
  },

  async cancel(conn, deal, userId) {
    await conn.query(
      "UPDATE transactions SET status = 'cancelled', cancelled_at = NOW(), cancelled_by = ? WHERE transaction_id = ?",
      [userId, deal.transaction_id]
    );
    await conn.query("UPDATE offers SET status = 'cancelled' WHERE offer_id = ?", [deal.offer_id]);
    await conn.query("UPDATE listings SET status = 'active' WHERE listing_id = ?", [deal.listing_id]);
    await paymentsModel.refundLater(conn, deal.transaction_id);
  },
};

async function applyAction({ transactionId, userId, action }) {
  await completeOverdueDeals(userId);

  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // Locks the deal and its listing, so two people clicking at once take turns.
    const [rows] = await conn.query(
      `SELECT t.*
         FROM transactions t
         JOIN listings l ON l.listing_id = t.listing_id
        WHERE t.transaction_id = ? AND (t.buyer_id = ? OR t.seller_id = ?)
        FOR UPDATE`,
      [transactionId, userId, userId]
    );
    if (!rows.length) {
      await conn.rollback();
      return { outcome: "not_found" };
    }

    // Read after the lock, so a payment saved a moment ago is never missed.
    const deal = { ...rows[0], payment_status: await paymentsModel.statusForLockedDeal(conn, transactionId) };
    if (!allowedActions(deal, userId).includes(action)) {
      await conn.rollback();
      return { outcome: "not_allowed", status: deal.status, payment_status: deal.payment_status };
    }

    const extra = await APPLY[action](conn, deal, userId);
    const [updated] = await conn.query(`${SELECT_DEAL} WHERE t.transaction_id = ?`, [transactionId]);
    await conn.commit();

    return { outcome: "ok", deal: present(updated[0], userId), extra };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  listForUser,
  findForUser,
  applyAction,
};
