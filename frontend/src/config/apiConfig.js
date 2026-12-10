/**
 * ============================================================================
 * apiConfig.js — Backend connection settings
 * ============================================================================
 *
 * WHAT THIS FILE CONTROLS
 * Where the GeoGround website looks for its data (the backend server) and how
 * long it waits for an answer. When the backend cannot be reached, the request
 * functions in src/api/ switch to the built-in demo dataset.
 *
 * WHO CAN EDIT IT
 * Anyone on the team. No React knowledge is needed: change a value, save the
 * file and refresh the browser.
 *
 * NOTES FOR DEVELOPERS
 * - This file contains plain data only: no React, no fetch calls.
 * - The requests themselves are made by the files in src/api/: client.js (HTTP
 *   layer), endpoints.js (sites, timeline, insights, map layers),
 *   intelligenceApi.js (brief, chat), enterpriseApi.js (exports) and session.js
 *   (X-Session-Id and parcel cleanup).
 */

/**
 * ----------------------------------------------------------------------------
 * SECTION 1 — Backend address
 * ----------------------------------------------------------------------------
 */

/** Backend used by production builds (npm run build). */
const PRODUCTION_API_URL = 'https://geo-ground.onrender.com';

/** Backend used during local development (npm run dev). */
const DEVELOPMENT_API_URL = 'http://localhost:8000';

/**
 * Address of the GeoGround backend server. The HTTP layer (src/api/client.js)
 * adds the "/api/v1" prefix when it is missing.
 *
 * To use a different server WITHOUT editing this file, set VITE_API_BASE_URL
 * (or VITE_API_URL, used only when the first one is missing) before building.
 * Vite writes the value into the files at build time, so changing it requires
 * a new build.
 *
 * @type {string}
 */
export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  import.meta.env.VITE_API_URL ||
  (import.meta.env.PROD ? PRODUCTION_API_URL : DEVELOPMENT_API_URL);

/**
 * ----------------------------------------------------------------------------
 * SECTION 2 — Request behaviour
 * ----------------------------------------------------------------------------
 */
export const API_REQUEST_SETTINGS = {
  /**
   * How long (in milliseconds) the website waits for the backend before it
   * gives up on a request. 60000 = 60 seconds, because the Render Free server
   * needs about 50 seconds to wake up.
   */
  timeoutMs: 60000,

  /**
   * Longer limit for saving a new parcel: the backend downloads its whole
   * satellite history before it answers. 180000 = 3 minutes.
   */
  createSiteTimeoutMs: 180000,
};
