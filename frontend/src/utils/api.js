const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');

async function request(method, path, body, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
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
  patch: (path, body, timeoutMs) => request('PATCH', path, body, timeoutMs)
};
