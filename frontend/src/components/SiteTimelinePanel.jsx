import { useEffect, useMemo, useState } from "react";
import { fetchSiteTimeline } from "../api/endpoints";
import { useLanguage } from "../context/LanguageContext.jsx";
import MetricTooltip from "./common/MetricTooltip.jsx";
import OrbitalLoader from "./motion/OrbitalLoader.jsx";

function fmtNum(val, digits = 2, suffix = "") {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return "—";
  return `${Number(val).toFixed(digits)}${suffix}`;
}

export default function SiteTimelinePanel({ siteId, activeYear, onChangeYear }) {
  const { t } = useLanguage();
  const [points, setPoints] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!siteId) {
      setPoints([]);
      return;
    }

    let cancelled = false;
    setLoading(true);

    fetchSiteTimeline(siteId)
      .then(({ data }) => {
        if (!cancelled) {
          setPoints(Array.isArray(data) ? data : []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [siteId]);

  const yearPoints = useMemo(
    () => points.filter((pt) => Number(pt.year) === Number(activeYear)),
    [points, activeYear],
  );

  const summary = useMemo(() => {
    if (yearPoints.length === 0) return null;
    const avg = (arr) =>
      arr.length ? arr.reduce((sum, n) => sum + n, 0) / arr.length : null;

    return {
      ndvi: avg(yearPoints.map((p) => p.ndvi).filter((v) => typeof v === "number")),
      sar: avg(yearPoints.map((p) => p.sar_db).filter((v) => typeof v === "number")),
      lst: avg(yearPoints.map((p) => p.lst_c).filter((v) => typeof v === "number")),
    };
  }, [yearPoints]);

  if (!siteId) return null;

  const years = Array.from(
    new Set(points.map((p) => Number(p.year)).filter(Boolean)),
  ).sort((a, b) => a - b);

  return (
    <div className="gg-card gg-card--subtle">
      <div className="gg-card__head">
        <h3 className="gg-card__title">{t("telemetry.title", { year: activeYear })}</h3>
        <span className="gg-chip">{t("telemetry.observations", { count: yearPoints.length })}</span>
      </div>

      {loading ? (
        <OrbitalLoader size={22} label={t("telemetry.loading")} />
      ) : summary ? (
        <div className="gg-rows">
          <div className="gg-row">
            <MetricTooltip metric="ndvi">NDVI</MetricTooltip>
            <span>{fmtNum(summary.ndvi, 3)}</span>
          </div>
          <div className="gg-row">
            <MetricTooltip metric="sarVv">SAR VV</MetricTooltip>
            <span>{fmtNum(summary.sar, 2, " dB")}</span>
          </div>
          <div className="gg-row">
            <MetricTooltip metric="lst">LST</MetricTooltip>
            <span>{fmtNum(summary.lst, 1, " °C")}</span>
          </div>
        </div>
      ) : (
        <p className="gg-muted">{t("telemetry.empty", { year: activeYear })}</p>
      )}

      {years.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: "4px", marginTop: "8px" }}>
          {years.map((yr) => (
            <button
              key={yr}
              type="button"
              className={`gg-btn ${yr === Number(activeYear) ? "gg-btn--active" : ""}`}
              style={{ padding: "2px 7px", fontSize: "11px" }}
              onClick={() => onChangeYear?.(yr)}
            >
              {yr}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}