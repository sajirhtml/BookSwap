const jwt = require("jsonwebtoken");

// Attaches req.user = { user_id, name, email, role } from the Bearer token.
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) {
    return res.status(401).json({ success: false, data: null, error: "Not logged in" });
  }
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET || "dev_secret");
    next();
  } catch {
    return res.status(401).json({ success: false, data: null, error: "Invalid or expired session" });
  }
}

function optionalAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (token) {
    try {
      req.user = jwt.verify(token, process.env.JWT_SECRET || "dev_secret");
    } catch {
    }
  }
  next();
}

module.exports = { requireAuth, optionalAuth };
