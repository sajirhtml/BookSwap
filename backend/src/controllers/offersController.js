const offersModel = require("../models/offersModel");

const OFFER_TYPES = ["purchase", "swap"];

// The smallest and largest payments SSLCommerz accepts, in taka.
const MIN_AMOUNT = 10;
const MAX_AMOUNT = 500000;

async function create(req, res, next) {
  try {
    const listingId = Number(req.body.listing_id);
    const offerType = String(req.body.offer_type || "").trim();

    if (!Number.isInteger(listingId) || listingId <= 0) {
      return res.status(400).json({ success: false, data: null, error: "Valid listing_id is required" });
    }

    if (!OFFER_TYPES.includes(offerType)) {
      return res.status(400).json({ success: false, data: null, error: "offer_type must be purchase or swap" });
    }

    const listing = await offersModel.findListingForOffer(listingId);
    if (!listing) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }

    if (listing.seller_id === req.user.user_id) {
      return res.status(400).json({ success: false, data: null, error: "You cannot make an offer on your own listing" });
    }

    if (listing.status !== "active") {
      return res.status(409).json({ success: false, data: null, error: "This listing is not available for new offers" });
    }

    let offerAmount = null;
    let swapItemDescription = null;

    if (offerType === "purchase") {
      offerAmount = Number(req.body.offer_amount);
      if (!Number.isFinite(offerAmount) || offerAmount < MIN_AMOUNT || offerAmount > MAX_AMOUNT) {
        return res.status(400).json({
          success: false,
          data: null,
          error: `Offer between ৳${MIN_AMOUNT} and ৳${MAX_AMOUNT.toLocaleString("en-US")}`,
        });
      }
    } else {
      swapItemDescription = String(req.body.swap_item_description || "").trim();
      if (!swapItemDescription) {
        return res.status(400).json({ success: false, data: null, error: "swap_item_description is required for a swap offer" });
      }
      if (swapItemDescription.length > 255) {
        return res.status(400).json({ success: false, data: null, error: "swap_item_description must be under 255 characters" });
      }
    }

    const existingPending = await offersModel.findPendingOfferByBuyerAndListing({
      buyerId: req.user.user_id,
      listingId,
    });
    if (existingPending) {
      return res.status(409).json({ success: false, data: null, error: "You already have a pending offer on this listing" });
    }

    const data = await offersModel.createOffer({
      listingId,
      buyerId: req.user.user_id,
      offerType,
      offerAmount,
      swapItemDescription,
    });

    res.status(201).json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function mine(req, res, next) {
  try {
    const data = await offersModel.listOffersByBuyer(req.user.user_id);
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function forListing(req, res, next) {
  try {
    const listingId = Number(req.params.listingId);
    if (!Number.isInteger(listingId) || listingId <= 0) {
      return res.status(400).json({ success: false, data: null, error: "Invalid listing id" });
    }

    const listing = await offersModel.findListingForOffer(listingId);
    if (!listing) {
      return res.status(404).json({ success: false, data: null, error: "Listing not found" });
    }

    if (listing.seller_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only view offers for your own listings" });
    }

    const data = await offersModel.listOffersForListing(listingId);
    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function cancel(req, res, next) {
  try {
    const offer = await offersModel.findOfferById(req.params.id);
    if (!offer) {
      return res.status(404).json({ success: false, data: null, error: "Offer not found" });
    }

    if (offer.buyer_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only cancel your own offer" });
    }

    if (offer.status !== "pending") {
      return res.status(409).json({ success: false, data: null, error: "Only pending offers can be cancelled" });
    }

    const data = await offersModel.cancelOffer({
      offerId: offer.offer_id,
      buyerId: req.user.user_id,
    });

    if (!data) {
      return res.status(409).json({ success: false, data: null, error: "The offer is no longer pending" });
    }

    res.json({ success: true, data, error: null });
  } catch (err) {
    next(err);
  }
}

async function respond(req, res, next, action) {
  try {
    const offer = await offersModel.findOfferById(req.params.id);
    if (!offer) {
      return res.status(404).json({ success: false, data: null, error: "Offer not found" });
    }

    if (offer.seller_id !== req.user.user_id) {
      return res.status(403).json({ success: false, data: null, error: "You can only respond to offers on your own listings" });
    }

    if (offer.status !== "pending") {
      return res.status(409).json({ success: false, data: null, error: "Only pending offers can be accepted or declined" });
    }

    if (action === "accept" && offer.listing_status !== "active") {
      return res.status(409).json({ success: false, data: null, error: "This listing is no longer active" });
    }

    const result = await offersModel.respondToOffer({
      offerId: offer.offer_id,
      sellerId: req.user.user_id,
      action,
    });

    if (result.outcome === "not_found") {
      return res.status(404).json({ success: false, data: null, error: "Offer not found" });
    }
    if (result.outcome === "forbidden") {
      return res.status(403).json({ success: false, data: null, error: "You can only respond to offers on your own listings" });
    }
    if (result.outcome === "not_pending") {
      return res.status(409).json({ success: false, data: null, error: "The offer is no longer pending" });
    }
    if (result.outcome === "already_accepted") {
      return res.status(409).json({ success: false, data: null, error: "You already accepted an offer for this book" });
    }
    if (result.outcome === "listing_unavailable") {
      return res.status(409).json({ success: false, data: null, error: "This listing is no longer active" });
    }

    res.json({
      success: true,
      data: {
        offer: result.offer,
        transaction: result.transaction,
      },
      error: null,
    });
  } catch (err) {
    next(err);
  }
}

function accept(req, res, next) {
  return respond(req, res, next, "accept");
}

function decline(req, res, next) {
  return respond(req, res, next, "decline");
}

module.exports = {
  create,
  mine,
  forListing,
  cancel,
  accept,
  decline,
};
