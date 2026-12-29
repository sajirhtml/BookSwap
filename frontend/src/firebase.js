import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth } from "firebase/auth";

const env = import.meta.env;
const practiceUrl = env.VITE_FIREBASE_EMULATOR_URL;

// These say which Firebase project to use. They're public, not secrets.
const config = practiceUrl
  ? { apiKey: "practice", projectId: "demo-bookswap", authDomain: "localhost" }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
    };

// null when Firebase isn't set up. Browsing still works, logging in doesn't.
export const auth = config.apiKey ? getAuth(initializeApp(config)) : null;
if (auth && practiceUrl) connectAuthEmulator(auth, practiceUrl);

// Left over from before Firebase.
localStorage.removeItem("bookswap_token");

const MESSAGES = {
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/wrong-password": "Incorrect email or password.",
  "auth/user-not-found": "Incorrect email or password.",
  "auth/invalid-email": "Enter a valid email address.",
  "auth/email-already-in-use": "That email is already registered. Log in, or reset your password.",
  "auth/weak-password": "Choose a longer password, at least 6 characters.",
  "auth/password-does-not-meet-requirements": "Choose a stronger password.",
  "auth/too-many-requests": "Too many tries. Wait a few minutes, then try again.",
  "auth/user-disabled": "This account has been turned off.",
  "auth/popup-blocked": "Your browser blocked the Google window. Allow pop-ups for this site, then try again.",
  "auth/network-request-failed": "Can't reach the login service. Check your internet connection.",
  "auth/operation-not-allowed": "This way of logging in isn't turned on yet.",
  "auth/unauthorized-domain": "Login isn't allowed from this web address yet.",
};

// Closing the Google window isn't an error worth showing.
const SILENT = ["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"];

export function loginError(err) {
  if (SILENT.includes(err.code)) return null;
  return MESSAGES[err.code] || (err.code ? "Something went wrong while logging in. Please try again." : err.message);
}
