const firebase = require("../services/firebase");
const authModel = require("../models/authModel");

const refuse = (res, status, error, reason) =>
  res.status(status).json({ success: false, data: reason ? { reason } : null, error });

async function identify(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  return token ? firebase.verify(token) : null;
}

// Sets req.user = { user_id, name, email, role, email_verified }. Everything but
// email_verified comes from our own database, never from the login.
async function loadUser(req) {
  const user = req.identity && (await authModel.findByUid(req.identity.uid));
  if (user) req.user = { ...user, email_verified: req.identity.emailVerified };
}

// Logged in to Firebase, but maybe not known to BookSwap yet.
async function requireLogin(req, res, next) {
  try {
    req.identity = await identify(req);
    if (!req.identity) return refuse(res, 401, "Please log in");
    next();
  } catch (err) {
    next(err);
  }
}

async function loadAccount(req, res, next) {
  try {
    await loadUser(req);
    if (!req.user) return refuse(res, 403, "Finish logging in first", "no_account");
    next();
  } catch (err) {
    next(err);
  }
}

const requireAuth = [requireLogin, loadAccount];

// Use after requireAuth, for anything that deals with other people.
function requireVerified(req, res, next) {
  if (req.user.email_verified) return next();
  refuse(res, 403, "Verify your email first. We sent you a link.", "verify_email");
}

// Pages anyone can see. A bad or uncheckable login just counts as a visitor.
async function optionalAuth(req, _res, next) {
  try {
    req.identity = await identify(req);
    await loadUser(req);
    next();
  } catch (err) {
    next(err instanceof firebase.LoginUnavailable ? undefined : err);
  }
}

module.exports = { requireLogin, requireAuth, requireVerified, optionalAuth };
