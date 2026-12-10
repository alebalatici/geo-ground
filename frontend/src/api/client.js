import { API_BASE_URL, API_REQUEST_SETTINGS } from "../config/apiConfig.js";

const API_PREFIX = "/api/v1";
const trimmedUrl = API_BASE_URL.trim().replace(/\/+$/, "");
const BASE_URL = trimmedUrl.endsWith(API_PREFIX) ? trimmedUrl : `${trimmedUrl}${API_PREFIX}`;

export async function apiRequest(path, { timeoutMs = API_REQUEST_SETTINGS.timeoutMs, ...options } = {}) {
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const controller = new AbortController();
  // Stays active until the body is read, so a stalled response is aborted too.
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${BASE_URL}${cleanPath}`, {
      ...options,
      // After ...options, so extra headers (e.g. X-Session-Id) are merged instead of
      // replacing Content-Type.
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
      signal: controller.signal,
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      throw new Error(`HTTP ${response.status} on ${cleanPath}: ${text}`);
    }

    return await response.json();
  } catch (err) {
    if (err.name === "AbortError") {
      throw new Error(`Timeout after ${timeoutMs / 1000}s on ${cleanPath}`, { cause: err });
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function apiGet(path) {
  return apiRequest(path, { method: "GET" });
}

export function apiPost(path, body, options = {}) {
  return apiRequest(path, {
    ...options,
    method: "POST",
    body: JSON.stringify(body),
  });
}