const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const AUTH_TOKEN_KEY = 'ab_enterprise_auth_token_v1';

export function getAuthToken() {
  try {
    return window.sessionStorage.getItem(AUTH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAuthToken(token) {
  try {
    if (!token) {
      window.sessionStorage.removeItem(AUTH_TOKEN_KEY);
    } else {
      window.sessionStorage.setItem(AUTH_TOKEN_KEY, String(token));
    }
  } catch {
    // ignore storage errors
  }
}

async function request(method, path, body, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const token = getAuthToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      err.isHttpError = true;
      throw err;
    }
    return data;
  } catch (err) {
    if (err?.name === 'AbortError') {
      const timeoutErr = new Error('Server request timed out. Please check backend and database connectivity.');
      timeoutErr.isNetworkError = true;
      throw timeoutErr;
    }
    if (!err?.isHttpError) {
      err.isNetworkError = true;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  baseUrl: API_BASE,
  get: (path, timeoutMs) => request('GET', path, undefined, timeoutMs),
  post: (path, body, timeoutMs) => request('POST', path, body, timeoutMs),
  put: (path, body, timeoutMs) => request('PUT', path, body, timeoutMs),
  patch: (path, body, timeoutMs) => request('PATCH', path, body, timeoutMs),
  delete: (path, body, timeoutMs) => request('DELETE', path, body, timeoutMs)
};
