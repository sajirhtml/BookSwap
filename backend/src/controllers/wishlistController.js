const wishlistModel = require("../models/wishlistModel");

async function list(req, res, next) {
  try {
    const data = await wishlistModel.listByBuyerId(req.user.user_id);
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function add(req, res, next) {
  try {
    const listingId = Number(req.body.listing_id);
    if (!listingId) {
      return res.status(400).json({ success: false, data: null, error: "listing_id is required" });
    }

    const listing = await wishlistModel.findListingOwnerById(listingId);
    if (!listing) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }
    if (listing.seller_id === req.user.user_id) {
      return res.status(400).json({ success: false, data: null, error: "You can't wishlist your own listing" });
    }

    const data = await wishlistModel.addToWishlist({ buyerId: req.user.user_id, listingId });
    res.status(201).json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function remove(req, res, next) {
  try {
    const data = await wishlistModel.removeFromWishlist({
      buyerId: req.user.user_id,
      listingId: req.params.listingId,
    });
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  list,
  add,
  remove,
};
