// Shared data model for the Enterprise exports (printable dossier, CSV, GeoJSON).
// Pure functions only: no React, no network.
import { ringAreaM2 } from "../../utils/geo.js";

export const EUR_TO_RON = 4.97;
export const TELEMETRY_FIRST_YEAR = 2000;
export const TELEMETRY_LAST_YEAR = 2026;

// Sentinel-2 surface reflectance (COPERNICUS/S2_SR_HARMONIZED) is the NDVI source in the
// telemetry pipeline; its archive starts in March 2017. Earlier years come from Landsat.
const S2_SR_FIRST_YEAR = 2017;
const S1_FIRST_YEAR = 2015;

/**
 * Machine-readable dataset attribution for CSV / GeoJSON (Earth Engine collection ids are proper
 * nouns, so they stay untranslated). The printable report uses enterprise.export.report.sources.*.
 */
export const SOURCE_LABELS = {
  s2: "Sentinel-2 COPERNICUS/S2_SR_HARMONIZED (10 m optical)",
  landsat: "Landsat 7/8/9 LANDSAT/C02/T1_L2 (30 m optical)",
  s1: "Sentinel-1 COPERNICUS/S1_GRD (10 m C-band SAR)",
  thermal: "Landsat 7/8/9 thermal LANDSAT/C02/T1_L2 (30 m)",
};

/** Attribution of one raw row: a Landsat row carries both optical NDVI and thermal LST. */
export function rowSourceLabel(row) {
  const key = rowSourceKey(row);
  if (key === "landsat") return "Landsat 7/8/9 LANDSAT/C02/T1_L2 (30 m optical + thermal)";
  return SOURCE_LABELS[key];
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const mean = (values) => {
  const list = values.filter(isNum);
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
};
const round = (v, digits) => (isNum(v) ? Number(v.toFixed(digits)) : null);

/** Attribution key of a single telemetry row, from the sensor that recorded it. */
export function rowSourceKey(row) {
  const sensor = String(row?.sensor || "").toUpperCase();
  if (sensor.includes("SENTINEL-1") || sensor.includes("SENTINEL_1") || sensor === "S1") return "s1";
  if (sensor.includes("SENTINEL-2") || sensor.includes("SENTINEL_2") || sensor === "S2") return "s2";
  if (sensor.includes("LANDSAT")) return "landsat";
  return row?.year >= S2_SR_FIRST_YEAR ? "s2" : "landsat";
}

/** Closed rings repeat the first vertex; drop it for vertex counts and drawing. */
export function openRing(ring) {
  if (!Array.isArray(ring) || ring.length === 0) return [];
  const first = ring[0];
  const last = ring.at(-1);
  return ring.length > 1 && first[0] === last[0] && first[1] === last[1] ? ring.slice(0, -1) : ring.slice();
}

export function closedRing(ring) {
  const open = openRing(ring);
  return open.length ? [...open, open[0]] : [];
}

/** Perimeter of a [lon, lat] ring in metres (haversine). */
export function ringPerimeterM(ring) {
  const pts = openRing(ring);
  if (pts.length < 2) return 0;
  const R = 6371008.8;
  const rad = (d) => (d * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < pts.length; i += 1) {
    const [lon1, lat1] = pts[i];
    const [lon2, lat2] = pts[(i + 1) % pts.length];
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    total += 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  return total;
}

function ringBounds(pts) {
  if (!pts.length) return null;
  const lons = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  return { west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
}

/**
 * One value per year: NDVI from Sentinel-2 when the year has Sentinel-2 rows, else Landsat;
 * SAR VV/VH from Sentinel-1; LST from the Landsat thermal band.
 */
export function aggregateAnnual(rows) {
  const byYear = new Map();
  for (const row of rows) {
    if (!isNum(row.year)) continue;
    if (!byYear.has(row.year)) byYear.set(row.year, []);
    byYear.get(row.year).push(row);
  }
  const annual = new Map();
  for (const [year, list] of [...byYear.entries()].sort((a, b) => a[0] - b[0])) {
    const s2 = list.filter((r) => rowSourceKey(r) === "s2" && isNum(r.ndvi));
    const ndviRows = s2.length ? s2 : list.filter((r) => isNum(r.ndvi));
    annual.set(year, {
      year,
      observations: list.length,
      ndvi: round(mean(ndviRows.map((r) => r.ndvi)), 3),
      ndviSource: ndviRows.length ? (s2.length ? "s2" : "landsat") : expectedNdviSource(year),
      vv: round(mean(list.map((r) => r.sar_vv_db)), 2),
      vh: round(mean(list.map((r) => r.sar_vh_db)), 2),
      lst: round(mean(list.map((r) => r.lst_c)), 1),
    });
  }
  return annual;
}

export function expectedNdviSource(year) {
  return year >= S2_SR_FIRST_YEAR ? "s2" : "landsat";
}

export function emptyAnnual(year) {
  return { year, observations: 0, ndvi: null, ndviSource: expectedNdviSource(year), vv: null, vh: null, lst: null };
}

/** Interpretation band keys (translated under enterprise.export.report.interp.*). */
export function interpretNdvi(v) {
  if (!isNum(v)) return null;
  if (v < 0.1) return "bare";
  if (v < 0.2) return "sparse";
  if (v < 0.4) return "low";
  if (v < 0.6) return "moderate";
  return "dense";
}

export function interpretVv(v) {
  if (!isNum(v)) return null;
  if (v >= -6) return "strong";
  if (v >= -11) return "mixed";
  if (v >= -16) return "vegetated";
  return "smooth";
}

export function interpretVh(v) {
  if (!isNum(v)) return null;
  if (v >= -14) return "high";
  if (v >= -20) return "moderate";
  return "low";
}

export function interpretLst(v) {
  if (!isNum(v)) return null;
  if (v >= 35) return "hot";
  if (v >= 28) return "warm";
  if (v >= 20) return "mild";
  return "cool";
}

/** Years for the compact comparison tables: fixed milestones + the selected year + 2026. */
export function milestoneYears(selectedYear, available) {
  const wanted = [2005, 2010, 2015, 2020, selectedYear, TELEMETRY_LAST_YEAR];
  const set = new Set(wanted.filter((y) => !available || available.has(y)));
  return [...set].sort((a, b) => a - b);
}

/**
 * Builds the single model used by every export.
 * @param {object} args { site, year, registry, bundle: { timeline, insights, brief }, notes }
 */
export function buildExportModel({ site, year, registry, bundle, notes = "" }) {
  const ring = Array.isArray(site?.polygon) ? site.polygon : [];
  const pts = openRing(ring);
  const insights = bundle?.insights || null;
  const areaM2 = isNum(insights?.area_m2) ? insights.area_m2 : ringAreaM2(ring) || site?.area_m2 || null;
  const bounds = ringBounds(pts);
  const centroid = insights?.centroid
    || (bounds ? { lat: (bounds.south + bounds.north) / 2, lon: (bounds.west + bounds.east) / 2 } : null);

  const rows = [...(bundle?.timeline?.data || [])].sort((a, b) =>
    String(a.observation_date || a.year).localeCompare(String(b.observation_date || b.year)),
  );
  const annual = aggregateAnnual(rows);
  const selectedAnnual = annual.get(year) || emptyAnnual(year);

  const valuation = insights?.valuation || null;
  const valuationByYear = new Map((valuation?.years || []).map((r) => [r.year, r]));
  const selectedValuation = valuationByYear.get(year) || null;
  const valuationYears = milestoneYears(year, new Set(valuationByYear.keys()));
  const valuationHistory = valuationYears.map((y) => valuationByYear.get(y));

  const latest = site?.latest_alert || null;
  const signal = latest?.signal_type || (site?.status === "amber" ? "CONVERSION_ACTIVE" : "BASELINE_STABLE");
  const severity = latest?.severity || (site?.status === "amber" ? "AMBER" : "GREEN");
  const alert = site?.alerts?.[0] || null;

  return {
    generatedAt: new Date(),
    year,
    site: {
      id: site?.id ?? "",
      name: site?.name ?? "",
      sector: site?.sector_type || null,
      notes: String(notes || site?.notes || site?.description || "").trim(),
    },
    alert: {
      signal,
      severity,
      confidence: isNum(latest?.confidence_score) ? latest.confidence_score : null,
      confirmedByRadar: alert?.confirmed_by_radar ?? latest?.confirmed_by_radar ?? null,
      durationDays: isNum(latest?.change_duration_days) ? latest.change_duration_days : null,
      window: latest?.observation_window || null,
      ndviDelta: isNum(latest?.ndvi_delta) ? latest.ndvi_delta : null,
      vvDelta: isNum(latest?.sar_vv_delta_db) ? latest.sar_vv_delta_db : null,
      winterUncertain: Boolean(alert?.winter_uncertain ?? latest?.winter_uncertain),
    },
    geo: {
      ring: pts,
      closedRing: closedRing(ring),
      vertexCount: pts.length,
      bounds,
      areaM2,
      areaHa: isNum(areaM2) ? areaM2 / 10000 : null,
      perimeterM: pts.length >= 3 ? ringPerimeterM(pts) : null,
      centroid,
      county: insights?.location?.county || null,
      locality: insights?.location?.locality || site?.city || site?.region || null,
      locationSource: insights?.location?.source || null,
    },
    valuation: valuation
      ? {
          basis: valuation.basis,
          label: valuation.benchmark_label,
          rate: valuation.eur_to_ron || EUR_TO_RON,
          selected: selectedValuation,
          history: valuationHistory.filter(Boolean),
          all: valuation.years || [],
          firstYear: valuation.years?.[0]?.year ?? null,
        }
      : null,
    transit: insights?.transit || null,
    telemetry: {
      source: bundle?.timeline?.source || "none",
      rows,
      annual,
      selected: selectedAnnual,
      baselineYears: [2000, 2005, 2010, 2015, 2020, year]
        .filter((y, i, arr) => arr.indexOf(y) === i)
        .sort((a, b) => a - b)
        .map((y) => annual.get(y) || emptyAnnual(y)),
    },
    brief: bundle?.brief || null,
    registry: registry || null,
  };
}

export { S1_FIRST_YEAR };
