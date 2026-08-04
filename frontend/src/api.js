export const API_URL = import.meta.env.VITE_API_URL || "http://localhost:4000";

const TOKEN_KEY = "bookswap_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function photoUrl(url) {
  if (!url) return null;
  return url.startsWith("http") ? url : `${API_URL}${url}`;
}

// All responses follow the agreed { success, data, error } contract.
export async function api(path, { method = "GET", body, formData } = {}) {
  const headers = {};
  const token = getToken();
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
    throw err;
  }
  return json.data;
}
