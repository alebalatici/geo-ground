import { apiGet } from "./client.js";
import {
  buildMockLandRegistry,
  readStore,
  writeStore,
  DEFAULT_TEAM,
} from "./enterpriseMock.js";
import { fetchParcelInsights } from "./endpoints.js";
import { fetchExecutiveSummary } from "./intelligenceApi.js";
import { MOCK_SITES } from "./mockData.js";

/**
 * Land registry record of a parcel. There is no public ANCPI API and no backend route for it:
 * the record is built locally ("unverified" for real parcels) and the user completes it in the
 * Land & Permit tab. Async so a real registry service can replace it without touching callers.
 */
export async function fetchLandRegistry(site) {
  return buildMockLandRegistry(site);
}

// ---- Export (CSV / GeoJSON / raport PDF) ----

const num = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * Full 2000–2026 telemetry for the export, keeping SAR VH (the shared timeline helper drops it).
 * Falls back to the demo timeline when the backend is unreachable.
 */
export async function fetchExportTimeline(siteId) {
  try {
    const raw = await apiGet(`/sites/${siteId}/timeline?start_year=2000`);
    const data = (raw?.points || []).map((pt) => ({
      year: pt.year,
      observation_date: pt.observation_date,
      sensor: pt.sensor,
      ndvi: num(pt.ndvi),
      sar_vv_db: num(pt.sar_vv_db),
      sar_vh_db: num(pt.sar_vh_db),
      lst_c: num(pt.lst_c),
      cloud_cover_pct: num(pt.cloud_cover_pct),
    }));
    return { data, source: "api" };
  } catch (err) {
    console.warn("Using mock export timeline:", err.message);
    const site = MOCK_SITES.find((s) => s.id === siteId);
    const data = (site?.timeline || []).map((pt) => ({
      year: pt.year,
      observation_date: pt.observation_date,
      sensor: pt.sensor,
      ndvi: num(pt.ndvi),
      sar_vv_db: num(pt.sar_db),
      sar_vh_db: null,
      lst_c: num(pt.lst_c),
      cloud_cover_pct: null,
    }));
    return { data, source: data.length ? "mock" : "none" };
  }
}

/**
 * Everything the exports need in one go: telemetry, parcel insights (area, county/city, transit,
 * full Enterprise valuation series) and, for the printable report, the localized AI brief.
 * Each part may fail on its own; the exports then show "unavailable" for that section.
 */
export async function fetchExportBundle(site, { language = "en", withBrief = false } = {}) {
  const ring = Array.isArray(site?.polygon) ? site.polygon : [];
  const [timeline, insights, brief] = await Promise.allSettled([
    fetchExportTimeline(site.id),
    ring.length >= 4
      ? fetchParcelInsights({ ring, tier: "enterprise", cityHint: site.city || site.region || null })
      : Promise.reject(new Error("Invalid parcel polygon")),
    withBrief ? fetchExecutiveSummary(site.id, language) : Promise.resolve(null),
  ]);
  return {
    timeline: timeline.status === "fulfilled" ? timeline.value : { data: [], source: "none" },
    insights: insights.status === "fulfilled" ? insights.value : null,
    brief: brief.status === "fulfilled" ? brief.value : null,
  };
}

// ---- Echipă (doar local: backend-ul nu are conturi, deci nimic nu se trimite pe rețea) ----
const TEAM_KEY = "geoground-enterprise-team";

export async function fetchTeam() {
  return readStore(TEAM_KEY, DEFAULT_TEAM);
}

export async function inviteMember({ email, role }) {
  const team = readStore(TEAM_KEY, DEFAULT_TEAM);
  const member = {
    id: `u-${Date.now()}`,
    name: email.split("@")[0],
    email,
    role,
    status: "invited",
  };
  writeStore(TEAM_KEY, [...team, member]);
  return member;
}

export async function updateMemberRole(id, role) {
  const team = readStore(TEAM_KEY, DEFAULT_TEAM).map((m) => (m.id === id ? { ...m, role } : m));
  writeStore(TEAM_KEY, team);
  return team.find((m) => m.id === id);
}

export async function removeMember(id) {
  writeStore(TEAM_KEY, readStore(TEAM_KEY, DEFAULT_TEAM).filter((m) => m.id !== id));
  return { id };
}
