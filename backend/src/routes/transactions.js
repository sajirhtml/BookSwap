const express = require("express");
const transactionsController = require("../controllers/transactionsController");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/transactions — FR7 every deal the user is part of, as buyer or seller
router.get("/", requireAuth, transactionsController.mine);

// PATCH /api/transactions/:id/handover — seller has given the book to the buyer
router.patch("/:id/handover", requireAuth, transactionsController.handover);

// PATCH /api/transactions/:id/receive — buyer has the book, which completes the deal
router.patch("/:id/receive", requireAuth, transactionsController.receive);

// PATCH /api/transactions/:id/problem — buyer didn't receive the book
router.patch("/:id/problem", requireAuth, transactionsController.problem);

// PATCH /api/transactions/:id/cancel — call the deal off and put the book back on sale
router.patch("/:id/cancel", requireAuth, transactionsController.cancel);

module.exports = router;
