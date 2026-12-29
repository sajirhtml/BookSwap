const pool = require("../db");

// True while a book is promised to a buyer (in progress) or sold (completed).
const HAS_DEAL = `EXISTS(SELECT 1 FROM transactions t
                 WHERE t.listing_id = l.listing_id AND t.status <> 'cancelled') AS has_deal`;

async function attachPhotos(listings) {
  if (!listings.length) return listings;
  const ids = listings.map((l) => l.listing_id);
  const [photos] = await pool.query(
    `SELECT photo_id, listing_id, photo_url FROM listing_photos WHERE listing_id IN (${ids.map(() => "?").join(",")})`,
    ids
  );
  const byListing = new Map();
  for (const p of photos) {
    if (!byListing.has(p.listing_id)) byListing.set(p.listing_id, []);
    byListing.get(p.listing_id).push(p);
  }
  return listings.map((l) => ({ ...l, photos: byListing.get(l.listing_id) || [] }));
}

function buildActiveWhere({ search, course, condition, validConditions, minPrice, maxPrice }) {
  const where = ["l.status = 'active'"];
  const params = [];

  if (search) {
    where.push("(l.title LIKE ? OR l.author LIKE ? OR l.course_code LIKE ?)");
    const pattern = `%${search}%`;
    params.push(pattern, pattern, pattern);
  }
  if (course) {
    where.push("l.course_code = ?");
    params.push(course);
  }
  if (condition && validConditions.includes(condition)) {
    where.push("l.`condition` = ?");
    params.push(condition);
  }
  if (minPrice !== null) {
    where.push("l.price >= ?");
    params.push(minPrice);
  }
  if (maxPrice !== null) {
    where.push("l.price <= ?");
    params.push(maxPrice);
  }

  return { where, params };
}

async function listActive({
  search,
  course,
  condition,
  validConditions,
  minPrice,
  maxPrice,
  page,
  limit,
}) {
  const { where, params } = buildActiveWhere({
    search,
    course,
    condition,
    validConditions,
    minPrice,
    maxPrice,
  });

  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS total
       FROM listings l
      WHERE ${where.join(" AND ")}`,
    params
  );

  const total = Number(countRows[0].total);
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const [rows] = await pool.query(
    `SELECT l.*, u.name AS seller_name
       FROM listings l
       JOIN users u ON u.user_id = l.seller_id
      WHERE ${where.join(" AND ")}
      ORDER BY l.created_at DESC
      LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  return {
    listings: await attachPhotos(rows),
    pagination: {
      page: safePage,
      limit,
      total,
      total_pages: totalPages,
    },
  };
}

async function listMineBySellerId(sellerId) {
  const [rows] = await pool.query(
    `SELECT l.*, u.name AS seller_name, ${HAS_DEAL}
       FROM listings l
       JOIN users u ON u.user_id = l.seller_id
      WHERE l.seller_id = ?
      ORDER BY l.updated_at DESC`,
    [sellerId]
  );
  return attachPhotos(rows.map((row) => ({ ...row, has_deal: Boolean(row.has_deal) })));
}

async function getWishlistedIdsForBuyer(buyerId) {
  const [rows] = await pool.query("SELECT listing_id FROM wishlists WHERE buyer_id = ?", [buyerId]);
  return rows.map((w) => w.listing_id);
}

async function findDetailedById(listingId) {
  const [rows] = await pool.query(
    `SELECT l.*, u.name AS seller_name, u.avg_rating AS seller_rating, ${HAS_DEAL}
       FROM listings l
       JOIN users u ON u.user_id = l.seller_id
      WHERE l.listing_id = ?`,
    [listingId]
  );
  if (!rows.length) return null;
  const [listing] = await attachPhotos(rows);
  return { ...listing, has_deal: Boolean(listing.has_deal) };
}

async function isWishlistedByBuyer({ buyerId, listingId }) {
  const [rows] = await pool.query(
    "SELECT wishlist_id FROM wishlists WHERE buyer_id = ? AND listing_id = ?",
    [buyerId, listingId]
  );
  return rows.length > 0;
}

async function findOwnerByListingId(listingId) {
  const [rows] = await pool.query("SELECT seller_id, status FROM listings WHERE listing_id = ?", [listingId]);
  return rows[0] || null;
}

// "in_progress", "completed", or null when the book has no deal (or only cancelled ones).
async function findLiveDealStatus(listingId) {
  const [rows] = await pool.query(
    "SELECT status FROM transactions WHERE listing_id = ? AND status <> 'cancelled' LIMIT 1",
    [listingId]
  );
  return rows.length ? rows[0].status : null;
}

// Also counts cancelled deals: deleting the listing would erase them from people's history.
async function hasAcceptedOfferOrTransaction(listingId) {
  const [rows] = await pool.query(
    `SELECT
       EXISTS(SELECT 1 FROM offers WHERE listing_id = ? AND status = 'accepted') AS has_accepted_offer,
       EXISTS(SELECT 1 FROM transactions WHERE listing_id = ?) AS has_transaction`,
    [listingId, listingId]
  );

  return Boolean(rows[0].has_accepted_offer || rows[0].has_transaction);
}

async function createListingWithPhotos({ sellerId, values, files }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [result] = await conn.query(
      "INSERT INTO listings (seller_id, title, author, course_code, `condition`, price, exchange_preference, status) VALUES (?, ?, ?, ?, ?, ?, ?, 'active')",
      [
        sellerId,
        values.title,
        values.author,
        values.course_code,
        values.condition,
        values.price,
        values.exchange_preference,
      ]
    );

    const listingId = result.insertId;
    for (const file of files || []) {
      await conn.query("INSERT INTO listing_photos (listing_id, photo_url) VALUES (?, ?)", [
        listingId,
        `/uploads/${file.filename}`,
      ]);
    }

    await conn.commit();

    const [rows] = await pool.query("SELECT * FROM listings WHERE listing_id = ?", [listingId]);
    const [listing] = await attachPhotos(rows);
    return listing;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function updateListingWithPhotos({ listingId, values, keepPhotoUrls, files }) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query(
      "UPDATE listings SET title = ?, author = ?, course_code = ?, `condition` = ?, price = ?, exchange_preference = ?, status = COALESCE(?, status) WHERE listing_id = ?",
      [
        values.title,
        values.author,
        values.course_code,
        values.condition,
        values.price,
        values.exchange_preference,
        values.status || null,
        listingId,
      ]
    );

    if (keepPhotoUrls.length) {
      await conn.query(
        `DELETE FROM listing_photos WHERE listing_id = ? AND photo_url NOT IN (${keepPhotoUrls.map(() => "?").join(",")})`,
        [listingId, ...keepPhotoUrls]
      );
    } else {
      await conn.query("DELETE FROM listing_photos WHERE listing_id = ?", [listingId]);
    }

    for (const file of files || []) {
      await conn.query("INSERT INTO listing_photos (listing_id, photo_url) VALUES (?, ?)", [
        listingId,
        `/uploads/${file.filename}`,
      ]);
    }

    await conn.commit();

    const [rows] = await pool.query("SELECT * FROM listings WHERE listing_id = ?", [listingId]);
    const [listing] = await attachPhotos(rows);
    return listing;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

async function updateListingStatus({ listingId, status }) {
  await pool.query("UPDATE listings SET status = ? WHERE listing_id = ?", [status, listingId]);
  return { listing_id: Number(listingId), status };
}

async function deleteListingById(listingId) {
  await pool.query("DELETE FROM listings WHERE listing_id = ?", [listingId]);
  return { listing_id: Number(listingId) };
}

module.exports = {
  listActive,
  listMineBySellerId,
  getWishlistedIdsForBuyer,
  findDetailedById,
  isWishlistedByBuyer,
  findOwnerByListingId,
  findLiveDealStatus,
  hasAcceptedOfferOrTransaction,
  createListingWithPhotos,
  updateListingWithPhotos,
  updateListingStatus,
  deleteListingById,
};
