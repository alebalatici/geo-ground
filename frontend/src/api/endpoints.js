import { API_REQUEST_SETTINGS } from "../config/apiConfig.js";
import { apiGet, apiPost, apiRequest } from "./client";
import { sessionHeaders } from "./session.js";
import { MOCK_SITES, MOCK_AI_SUMMARY } from "./mockData";

const SIGNAL_TITLES = {
  CONVERSION_ACTIVE: "Active Land Conversion & Structural Buildup",
  STRUCTURAL_EXPANSION: "Structural Expansion Detected (SAR Backscatter Surge)",
  LAND_CLEARING: "Early Ground Clearing & Vegetation Drop",
  CHANGE_PENDING: "Change Under Observation (Under 3 Months)",
  BASELINE_STABLE: "Baseline Conditions Stable",
};

const RADAR_CONFIRMATION_DB = 2.5;

export function mapBackendSiteToFrontend(site) {
  const ring = site?.geometry?.coordinates?.[0] || [];
  const severity = (site?.latest_alert?.severity || "GREEN").toLowerCase();
  const signalType = site?.latest_alert?.signal_type || "BASELINE_STABLE";
  const latestAlert = site?.latest_alert || {};
  const sarDelta = latestAlert.sar_vv_delta_db;
  const durationDays = latestAlert.change_duration_days;

  const alerts =
    site?.latest_alert && signalType !== "BASELINE_STABLE"
      ? [
          {
            id: `${site.id}-alert`,
            title: SIGNAL_TITLES[signalType] || signalType,
            confirmed_by_radar:
              latestAlert.confirmed_by_radar ??
              (sarDelta !== null && sarDelta !== undefined && sarDelta >= RADAR_CONFIRMATION_DB),
            duration_months:
              durationDays === null || durationDays === undefined ? null : Math.round(durationDays / 30),
            winter_uncertain: Boolean(latestAlert.winter_uncertain),
            detected_at: site.latest_alert.evaluated_at
              ? site.latest_alert.evaluated_at.slice(0, 10)
              : new Date().toISOString().slice(0, 10),
          },
        ]
      : [];

  return {
    id: site.id,
    name: site.name,
    region: site.city,
    sector_type: site.sector_type,
    color: site.color || null,
    is_default: site.is_default !== false,
    status: severity === "amber" || severity === "red" ? "amber" : "green",
    area_m2: site.area_hectares ? Math.round(site.area_hectares * 10000) : 0,
    area_hectares: site.area_hectares,
    polygon: ring,
    alerts,
    latest_alert: site.latest_alert,
    timeline: [],
  };
}

export async function fetchSites(city = null) {
  try {
    const query = city ? `/sites?city=${encodeURIComponent(city)}` : "/sites";
    const rawSites = await apiRequest(query, { method: "GET", headers: sessionHeaders() });
    const data = Array.isArray(rawSites) ? rawSites.map(mapBackendSiteToFrontend) : [];
    return { data, source: "api" };
  } catch (err) {
    console.warn("Using mock sites:", err.message);
    return { data: MOCK_SITES, source: "mock" };
  }
}

export async function fetchSiteTimeline(siteId) {
  try {
    const raw = await apiGet(`/sites/${siteId}/timeline`);
    const data = (raw?.points || []).map((pt) => ({
      year: pt.year,
      month: Number(pt.observation_date?.slice(5, 7) || 6),
      observation_date: pt.observation_date,
      sensor: pt.sensor,
      ndvi: pt.ndvi,
      sar_db: pt.sar_vv_db,
      lst_c: pt.lst_c,
      uncertain: false,
    }));
    return { data, source: "api" };
  } catch (err) {
    console.warn("Using mock timeline:", err.message);
    const site = MOCK_SITES.find((s) => s.id === siteId);
    return { data: site?.timeline ?? [], source: "mock" };
  }
}

export async function fetchAiSummary(siteId) {
  try {
    const data = await apiGet(`/sites/${siteId}/executive-summary`);
    return {
      data: {
        summary: data.executive_summary || data.summary || JSON.stringify(data),
        is_estimate: Boolean(data.is_estimate),
      },
      source: "api",
    };
  } catch (err) {
    console.warn("Using mock AI summary:", err.message);
    return { data: MOCK_AI_SUMMARY, source: "mock" };
  }
}

export async function sendChatMessage(siteId, payload) {
  return apiPost(`/sites/${siteId}/chat`, payload);
}
// Thrown errors carry `code` ("noImages" | "notConnected" | "failed") so the UI
// can show a translated message (map.layerErrors.<code>).
function mapLayerError(message, code, cause) {
  const error = new Error(message, { cause });
  error.code = code;
  return error;
}

export async function fetchMapLayer(layerId, year) {
  try {
    return await apiGet(`/map-layers/${layerId}?year=${year}`);
  } catch (err) {
    if (err.message.includes("HTTP 404")) {
      throw mapLayerError(`No images for ${year}`, "noImages", err);
    }
    if (err.message.includes("HTTP 503")) {
      throw mapLayerError("Earth Engine not connected", "notConnected", err);
    }
    throw mapLayerError("Layer could not be loaded", "failed", err);
  }
}

function readErrorDetail(err) {
  const jsonStart = err.message.indexOf("{");
  if (jsonStart === -1) return null;
  try {
    const detail = JSON.parse(err.message.slice(jsonStart)).detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  } catch {
    return null;
  }
  return null;
}

export async function createSite({ name, color, ring }) {
  try {
    // City / county are resolved by the backend from the polygon itself.
    const raw = await apiPost("/sites", {
      name,
      color,
      geometry: { type: "Polygon", coordinates: [ring] },
      run_live_gee: true,
    }, { timeoutMs: API_REQUEST_SETTINGS.createSiteTimeoutMs, headers: sessionHeaders() });
    return mapBackendSiteToFrontend(raw);
  } catch (err) {
    throw new Error(readErrorDetail(err) || "The site could not be saved. Is the backend running?", {
      cause: err,
    });
  }
}

// Parcel intelligence (area, county/locality, transit, EUR/RON valuation), cached per polygon + tier
// so changing the timeline year or reselecting a parcel never repeats the request.
const parcelInsightsCache = new Map();
const PARCEL_INSIGHTS_TIMEOUT_MS = 40000;

export function fetchParcelInsights({ ring, tier = "executive", cityHint = null }) {
  if (!Array.isArray(ring) || ring.length < 4) return Promise.reject(new Error("Invalid parcel polygon"));
  const key = `${tier}|${JSON.stringify(ring)}`;
  if (!parcelInsightsCache.has(key)) {
    const request = apiPost(
      "/sites/insights",
      {
        geometry: { type: "Polygon", coordinates: [ring] },
        tier,
        city_hint: cityHint || null,
      },
      { timeoutMs: PARCEL_INSIGHTS_TIMEOUT_MS },
    ).catch((err) => {
      parcelInsightsCache.delete(key); // allow a retry later (e.g. backend started)
      throw err;
    });
    parcelInsightsCache.set(key, request);
  }
  return parcelInsightsCache.get(key);
}
