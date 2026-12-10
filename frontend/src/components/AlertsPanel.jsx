import { useLanguage } from "../context/LanguageContext.jsx";
import MetricTooltip from "./common/MetricTooltip.jsx";

export default function AlertsPanel({ site, loading }) {
  const { t } = useLanguage();
  if (loading) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface-card p-4 text-xs text-text-muted">
        {t("alerts.loading")}
      </div>
    );
  }

  if (!site) {
    return (
      <div className="rounded-xl border border-border-subtle bg-surface-card p-4 text-xs text-text-muted">
        {t("alerts.empty")}
      </div>
    );
  }

  const alerts = Array.isArray(site.alerts) ? site.alerts : [];

  return (
    <div className="rounded-xl border border-border-subtle bg-surface-card p-4">
      <div className="flex items-center justify-between border-b border-border-subtle pb-3">
        <h2 className="text-sm font-semibold text-text-primary">
          {t("alerts.title")}
        </h2>
        <span className="rounded-md border border-border-subtle bg-surface-base px-2 py-0.5 text-[11px] text-text-muted">
          {t(alerts.length === 1 ? "alerts.countOne" : "alerts.countOther", { count: alerts.length })}
        </span>
      </div>

      <div className="mt-3 space-y-2.5">
        {alerts.length === 0 ? (
          <p className="py-2 text-xs text-text-muted">
            {t("alerts.none")}
          </p>
        ) : (
          alerts.map((alert) => (
            <div
              key={alert.id}
              className="rounded-lg border border-border-subtle bg-surface-elevated p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-amber-400">{t(`alertTitles.${alert.signal_type}`)}</p>
                <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 font-mono text-[10px] text-amber-300">
                  {alert.status || "ALERT"}
                </span>
              </div>

              {alert.description && (
                <p className="mt-1 text-text-secondary">{alert.description}</p>
              )}

              <div className="mt-2 flex items-center justify-between text-[11px] text-text-muted">
                <MetricTooltip metric={alert.confirmed_by_radar ? "sar" : "ndvi"}>
                  {t(alert.confirmed_by_radar ? "alerts.confirmedBySar" : "alerts.opticalOnly")}
                </MetricTooltip>
                <span>
                  {alert.duration_months
                    ? t("alerts.monthsActive", { count: alert.duration_months })
                    : t("alerts.recentlyDetected")}
                </span>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}