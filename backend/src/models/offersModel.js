const pool = require("../db");

async function findListingForOffer(listingId) {
  const [rows] = await pool.query(
    `SELECT l.listing_id, l.seller_id, l.title, l.price, l.exchange_preference, l.status,
            u.name AS seller_name
       FROM listings l
       JOIN users u ON u.user_id = l.seller_id
      WHERE l.listing_id = ?`,
    [listingId]
  );
  return rows[0] || null;
}

async function findOfferById(offerId) {
  const [rows] = await pool.query(
    `SELECT o.*,
            l.seller_id, l.title AS listing_title, l.status AS listing_status,
            buyer.name AS buyer_name,
            seller.name AS seller_name
       FROM offers o
       JOIN listings l ON l.listing_id = o.listing_id
       JOIN users buyer ON buyer.user_id = o.buyer_id
       JOIN users seller ON seller.user_id = l.seller_id
      WHERE o.offer_id = ?`,
    [offerId]
  );
  return rows[0] || null;
}

async function findPendingOfferByBuyerAndListing({ buyerId, listingId }) {
  const [rows] = await pool.query(
    "SELECT offer_id FROM offers WHERE buyer_id = ? AND listing_id = ? AND status = 'pending' LIMIT 1",
    [buyerId, listingId]
  );
  return rows[0] || null;
}

async function createOffer({ listingId, buyerId, offerType, offerAmount, swapItemDescription }) {
  const [result] = await pool.query(
    `INSERT INTO offers
      (listing_id, buyer_id, offer_type, offer_amount, swap_item_description, status)
     VALUES (?, ?, ?, ?, ?, 'pending')`,
    [listingId, buyerId, offerType, offerAmount, swapItemDescription]
  );

  return findOfferById(result.insertId);
}

async function cancelOffer({ offerId, buyerId }) {
  const [result] = await pool.query(
    `UPDATE offers
        SET status = 'cancelled', responded_at = CURRENT_TIMESTAMP
      WHERE offer_id = ? AND buyer_id = ? AND status = 'pending'`,
    [offerId, buyerId]
  );

  if (!result.affectedRows) return null;
  return findOfferById(offerId);
}

async function listOffersByBuyer(buyerId) {
  const [rows] = await pool.query(
    `SELECT o.*,
            l.title AS listing_title,
            l.status AS listing_status,
            l.price AS listing_price,
            l.seller_id,
            seller.name AS seller_name
       FROM offers o
       JOIN listings l ON l.listing_id = o.listing_id
       JOIN users seller ON seller.user_id = l.seller_id
      WHERE o.buyer_id = ?
      ORDER BY o.created_at DESC`,
    [buyerId]
  );
  return rows;
}

async function listOffersForListing(listingId) {
  const [rows] = await pool.query(
    `SELECT o.*,
            buyer.name AS buyer_name,
            buyer.email AS buyer_email
       FROM offers o
       JOIN users buyer ON buyer.user_id = o.buyer_id
      WHERE o.listing_id = ?
      ORDER BY o.created_at DESC`,
    [listingId]
  );
  return rows;
}

async function respondToOffer({ offerId, sellerId, action }) {
  const conn = await pool.getConnection();

  try {
    await conn.beginTransaction();

    const [rows] = await conn.query(
      `SELECT o.*,
              l.seller_id,
              l.title AS listing_title,
              l.status AS listing_status
         FROM offers o
         JOIN listings l ON l.listing_id = o.listing_id
        WHERE o.offer_id = ?
        FOR UPDATE`,
      [offerId]
    );

    if (!rows.length) {
      await conn.rollback();
      return { outcome: "not_found" };
    }

    const offer = rows[0];

    if (offer.seller_id !== sellerId) {
      await conn.rollback();
      return { outcome: "forbidden" };
    }

    if (offer.status !== "pending") {
      await conn.rollback();
      return { outcome: "not_pending", status: offer.status };
    }

    if (action === "accept" && offer.listing_status !== "active") {
      await conn.rollback();
      return { outcome: "listing_unavailable", listing_status: offer.listing_status };
    }

    // The listing row is locked above, so this can't race with another accept.
    if (action === "accept") {
      const [deals] = await conn.query(
        `SELECT 1 FROM offers WHERE listing_id = ? AND status = 'accepted'
         UNION
         SELECT 1 FROM transactions WHERE listing_id = ?`,
        [offer.listing_id, offer.listing_id]
      );
      if (deals.length) {
        await conn.rollback();
        return { outcome: "already_accepted" };
      }
    }

    const newStatus = action === "accept" ? "accepted" : "declined";

    await conn.query(
      "UPDATE offers SET status = ?, responded_at = CURRENT_TIMESTAMP WHERE offer_id = ?",
      [newStatus, offerId]
    );

    let transaction = null;

    if (action === "accept") {
      await conn.query("UPDATE listings SET status = 'reserved' WHERE listing_id = ?", [offer.listing_id]);

      // Fix applied: any OTHER still-pending offer on this same listing must
      // be auto-declined once one offer is accepted — otherwise a buyer's
      // offer is left silently "pending" forever on a book that's already
      // gone, which is confusing and never gets cleaned up anywhere else.
      await conn.query(
        `UPDATE offers
            SET status = 'declined', responded_at = CURRENT_TIMESTAMP
          WHERE listing_id = ? AND offer_id != ? AND status = 'pending'`,
        [offer.listing_id, offerId]
      );

      const [transactionResult] = await conn.query(
        `INSERT INTO transactions
          (listing_id, offer_id, buyer_id, seller_id, status)
         VALUES (?, ?, ?, ?, 'completed')`,
        [offer.listing_id, offer.offer_id, offer.buyer_id, sellerId]
      );

      const [transactionRows] = await conn.query(
        "SELECT * FROM transactions WHERE transaction_id = ?",
        [transactionResult.insertId]
      );
      transaction = transactionRows[0];
    }

    const [updatedOfferRows] = await conn.query("SELECT * FROM offers WHERE offer_id = ?", [offerId]);

    await conn.commit();

    return {
      outcome: "ok",
      offer: updatedOfferRows[0],
      transaction,
    };
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

module.exports = {
  findListingForOffer,
  findOfferById,
  findPendingOfferByBuyerAndListing,
  createOffer,
  cancelOffer,
  listOffersByBuyer,
  listOffersForListing,
  respondToOffer,
};
