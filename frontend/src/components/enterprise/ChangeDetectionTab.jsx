import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import useTimeline from "./useTimeline.js";
import { analyseSeries, baselineStats, classifyChange, DEFAULT_THRESHOLDS } from "../../utils/changeAnalysis.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";

const LEVEL_CLS = {
  high: "border-red-500/40 bg-red-500/10 text-red-300",
  medium: "border-amber-500/40 bg-amber-500/10 text-amber-300",
  low: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300",
};
const TOOLTIP_STYLE = { background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 11 };

function Metric({ label, metric, from, to, unit = "", digits = 2, badWhen }) {
  const delta = to - from;
  const bad = badWhen === "down" ? delta < 0 : delta > 0;
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3 text-xs">
      <p className="text-text-muted">{metric ? <MetricTooltip metric={metric}>{label}</MetricTooltip> : label}</p>
      <p className="mt-1 font-mono text-text-secondary">
        {from.toFixed(digits)} → <span className="text-text-primary">{to.toFixed(digits)}</span>
        {unit}
      </p>
      <p className={`mt-0.5 font-mono text-sm font-bold ${bad && Math.abs(delta) > 0.001 ? "text-amber-400" : "text-emerald-400"}`}>
        {delta >= 0 ? "+" : ""}
        {delta.toFixed(digits)}
        {unit}
      </p>
    </div>
  );
}

export default function ChangeDetectionTab({ site, activeYear }) {
  const { t } = useLanguage();
  const c = (key, vars) => t(`enterprise.change.${key}`, vars);
  const { points, loading } = useTimeline(site.id);
  const [fromYear, setFromYear] = useState(2015);

  const baseline = useMemo(() => baselineStats(points, 2000, 2015), [points]);
  const analysis = useMemo(() => analyseSeries(points, baseline, DEFAULT_THRESHOLDS), [points, baseline]);

  if (loading) return <p className="p-2 text-xs text-text-muted">{c("loading")}</p>;
  if (points.length === 0) return <p className="p-2 text-xs text-text-muted">{c("empty")}</p>;

  const a = points.find((p) => p.year === fromYear) || points[0];
  const b = points.find((p) => p.year === activeYear) || points[points.length - 1];
  const cls = classifyChange(b.ndvi - a.ndvi, b.sar_db - a.sar_db);
  const alerts = Array.isArray(site.alerts) ? site.alerts : [];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {c("compareTitle")}
          </h3>
          <label className="flex items-center gap-2 text-xs text-text-muted">
            {c("fromYear")}
            <input
              type="number"
              min={2000}
              max={Math.max(2000, activeYear - 1)}
              value={fromYear}
              onChange={(e) => setFromYear(Number(e.target.value))}
              className="w-20 rounded border border-border-subtle bg-surface-base px-2 py-1 font-mono text-text-primary"
            />
            <span>
              {c("to")} <span className="font-mono text-accent-amber">{activeYear}</span> {c("sliderNote")}
            </span>
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Metric label={c("ndvi")} metric="ndvi" from={a.ndvi} to={b.ndvi} badWhen="down" />
          <Metric label={c("sar")} metric="sarVv" from={a.sar_db} to={b.sar_db} unit=" dB" digits={1} badWhen="up" />
          <Metric label={c("lst")} metric="lst" from={a.lst_c} to={b.lst_c} unit=" °C" digits={1} badWhen="up" />
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <MetricTooltip metric="signal">
            <span className={`rounded border px-2 py-0.5 font-semibold ${LEVEL_CLS[cls.level]}`}>{t(`analysis.${cls.key}.label`)}</span>
          </MetricTooltip>
          <span className="text-text-muted">{t(`analysis.${cls.key}.agreement`)}</span>
        </div>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {c("yoyTitle")}
          </h3>
          <span className="text-[11px] text-text-muted">
            {analysis.onsetYear
              ? c("onset", { year: analysis.onsetYear })
              : c("noOnset")}
          </span>
        </div>
        <div className="mt-2 h-[200px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={analysis.rows}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <ReferenceLine x={activeYear} stroke="#eab308" strokeDasharray="4 4" />
              <Bar dataKey="ndviYoY" name={c("barName")}>
                {analysis.rows.map((r) => (
                  <Cell key={r.year} fill={r.cls.key === "stable" ? "#64748b" : r.cls.level === "high" ? "#ef4444" : "#eab308"} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1 text-[11px] text-text-muted">
          {c("legend")}
        </p>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {c("eventsTitle")}
        </h3>
        <ul className="mt-2 space-y-1.5 text-xs">
          {analysis.onsetYear && (
            <li className="text-text-secondary">
              <span className="font-mono text-accent-amber">{analysis.onsetYear}</span> {c("onsetEvent")}
            </li>
          )}
          {alerts.map((al) => (
            <li key={al.id || al.title} className="text-text-secondary">
              <span className="font-mono text-accent-amber">{al.detected_at || c("recent")}</span> – {al.title}
              {c(al.confirmed_by_radar ? "radarConfirmed" : "opticalOnly")}
            </li>
          ))}
          {!analysis.onsetYear && alerts.length === 0 && (
            <li className="text-text-muted">{c("noEvents")}</li>
          )}
        </ul>
      </div>
    </div>
  );
}
