// Talks to SSLCommerz (https://developer.sslcommerz.com/doc/v4/).
// Request addresses contain the store password, so never log or return them.
const LIVE_URL = "https://securepay.sslcommerz.com";
const SANDBOX_URL = "https://sandbox.sslcommerz.com";
const TIMEOUT_MS = 10000;

// Read when needed, not at startup, because .env is loaded first.
function settings() {
  return {
    storeId: process.env.SSLCZ_STORE_ID || "",
    storePassword: process.env.SSLCZ_STORE_PASSWORD || "",
    baseUrl: (process.env.SSLCZ_BASE_URL || SANDBOX_URL).replace(/\/+$/, ""),
  };
}

const isConfigured = () => Boolean(settings().storeId && settings().storePassword);
const isTestMode = () => settings().baseUrl !== LIVE_URL;

class GatewayError extends Error {
  constructor(detail) {
    super("The payment service isn't responding. Please try again in a moment.");
    this.name = "GatewayError";
    this.status = 502;
    this.detail = detail;
  }
}

async function call(path, params, { post = false } = {}) {
  const { storeId, storePassword, baseUrl } = settings();
  const query = new URLSearchParams({ store_id: storeId, store_passwd: storePassword, ...params });
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const res = post
      ? await fetch(`${baseUrl}${path}`, { method: "POST", body: query, signal })
      : await fetch(`${baseUrl}${path}?${query}`, { signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (err) {
    // JSON errors quote the reply, so keep only the kind of error for those.
    throw new GatewayError(err instanceof SyntaxError ? "Reply was not JSON" : err.message);
  }
}

const isPaid = (payment) => payment.status === "VALID" || payment.status === "VALIDATED";

// Opens a payment page and returns its address.
async function startSession(params) {
  const data = await call("/gwprocess/v4/api.php", params, { post: true });
  if (data.status !== "SUCCESS" || !/^https?:\/\//.test(data.GatewayPageURL || "")) {
    throw new GatewayError(`Session refused: ${data.failedreason || data.status}`);
  }
  return data.GatewayPageURL;
}

// The payment behind a validation ID, or null if it isn't a completed payment.
async function validate(valId) {
  const data = await call("/validator/api/validationserverAPI.php", { val_id: valId, format: "json", v: "1" });
  if (data.APIConnect && data.APIConnect !== "DONE") throw new GatewayError(`Validation: ${data.APIConnect}`);
  return isPaid(data) ? data : null;
}

// One address handles payment lookups, refunds and refund lookups.
async function merchantApi(params) {
  const data = await call("/validator/api/merchantTransIDvalidationAPI.php", { ...params, format: "json", v: "1" });
  if (data.APIConnect !== "DONE") throw new GatewayError(`Merchant API: ${data.APIConnect}`);
  return data;
}

// The completed payment for one of our order IDs, or null if there isn't one.
async function findPaid(tranId) {
  const { element } = await merchantApi({ tran_id: tranId });
  return (Array.isArray(element) ? element : []).find(isPaid) || null;
}

// Asks for a refund. "success" and "processing" only mean it was requested.
const refund = ({ bankTranId, refundTransId, amount }) =>
  merchantApi({
    bank_tran_id: bankTranId,
    refund_trans_id: refundTransId,
    refund_amount: amount,
    refund_remarks: "BookSwap deal cancelled",
  });

const refundStatus = async (refundRefId) => (await merchantApi({ refund_ref_id: refundRefId })).status;

module.exports = { GatewayError, isConfigured, isTestMode, startSession, validate, findPaid, refund, refundStatus };
