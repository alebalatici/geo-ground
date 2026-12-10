// Enterprise Overview + Map & Compare: pure helpers (geometry, valuation growth, investment quality).
// Feasibility itself stays in landPermitModel.js; this file only reads its result.

export const REGIONAL_RADIUS_KM = 50;
export const PROBE_RADII_M = [500, 1000, 2000];
export const HORIZON_YEARS = [1, 2, 3, 4, 5];
export const STRATEGIES = ["landBanking", "development"];

// Entitlement premium added on top of land appreciation when a permit is obtained (development strategy).
export const DEVELOPMENT_UPLIFT = { likely: 0.3, conditional: 0.15, unlikely: 0 };

export const QUALITY_COLOR = {
  high: "#3f8f6b",
  conditional: "#c98a2b",
  restricted: "#b04a4a",
  unknown: "#94a3b8",
};

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Centroid of a [lon, lat] ring as { lat, lon } (vertex mean, closing vertex ignored). */
export function ringCentroid(ring = []) {
  const pts = Array.isArray(ring) ? ring.filter((p) => Array.isArray(p) && p.length >= 2) : [];
  if (pts.length === 0) return null;
  const closed = pts.length > 3 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1];
  const used = closed ? pts.slice(0, -1) : pts;
  const lon = used.reduce((s, p) => s + Number(p[0]), 0) / used.length;
  const lat = used.reduce((s, p) => s + Number(p[1]), 0) / used.length;
  return { lat, lon };
}

/** Great-circle distance in km between two { lat, lon } points. */
export function distanceKm(a, b) {
  if (!a || !b) return null;
  const R = 6371;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Closed [lon, lat] ring approximating a circle (for the insights API and for map masks).
 * Counter-clockwise (RFC 7946 exterior ring), first vertex repeated as a new array at the end.
 */
export function circleRing({ lat, lon }, radiusM, steps = 48) {
  const R = 6371000;
  const ring = [];
  const latR = (lat * Math.PI) / 180;
  for (let i = 0; i < steps; i += 1) {
    const ang = (-2 * Math.PI * i) / steps;
    const dLat = ((radiusM * Math.cos(ang)) / R) * (180 / Math.PI);
    const dLon = ((radiusM * Math.sin(ang)) / (R * Math.cos(latR))) * (180 / Math.PI);
    ring.push([Number((lon + dLon).toFixed(6)), Number((lat + dLat).toFixed(6))]);
  }
  ring.push([ring[0][0], ring[0][1]]);
  return ring;
}

/** Latest valuation row + compound annual growth over the whole series (2000–2026 for Enterprise). */
export function valuationSummary(valuation) {
  const years = (valuation?.years || [])
    .filter((r) => isNum(r?.year) && isNum(r?.price_eur_m2) && r.price_eur_m2 > 0)
    .sort((a, b) => a.year - b.year);
  if (years.length === 0) return null;
  const first = years[0];
  const latest = years.at(-1);
  const span = latest.year - first.year;
  const cagr = span > 0 ? (latest.price_eur_m2 / first.price_eur_m2) ** (1 / span) - 1 : null;
  return {
    priceEurM2: latest.price_eur_m2,
    totalEur: isNum(latest.total_eur) ? latest.total_eur : null,
    latestYear: latest.year,
    firstYear: first.year,
    cagr,
    benchmark: valuation?.benchmark_label || null,
  };
}

/** Investment & horizon scenario. Returns null when there is no valuation to project from. */
export function projectInvestment({ summary, strategy, horizon, feasibility }) {
  if (!summary || !isNum(summary.totalEur) || !isNum(summary.cagr)) return null;
  const growth = (1 + summary.cagr) ** horizon;
  const uplift = strategy === "development" ? DEVELOPMENT_UPLIFT[feasibility?.status] ?? 0 : 0;
  const acquisition = summary.totalEur;
  const projected = acquisition * growth * (1 + uplift);
  const gain = projected - acquisition;
  return {
    acquisition,
    projected,
    gain,
    gainPct: acquisition > 0 ? gain / acquisition : null,
    annualRate: summary.cagr,
    uplift,
    projectedEurM2: summary.priceEurM2 * growth * (1 + uplift),
  };
}

/**
 * Investment quality: high (strong feasibility + access), conditional, restricted (restriction / low access).
 * Works with either input missing (e.g. an ad-hoc probe zone has transit but no feasibility).
 */
export function investmentQuality({ feasibilityScore = null, transitScore = null }) {
  const hasF = isNum(feasibilityScore);
  const hasT = isNum(transitScore);
  if (hasF && hasT) {
    if (feasibilityScore < 50 || transitScore < 30) return "restricted";
    if (feasibilityScore >= 75 && transitScore >= 50) return "high";
    return "conditional";
  }
  if (hasF) return feasibilityScore >= 75 ? "high" : feasibilityScore >= 50 ? "conditional" : "restricted";
  if (hasT) return transitScore >= 60 ? "high" : transitScore >= 35 ? "conditional" : "restricted";
  return "unknown";
}

/** Coordinates as tab-separated text (pastes cleanly into Excel / survey tools). */
export function coordinatesToTsv(ring = [], header = ["Vertex", "Longitude", "Latitude"]) {
  const rows = ring.map(([lon, lat], i) => [`#${i + 1}`, Number(lon).toFixed(6), Number(lat).toFixed(6)].join("\t"));
  return [header.join("\t"), ...rows].join("\n");
}

export async function copyText(text) {
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // fall through to the textarea fallback
  }
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

/** Latest NDVI and SAR VV (dB) at or before `year` from a site timeline (points: { year, ndvi, sar_db }). */
export function latestSignals(points = [], year = null) {
  const pick = (key) => {
    const rows = (points || [])
      .filter((p) => isNum(p?.[key]) && isNum(p?.year) && (!isNum(year) || p.year <= year))
      .sort((a, b) => a.year - b.year || (a.month || 0) - (b.month || 0));
    if (rows.length === 0) return null;
    const lastYear = rows.at(-1).year;
    const same = rows.filter((r) => r.year === lastYear).map((r) => r[key]);
    return same.reduce((s, v) => s + v, 0) / same.length;
  };
  return { ndvi: pick("ndvi"), sar: pick("sar_db") };
}

/**
 * Inverse-distance-weighted estimate of `key` at `point` from portfolio samples ({ center, values }).
 * Samples farther than `maxKm` are ignored; returns { value, n } or null.
 */
export function idwEstimate(point, samples, key, maxKm = REGIONAL_RADIUS_KM) {
  let num = 0;
  let den = 0;
  let n = 0;
  for (const s of samples || []) {
    const v = s?.values?.[key];
    if (!isNum(v) || !s.center) continue;
    const d = distanceKm(point, s.center);
    if (!isNum(d) || d > maxKm) continue;
    const w = 1 / (d + 0.5) ** 2;
    num += w * v;
    den += w;
    n += 1;
  }
  return den > 0 ? { value: num / den, n } : null;
}

/** Land-cover regime from NDVI: built-up, mixed or vegetated. */
export function ndviRegime(ndvi) {
  if (!isNum(ndvi)) return null;
  return ndvi < 0.3 ? "builtUp" : ndvi < 0.5 ? "mixed" : "vegetated";
}
