// Charts tab data model: yearly 2000–2026 series, padded Y-axis bounds and plain-language readings.
// Pure functions only, so the component stays presentational.

export const FIRST_YEAR = 2000;
export const LAST_YEAR = 2026;
/** Sentinel-1 (C-band SAR) has no archive before its April 2014 launch. */
export const SAR_FIRST_YEAR = 2014;
/** NDVI below this reads as cleared soil / construction (bare or sealed surface). */
export const NDVI_CLEARING = 0.25;
/** SAR VV above this reads as a built structure (double-bounce from walls and roofs). */
export const SAR_BUILT_DB = -11;

export const CHART_IDS = ["value", "ndvi", "lst", "regime"];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : null);

/**
 * One row per year 2000–2026. Several observations in a year are averaged; a year
 * without data stays null (never interpolated). SAR before 2014 is always null.
 * NDVI uses the year's Sentinel-2 rows when there are any, otherwise Landsat (same rule as
 * the exports), and `opticalSensor` names the sensor that was really used.
 */
export function buildYearlySeries(points, valuationYears = []) {
  const byYear = new Map();
  for (const p of points || []) {
    if (!isNum(p?.year)) continue;
    const bucket = byYear.get(p.year) || { ndvi: [], ndviS2: [], sar: [], lst: [] };
    if (isNum(p.ndvi)) (/sentinel-?2/i.test(p.sensor || "") ? bucket.ndviS2 : bucket.ndvi).push(p.ndvi);
    if (isNum(p.sar_db)) bucket.sar.push(p.sar_db);
    if (isNum(p.lst_c)) bucket.lst.push(p.lst_c);
    byYear.set(p.year, bucket);
  }
  const price = new Map(
    (valuationYears || []).filter((r) => isNum(r?.price_eur_m2)).map((r) => [r.year, r.price_eur_m2]),
  );

  const rows = [];
  for (let year = FIRST_YEAR; year <= LAST_YEAR; year += 1) {
    const b = byYear.get(year);
    const fromS2 = Boolean(b?.ndviS2.length);
    const ndvi = b ? mean(fromS2 ? b.ndviS2 : b.ndvi) : null;
    const sar = b && year >= SAR_FIRST_YEAR ? mean(b.sar) : null;
    const lst = b ? mean(b.lst) : null;
    rows.push({
      year,
      ndvi: isNum(ndvi) ? Number(ndvi.toFixed(3)) : null,
      sar: isNum(sar) ? Number(sar.toFixed(2)) : null,
      lst: isNum(lst) ? Number(lst.toFixed(1)) : null,
      price: price.has(year) ? Math.round(price.get(year)) : null,
      opticalSensor: fromS2 ? "Sentinel-2 (10 m)" : "Landsat (30 m)",
    });
  }
  return rows;
}

const NICE_STEPS = [1, 2, 2.5, 5, 10];

function niceStep(raw) {
  if (!(raw > 0)) return 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const unit = NICE_STEPS.find((n) => n * mag >= raw) ?? 10;
  return unit * mag;
}

/**
 * Padded, "nice" Y axis: always contains the data (plus padding) and snaps to round
 * tick steps, so a curve never clips. Falls back to `fallback` for an empty series.
 * @returns {{ domain: [number, number], ticks: number[] }}
 */
export function niceAxis(values, { pad, fallback, clamp, include = [], target = 5 }) {
  const nums = values.filter(isNum);
  let [lo, hi] = fallback;
  if (nums.length) {
    lo = Math.min(...nums, ...include) - pad;
    hi = Math.max(...nums, ...include) + pad;
  }
  if (clamp) {
    lo = Math.max(clamp[0], lo);
    hi = Math.min(clamp[1], hi);
  }
  const step = niceStep((hi - lo) / (target - 1));
  lo = Math.floor(lo / step + 1e-9) * step;
  hi = Math.ceil(hi / step - 1e-9) * step;
  if (hi <= lo) hi = lo + step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toFixed(4)));
  return { domain: [Number(lo.toFixed(4)), Number(hi.toFixed(4))], ticks };
}

export function chartDomains(rows) {
  const col = (k) => rows.map((r) => r[k]);
  const prices = col("price").filter(isNum);
  return {
    ndvi: niceAxis(col("ndvi"), { pad: 0.05, fallback: [0, 1], clamp: [-0.2, 1], include: [NDVI_CLEARING] }),
    sar: niceAxis(col("sar"), { pad: 1.5, fallback: [-22, 0], clamp: [-30, 5] }),
    lst: niceAxis(col("lst"), { pad: 3, fallback: [10, 40] }),
    price: niceAxis(prices.length ? [0, ...prices] : [], { pad: 0, fallback: [0, 1000] }),
  };
}

/** First year whose NDVI comes from Sentinel-2, or null when the parcel only has Landsat. */
export function firstSentinel2Year(rows) {
  return rows.find((r) => isNum(r.ndvi) && r.opticalSensor.startsWith("Sentinel-2"))?.year ?? null;
}

/** Last row at or before `year` that has a value for `key`. */
export function valueAt(rows, key, year) {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    if (rows[i].year <= year && isNum(rows[i][key])) return rows[i];
  }
  return null;
}

/** First row that has a value for `key`. */
export function firstWith(rows, key) {
  return rows.find((r) => isNum(r[key])) || null;
}

/** Change of `key` between its first observation and the focus year. */
export function deltaTo(rows, key, year) {
  const a = firstWith(rows, key);
  const b = valueAt(rows, key, year);
  if (!a || !b) return null;
  const abs = b[key] - a[key];
  const pct = a[key] !== 0 ? (abs / Math.abs(a[key])) * 100 : null;
  return { from: a, to: b, abs, pct };
}

// Translation keys under enterprise.charts.read.* for the tooltip reading.
export function readNdvi(v) {
  if (!isNum(v)) return null;
  if (v >= 0.5) return "ndviDense";
  if (v >= NDVI_CLEARING) return "ndviSparse";
  return "ndviCleared";
}

export function readSar(v) {
  if (!isNum(v)) return null;
  if (v >= SAR_BUILT_DB + 3) return "sarBuilt";
  if (v >= SAR_BUILT_DB) return "sarEmerging";
  return "sarOpen";
}

export function readLst(v, baseline) {
  if (!isNum(v)) return null;
  if (!isNum(baseline)) return "lstNeutral";
  if (v - baseline >= 2) return "lstHot";
  if (baseline - v >= 2) return "lstCool";
  return "lstNeutral";
}

export function regimeOf(ndvi, sar) {
  if (!isNum(ndvi) || !isNum(sar)) return null;
  if (ndvi >= NDVI_CLEARING) return "dense";
  return sar >= SAR_BUILT_DB ? "built" : "cleared";
}

/**
 * Axes for the NDVI × SAR regime plot, fitted to the parcel's own points: padding grows with
 * the spread (never clipped, never collapsed into one dot), and a regime threshold is pulled
 * into view only when it sits close to the data, so far-away quadrants don't squash the points.
 */
export function regimeDomains(regimeRows) {
  const fit = (values, { minPad, threshold, clamp, fallback }) => {
    const nums = values.filter(isNum);
    if (!nums.length) return niceAxis([], { pad: 0, fallback });
    const lo = Math.min(...nums);
    const hi = Math.max(...nums);
    const span = hi - lo;
    const pad = Math.max(minPad, span * 0.2);
    const near = threshold >= lo - Math.max(span, minPad * 2) && threshold <= hi + Math.max(span, minPad * 2);
    return niceAxis(nums, { pad, fallback, clamp, include: near ? [threshold] : [] });
  };
  return {
    ndvi: fit(regimeRows.map((r) => r.ndvi), { minPad: 0.04, threshold: NDVI_CLEARING, clamp: [-0.2, 1], fallback: [0, 1] }),
    sar: fit(regimeRows.map((r) => r.sar), { minPad: 1, threshold: SAR_BUILT_DB, clamp: [-30, 5], fallback: [-22, 0] }),
  };
}
