require("dotenv").config();

const app = require("./app");
const sslcommerz = require("./services/sslcommerz");

const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => {
  console.log(`BookSwap API listening on http://localhost:${PORT}`);
  if (!sslcommerz.isConfigured()) {
    console.warn("Payments are off, so deals skip that step. Add the SSLCZ_ settings to .env to turn them on.");
  } else {
    console.log(`Payments are on (${sslcommerz.isTestMode() ? "test mode, no real money" : "LIVE, real money"})`);
  }
});
