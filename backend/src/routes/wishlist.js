const express = require("express");
const wishlistController = require("../controllers/wishlistController");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/wishlist — FR4.2 saved listings with current availability
router.get("/", requireAuth, wishlistController.list);

// POST /api/wishlist — FR4.1 add
router.post("/", requireAuth, wishlistController.add);

// DELETE /api/wishlist/:listingId — FR4.1 remove
router.delete("/:listingId", requireAuth, wishlistController.remove);

module.exports = router;
