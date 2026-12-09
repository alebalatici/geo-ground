import { useEffect, useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { fetchSiteTimeline } from "../../api/endpoints.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";

const TOOLTIP_STYLE = {
  background: "#0f172a",
  border: "1px solid #334155",
  borderRadius: 8,
  fontSize: 11,
};

function ChartCard({ title, metric, children }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">
        {metric ? <MetricTooltip metric={metric}>{title}</MetricTooltip> : title}
      </h3>
      <div className="h-[220px]">{children}</div>
    </div>
  );
}

export default function ChartsTab({ site, activeYear }) {
  const { t } = useLanguage();
  const [state, setState] = useState({ siteId: null, points: [], source: "" });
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

  if (loading) return <p className="p-2 text-xs text-text-muted">{t("enterprise.charts.loading")}</p>;
  if (state.points.length === 0) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.charts.empty")}</p>;
  }

  const upTo = state.points.filter((p) => p.year <= activeYear);
  const first = state.points[0];
  const last = upTo[upTo.length - 1] || first;
  const ndviDelta = last.ndvi - first.ndvi;
  const sarDelta = last.sar_db - first.sar_db;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 text-center text-xs">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted"><MetricTooltip metric="ndvi">{t("enterprise.charts.ndviChange")}</MetricTooltip></p>
          <p className={`font-mono text-sm font-bold ${ndviDelta < -0.1 ? "text-status-amber" : "text-status-green"}`}>
            {ndviDelta >= 0 ? "+" : ""}
            {ndviDelta.toFixed(2)}
          </p>
        </div>
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted"><MetricTooltip metric="sarVv">{t("enterprise.charts.sarChange")}</MetricTooltip></p>
          <p className={`font-mono text-sm font-bold ${sarDelta > 1.5 ? "text-status-amber" : "text-status-green"}`}>
            {sarDelta >= 0 ? "+" : ""}
            {sarDelta.toFixed(1)} dB
          </p>
        </div>
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted">{t("enterprise.charts.focusYear")}</p>
          <p className="font-mono text-sm font-bold text-accent-amber">{activeYear}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard title={t("enterprise.charts.ndviVsSar")} metric="ndvi">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={state.points}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <YAxis yAxisId="l" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <YAxis yAxisId="r" orientation="right" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              <ReferenceLine yAxisId="l" x={activeYear} stroke="#c98a2b" strokeDasharray="4 4" />
              <Line yAxisId="l" type="monotone" dataKey="ndvi" name="NDVI" stroke="#5fa585" dot={false} strokeWidth={2} />
              <Line yAxisId="r" type="monotone" dataKey="sar_db" name="SAR VV (dB)" stroke="#7f9fc4" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t("enterprise.charts.lst")} metric="lst">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={state.points}>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
              <XAxis dataKey="year" tick={{ fontSize: 10, fill: "#94a3b8" }} />
              <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} domain={["auto", "auto"]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <ReferenceLine x={activeYear} stroke="#c98a2b" strokeDasharray="4 4" />
              <Line type="monotone" dataKey="lst_c" name="LST (°C)" stroke="#c97f5a" dot={false} strokeWidth={2} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title={t("enterprise.charts.correlation")} metric="sar">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart>
              <CartesianGrid stroke="#334155" strokeDasharray="3 3" />
              <XAxis type="number" dataKey="ndvi" name="NDVI" tick={{ fontSize: 10, fill: "#94a3b8" }} domain={["auto", "auto"]} />
              <YAxis type="number" dataKey="sar_db" name="SAR VV (dB)" tick={{ fontSize: 10, fill: "#94a3b8" }} domain={["auto", "auto"]} />
              <Tooltip contentStyle={TOOLTIP_STYLE} cursor={{ strokeDasharray: "3 3" }} />
              <Scatter data={state.points} fill="#c98a2b" />
            </ScatterChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <p className="text-[11px] text-text-muted">{t("enterprise.charts.source", { source: state.source })}</p>
    </div>
  );
}
