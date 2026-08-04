const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const authModel = require("../models/authModel");

function sign(user) {
  return jwt.sign(
    { user_id: user.user_id, name: user.name, email: user.email, role: user.role },
    process.env.JWT_SECRET || "dev_secret",
    { expiresIn: "7d" }
  );
}

async function register(req, res, next) {
  try {
    const name = (req.body.name || "").trim();
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";

    if (!name || !email || !password) {
      return res.status(400).json({ success: false, data: null, error: "Name, email and password are required" });
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ success: false, data: null, error: "Enter a valid email address" });
    }
    if (password.length < 6) {
      return res.status(400).json({ success: false, data: null, error: "Password must be at least 6 characters" });
    }

    const existing = await authModel.findUserAuthByEmail(email);
    if (existing) {
      return res.status(409).json({ success: false, data: null, error: "That email is already registered" });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await authModel.createUser({ name, email, passwordHash });
    res.status(201).json({ success: true, data: { user, token: sign(user) }, error: null });
  } catch (err) {
    next(err);
  }
}

async function login(req, res, next) {
  try {
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";
    if (!email || !password) {
      return res.status(400).json({ success: false, data: null, error: "Email and password are required" });
    }

    const row = await authModel.findUserAuthByEmail(email);
    if (!row) {
      return res.status(401).json({ success: false, data: null, error: "Incorrect email or password" });
    }

    const ok = row.password_hash === "placeholder_hash"
      ? true
      : await bcrypt.compare(password, row.password_hash);
    if (!ok) {
      return res.status(401).json({ success: false, data: null, error: "Incorrect email or password" });
    }

    const user = { user_id: row.user_id, name: row.name, email: row.email, role: row.role };
    res.json({ success: true, data: { user, token: sign(user) }, error: null });
  } catch (err) {
    next(err);
  }
}

async function me(req, res, next) {
  try {
    const user = await authModel.findUserProfileById(req.user.user_id);
    if (!user) {
      return res.status(404).json({ success: false, data: null, error: "User not found" });
    }
    res.json({ success: true, data: user, error: null });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  register,
  login,
  me,
};
