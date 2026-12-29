const express = require("express");
const authController = require("../controllers/authController");
const { requireLogin, requireAuth } = require("../middleware/auth");

const router = express.Router();

// POST /api/auth/session — after logging in with Firebase, get or create the BookSwap account
router.post("/session", requireLogin, authController.session);

// GET /api/auth/me
router.get("/me", requireAuth, authController.me);

module.exports = router;
