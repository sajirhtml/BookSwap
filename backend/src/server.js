require("dotenv").config();

const app = require("./app");
const sslcommerz = require("./services/sslcommerz");
const firebase = require("./services/firebase");

try {
  firebase.checkSettings();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`BookSwap API listening on http://localhost:${PORT}`);
  if (firebase.isPractice()) console.warn("Login uses the PRACTICE service. Anyone can log in as anyone.");
  else if (!firebase.isConfigured()) console.warn("Login is off. Add FIREBASE_PROJECT_ID to .env to turn it on.");

  if (!sslcommerz.isConfigured()) {
    console.warn("Payments are off, so deals skip that step. Add the SSLCZ_ settings to .env to turn them on.");
  } else {
    console.log(`Payments are on (${sslcommerz.isTestMode() ? "test mode, no real money" : "LIVE, real money"})`);
  }
});
