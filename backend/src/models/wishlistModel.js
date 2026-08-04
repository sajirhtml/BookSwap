const pool = require("../db");

async function listByBuyerId(buyerId) {
  const [rows] = await pool.query(
    `SELECT w.wishlist_id, w.added_at,
            l.listing_id, l.title, l.author, l.course_code, l.\`condition\`,
            l.price, l.exchange_preference, l.status,
            u.name AS seller_name
       FROM wishlists w
       JOIN listings l ON l.listing_id = w.listing_id
       JOIN users u ON u.user_id = l.seller_id
      WHERE w.buyer_id = ?
      ORDER BY w.added_at DESC`,
    [buyerId]
  );

  if (!rows.length) return rows;

  const ids = rows.map((r) => r.listing_id);
  const [photos] = await pool.query(
    `SELECT listing_id, photo_url FROM listing_photos WHERE listing_id IN (${ids.map(() => "?").join(",")})`,
    ids
  );

  const byListing = new Map();
  for (const p of photos) {
    if (!byListing.has(p.listing_id)) byListing.set(p.listing_id, []);
    byListing.get(p.listing_id).push(p);
  }

  return rows.map((r) => ({ ...r, photos: byListing.get(r.listing_id) || [] }));
}

async function findListingOwnerById(listingId) {
  const [rows] = await pool.query("SELECT seller_id FROM listings WHERE listing_id = ?", [listingId]);
  return rows[0] || null;
}

async function addToWishlist({ buyerId, listingId }) {
  await pool.query("INSERT IGNORE INTO wishlists (buyer_id, listing_id) VALUES (?, ?)", [buyerId, listingId]);
  return { listing_id: listingId, wishlisted: true };
}

async function removeFromWishlist({ buyerId, listingId }) {
  await pool.query("DELETE FROM wishlists WHERE buyer_id = ? AND listing_id = ?", [buyerId, listingId]);
  return { listing_id: Number(listingId), wishlisted: false };
}

module.exports = {
  listByBuyerId,
  findListingOwnerById,
  addToWishlist,
  removeFromWishlist,
};
