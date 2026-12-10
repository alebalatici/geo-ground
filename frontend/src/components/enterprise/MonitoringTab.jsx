import { useState } from "react";
import { readStore, writeStore } from "../../api/enterpriseMock.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";

const PREFS_KEY = "geoground-alert-prefs";

export default function MonitoringTab({ site, sites, onSelectSite }) {
  const { t } = useLanguage();
  const m = (key, vars) => t(`enterprise.monitoring.${key}`, vars);
  const [prefs, setPrefs] = useState(() => readStore(PREFS_KEY, {}));
  const list = Array.isArray(sites) ? sites : [];
  const alerts = Array.isArray(site.alerts) ? site.alerts : [];
  const totalAlerts = list.reduce((n, s) => n + (Array.isArray(s.alerts) ? s.alerts.length : 0), 0);
  const amber = list.filter((s) => s.status === "amber").length;
  const current = prefs[site.id] || { email: false, inApp: true };

  function toggle(key) {
    const next = { ...prefs, [site.id]: { ...current, [key]: !current[key] } };
    setPrefs(next);
    writeStore(PREFS_KEY, next);
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 text-center text-xs">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted">{m("monitored")}</p>
          <p className="font-mono text-sm font-bold text-text-primary">{list.length}</p>
        </div>
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted">{m("withSignal")}</p>
          <p className="font-mono text-sm font-bold text-amber-400">{amber}</p>
        </div>
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-3">
          <p className="text-text-muted">{m("openAlerts")}</p>
          <p className="font-mono text-sm font-bold text-accent-amber">{totalAlerts}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {m("alertsFor", { name: site.name })}
          </h3>
          <div className="mt-3 space-y-2">
            {alerts.length === 0 ? (
              <p className="text-xs text-text-muted">{m("none")}</p>
            ) : (
              alerts.map((alert) => (
                <div key={alert.id} className="rounded-lg border border-border-subtle bg-surface-base p-3 text-xs">
                  <p className="font-semibold text-amber-400">{t(`alertTitles.${alert.signal_type}`)}</p>
                  <div className="mt-1 flex justify-between text-[11px] text-text-muted">
                    <MetricTooltip metric={alert.confirmed_by_radar ? "sar" : "ndvi"}>{t(alert.confirmed_by_radar ? "alerts.confirmedBySar" : "alerts.opticalOnly")}</MetricTooltip>
                    <span>{alert.duration_months ? t("alerts.monthsActive", { count: alert.duration_months }) : t("alerts.recentlyDetected")}</span>
                  </div>
                  {alert.detected_at && (
                    <p className="mt-0.5 text-[11px] text-text-muted">{t("alerts.detected", { date: alert.detected_at })}</p>
                  )}
                </div>
              ))
            )}
          </div>

          <div className="mt-4 border-t border-border-subtle pt-3 text-xs text-text-secondary">
            <p className="mb-1.5 font-medium text-text-primary">{m("notifications")}</p>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={current.inApp} onChange={() => toggle("inApp")} className="accent-amber-500" />
              {m("inApp")}
            </label>
            <label className="mt-1 flex items-center gap-2">
              <input type="checkbox" checked={current.email} onChange={() => toggle("email")} className="accent-amber-500" />
              {m("email")}
            </label>
            <p className="mt-1.5 text-[11px] text-text-muted">
              {m("prefsNote")}
            </p>
          </div>
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {m("watchlist")}
          </h3>
          <div className="mt-2 max-h-[340px] overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead className="sticky top-0 border-b border-border-subtle bg-surface-elevated text-text-muted">
                <tr>
                  <th className="py-1.5">{m("parcel")}</th>
                  <th className="py-1.5">{m("status")}</th>
                  <th className="py-1.5">{m("alerts")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle/30 text-text-secondary">
                {list.map((s) => (
                  <tr
                    key={s.id}
                    onClick={() => onSelectSite?.(s.id)}
                    className={`cursor-pointer hover:bg-surface-base/50 ${s.id === site.id ? "bg-surface-base/60" : ""}`}
                  >
                    <td className="py-2 text-text-primary">{s.name}</td>
                    <td className={`py-2 font-mono ${s.status === "amber" ? "text-amber-400" : "text-emerald-400"}`}>
                      {(s.status || "green").toUpperCase()}
                    </td>
                    <td className="py-2 font-mono">{Array.isArray(s.alerts) ? s.alerts.length : 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
