const listingsModel = require("../models/listingsModel");
const {
  CONDITIONS,
  STATUSES,
  validateListing,
  parsePhotoUrls,
} = require("../validators/listingsValidator");

async function list(req, res, next) {
  try {
    const search = (req.query.search || "").trim();
    const course = (req.query.course_code || "").trim();
    const condition = (req.query.condition || "").trim();

    let data = await listingsModel.listActive({ search, course, condition, validConditions: CONDITIONS });

    if (req.user) {
      const wishlistedIds = await listingsModel.getWishlistedIdsForBuyer(req.user.user_id);
      const saved = new Set(wishlistedIds);
      data = data.map((l) => ({ ...l, wishlisted: saved.has(l.listing_id) }));
    }

    res.json({ success: true, data, error: null });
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
