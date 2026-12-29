const express = require("express");
const paymentsController = require("../controllers/paymentsController");
const { requireAuth, requireVerified } = require("../middleware/auth");

const router = express.Router();

// POST /api/payments/start — buyer gets the address of a payment page for their deal
router.post("/start", requireAuth, requireVerified, paymentsController.start);

// These two are called from SSLCommerz's site, so app.js puts them before the
// check that only lets our own website in.
const gatewayRouter = express.Router();
gatewayRouter.use(express.urlencoded({ extended: false }));

// /api/payments/return/success|fail|cancel/:tranId — buyer comes back from the payment page
gatewayRouter.all("/return/:result(success|fail|cancel)/:tranId?", paymentsController.comeBack);

// POST /api/payments/ipn — SSLCommerz reports a payment, server to server
gatewayRouter.post("/ipn", paymentsController.notice);

module.exports = { router, gatewayRouter };
