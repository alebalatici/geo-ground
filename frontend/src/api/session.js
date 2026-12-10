import { API_BASE_URL } from "../config/apiConfig.js";

/**
 * Browser-session identity for user-drawn parcels.
 *
 * The id lives in sessionStorage, so every new tab / browser session starts with a fresh one
 * and sees only the default parcels plus the parcels it drew itself. When the tab closes, the
 * parcels of that session are deleted on the backend (DELETE /sites/session).
 */

export const SESSION_HEADER = "X-Session-Id";
const STORAGE_KEY = "geoground.sessionId";
const API_PREFIX = "/api/v1";

let memoryId = null;

function newId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  // Older browsers: still random enough to keep sessions apart.
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export function getSessionId() {
  try {
    let id = window.sessionStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = newId();
      window.sessionStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    // sessionStorage blocked (privacy mode): keep one id for this page load.
    memoryId = memoryId || newId();
    return memoryId;
  }
}

export function sessionHeaders() {
  return { [SESSION_HEADER]: getSessionId() };
}

function apiUrl(path) {
  const trimmed = API_BASE_URL.trim().replace(/\/+$/, "");
  const base = trimmed.endsWith(API_PREFIX) ? trimmed : `${trimmed}${API_PREFIX}`;
  return `${base}${path}`;
}

/**
 * Ask the backend to delete this session's parcels without blocking the page from closing.
 * sendBeacon can only POST, so it uses the POST /sites/session/end alias; a keepalive DELETE
 * is the fallback where sendBeacon is missing or refuses the request.
 */
export function endSiteSession() {
  const id = getSessionId();
  const query = `?session_id=${encodeURIComponent(id)}`;
  try {
    if (navigator.sendBeacon?.(apiUrl(`/sites/session/end${query}`))) return;
  } catch {
    // fall through to fetch
  }
  try {
    fetch(apiUrl(`/sites/session${query}`), { method: "DELETE", keepalive: true }).catch(() => {});
  } catch {
    // the page is closing: nothing else to do
  }
}

let installed = false;

/** Register the close handler once. pagehide also covers mobile Safari, where beforeunload never fires. */
export function installSiteSessionCleanup() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("pagehide", (event) => {
    // A page kept in the back/forward cache may come back: keep its parcels.
    if (!event.persisted) endSiteSession();
  });
}
