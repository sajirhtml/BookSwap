import { auth } from "./firebase";

export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

// Firebase needs a moment after a page load to remember who is logged in.
// Without the wait, the first request would go out as a visitor.
async function getToken() {
  if (!auth) return null;
  await auth.authStateReady();
  return auth.currentUser ? auth.currentUser.getIdToken().catch(() => null) : null;
}

export function photoUrl(url) {
  if (!url) return null;
  return url.startsWith("http") ? url : `${API_URL}${url}`;
}

// All responses follow the agreed { success, data, error } contract.
export async function api(path, { method = "GET", body, formData } = {}) {
  const headers = {};
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers["Content-Type"] = "application/json";

  let res;
  try {
    res = await fetch(`${API_URL}/api${path}`, {
      method,
      headers,
      body: formData ? formData : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error("Can't reach the server. Is the backend running on port 4000?"), {
      fieldErrors: {},
    });
  }

  let json;
  try {
    json = await res.json();
  } catch {
    json = { success: false, data: null, error: `Unexpected server response (${res.status})` };
  }

  if (!res.ok || !json.success) {
    const err = new Error(json.error || "Something went wrong");
    err.fieldErrors = (json.data && json.data.errors) || {};
    err.status = res.status;
    err.reason = json.data && json.data.reason;
    throw err;
  }
  return json.data;
}
