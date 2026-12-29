const express = require("express");
const upload = require("../upload");
const listingsController = require("../controllers/listingsController");
const { requireAuth, requireVerified, optionalAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/listings — FR1.3 public browse page (active listings only)
router.get("/", optionalAuth, listingsController.list);

// GET /api/listings/mine — FR2.3 seller dashboard (all statuses)
router.get("/mine", requireAuth, listingsController.mine);

// GET /api/listings/:id
router.get("/:id", optionalAuth, listingsController.getById);

// POST /api/listings — FR1.1 + FR1.2 create with photo upload
router.post("/", requireAuth, requireVerified, upload.array("photos", 6), listingsController.create);

// PUT /api/listings/:id — FR2.1 edit own listing
router.put("/:id", requireAuth, upload.array("photos", 6), listingsController.update);

// PATCH /api/listings/:id/status — FR2.2 withdraw / relist
router.patch("/:id/status", requireAuth, listingsController.updateStatus);

// DELETE /api/listings/:id — FR2.2 hard delete
router.delete("/:id", requireAuth, listingsController.remove);

module.exports = router;
