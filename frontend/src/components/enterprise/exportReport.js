// Printable Investor Due Diligence Dossier (opened in a new window, printed / saved as PDF).
// Charts are inline SVG so they render reliably in print and PDF (no canvas).
import { formatAiProvider } from "../../utils/aiProvider.js";
import {
  S1_FIRST_YEAR,
  TELEMETRY_FIRST_YEAR,
  TELEMETRY_LAST_YEAR,
  interpretLst,
  interpretNdvi,
  interpretVh,
  interpretVv,
} from "./exportModel.js";

const TRANSIT_KINDS = ["bus", "tram", "metro", "train"];
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Escapes data (site names, notes, AI text). Translation strings are trusted markup. */
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function makeFormatters(locale) {
  const number = (v, digits = 0) =>
    isNum(v) ? v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—";
  const money = (v, currency) =>
    isNum(v)
      ? new Intl.NumberFormat(locale, { style: "currency", currency, maximumFractionDigits: v < 100 ? 2 : 0 }).format(v)
      : "—";
  const signed = (v, digits, unit = "") => (isNum(v) ? `${v > 0 ? "+" : ""}${number(v, digits)}${unit}` : "—");
  const dateTime = (d) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "long", timeStyle: "short" }).format(d);
  return { number, money, signed, dateTime };
}

const STATUS_TONE = {
  BASELINE_STABLE: "ok",
  CHANGE_PENDING: "watch",
  LAND_CLEARING: "warn",
  STRUCTURAL_EXPANSION: "warn",
  CONVERSION_ACTIVE: "alert",
};

// ---------- SVG: parcel boundary ----------
function parcelSvg(geo, r) {
  const pts = geo.ring;
  if (pts.length < 3 || !geo.bounds) return `<p class="muted">${r("noBoundary")}</p>`;
  const W = 340;
  const H = 230;
  const pad = 22;
  const { west, east, south, north } = geo.bounds;
  const k = Math.cos((((south + north) / 2) * Math.PI) / 180);
  const dx = Math.max((east - west) * k, 1e-9);
  const dy = Math.max(north - south, 1e-9);
  const scale = Math.min((W - 2 * pad) / dx, (H - 2 * pad) / dy);
  const ox = (W - dx * scale) / 2;
  const oy = (H - dy * scale) / 2;
  const xy = ([lon, lat]) => [ox + (lon - west) * k * scale, oy + (north - lat) * scale];
  const projected = pts.map(xy);
  const path = projected.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const dots = projected
    .map(([x, y], i) =>
      `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" class="v"/>` +
      (pts.length <= 14 ? `<text x="${(x + 4).toFixed(1)}" y="${(y - 4).toFixed(1)}" class="vl">${i + 1}</text>` : ""),
    )
    .join("");
  return `<svg class="parcel" viewBox="0 0 ${W} ${H}" role="img" aria-label="${r("boundaryPreview")}">
    <defs><pattern id="grid" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M20 0H0V20" fill="none" stroke="#e2e8f0" stroke-width="0.6"/></pattern></defs>
    <rect x="0" y="0" width="${W}" height="${H}" fill="url(#grid)"/>
    <polygon points="${path}" class="poly"/>
    ${dots}
    <g transform="translate(${W - 20},24)"><path d="M0,-14 L5,2 L0,-2 L-5,2 Z" fill="#0b1f3a"/><text y="14" text-anchor="middle" class="vl">N</text></g>
  </svg>`;
}

// ---------- SVG: 2000–2026 trajectory ----------
function trendPanel({ series, label, domain, color, selectedYear, digits, formatter, height = 118 }) {
  const W = 680;
  const H = height;
  const left = 46;
  const right = 12;
  const top = 18;
  const bottom = 22;
  const years = TELEMETRY_LAST_YEAR - TELEMETRY_FIRST_YEAR;
  const x = (y) => left + ((y - TELEMETRY_FIRST_YEAR) / years) * (W - left - right);
  const [lo, hi] = domain;
  const yv = (v) => top + (1 - (v - lo) / (hi - lo || 1)) * (H - top - bottom);

  const ticks = [lo, (lo + hi) / 2, hi];
  const grid = ticks
    .map((v) => `<line x1="${left}" x2="${W - right}" y1="${yv(v).toFixed(1)}" y2="${yv(v).toFixed(1)}" class="g"/>
      <text x="${left - 6}" y="${(yv(v) + 3).toFixed(1)}" text-anchor="end" class="ax">${formatter(v, digits)}</text>`)
    .join("");
  const xTicks = [];
  for (let y = TELEMETRY_FIRST_YEAR; y <= TELEMETRY_LAST_YEAR; y += 5) xTicks.push(y);
  if (xTicks.at(-1) !== TELEMETRY_LAST_YEAR) xTicks.push(TELEMETRY_LAST_YEAR);
  const xAxis = xTicks
    .map((y) => `<text x="${x(y).toFixed(1)}" y="${H - 6}" text-anchor="middle" class="ax">${y}</text>`)
    .join("");

  const pts = series.filter((p) => isNum(p.value));
  // Break the line where years are missing so gaps are visible, not interpolated.
  const segments = [];
  let current = [];
  pts.forEach((p, i) => {
    if (i > 0 && p.year - pts[i - 1].year > 1) {
      segments.push(current);
      current = [];
    }
    current.push(p);
  });
  if (current.length) segments.push(current);
  const lines = segments
    .map((seg) =>
      seg.length > 1
        ? `<polyline points="${seg.map((p) => `${x(p.year).toFixed(1)},${yv(p.value).toFixed(1)}`).join(" ")}" fill="none" stroke="${color}" stroke-width="1.8" stroke-linejoin="round"/>`
        : "",
    )
    .join("");
  const dots = pts
    .map((p) => {
      const sel = p.year === selectedYear;
      return `<circle cx="${x(p.year).toFixed(1)}" cy="${yv(p.value).toFixed(1)}" r="${sel ? 4 : 2.2}" fill="${sel ? "#fff" : color}" stroke="${color}" stroke-width="${sel ? 2 : 0}"/>`;
    })
    .join("");
  const marker =
    selectedYear >= TELEMETRY_FIRST_YEAR && selectedYear <= TELEMETRY_LAST_YEAR
      ? `<line x1="${x(selectedYear).toFixed(1)}" x2="${x(selectedYear).toFixed(1)}" y1="${top - 6}" y2="${H - bottom}" class="sel"/>`
      : "";

  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">
    <text x="${left}" y="11" class="tl" fill="${color}">${label}</text>
    ${grid}${marker}${lines}${dots}${xAxis}
  </svg>`;
}

function trajectorySvg(model, r, fmt) {
  const series = [];
  for (let y = TELEMETRY_FIRST_YEAR; y <= TELEMETRY_LAST_YEAR; y += 1) {
    const a = model.telemetry.annual.get(y);
    series.push({ year: y, ndvi: a?.ndvi ?? null, vv: a?.vv ?? null });
  }
  const ndviVals = series.map((p) => p.ndvi).filter(isNum);
  const vvVals = series.map((p) => p.vv).filter(isNum);
  if (!ndviVals.length && !vvVals.length) return `<p class="muted">${r("noTelemetry")}</p>`;
  const ndviDomain = [Math.min(0, ...ndviVals), Math.max(1, ...ndviVals)];
  const vvLo = Math.floor(Math.min(-20, ...vvVals) / 5) * 5;
  const vvHi = Math.ceil(Math.max(0, ...vvVals) / 5) * 5;
  const f = (v, d) => fmt.number(v, d);
  return [
    trendPanel({
      series: series.map((p) => ({ year: p.year, value: p.ndvi })),
      label: r("ndviAxis"),
      domain: ndviDomain,
      color: "#15803d",
      selectedYear: model.year,
      digits: 1,
      formatter: f,
    }),
    vvVals.length
      ? trendPanel({
          series: series.map((p) => ({ year: p.year, value: p.vv })),
          label: r("sarAxis"),
          domain: [vvLo, vvHi],
          color: "#1d4ed8",
          selectedYear: model.year,
          digits: 0,
          formatter: f,
        })
      : `<p class="muted">${r("sarFrom", { year: S1_FIRST_YEAR })}</p>`,
  ].join("");
}

// ---------- Styles ----------
const STYLES = `
  :root { --ink:#0b1f3a; --text:#1e293b; --muted:#5b6b82; --line:#cbd5e1; --soft:#f1f5f9; --accent:#a16207; --ok:#15803d; --watch:#0369a1; --warn:#b45309; --alert:#b91c1c; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { margin: 0; background: #e8edf3; color: var(--text); font: 10.5pt/1.45 "Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
  .page { max-width: 210mm; margin: 12px auto; background: #fff; padding: 16mm 15mm; box-shadow: 0 2px 18px rgba(15,23,42,.12); }
  h1, h2, h3 { color: var(--ink); font-family: "Georgia", "Cambria", "Times New Roman", serif; margin: 0; }
  h1 { font-size: 21pt; line-height: 1.15; }
  h2 { font-size: 13.5pt; margin: 22px 0 10px; padding-bottom: 5px; border-bottom: 2px solid var(--ink); break-after: avoid; page-break-after: avoid; }
  h3 { font-size: 10.5pt; margin: 12px 0 6px; font-family: inherit; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); break-after: avoid; }
  p { margin: 0 0 6px; }
  .muted { color: var(--muted); font-size: 9pt; }
  .mono { font-family: "Consolas", "SFMono-Regular", Menlo, monospace; font-size: 9pt; }
  .masthead { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding-bottom: 12px; border-bottom: 3px double var(--ink); }
  .brand { font: 700 15pt "Georgia", serif; letter-spacing: .04em; color: var(--ink); }
  .brand span { color: var(--accent); }
  .tagline { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .12em; color: var(--muted); }
  .meta { text-align: right; font-size: 9pt; color: var(--muted); }
  .meta strong { color: var(--ink); }
  .cover { padding: 16px 0 6px; }
  .kicker { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .14em; color: var(--accent); font-weight: 700; margin-bottom: 4px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
  .card { border: 1px solid var(--line); border-radius: 6px; padding: 10px 12px; background: #fff; break-inside: avoid; page-break-inside: avoid; }
  .card.soft { background: var(--soft); }
  .kpi { border: 1px solid var(--line); border-left: 4px solid var(--ink); border-radius: 4px; padding: 8px 10px; break-inside: avoid; }
  .kpi .l { font-size: 8pt; text-transform: uppercase; letter-spacing: .08em; color: var(--muted); }
  .kpi .v { font: 700 14pt/1.3 "Georgia", serif; color: var(--ink); margin-top: 2px; }
  .kpi .s { font-size: 8.5pt; line-height: 1.4; margin-top: 3px; color: var(--muted); }
  .badge { display: inline-block; padding: 3px 9px; border-radius: 999px; font: 700 8.5pt "Segoe UI", Arial, sans-serif; letter-spacing: .05em; border: 1.5px solid currentColor; }
  .tone-ok { color: var(--ok); } .tone-watch { color: var(--watch); } .tone-warn { color: var(--warn); } .tone-alert { color: var(--alert); }
  .status { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-top: 10px; padding: 10px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--soft); break-inside: avoid; }
  .status .desc { flex: 1 1 260px; }
  dl.kv { display: grid; grid-template-columns: auto 1fr; gap: 3px 14px; margin: 0; }
  dl.kv dt { color: var(--muted); font-size: 9pt; }
  dl.kv dd { margin: 0; font-weight: 600; color: var(--ink); text-align: right; }
  table { width: 100%; border-collapse: collapse; font-size: 9pt; break-inside: auto; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; page-break-inside: avoid; }
  th { text-align: left; font-size: 7.8pt; text-transform: uppercase; letter-spacing: .06em; color: #fff; background: var(--ink); padding: 5px 7px; }
  td { padding: 5px 7px; border-bottom: 1px solid var(--line); vertical-align: top; }
  tbody tr:nth-child(even) td { background: #f8fafc; }
  td.n, th.n { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  tr.sel td { background: #fef3c7 !important; font-weight: 700; }
  .src { font-size: 8pt; color: var(--muted); }
  .src code { font-family: "Consolas", Menlo, monospace; font-size: 7.8pt; color: var(--ink); background: var(--soft); padding: 0 3px; border-radius: 3px; }
  svg.parcel { width: 100%; height: auto; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
  svg.parcel .poly { fill: rgba(161,98,7,.16); stroke: #a16207; stroke-width: 2; stroke-linejoin: round; }
  svg.parcel .v { fill: #0b1f3a; } svg.parcel .vl, svg .ax, svg .tl { font: 8px "Segoe UI", Arial, sans-serif; fill: #475569; }
  svg .tl { font-weight: 700; font-size: 9px; }
  svg.trend { width: 100%; height: auto; display: block; margin-bottom: 4px; }
  svg .g { stroke: #e2e8f0; stroke-width: .8; } svg .sel { stroke: #a16207; stroke-width: 1.2; stroke-dasharray: 3 3; }
  .transit { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 8px 0; }
  .transit div { text-align: center; border: 1px solid var(--line); border-radius: 6px; padding: 6px; }
  .transit b { display: block; font: 700 15pt "Georgia", serif; color: var(--ink); }
  .meter { height: 8px; background: #e2e8f0; border-radius: 99px; overflow: hidden; margin: 6px 0 2px; }
  .meter i { display: block; height: 100%; background: linear-gradient(90deg, #b45309, #15803d); }
  .brief p { text-align: justify; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
  .chip { font-size: 8pt; border: 1px solid var(--line); border-radius: 999px; padding: 2px 8px; background: var(--soft); }
  .notice { border-left: 3px solid var(--warn); background: #fffbeb; padding: 6px 10px; font-size: 8.5pt; margin: 6px 0; break-inside: avoid; }
  footer { margin-top: 22px; padding-top: 10px; border-top: 2px solid var(--ink); font-size: 8pt; color: var(--muted); break-inside: avoid; }
  footer p { margin-bottom: 5px; }
  .disclaimer { border: 1px solid var(--line); border-radius: 6px; padding: 8px 10px; background: var(--soft); font-size: 8.5pt; break-inside: avoid; }
  .notes-callout { margin-top: 12px; border: 1px solid #f59e0b; border-left: 5px solid #a16207; border-radius: 6px; background: #fffbeb; padding: 10px 14px; break-inside: avoid; }
  .notes-callout .nt { font: 700 8.5pt "Segoe UI", Arial, sans-serif; text-transform: uppercase; letter-spacing: .1em; color: #a16207; margin-bottom: 5px; }
  .notes-callout p { margin: 0 0 4px; white-space: pre-wrap; color: var(--ink); }
  body.pdf { background: #fff; }
  body.pdf .page { max-width: none; margin: 0; padding: 0; box-shadow: none; }
  @page { size: A4; margin: 14mm 13mm 16mm; }
  @media print {
    body { background: #fff; font-size: 10pt; }
    .page { margin: 0; padding: 0; max-width: none; box-shadow: none; }
    a { color: inherit; text-decoration: none; }
    .card, .kpi, .status, table, svg, .transit, .disclaimer, footer { break-inside: avoid; page-break-inside: avoid; }
    section { break-before: auto; }
    section.newpage { break-before: page; page-break-before: always; }
  }
`;

/**
 * Builds the complete dossier document (laid out for A4; rendered to PDF by exportPdf.js).
 * @param {object} model  from buildExportModel
 * @param {function} t    LanguageContext t
 * @param {string} locale e.g. "ro-RO"
 * @param {string} language "en" | "ro"
 */
export function buildReportHtml(model, t, locale, language) {
  const r = (key, vars) => t(`enterprise.export.report.${key}`, vars);
  const fmt = makeFormatters(locale);
  const e = escapeHtml;
  const { site, alert, geo, valuation, transit, telemetry, brief, registry, year } = model;

  // ----- Cover -----
  const tone = STATUS_TONE[alert.signal] || "watch";
  const signalLabel = t(`enterprise.export.report.signals.${alert.signal}`);
  const signalText = signalLabel.startsWith("enterprise.") ? alert.signal : signalLabel;
  const severityText = alert.severity === "AMBER" ? r("severityAmber") : r("severityGreen");
  const statusFacts = [
    `${r("severity")}: <strong>${severityText}</strong>`,
    alert.confidence !== null ? `${r("confidence")}: <strong>${fmt.number(alert.confidence * 100, 0)}%</strong>` : null,
    alert.confirmedByRadar !== null
      ? `<strong>${t(alert.confirmedByRadar ? "siteDetails.confirmedByRadar" : "siteDetails.unconfirmed")}</strong>`
      : null,
    alert.durationDays !== null ? `${r("changeDuration")}: <strong>${r("days", { count: fmt.number(alert.durationDays) })}</strong>` : null,
    alert.ndviDelta !== null ? `ΔNDVI: <strong>${fmt.signed(alert.ndviDelta, 3)}</strong>` : null,
    alert.vvDelta !== null ? `ΔSAR VV: <strong>${fmt.signed(alert.vvDelta, 2, " dB")}</strong>` : null,
    alert.window ? `${r("observationWindow")}: <strong>${e(alert.window)}</strong>` : null,
    alert.winterUncertain ? `<strong>${r("winterUncertain")}</strong>` : null,
  ].filter(Boolean);

  const cover = `
    <header class="masthead">
      <div>
        <div class="brand">GEO<span>GROUND</span></div>
        <div class="tagline">${r("brandTagline")}</div>
      </div>
      <div class="meta">
        <div>${r("generatedAt")}: <strong>${e(fmt.dateTime(model.generatedAt))}</strong></div>
        <div>${r("analysisYear")}: <strong>${year}</strong></div>
        <div>${r("siteId")}: <span class="mono">${e(site.id)}</span></div>
      </div>
    </header>
    <section class="cover">
      <div class="kicker">${r("dossierTitle")}</div>
      <h1>${e(site.name)}</h1>
      <p class="muted">${[geo.locality, geo.county].filter(Boolean).map(e).join(", ") || "—"}${site.sector ? ` · ${r("sector")}: ${e(site.sector)}` : ""}</p>
      <div class="status">
        <span class="badge tone-${tone}">${e(alert.signal)}</span>
        <div class="desc"><strong>${r("alertStatus")}:</strong> ${e(signalText)}<br><span class="muted">${statusFacts.join(" · ")}</span></div>
      </div>
      ${site.notes
        ? `<div class="notes-callout"><div class="nt">${r("notes")}</div>${site.notes
            .split(/\n{2,}/)
            .map((para) => `<p>${e(para)}</p>`)
            .join("")}</div>`
        : ""}
      <div class="grid-3" style="margin-top:10px">
        <div class="kpi"><div class="l">${r("kpiArea")}</div><div class="v">${fmt.number(geo.areaHa, 2)} ha</div><div class="s">${fmt.number(geo.areaM2, 0)} m²</div></div>
        <div class="kpi"><div class="l">${r("kpiValue", { year })}</div><div class="v">${fmt.money(valuation?.selected?.total_eur, "EUR")}</div><div class="s">${fmt.money(valuation?.selected?.total_ron, "RON")}</div></div>
        <div class="kpi"><div class="l">${r("kpiConnectivity")}</div><div class="v">${transit ? `${transit.score}/100` : "—"}</div><div class="s">${transit ? t(`siteDetails.transit.levels.${transit.level}`) : ""}</div></div>
      </div>
    </section>`;

  // ----- Section 1 -----
  const bounds = geo.bounds;
  const permitStatus = registry?.permit?.status;
  const ownershipType = registry?.ownership?.type;
  const requirements = (registry?.permit?.requirements || [])
    .map((req) => `<li>${req.met ? "✓" : "✕"} ${e(req.label)}</li>`)
    .join("");
  const section1 = `
    <section>
      <h2>${r("s1Title")}</h2>
      <div class="grid">
        <div class="card">
          <dl class="kv">
            <dt>${t("siteDetails.parcel.county")}</dt><dd>${e(geo.county || "—")}</dd>
            <dt>${t("siteDetails.parcel.locality")}</dt><dd>${e(geo.locality || "—")}</dd>
            <dt>${r("areaM2")}</dt><dd>${fmt.number(geo.areaM2, 0)} m²</dd>
            <dt>${r("areaHa")}</dt><dd>${fmt.number(geo.areaHa, 4)} ha</dd>
            <dt>${r("perimeter")}</dt><dd>${fmt.number(geo.perimeterM, 1)} m</dd>
            <dt>${r("centroid")}</dt><dd class="mono">${geo.centroid ? `${geo.centroid.lat.toFixed(6)}, ${geo.centroid.lon.toFixed(6)}` : "—"}</dd>
            <dt>${r("crs")}</dt><dd>EPSG:4326 (WGS 84)</dd>
            <dt>${r("vertices")}</dt><dd>${geo.vertexCount}</dd>
          </dl>
          ${geo.locationSource === "local_bounds" ? `<p class="muted" style="margin-top:6px">${t("siteDetails.parcel.approxLocation")}</p>` : ""}
          ${!geo.county && geo.locationSource === null ? `<p class="muted" style="margin-top:6px">${r("locationUnavailable")}</p>` : ""}
        </div>
        <div>
          ${parcelSvg(geo, r)}
          <p class="muted" style="margin-top:4px">${
            bounds
              ? r("vertexSummary", {
                  count: geo.vertexCount,
                  south: bounds.south.toFixed(5),
                  north: bounds.north.toFixed(5),
                  west: bounds.west.toFixed(5),
                  east: bounds.east.toFixed(5),
                })
              : ""
          }</p>
        </div>
      </div>
      <h3>${r("coordinatesTitle")}</h3>
      <table>
        <thead><tr><th>#</th><th class="n">${t("enterprise.overview.latitude")}</th><th class="n">${t("enterprise.overview.longitude")}</th></tr></thead>
        <tbody>${geo.ring.map(([lon, lat], i) => `<tr><td>${i + 1}</td><td class="n mono">${Number(lat).toFixed(6)}</td><td class="n mono">${Number(lon).toFixed(6)}</td></tr>`).join("")}</tbody>
      </table>
      <h3>${r("landTitle")}</h3>
      <div class="card">
        <dl class="kv">
          <dt>${r("ownership")}</dt><dd>${ownershipType ? t(`enterprise.ownershipShort.${ownershipType}`) : t("common.unknown")}${registry?.ownership?.holder ? ` (${e(registry.ownership.holder)})` : ""}</dd>
          <dt>${r("cadastral")}</dt><dd>${e(registry?.cadastral_number || "—")}</dd>
          <dt>${r("zoning")}</dt><dd>${e(registry?.zoning?.plan || "—")}</dd>
          <dt>${r("permitTitle")}</dt><dd>${permitStatus ? t(`enterprise.permitShort.${permitStatus}`) : t("common.notAvailable")}${isNum(registry?.permit?.score) ? ` (${registry.permit.score}%)` : ""}</dd>
        </dl>
        ${requirements ? `<ul style="margin:6px 0 0;padding-left:18px;font-size:9pt">${requirements}</ul>` : ""}
        ${registry?.disclaimer ? `<p class="muted" style="margin-top:6px">${e(registry.disclaimer)}</p>` : ""}
      </div>
    </section>`;

  // ----- Section 2 -----
  let section2Body;
  if (!valuation) {
    section2Body = `<p class="muted">${t("siteDetails.valuation.unavailable")}</p>`;
  } else {
    const sel = valuation.selected;
    const base = valuation.history[0];
    const historyRows = valuation.history
      .map((row) => {
        const change = base && base.total_eur ? ((row.total_eur - base.total_eur) / base.total_eur) * 100 : null;
        return `<tr class="${row.year === year ? "sel" : ""}"><td>${row.year}</td>
          <td class="n">${fmt.money(row.price_eur_m2, "EUR")}</td><td class="n">${fmt.money(row.price_ron_m2, "RON")}</td>
          <td class="n">${fmt.money(row.total_eur, "EUR")}</td><td class="n">${fmt.money(row.total_ron, "RON")}</td>
          <td class="n">${row === base ? "—" : fmt.signed(change, 1, "%")}</td></tr>`;
      })
      .join("");
    section2Body = `
      ${sel
        ? `<div class="grid">
            <div class="kpi"><div class="l">${t("siteDetails.valuation.pricePerM2")} · ${year}</div><div class="v">${fmt.money(sel.price_eur_m2, "EUR")}</div><div class="s">${fmt.money(sel.price_ron_m2, "RON")}</div></div>
            <div class="kpi"><div class="l">${t("siteDetails.valuation.total")} · ${year}</div><div class="v">${fmt.money(sel.total_eur, "EUR")}</div><div class="s">${fmt.money(sel.total_ron, "RON")}</div></div>
          </div>`
        : `<p class="notice">${r("valuationYearMissing", { year })}</p>`}
      <h3>${r("historyTitle")}</h3>
      <table>
        <thead><tr><th>${r("year")}</th><th class="n">EUR/m²</th><th class="n">RON/m²</th><th class="n">${r("totalEur")}</th><th class="n">${r("totalRon")}</th><th class="n">${base ? r("changeVs", { year: base.year }) : ""}</th></tr></thead>
        <tbody>${historyRows}</tbody>
      </table>
      <p class="muted" style="margin-top:6px">${t(`siteDetails.valuation.basis.${valuation.basis}`, { label: e(valuation.label) })} · ${t("siteDetails.valuation.rate", { rate: fmt.number(valuation.rate, 2) })}</p>
      <p class="disclaimer">${t("siteDetails.valuation.disclaimer")}</p>`;
  }
  const section2 = `<section><h2>${r("s2Title")}</h2>${section2Body}</section>`;

  // ----- Section 3 -----
  const s = telemetry.selected;
  const srcCell = (key) => {
    const ids = { s2: "COPERNICUS/S2_SR_HARMONIZED", landsat: "LANDSAT/C02/T1_L2", s1: "COPERNICUS/S1_GRD", thermal: "LANDSAT/C02/T1_L2" };
    return `<span class="src">${r(`sources.${key}`)}<br><code>${ids[key]}</code></span>`;
  };
  const interp = (group, band) => (band ? r(`interp.${group}.${band}`) : `<span class="muted">${r("noData")}</span>`);
  const metricRows = [
    { name: r("ndviName"), value: fmt.number(s.ndvi, 3), text: interp("ndvi", interpretNdvi(s.ndvi)), src: srcCell(s.ndviSource) },
    { name: r("vvName"), value: isNum(s.vv) ? `${fmt.number(s.vv, 2)} dB` : "—", text: interp("vv", interpretVv(s.vv)), src: srcCell("s1") },
    { name: r("vhName"), value: isNum(s.vh) ? `${fmt.number(s.vh, 2)} dB` : "—", text: interp("vh", interpretVh(s.vh)), src: srcCell("s1") },
    { name: r("lstName"), value: isNum(s.lst) ? `${fmt.number(s.lst, 1)} °C` : "—", text: interp("lst", interpretLst(s.lst)), src: srcCell("thermal") },
  ]
    .map((m) => `<tr><td><strong>${m.name}</strong></td><td class="n">${m.value}</td><td>${m.text}</td><td>${m.src}</td></tr>`)
    .join("");
  const baselineRows = telemetry.baselineYears
    .map((a) => `<tr class="${a.year === year ? "sel" : ""}"><td>${a.year}</td>
      <td class="n">${fmt.number(a.ndvi, 3)}</td><td class="src">${a.ndvi !== null ? (a.ndviSource === "s2" ? "Sentinel-2" : "Landsat") : ""}</td>
      <td class="n">${isNum(a.vv) ? fmt.number(a.vv, 2) : "—"}</td><td class="n">${isNum(a.vh) ? fmt.number(a.vh, 2) : "—"}</td>
      <td class="n">${isNum(a.lst) ? fmt.number(a.lst, 1) : "—"}</td><td class="n">${a.observations}</td></tr>`)
    .join("");
  const section3 = `
    <section>
      <h2>${r("s3Title")}</h2>
      ${telemetry.source === "mock" ? `<p class="notice">${r("telemetryMock")}</p>` : ""}
      ${telemetry.source === "none" ? `<p class="notice">${r("noTelemetry")}</p>` : ""}
      <h3>${r("selectedYearTitle", { year, count: s.observations })}</h3>
      <table>
        <thead><tr><th>${r("metric")}</th><th class="n">${r("value")}</th><th>${r("interpretation")}</th><th>${r("source")}</th></tr></thead>
        <tbody>${metricRows}</tbody>
      </table>
      ${year < S1_FIRST_YEAR ? `<p class="muted" style="margin-top:4px">${r("sarFrom", { year: S1_FIRST_YEAR })}</p>` : ""}
      <p class="muted" style="margin-top:4px">${r("sourceRule")}</p>
      <h3>${r("baselineTitle")}</h3>
      <table>
        <thead><tr><th>${r("year")}</th><th class="n">NDVI</th><th>${r("ndviSensor")}</th><th class="n">VV (dB)</th><th class="n">VH (dB)</th><th class="n">LST (°C)</th><th class="n">${r("obs")}</th></tr></thead>
        <tbody>${baselineRows}</tbody>
      </table>
      <h3>${r("trajectoryTitle")}</h3>
      <div class="card">${trajectorySvg(model, r, fmt)}<p class="muted">${r("trajectoryNote", { year })}</p></div>
    </section>`;

  // ----- Section 4 -----
  let section4Body;
  if (!transit) {
    section4Body = `<p class="muted">${t("siteDetails.transit.unavailable")}</p>`;
  } else {
    const nearest =
      transit.nearest_stop_m === null || transit.nearest_stop_m === undefined
        ? t("siteDetails.transit.noneInRadius", { radius: transit.radius_m })
        : `${fmt.number(transit.nearest_stop_m)} m${transit.nearest_stop_kind ? ` · ${t(`siteDetails.transit.kinds.${transit.nearest_stop_kind}`)}` : ""}${transit.nearest_stop_name ? ` · ${e(transit.nearest_stop_name)}` : ""}`;
    const levelTone = transit.level === "high" ? "ok" : transit.level === "moderate" ? "warn" : "alert";
    section4Body = `
      <div class="grid">
        <div class="card">
          <div class="kpi" style="border:0;padding:0"><div class="l">${r("connectivityIndex")}</div><div class="v">${transit.score}/100</div></div>
          <div class="meter"><i style="width:${Math.max(0, Math.min(100, transit.score))}%"></i></div>
          <span class="badge tone-${levelTone}">${t(`siteDetails.transit.levels.${transit.level}`)}</span>
        </div>
        <div class="card">
          <dl class="kv">
            <dt>${t("siteDetails.transit.nearest")}</dt><dd>${nearest}</dd>
            <dt>${r("searchRadius")}</dt><dd>${fmt.number(transit.radius_m)} m</dd>
            <dt>${r("dataSource")}</dt><dd>${transit.source === "overpass" ? "OpenStreetMap · Overpass" : r("estimateSource")}</dd>
          </dl>
        </div>
      </div>
      ${transit.counts
        ? `<h3>${r("stopsWithin", { radius: fmt.number(transit.radius_m) })}</h3>
           <div class="transit">${TRANSIT_KINDS.map((k) => `<div><b>${transit.counts[k] ?? 0}</b>${t(`siteDetails.transit.kinds.${k}`)}</div>`).join("")}</div>`
        : ""}
      <p class="muted">${transit.source === "estimate" ? t("siteDetails.transit.estimated") : t("siteDetails.transit.radiusNote", { radius: transit.radius_m })}</p>`;
  }
  const section4 = `<section><h2>${r("s4Title")}</h2>${section4Body}</section>`;

  // ----- Section 5 -----
  let briefBody;
  if (!brief?.summary) {
    briefBody = `<p class="muted">${r("briefUnavailable")}</p>`;
  } else {
    const provider = formatAiProvider(brief.provider_used, t("provider"));
    briefBody = `
      <div class="card brief">
        ${String(brief.summary).split(/\n{2,}/).map((p) => `<p>${e(p)}</p>`).join("")}
        ${brief.key_signals?.length ? `<div class="chips">${brief.key_signals.map((k) => `<span class="chip">${e(k)}</span>`).join("")}</div>` : ""}
        ${provider ? `<p class="muted" style="margin-top:8px">${r("provider")}: ${e(provider)}</p>` : ""}
      </div>`;
  }
  const section5 = `
    <section>
      <h2>${r("s5Title")}</h2>
      ${briefBody}
      <footer>
        <p><strong>${r("provenanceTitle")}:</strong> ${r("provenance")}</p>
        <p class="disclaimer">${r("legalDisclaimer")}</p>
        <p>GeoGround · ${r("confidential")} · ${e(fmt.dateTime(model.generatedAt))}</p>
      </footer>
    </section>`;

  const title = `${r("documentTitle")} – ${e(site.name)} (${year})`;
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>${title}</title>
    <meta name="viewport" content="width=device-width, initial-scale=1"><style>${STYLES}</style></head>
    <body class="pdf">
      <main class="page">${cover}${section1}${section2}${section3}${section4}${section5}</main>
    </body></html>`;
}
