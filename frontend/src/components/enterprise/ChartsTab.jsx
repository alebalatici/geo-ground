import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from "recharts";
import { fetchSiteTimeline } from "../../api/endpoints.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { LOCALES } from "../../i18n/translations.js";
import { requestAskAi } from "../common/askAi.js";
import MetricTooltip from "../common/MetricTooltip.jsx";
import {
  CHART_IDS,
  FIRST_YEAR,
  LAST_YEAR,
  NDVI_CLEARING,
  SAR_BUILT_DB,
  SAR_FIRST_YEAR,
  buildYearlySeries,
  chartDomains,
  deltaTo,
  firstSentinel2Year,
  firstWith,
  readLst,
  readNdvi,
  readSar,
  regimeDomains,
  regimeOf,
} from "./chartsModel.js";
import "./enterpriseStudio.css";
import OrbitalLoader from "../motion/OrbitalLoader.jsx";

// Theme variables only, so the charts follow the dark / light theme.
const C = {
  ndvi: "var(--status-green)",
  sar: "var(--status-slate)",
  lst: "var(--status-amber)",
  price: "var(--accent-primary)",
  focus: "var(--accent-primary)",
  grid: "var(--grid-line, var(--border-subtle))",
  axis: "var(--border-subtle)",
  hatch: "var(--text-muted)",
};
const AXIS_TICK = { fontSize: 10, fill: "var(--text-muted)" };
const X_TICKS = [2000, 2004, 2008, 2012, 2016, 2020, 2024, 2026];
const X_TICKS_NARROW = [2000, 2007, 2014, 2020, 2026];
const NARROW_QUERY = "(max-width: 640px)";

function subscribeNarrow(cb) {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const useNarrow = () =>
  useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW_QUERY).matches, () => false);
const DOT = { r: 3.5, strokeWidth: 1.5, fill: "var(--bg-surface-elevated)" };
const ACTIVE_DOT = { r: 5.5, strokeWidth: 2 };
const isNum = (v) => typeof v === "number" && Number.isFinite(v);

/** Early years cool blue → recent years warm amber (regime scatter). */
function yearColor(year) {
  const k = Math.min(1, Math.max(0, (year - SAR_FIRST_YEAR) / (LAST_YEAR - SAR_FIRST_YEAR)));
  return `hsl(${(205 - k * 170).toFixed(0)} 70% 55%)`;
}

function ChartDefs({ id }) {
  return (
    <defs>
      <pattern id={`${id}-hatch`} patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="7" stroke={C.hatch} strokeWidth="1.4" strokeOpacity="0.4" />
      </pattern>
      {["price", "ndvi", "lst"].map((k) => (
        <linearGradient key={k} id={`${id}-${k}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={C[k]} stopOpacity={0.38} />
          <stop offset="100%" stopColor={C[k]} stopOpacity={0.02} />
        </linearGradient>
      ))}
    </defs>
  );
}

/** Centered badge inside the hatched "no satellite data" zone. */
function NoDataBadge({ viewBox, text }) {
  if (!viewBox) return null;
  const { x, y, width, height } = viewBox;
  const w = Math.min(width - 12, text.length * 5.6 + 20);
  if (w < 60) return null;
  // Narrow (phone) charts have no room for readable text; the legend explains the hatching.
  const fontSize = Math.min(10, ((w - 12) / text.length) * 1.9);
  if (fontSize < 8) return null;
  const cx = x + width / 2;
  const cy = y + height / 2;
  return (
    <g pointerEvents="none">
      <rect x={cx - w / 2} y={cy - 11} width={w} height={22} rx={11} fill="var(--bg-surface-elevated)" stroke="var(--border-subtle)" />
      <text x={cx} y={cy + 3.5} textAnchor="middle" fontSize={fontSize} fontWeight={600} fill="var(--text-secondary)">
        {text}
      </text>
    </g>
  );
}

function TagLabel({ viewBox, text, align = "start" }) {
  if (!viewBox) return null;
  const x = viewBox.x + (align === "start" ? 5 : -5);
  return (
    <text x={x} y={viewBox.y + 12} textAnchor={align} fontSize={9.5} fontWeight={600} fill="var(--text-muted)">
      {text}
    </text>
  );
}

function ChartTooltip({ active, payload, chart, t, fmt, baselineLst }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const lines = [];
  const reads = [];
  if (chart === "value") {
    if (isNum(row.price)) lines.push([t("enterprise.charts.series.price"), `${fmt(row.price, 0)} EUR/m²`, C.price]);
    lines.push(["SAR VV", isNum(row.sar) ? `${fmt(row.sar, 1)} dB` : t("enterprise.charts.noData"), C.sar]);
    reads.push(isNum(row.sar) ? t(`enterprise.charts.read.${readSar(row.sar)}`) : t("enterprise.charts.read.noSar"));
  } else if (chart === "regime") {
    lines.push(["NDVI", fmt(row.ndvi, 2), C.ndvi]);
    lines.push(["SAR VV", `${fmt(row.sar, 1)} dB`, C.sar]);
    const regime = regimeOf(row.ndvi, row.sar);
    if (regime) reads.push(t(`enterprise.charts.read.regime.${regime}`));
  } else if (chart === "ndvi") {
    lines.push(["NDVI", isNum(row.ndvi) ? fmt(row.ndvi, 2) : t("enterprise.charts.noData"), C.ndvi]);
    if (isNum(row.ndvi)) reads.push(t(`enterprise.charts.read.${readNdvi(row.ndvi)}`));
  } else {
    lines.push(["LST", isNum(row.lst) ? `${fmt(row.lst, 1)} °C` : t("enterprise.charts.noData"), C.lst]);
    if (isNum(row.lst)) reads.push(t(`enterprise.charts.read.${readLst(row.lst, baselineLst)}`));
  }
  const sensor =
    chart === "regime"
      ? `${row.opticalSensor.split(" ")[0]} + Sentinel-1`
      : chart === "value"
        ? isNum(row.sar)
          ? "Sentinel-1 (C-SAR)"
          : t("enterprise.charts.noSensor")
        : chart === "lst"
          ? "Landsat TIRS"
          : row.opticalSensor;

  return (
    <div className="gg-charts__tip">
      <div className="gg-charts__tip-head">
        <strong>{row.year}</strong>
        <span>{sensor}</span>
      </div>
      {lines.map(([label, value, color]) => (
        <div key={label} className="gg-charts__tip-row">
          <span className="gg-charts__tip-dot" style={{ background: color }} />
          <span>{label}</span>
          <b>{value}</b>
        </div>
      ))}
      {reads.map((r) => (
        <p key={r} className="gg-charts__tip-read">{r}</p>
      ))}
    </div>
  );
}

function Kpi({ label, metric, value, tone = "neutral", sub }) {
  return (
    <div className={`gg-kpi gg-kpi--${tone}`}>
      <p className="gg-kpi__label">{metric ? <MetricTooltip metric={metric}>{label}</MetricTooltip> : label}</p>
      <p className="gg-kpi__value">{value}</p>
      {sub && <p className="gg-kpi__sub">{sub}</p>}
    </div>
  );
}

export default function ChartsTab({ site, activeYear, insights = null }) {
  const { language, t } = useLanguage();
  const locale = LOCALES[language] || "en-GB";
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [state, setState] = useState({ siteId: null, points: [], source: "" });
  const [chart, setChart] = useState(CHART_IDS[0]);
  const [dir, setDir] = useState("next");
  const pillRefs = useRef({});
  const narrow = useNarrow();
  const loading = state.siteId !== site.id;

  useEffect(() => {
    let alive = true;
    fetchSiteTimeline(site.id).then(({ data, source }) => {
      if (alive) setState({ siteId: site.id, points: data, source });
    });
    return () => {
      alive = false;
    };
  }, [site.id]);

  const fmt = useCallback(
    (v, digits = 1) =>
      isNum(v) ? v.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }) : "—",
    [locale],
  );
  const signed = (v, digits) => (isNum(v) ? `${v >= 0 ? "+" : "−"}${fmt(Math.abs(v), digits)}` : "—");

  const rows = useMemo(
    () => buildYearlySeries(state.points, insights?.valuation?.years),
    [state.points, insights],
  );
  const domains = useMemo(() => chartDomains(rows), [rows]);
  const year = Math.min(LAST_YEAR, Math.max(FIRST_YEAR, activeYear || LAST_YEAR));

  const go = useCallback((step, focusPill = false) => {
    setDir(step > 0 ? "next" : "prev");
    setChart((cur) => {
      const next = CHART_IDS[(CHART_IDS.indexOf(cur) + step + CHART_IDS.length) % CHART_IDS.length];
      if (focusPill) requestAnimationFrame(() => pillRefs.current[next]?.focus());
      return next;
    });
  }, []);

  function pick(id) {
    if (id === chart) return;
    setDir(CHART_IDS.indexOf(id) > CHART_IDS.indexOf(chart) ? "next" : "prev");
    setChart(id);
  }

  function onKeyDown(e) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    e.preventDefault();
    go(e.key === "ArrowRight" ? 1 : -1, e.target.getAttribute?.("role") === "tab");
  }

  if (loading) return <OrbitalLoader layout="block" size={44} label={t("enterprise.charts.loading")} />;
  if (state.points.length === 0) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.charts.empty")}</p>;
  }

  const ndviD = deltaTo(rows, "ndvi", year);
  const sarD = deltaTo(rows, "sar", year);
  const priceD = deltaTo(rows, "price", year);
  const lstD = deltaTo(rows, "lst", year);
  const s2Year = firstSentinel2Year(rows);
  const hasPrice = Boolean(firstWith(rows, "price"));
  const lstValues = rows.map((r) => r.lst).filter(isNum).slice(0, 5);
  const baselineLst = lstValues.length ? lstValues.reduce((a, b) => a + b, 0) / lstValues.length : null;
  // Chronological (2014 → 2026) points with both sensors, for the regime trajectory.
  const regimeRows = rows.filter((r) => isNum(r.ndvi) && isNum(r.sar)).sort((a, b) => a.year - b.year);
  const title = t(`enterprise.charts.views.${chart}.title`);
  const idx = CHART_IDS.indexOf(chart);

  function aiDetails() {
    const parts = [];
    const add = (label, d, key, digits, unit = "") => {
      if (!d) return;
      parts.push(
        `${label} ${d.from.year}: ${fmt(d.from[key], digits)}${unit} → ${d.to.year}: ${fmt(d.to[key], digits)}${unit} (${signed(d.abs, digits)}${unit})`,
      );
    };
    if (chart === "value") {
      add("EUR/m²", priceD, "price", 0);
      add("SAR VV", sarD, "sar", 1, " dB");
    } else if (chart === "ndvi") {
      add("NDVI", ndviD, "ndvi", 2);
      const minRow = rows.filter((r) => isNum(r.ndvi)).reduce((m, r) => (!m || r.ndvi < m.ndvi ? r : m), null);
      if (minRow) parts.push(`min NDVI ${fmt(minRow.ndvi, 2)} (${minRow.year})`);
    } else if (chart === "lst") {
      add("LST", lstD, "lst", 1, " °C");
    } else {
      const a = regimeRows[0];
      const b = [...regimeRows].reverse().find((r) => r.year <= year);
      if (a) parts.push(`${a.year}: NDVI ${fmt(a.ndvi, 2)}, SAR VV ${fmt(a.sar, 1)} dB`);
      if (b && b !== a) parts.push(`${b.year}: NDVI ${fmt(b.ndvi, 2)}, SAR VV ${fmt(b.sar, 1)} dB`);
    }
    return parts.join("; ");
  }

  function askAi() {
    requestAskAi(
      t("enterprise.charts.aiPrompt", {
        chart: title,
        site: site.name,
        year,
        details: aiDetails() || t("enterprise.charts.noData"),
      }),
    );
  }

  const tooltip = (
    <Tooltip
      cursor={{ stroke: "var(--text-muted)", strokeDasharray: "3 3" }}
      content={<ChartTooltip chart={chart} t={t} fmt={fmt} baselineLst={baselineLst} />}
      wrapperStyle={{ outline: "none", zIndex: 5 }}
    />
  );
  const xAxis = (
    <XAxis
      dataKey="year"
      type="number"
      domain={[FIRST_YEAR, LAST_YEAR]}
      ticks={narrow ? X_TICKS_NARROW : X_TICKS}
      interval={0}
      allowDecimals={false}
      tick={AXIS_TICK}
      stroke={C.axis}
      tickLine={false}
    />
  );
  const grid = <CartesianGrid stroke={C.grid} strokeDasharray="3 4" vertical={false} />;
  const focusLine = (axisId) => (
    <ReferenceLine
      x={year}
      yAxisId={axisId}
      stroke={C.focus}
      strokeWidth={1.5}
      strokeDasharray="5 4"
      label={<TagLabel text={String(year)} align={year > 2020 ? "end" : "start"} />}
    />
  );
  const series = (Comp, key, axisId, extra = {}) => (
    <Comp
      yAxisId={axisId}
      type="monotone"
      dataKey={key}
      stroke={C[key]}
      strokeWidth={2.25}
      connectNulls={false}
      dot={{ ...DOT, stroke: C[key] }}
      activeDot={{ ...ACTIVE_DOT, stroke: C[key] }}
      isAnimationActive={false}
      {...(Comp === Area ? { fill: `url(#${uid}-${key})` } : {})}
      {...extra}
    />
  );

  let body;
  if (chart === "value") {
    body = (
      <ComposedChart data={rows} margin={{ top: 16, right: 6, bottom: 4, left: hasPrice ? 0 : 14 }}>
        <ChartDefs id={uid} />
        {grid}
        {xAxis}
        <YAxis
          yAxisId="price"
          domain={domains.price.domain} ticks={domains.price.ticks}
          tick={AXIS_TICK}
          stroke={C.axis}
          tickLine={false}
          width={hasPrice ? 48 : 0}
          hide={!hasPrice}
          tickFormatter={(v) => fmt(v, 0)}
        />
        <YAxis yAxisId="sar" orientation="right" domain={domains.sar.domain} ticks={domains.sar.ticks} tick={AXIS_TICK} stroke={C.axis} tickLine={false} width={56} tickFormatter={(v) => `${fmt(v, Number.isInteger(v) ? 0 : 1)}\u00a0dB`} />
        <ReferenceArea
          x1={FIRST_YEAR}
          x2={SAR_FIRST_YEAR - 0.5}
          yAxisId="sar"
          fill={`url(#${uid}-hatch)`}
          fillOpacity={1}
          stroke="none"
          ifOverflow="hidden"
          label={<NoDataBadge text={t("enterprise.charts.noSatData")} />}
        />
        {tooltip}
        {hasPrice && series(Area, "price", "price", { name: t("enterprise.charts.series.price") })}
        {series(Line, "sar", "sar", { name: "SAR VV (dB)", connectNulls: true })}
        {focusLine("sar")}
      </ComposedChart>
    );
  } else if (chart === "ndvi") {
    body = (
      <ComposedChart data={rows} margin={{ top: 16, right: 14, bottom: 4, left: 0 }}>
        <ChartDefs id={uid} />
        {grid}
        {xAxis}
        <YAxis yAxisId="ndvi" domain={domains.ndvi.domain} ticks={domains.ndvi.ticks} tick={AXIS_TICK} stroke={C.axis} tickLine={false} width={40} tickFormatter={(v) => fmt(v, 2)} />
        <ReferenceLine
          yAxisId="ndvi"
          y={NDVI_CLEARING}
          stroke="var(--status-red)"
          strokeDasharray="6 4"
          strokeOpacity={0.85}
          label={{ value: t("enterprise.charts.thresholdNdvi"), position: "insideBottomLeft", fontSize: 10, fill: "var(--status-red)" }}
        />
        {s2Year && (
          <ReferenceLine
            yAxisId="ndvi"
            x={s2Year - 0.5}
            stroke="var(--text-muted)"
            strokeDasharray="2 3"
            label={<TagLabel text="Landsat 30 m → Sentinel-2 10 m" align={s2Year > 2013 ? "end" : "start"} />}
          />
        )}
        {tooltip}
        {series(Area, "ndvi", "ndvi", { name: "NDVI", baseValue: domains.ndvi.domain[0], connectNulls: true })}
        {focusLine("ndvi")}
      </ComposedChart>
    );
  } else if (chart === "lst") {
    body = (
      <ComposedChart data={rows} margin={{ top: 16, right: 14, bottom: 4, left: 0 }}>
        <ChartDefs id={uid} />
        {grid}
        {xAxis}
        <YAxis yAxisId="lst" domain={domains.lst.domain} ticks={domains.lst.ticks} tick={AXIS_TICK} stroke={C.axis} tickLine={false} width={54} tickFormatter={(v) => `${fmt(v, Number.isInteger(v) ? 0 : 1)}\u00a0°C`} />
        {isNum(baselineLst) && (
          <ReferenceLine
            yAxisId="lst"
            y={Number(baselineLst.toFixed(1))}
            stroke="var(--text-muted)"
            strokeDasharray="6 4"
            label={{ value: t("enterprise.charts.baselineLst"), position: "insideBottomLeft", fontSize: 10, fill: "var(--text-muted)" }}
          />
        )}
        {tooltip}
        {series(Area, "lst", "lst", { name: "LST (°C)", baseValue: domains.lst.domain[0], connectNulls: true })}
        {focusLine("lst")}
      </ComposedChart>
    );
  } else {
    const regime = regimeDomains(regimeRows);
    const [nx0, nx1] = regime.ndvi.domain;
    const [sy0, sy1] = regime.sar.domain;
    const firstPt = regimeRows[0];
    const lastPt = regimeRows.length > 1 ? regimeRows[regimeRows.length - 1] : null;
    // Start and end years overlapping on screen (a stable parcel) share one "2018 → 2026" tag.
    const samePlace =
      lastPt &&
      Math.abs(lastPt.ndvi - firstPt.ndvi) / (nx1 - nx0 || 1) < 0.06 &&
      Math.abs(lastPt.sar - firstPt.sar) / (sy1 - sy0 || 1) < 0.06;
    const yearTag = (r, position, text = String(r.year)) => (
      <ReferenceDot
        x={r.ndvi}
        y={r.sar}
        r={0}
        ifOverflow="extendDomain"
        label={{ value: text, position, offset: 9, fontSize: 10, fontWeight: 700, fill: "var(--text-primary)" }}
      />
    );
    const builtY = Math.min(sy1, Math.max(sy0, SAR_BUILT_DB));
    const clearX = Math.min(nx1, Math.max(nx0, NDVI_CLEARING));
    const quad = (key, color) => ({
      value: t(`enterprise.charts.quadrants.${key}`),
      fontSize: 10,
      fontWeight: 600,
      fill: color,
    });
    body = (
      <ScatterChart margin={{ top: 16, right: 14, bottom: 14, left: 0 }}>
        <defs>
          <marker id={`${uid}-arrow`} viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,1 L9,5 L0,9 z" fill="var(--text-muted)" />
          </marker>
        </defs>
        {grid}
        <XAxis
          type="number"
          dataKey="ndvi"
          name="NDVI"
          domain={regime.ndvi.domain} ticks={regime.ndvi.ticks}
          tick={AXIS_TICK}
          stroke={C.axis}
          tickLine={false}
          tickFormatter={(v) => fmt(v, 2)}
          label={{ value: "NDVI →", position: "insideBottomRight", offset: -8, fontSize: 10, fill: "var(--text-muted)" }}
        />
        <YAxis type="number" dataKey="sar" name="SAR VV" domain={regime.sar.domain} ticks={regime.sar.ticks} tick={AXIS_TICK} stroke={C.axis} tickLine={false} width={56} tickFormatter={(v) => `${fmt(v, Number.isInteger(v) ? 0 : 1)}\u00a0dB`} />
        <ZAxis range={[80, 80]} />
        <ReferenceArea x1={clearX} x2={nx1} y1={sy0} y2={sy1} fill="var(--status-green)" fillOpacity={0.07} stroke="none"
          label={{ ...quad("dense", "var(--status-green)"), position: "insideTopRight" }} />
        <ReferenceArea x1={nx0} x2={clearX} y1={sy0} y2={builtY} fill="var(--status-amber)" fillOpacity={0.07} stroke="none"
          label={{ ...quad("cleared", "var(--status-amber)"), position: "insideBottomLeft" }} />
        <ReferenceArea x1={nx0} x2={clearX} y1={builtY} y2={sy1} fill="var(--status-slate)" fillOpacity={0.09} stroke="none"
          label={{ ...quad("built", "var(--status-slate)"), position: "insideTopLeft" }} />
        <ReferenceLine x={clearX} stroke="var(--text-muted)" strokeDasharray="4 4" />
        <ReferenceLine y={builtY} stroke="var(--text-muted)" strokeDasharray="4 4" />
        <Tooltip
          cursor={{ strokeDasharray: "3 3", stroke: "var(--text-muted)" }}
          content={<ChartTooltip chart="regime" t={t} fmt={fmt} baselineLst={baselineLst} />}
          wrapperStyle={{ outline: "none", zIndex: 5 }}
        />
        {/* Subtle chronological trajectory (2014 → 2026), arrows show the direction of travel. */}
        <Scatter
          data={regimeRows}
          isAnimationActive={false}
          line={{
            stroke: "var(--text-muted)",
            strokeWidth: 1.25,
            strokeOpacity: 0.7,
            strokeDasharray: "4 3",
            markerMid: `url(#${uid}-arrow)`,
            markerEnd: `url(#${uid}-arrow)`,
          }}
          lineType="joint"
        >
          {regimeRows.map((r) => (
            <Cell
              key={r.year}
              fill={yearColor(r.year)}
              stroke={r.year === year ? "var(--text-primary)" : "var(--bg-surface-elevated)"}
              strokeWidth={r.year === year ? 2.5 : 1}
            />
          ))}
        </Scatter>
        {firstPt && samePlace && yearTag(lastPt, "top", `${firstPt.year} → ${lastPt.year}`)}
        {firstPt && !samePlace && yearTag(firstPt, lastPt && firstPt.sar > lastPt.sar ? "top" : "bottom")}
        {lastPt && !samePlace && yearTag(lastPt, firstPt.sar > lastPt.sar ? "bottom" : "top")}
      </ScatterChart>
    );
  }

  const ndviTone = !ndviD ? "neutral" : ndviD.abs < -0.1 ? "warn" : "good";
  const sarTone = !sarD ? "neutral" : sarD.abs > 1.5 ? "warn" : "good";
  const legend = [];
  if (chart === "value") {
    legend.push(hasPrice
      ? <li key="p"><i style={{ background: C.price }} />{t("enterprise.charts.series.price")}</li>
      : <li key="p" className="gg-charts__legend-note">{t("enterprise.charts.valuationMissing")}</li>);
    legend.push(<li key="s"><i style={{ background: C.sar }} />SAR VV (dB) · Sentinel-1</li>);
  }
  if (chart === "ndvi") {
    legend.push(<li key="n"><i style={{ background: C.ndvi }} />NDVI · Landsat / Sentinel-2</li>);
    legend.push(<li key="th"><i className="gg-charts__legend-dash" style={{ borderColor: "var(--status-red)" }} />{t("enterprise.charts.thresholdNdvi")}</li>);
  }
  if (chart === "lst") legend.push(<li key="l"><i style={{ background: C.lst }} />LST (°C) · Landsat TIRS</li>);
  if (chart === "regime") {
    legend.push(<li key="r"><i className="gg-charts__legend-ramp" />{t("enterprise.charts.yearRamp", { from: SAR_FIRST_YEAR, to: LAST_YEAR })}</li>);
  }
  if (chart === "value" || chart === "regime") {
    legend.push(<li key="h"><i className="gg-charts__legend-hatch" />{t("enterprise.charts.sarStarts", { year: SAR_FIRST_YEAR })}</li>);
  }
  legend.push(
    <li key="f"><i className="gg-charts__legend-dash" style={{ borderColor: C.focus }} />{t("enterprise.charts.focusMarker", { year })}</li>,
  );

  return (
    <div className="gg-charts" onKeyDown={onKeyDown}>
      <div className="gg-kpis">
        <Kpi
          label={t("enterprise.charts.ndviChange")}
          metric="ndvi"
          tone={ndviTone}
          value={ndviD ? signed(ndviD.abs, 2) : "—"}
          sub={ndviD ? `${ndviD.from.year} → ${ndviD.to.year}` : t("enterprise.charts.noData")}
        />
        <Kpi
          label={t("enterprise.charts.sarChange")}
          metric="sarVv"
          tone={sarTone}
          value={sarD ? `${signed(sarD.abs, 1)} dB` : "—"}
          sub={sarD ? `${sarD.from.year} → ${sarD.to.year} · Sentinel-1` : t("enterprise.charts.noData")}
        />
        <Kpi
          label={t("enterprise.charts.appreciation")}
          metric="valuation"
          tone={priceD ? (priceD.abs >= 0 ? "good" : "warn") : "neutral"}
          value={priceD ? `${signed(priceD.abs, 0)} EUR/m²` : "—"}
          sub={
            priceD
              ? `${priceD.from.year} → ${priceD.to.year}${isNum(priceD.pct) ? ` · ${signed(priceD.pct, 0)}%` : ""}`
              : t("enterprise.charts.valuationMissing")
          }
        />
        <Kpi label={t("enterprise.charts.focusYear")} tone="accent" value={year} sub={t("enterprise.charts.focusHint")} />
      </div>

<section className="gg-charts__card gg-card--featured" aria-roledescription="carousel" aria-label={t("enterprise.charts.carouselLabel")}>
        <div className="gg-charts__bar">
          <div role="tablist" aria-label={t("enterprise.charts.carouselLabel")} className="gg-charts__pills">
            {CHART_IDS.map((id, i) => (
              <button
                key={id}
                ref={(el) => {
                  pillRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${id}`}
                aria-selected={id === chart}
                aria-controls={`${uid}-panel`}
                tabIndex={id === chart ? 0 : -1}
                onClick={() => pick(id)}
                className={`gg-pill${id === chart ? " is-active" : ""}`}
              >
                <span className="gg-pill__num">{i + 1}</span>
                {t(`enterprise.charts.views.${id}.pill`)}
              </button>
            ))}
          </div>
          <div className="gg-charts__nav">
            <button type="button" className="gg-btn gg-btn--icon" onClick={() => go(-1)} aria-label={t("enterprise.charts.prev")}>
              ←
            </button>
            <span className="gg-charts__count" aria-hidden="true">
              {idx + 1} / {CHART_IDS.length}
            </span>
            <button type="button" className="gg-btn gg-btn--icon" onClick={() => go(1)} aria-label={t("enterprise.charts.next")}>
              →
            </button>
          </div>
        </div>

        <div id={`${uid}-panel`} role="tabpanel" aria-labelledby={`${uid}-tab-${chart}`} tabIndex={0} className="gg-charts__panel">
          <div key={chart} className={`gg-charts__stage gg-charts__stage--${dir}`}>
            <header className="gg-charts__head">
              <div>
                <p className="gg-charts__eyebrow">{t(`enterprise.charts.views.${chart}.eyebrow`)}</p>
                <h3 className="gg-charts__title">{title}</h3>
                <p className="gg-charts__desc">{t(`enterprise.charts.views.${chart}.desc`)}</p>
              </div>
              <button type="button" className="gg-btn gg-btn--primary gg-charts__ai" onClick={askAi}>
                <span aria-hidden="true">✦</span>
                {t("enterprise.charts.analyzeAi")}
              </button>
            </header>

            <div className="gg-charts__plot">
              <ResponsiveContainer width="100%" height="100%">
                {body}
              </ResponsiveContainer>
            </div>

            <ul className="gg-charts__legend">{legend}</ul>
          </div>
        </div>
        <p className="gg-charts__hint">{t("enterprise.charts.keyboardHint")}</p>
      </section>

      <p className="text-[11px] text-text-muted">{t("enterprise.charts.source", {
        source: t(`enterprise.charts.sources.${state.source === "api" || state.source === "mock" ? state.source : "none"}`),
      })}</p>
    </div>
  );
}
