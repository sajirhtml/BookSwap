// The only place that talks to Firebase. It checks who a login token belongs to,
// using Google's public keys, so there is no secret key to look after.
const { initializeApp } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");

const projectId = () => process.env.FIREBASE_PROJECT_ID || "";
const isConfigured = () => Boolean(projectId());

// Firebase's own library switches to the practice service when it sees this.
const isPractice = () => Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST);

class LoginUnavailable extends Error {
  constructor(message = "Login isn't available right now. Please try again in a moment.") {
    super(message);
    this.name = "LoginUnavailable";
    this.status = 503;
  }
}

// Anyone can make a practice login for any email, so it must never open the
// real website or be saved next to real accounts.
function checkSettings() {
  if (!isPractice()) return;
  if (!projectId().startsWith("demo-")) {
    throw new Error("The practice login service only works with a FIREBASE_PROJECT_ID that starts with demo-");
  }
  if (!/_(practice|test)/.test(process.env.DB_NAME || "")) {
    throw new Error("The practice login service needs its own database, such as DB_NAME=bookswap_practice");
  }
}

const apps = new Map();
function auth() {
  const id = projectId();
  if (!apps.has(id)) apps.set(id, initializeApp({ projectId: id }, id));
  return getAuth(apps.get(id));
}

// The library reports a failed key download with the same code as a fake login.
// Only messages about the token itself mention "ID token", so anything else is
// treated as an outage. Both are refused; an outage just isn't blamed on the user.
const BAD_LOGIN = ["auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled", "auth/user-not-found"];
const isBadLogin = (err) =>
  BAD_LOGIN.includes(err.code) || (err.code === "auth/argument-error" && /\bID token\b/.test(err.message));

// Who a token belongs to, or null if it isn't a valid login.
async function verify(token) {
  if (!isConfigured() && !isPractice()) throw new LoginUnavailable("Login isn't set up on this server yet");
  checkSettings();
  try {
    const claims = await auth().verifyIdToken(token);
    return {
      uid: claims.uid,
      email: claims.email || "",
      emailVerified: claims.email_verified === true,
      name: claims.name || "",
    };
  } catch (err) {
    if (isBadLogin(err)) return null;
    console.error(`Couldn't check a login: ${err.message}`);
    throw new LoginUnavailable();
  }
}

module.exports = { LoginUnavailable, isConfigured, isPractice, checkSettings, verify };
