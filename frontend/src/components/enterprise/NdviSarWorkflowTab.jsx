import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import useTimeline from "./useTimeline.js";
import { analyseSeries, baselineStats } from "../../utils/changeAnalysis.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";

const TOOLTIP_STYLE = { background: "#0f172a", border: "1px solid #334155", borderRadius: 8, fontSize: 11 };

function Step({ n, title, children }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
      <div className="flex items-center gap-2">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-accent-amber text-[11px] font-bold text-slate-950">
          {n}
        </span>
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{title}</h3>
      </div>
      <div className="mt-3 text-xs">{children}</div>
    </div>
  );
}

function Slider({ label, metric, value, min, max, step, onChange, suffix = "" }) {
  return (
    <label className="block text-text-muted">
      <span className="flex justify-between">
        {metric ? <MetricTooltip metric={metric}>{label}</MetricTooltip> : label}
        <span className="font-mono text-text-primary">
          {value}
          {suffix}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1 h-1.5 w-full cursor-pointer accent-amber-500"
      />
    </label>
  );
}

export default function NdviSarWorkflowTab({ site, activeYear }) {
  const { t } = useLanguage();
  const w = (key, vars) => t(`enterprise.workflow.${key}`, vars);
  const { points, loading } = useTimeline(site.id);
  const [baseTo, setBaseTo] = useState(2015);
  const [ndviDrop, setNdviDrop] = useState(0.1);
  const [sarRise, setSarRise] = useState(1.5);

  const baseline = useMemo(() => baselineStats(points, 2000, baseTo), [points, baseTo]);
  const analysis = useMemo(
    () => analyseSeries(points, baseline, { ndviDrop, sarRise }),
    [points, baseline, ndviDrop, sarRise]
  );

  if (loading) return <p className="p-2 text-xs text-text-muted">{w("loading")}</p>;
  if (points.length === 0) return <p className="p-2 text-xs text-text-muted">{w("empty")}</p>;

  const flagged = analysis.rows.filter((r) => r.cls.key !== "stable");
  const current = analysis.rows.find((r) => r.year === activeYear) || analysis.rows[analysis.rows.length - 1];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Step n={1} title={w("baselineTitle")}>
          <Slider label={w("baselineTo")} value={baseTo} min={2003} max={2024} step={1} onChange={setBaseTo} />
          <p className="mt-2 text-text-muted">
            {w("baselineStats", {
              n: baseline.n,
              ndviMean: baseline.ndvi.mean.toFixed(2),
              ndviStd: baseline.ndvi.std.toFixed(2),
              sarMean: baseline.sar.mean.toFixed(1),
            })}
          </p>
        </Step>
        <Step n={2} title={w("thresholdsTitle")}>
          <div className="space-y-3">
            <Slider label={w("ndviDrop")} metric="ndvi" value={ndviDrop} min={0.02} max={0.4} step={0.01} onChange={setNdviDrop} />
            <Slider label={w("sarRise")} metric="sarVv" value={sarRise} min={0.5} max={5} step={0.1} onChange={setSarRise} suffix=" dB" />
          </div>
        </Step>
        <Step n={3} title={w("resultTitle", { year: current.year })}>
          <p className="font-semibold text-text-primary">{t(`analysis.${current.cls.key}.label`)}</p>
          <p className="mt-1 text-text-muted">{t(`analysis.${current.cls.key}.agreement`)}</p>
          <p className="mt-2 font-mono text-text-secondary">
            NDVI {current.ndviDelta >= 0 ? "+" : ""}
            {current.ndviDelta.toFixed(2)} • SAR {current.sarDelta >= 0 ? "+" : ""}
            {current.sarDelta.toFixed(1)} dB
          </p>
          <p className="mt-2 text-text-muted">
            {w("flaggedCount", { flagged: flagged.length, total: analysis.rows.length })}
            {analysis.onsetYear ? w("onset", { year: analysis.onsetYear }) : ""}
          </p>
        </Step>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            <MetricTooltip metric="ndvi">{w("ndviChart")}</MetricTooltip>
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analysis.rows}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
                <XAxis dataKey="year" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} domain={["auto", "auto"]} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <ReferenceArea x1={2000} x2={baseTo} fill="#38bdf8" fillOpacity={0.08} />
                <ReferenceLine y={baseline.ndvi.mean - ndviDrop} stroke="#ef4444" strokeDasharray="4 4" />
                <ReferenceLine x={activeYear} stroke="#eab308" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="ndvi" name="NDVI" stroke="#22c55e" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
            <MetricTooltip metric="sarVv">{w("sarChart")}</MetricTooltip>
          </h3>
          <div className="h-[220px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={analysis.rows}>
                <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
                <XAxis dataKey="year" tick={{ fontSize: 10, fill: "#94a3b8" }} />
                <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} domain={["auto", "auto"]} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <ReferenceArea x1={2000} x2={baseTo} fill="#38bdf8" fillOpacity={0.08} />
                <ReferenceLine y={baseline.sar.mean + sarRise} stroke="#ef4444" strokeDasharray="4 4" />
                <ReferenceLine x={activeYear} stroke="#eab308" strokeDasharray="4 4" />
                <Line type="monotone" dataKey="sar_db" name="SAR VV (dB)" stroke="#38bdf8" dot={false} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <Step n={4} title={w("flaggedTitle")}>
        {flagged.length === 0 ? (
          <p className="text-text-muted">{w("noneFlagged")}</p>
        ) : (
          <div className="max-h-[200px] overflow-y-auto">
            <table className="w-full text-left font-mono text-[11px]">
              <thead className="sticky top-0 border-b border-border-subtle bg-surface-elevated text-text-muted">
                <tr>
                  <th className="py-1">{w("year")}</th>
                  <th className="py-1"><MetricTooltip metric="ndvi">NDVI Δ</MetricTooltip></th>
                  <th className="py-1"><MetricTooltip metric="sarVv">SAR Δ (dB)</MetricTooltip></th>
                  <th className="py-1">{w("classification")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/30 text-text-secondary">
                {flagged.map((r) => (
                  <tr key={r.year}>
                    <td className="py-1 text-text-primary">{r.year}</td>
                    <td className="py-1">{r.ndviDelta.toFixed(2)}</td>
                    <td className="py-1">{r.sarDelta.toFixed(1)}</td>
                    <td className="py-1 font-sans">{t(`analysis.${r.cls.key}.label`)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Step>
    </div>
  );
}
