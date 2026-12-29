const listingsModel = require("../models/listingsModel");
const {
  CONDITIONS,
  STATUSES,
  validateListing,
  parsePhotoUrls,
} = require("../validators/listingsValidator");

// While a book has a deal, the deal decides its status. Returns why a change is refused, or null.
async function statusChangeError(listingId, currentStatus, newStatus) {
  if (!newStatus || newStatus === currentStatus) return null;
  const deal = await listingsModel.findLiveDealStatus(listingId);
  if (deal === "in_progress") {
    return "This book has an accepted offer, so its status can't be changed. Cancel the deal first, on the Transactions page.";
  }
  if (deal === "completed") return "This book has been sold, so its status can't be changed.";
  return null;
}

function parseNonNegativeNumber(rawValue, fieldName) {
  if (rawValue === undefined || rawValue === null || String(rawValue).trim() === "") {
    return { value: null, error: null };
  }

  const value = Number(rawValue);
  if (!Number.isFinite(value) || value < 0) {
    return { value: null, error: `${fieldName} must be a non-negative number` };
  }

  return { value, error: null };
}

async function list(req, res, next) {
  try {
    const search = (req.query.search || "").trim();
    const course = (req.query.course_code || "").trim();
    const condition = (req.query.condition || "").trim();

    const pageRaw = Number(req.query.page || 1);
    const limitRaw = Number(req.query.limit || 6);
    const page = Number.isInteger(pageRaw) && pageRaw > 0 ? pageRaw : 1;
    const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(limitRaw, 50) : 6;

    const parsedMin = parseNonNegativeNumber(req.query.min_price, "min_price");
    const parsedMax = parseNonNegativeNumber(req.query.max_price, "max_price");

    if (parsedMin.error || parsedMax.error) {
      return res.status(400).json({
        success: false,
        data: null,
        error: parsedMin.error || parsedMax.error,
      });
    }

    if (parsedMin.value !== null && parsedMax.value !== null && parsedMin.value > parsedMax.value) {
      return res.status(400).json({
        success: false,
        data: null,
        error: "min_price cannot be greater than max_price",
      });
    }

    const result = await listingsModel.listActive({
      search,
      course,
      condition,
      validConditions: CONDITIONS,
      minPrice: parsedMin.value,
      maxPrice: parsedMax.value,
      page,
      limit,
    });

    if (req.user) {
      const wishlistedIds = await listingsModel.getWishlistedIdsForBuyer(req.user.user_id);
      const saved = new Set(wishlistedIds);
      result.listings = result.listings.map((l) => ({
        ...l,
        wishlisted: saved.has(l.listing_id),
      }));
    }

    res.json({ success: true, data: result, error: null });
  } catch (err) {
    next(err);
  }
}

async function mine(req, res, next) {
  try {
    const data = await listingsModel.listMineBySellerId(req.user.user_id);
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function getById(req, res, next) {
  try {
    const listing = await listingsModel.findDetailedById(req.params.id);
    if (!listing) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }

    const isOwner = req.user && req.user.user_id === listing.seller_id;
    if (listing.status === "withdrawn" && !isOwner) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }

    let wishlisted = false;
    if (req.user) {
      wishlisted = await listingsModel.isWishlistedByBuyer({
        buyerId: req.user.user_id,
        listingId: listing.listing_id,
      });
    }

    res.json({ success: true, data: { ...listing, wishlisted, is_owner: !!isOwner }, error: null });
  } catch (err) {
    next(err);
  }
}

async function create(req, res, next) {
  try {
    const { errors, values } = validateListing(req.body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ success: false, data: { errors }, error: "Please fix the highlighted fields" });
    }

    const listing = await listingsModel.createListingWithPhotos({
      sellerId: req.user.user_id,
      values,
      files: req.files,
    });

    res.status(201).json({ success: true, data: listing, error: null });
  } catch (err) {
    next(err);
  }
}

async function update(req, res, next) {
  try {
    const owned = await listingsModel.findOwnerByListingId(req.params.id);
    if (!owned) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }
    if (owned.seller_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only edit your own listings" });
    }

    const { errors, values } = validateListing(req.body);
    if (Object.keys(errors).length) {
      return res.status(400).json({ success: false, data: { errors }, error: "Please fix the highlighted fields" });
    }

    const blocked = await statusChangeError(req.params.id, owned.status, values.status);
    if (blocked) {
      return res.status(409).json({ success: false, data: null, error: blocked });
    }

    const listing = await listingsModel.updateListingWithPhotos({
      listingId: req.params.id,
      values,
      keepPhotoUrls: parsePhotoUrls(req.body),
      files: req.files,
    });

    res.json({ success: true, data: listing, error: null });
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const status = String(req.body.status || "");
    if (!STATUSES.includes(status)) {
      return res.status(400).json({ success: false, data: null, error: "Invalid status" });
    }

    const owned = await listingsModel.findOwnerByListingId(req.params.id);
    if (!owned) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }
    if (owned.seller_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only change your own listings" });
    }

    const blocked = await statusChangeError(req.params.id, owned.status, status);
    if (blocked) {
      return res.status(409).json({ success: false, data: null, error: blocked });
    }

    const data = await listingsModel.updateListingStatus({ listingId: req.params.id, status });
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const owned = await listingsModel.findOwnerByListingId(req.params.id);
    if (!owned) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }
    if (owned.seller_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only delete your own listings" });
    }

    const protectedListing = await listingsModel.hasAcceptedOfferOrTransaction(req.params.id);
    if (protectedListing) {
      return res.status(409).json({
        success: false,
        data: null,
        error: "This listing cannot be deleted because it has an accepted offer or transaction",
      });
    }

    const data = await listingsModel.deleteListingById(req.params.id);
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  mine,
  getById,
  create,
  update,
  updateStatus,
  remove,
};
