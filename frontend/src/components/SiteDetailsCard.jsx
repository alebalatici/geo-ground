import { getZoning } from "../data/zoningData";
import { useLanguage } from "../context/LanguageContext.jsx";
import MetricTooltip from "./common/MetricTooltip.jsx";

export default function SiteDetailsCard({ site, loading }) {
  const { t } = useLanguage();
  const yesNo = (value) => t(value ? "common.yes" : "common.no");
  const zoning = getZoning(site);
  return (
    <div className="gg-card">
      <div className="gg-card__head">
        <h2 className="gg-card__title">{t("siteDetails.title")}</h2>
        {site && (
          <MetricTooltip metric="signal">
            <span className={`gg-chip ${site.status === "amber" ? "gg-chip--amber" : "gg-chip--green"}`}>
              {site.latest_alert?.signal_type || site.status || "—"}
            </span>
          </MetricTooltip>
        )}
      </div>

      {loading ? (
        <p className="gg-muted">{t("siteDetails.loading")}</p>
      ) : site ? (
        <div className="gg-details">
          <div>
            <p className="gg-details__name">{site.name}</p>
            <p className="gg-muted">{site.city || site.region || "—"}</p>
          </div>

          {zoning && (
            <div className="gg-card gg-card--inset gg-details__box">
              <p className="gg-label">{t("siteDetails.zoningTitle")}</p>
              <div className="gg-rows">
                <div className="gg-row"><span>{t("siteDetails.land")}</span><span>{zoning.landStatus}</span></div>
                <div className="gg-row"><span>{t("siteDetails.urbanismPlan")}</span><span>{zoning.urbanismDoc || t("common.none")}</span></div>
                <div className="gg-row"><span>{t("siteDetails.floodRisk")}</span><span>{yesNo(zoning.floodZone)}</span></div>
                <div className="gg-row"><span>{t("siteDetails.protectedArea")}</span><span>{zoning.protectedArea === "none" ? t("common.no") : t(`siteDetails.protectedValues.${zoning.protectedArea}`)}</span></div>
                <div className="gg-row"><span>{t("siteDetails.utilities")}</span><span>{yesNo(zoning.utilities)}</span></div>
                <div className="gg-row"><span>{t("siteDetails.roadAccess")}</span><span>{yesNo(zoning.roadAccess)}</span></div>
              </div>
              <p className="gg-muted gg-details__note">
                {t("siteDetails.note")}
              </p>
            </div>
          )}

          {Array.isArray(site.alerts) &&
            site.alerts.map((alert) => (
              <div key={alert.id} className="gg-alert">
                <span className="gg-dot gg-dot--amber" />
                <div>
                  <p className="gg-alert__title">{alert.title}</p>
                  <p className="gg-muted">
                    <MetricTooltip metric={alert.confirmed_by_radar ? "sar" : "ndvi"}>
                      {t(alert.confirmed_by_radar ? "siteDetails.confirmedByRadar" : "siteDetails.unconfirmed")}
                    </MetricTooltip>
                    {alert.duration_months !== null && alert.duration_months !== undefined
                      ? t("siteDetails.monthsActive", { count: alert.duration_months })
                      : ""}
                    {alert.winter_uncertain ? t("siteDetails.winterUncertain") : ""}
                  </p>
                </div>
              </div>
            ))}
        </div>
      ) : (
        <p className="gg-muted">{t("siteDetails.empty")}</p>
      )}
    </div>
  );
}
