// same file in client-integration/src/api/authApi.js
// Vite only exposes VITE_ variables; REACT_APP_API_URL was never loaded, so deployed builds still called localhost
const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:4000/api";

async function handleResponse(res) {
  const data = await res.json();
  if (!res.ok) {
    const message = (data.errors && data.errors.join(" ")) || data.error || "Request failed.";
    const error = new Error(message);
    error.status = res.status; // lets callers tell an invalid session (401) from a server that's down
    throw error;
  }
  return data;
}

export async function registerUser({ name, email, password }) {
  const res = await fetch(`${API_BASE_URL}/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, email, password }),
  });
  return handleResponse(res);
}

export async function loginUser({ email, password, rememberMe = true }) {
  const res = await fetch(`${API_BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, remember_me: rememberMe }),
  });
  return handleResponse(res);
}

export async function exchangeOAuthToken(accessToken) {
  const res = await fetch(`${API_BASE_URL}/auth/oauth`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      access_token: accessToken,
    }),
  });

  return handleResponse(res);
}

export async function fetchCurrentUser(token) {
  const res = await fetch(`${API_BASE_URL}/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return handleResponse(res);
}
