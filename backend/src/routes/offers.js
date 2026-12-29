const express = require("express");
const offersController = require("../controllers/offersController");
const { requireAuth, requireVerified } = require("../middleware/auth");

const router = express.Router();

// GET /api/offers/mine — FR5 buyer's submitted offers
router.get("/mine", requireAuth, offersController.mine);

// GET /api/offers/listing/:listingId — FR6 seller views incoming offers for own listing
router.get("/listing/:listingId", requireAuth, offersController.forListing);

// POST /api/offers — FR5 submit purchase or swap offer
router.post("/", requireAuth, requireVerified, offersController.create);

// PATCH /api/offers/:id/cancel — FR5 cancel own pending offer
router.patch("/:id/cancel", requireAuth, offersController.cancel);

// PATCH /api/offers/:id/accept — FR6 accept pending offer
router.patch("/:id/accept", requireAuth, offersController.accept);

// PATCH /api/offers/:id/decline — FR6 decline pending offer
router.patch("/:id/decline", requireAuth, offersController.decline);

module.exports = router;
