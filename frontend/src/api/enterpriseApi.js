import { apiGet, apiPost, apiRequest } from "./client.js";
import {
  buildMockLandRegistry,
  readStore,
  writeStore,
  DEFAULT_TEAM,
} from "./enterpriseMock.js";
import { fetchParcelInsights } from "./endpoints.js";
import { fetchExecutiveSummary } from "./intelligenceApi.js";
import { MOCK_SITES } from "./mockData.js";

// Fiecare funcție încearcă backend-ul și cade pe mock, ca restul aplicației.

export function fetchLandRegistry(site) {
  return apiGet(`/sites/${site.id}/land-registry`).catch((err) => {
    console.warn("Using mock land registry:", err.message);
    return buildMockLandRegistry(site);
  });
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

// ---- Canal de comunicare cu autoritățile ----
const threadKey = (siteId) => `geoground-authority-thread-${siteId}`;

export function fetchAuthorityThread(siteId) {
  return apiGet(`/sites/${siteId}/authority-messages`).catch(() =>
    readStore(threadKey(siteId), [])
  );
}

export function sendAuthorityMessage(siteId, { authority_id, authority_name, subject, body }) {
  return apiPost(`/sites/${siteId}/authority-messages`, { authority_id, subject, body }).catch(
    (err) => {
      console.warn("Using local authority thread:", err.message);
      const thread = readStore(threadKey(siteId), []);
      const message = {
        id: `m-${Date.now()}`,
        authority_id,
        authority_name,
        subject,
        body,
        status: "draft (not sent – backend offline)",
        created_at: new Date().toISOString(),
      };
      const next = [message, ...thread];
      writeStore(threadKey(siteId), next);
      return message;
    }
  );
}

// ---- Echipă ----
const TEAM_KEY = "geoground-enterprise-team";

export function fetchTeam() {
  return apiGet("/enterprise/team").catch(() => readStore(TEAM_KEY, DEFAULT_TEAM));
}

export function inviteMember({ email, role }) {
  return apiPost("/enterprise/team/invitations", { email, role }).catch(() => {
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
  });
}

export function updateMemberRole(id, role) {
  return apiRequest(`/enterprise/team/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ role }),
  }).catch(() => {
    const team = readStore(TEAM_KEY, DEFAULT_TEAM).map((m) => (m.id === id ? { ...m, role } : m));
    writeStore(TEAM_KEY, team);
    return team.find((m) => m.id === id);
  });
}

export function removeMember(id) {
  return apiRequest(`/enterprise/team/${id}`, { method: "DELETE" }).catch(() => {
    const team = readStore(TEAM_KEY, DEFAULT_TEAM).filter((m) => m.id !== id);
    writeStore(TEAM_KEY, team);
    return { id };
  });
}
