const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");

const pool = require("./db");
const { UPLOAD_DIR } = require("./upload");
const authRoutes = require("./routes/auth");
const listingRoutes = require("./routes/listings");
const wishlistRoutes = require("./routes/wishlist");
const offerRoutes = require("./routes/offers");
const transactionRoutes = require("./routes/transactions");
const payments = require("./routes/payments");

const app = express();

const defaultOrigins = ["http://localhost:5173", "http://localhost:5174"];
const configuredOrigins = (process.env.CLIENT_ORIGIN || "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const allowedOrigins = configuredOrigins.length ? configuredOrigins : defaultOrigins;

app.use("/api/payments", payments.gatewayRouter);
app.use(
  cors({
    origin(origin, cb) {
      // Allow non-browser clients (no Origin header) and configured browser origins.
      if (!origin || allowedOrigins.includes(origin)) return cb(null, true);
      return cb(new Error(`CORS blocked for origin: ${origin}`));
    },
  })
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Uploaded listing photos are served statically from /uploads/<filename>
app.use("/uploads", express.static(UPLOAD_DIR));

app.get("/api/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ success: true, data: { db: "connected" }, error: null });
  } catch (err) {
    res.status(500).json({ success: false, data: null, error: err.message });
  }
});

app.use("/api/auth", authRoutes);
app.use("/api/listings", listingRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/offers", offerRoutes);
app.use("/api/transactions", transactionRoutes);
app.use("/api/payments", payments.router);

app.use((_req, res) => {
  res.status(404).json({ success: false, data: null, error: "Endpoint not found" });
});

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error(err);
  // MulterError covers upload limits: file too large, too many files, etc.
  const status = err.status || (err instanceof multer.MulterError ? 400 : 500);
  res.status(status).json({ success: false, data: null, error: err.message || "Server error" });
});

module.exports = app;
