import { useEffect, useMemo, useState } from "react";
import { getZoning } from "../data/zoningData";
import { useLanguage } from "../context/LanguageContext.jsx";
import { LOCALES } from "../i18n/translations.js";
import { fetchParcelInsights } from "../api/endpoints.js";
import { formatParcelArea, ringAreaM2 } from "../utils/geo.js";
import { signalLabel } from "../utils/signalLabels.js";
import MetricTooltip from "./common/MetricTooltip.jsx";
import OrbitalLoader from "./motion/OrbitalLoader.jsx";

// Executive view: valuations of the latest year and the 5 before it. Older years are Enterprise-only.
const EXECUTIVE_FIRST_YEAR = 2021;
const TRANSIT_KINDS = ["bus", "tram", "metro", "train"];
const LEVEL_CHIP = { high: "gg-chip--green", moderate: "gg-chip--amber", car_dependent: "" };

function LockIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
    </svg>
  );
}

function money(value, currency, locale) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    maximumFractionDigits: value < 100 ? 1 : 0,
  }).format(value);
}

/** Loads parcel intelligence for the selected site; area falls back to a local computation. */
function useParcelInsights(site, tier) {
  const ring = site?.polygon;
  const cityHint = site?.city || site?.region || null;
  const key = Array.isArray(ring) && ring.length >= 4 ? `${tier}|${JSON.stringify(ring)}` : null;
  const [result, setResult] = useState({ key: null, data: null, error: null });

  useEffect(() => {
    if (!key) return undefined;
    let alive = true;
    fetchParcelInsights({ ring, tier, cityHint })
      .then((data) => alive && setResult({ key, data, error: null }))
      .catch((error) => alive && setResult({ key, data: null, error }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` already encodes ring + tier
  }, [key]);

  const current = result.key === key ? result : null;
  return {
    loading: Boolean(key) && !current,
    data: current?.data || null,
    error: current?.error || null,
  };
}

function LocationBox({ site, insights, t, locale }) {
  const { data, loading } = insights;
  const areaM2 = data?.area_m2 ?? ringAreaM2(site.polygon);
  const area = formatParcelArea(areaM2, locale);
  const pending = loading ? t("siteDetails.parcel.resolving") : "—";
  const county = data?.location?.county || (data ? "—" : pending);
  const locality = data?.location?.locality || (data ? "—" : pending);

  return (
    <div className="gg-card gg-card--inset gg-card--subtle gg-details__box">
      <p className="gg-label">{t("siteDetails.parcel.title")}</p>
      <div className="gg-rows">
        <div className="gg-row">
          <span>{t("siteDetails.parcel.area")}</span>
          <span>{area.ha ? `${area.m2} · ${area.ha}` : area.m2}</span>
        </div>
        <div className="gg-row"><span>{t("siteDetails.parcel.county")}</span><span>{county}</span></div>
        <div className="gg-row"><span>{t("siteDetails.parcel.locality")}</span><span>{locality}</span></div>
        {data?.centroid && (
          <div className="gg-row">
            <span>{t("siteDetails.parcel.centroid")}</span>
            <span className="gg-mono">{data.centroid.lat.toFixed(5)}, {data.centroid.lon.toFixed(5)}</span>
          </div>
        )}
      </div>
      {data?.location?.source === "local_bounds" && (
        <p className="gg-muted gg-details__note">{t("siteDetails.parcel.approxLocation")}</p>
      )}
    </div>
  );
}

function ValuationBox({ insights, activeYear, tier, onRequestUpgrade, t, locale }) {
  const { data, loading, error } = insights;
  const locked = tier !== "enterprise" && activeYear < EXECUTIVE_FIRST_YEAR;
  const row = data?.valuation?.years?.find((item) => item.year === activeYear) || null;

  let body;
  if (locked) {
    body = (
      <div className="gg-lock" role="group" aria-label={t("siteDetails.valuation.lockedTitle")}>
        <span className="gg-lock__icon"><LockIcon /></span>
        <div className="gg-lock__text">
          <p className="gg-lock__title">{t("siteDetails.valuation.lockedTitle")}</p>
          <p className="gg-muted">{t("siteDetails.valuation.lockedBody", { from: EXECUTIVE_FIRST_YEAR })}</p>
        </div>
        <button type="button" className="gg-btn gg-btn--primary gg-lock__cta" onClick={() => onRequestUpgrade?.("upgrade")}>
          {t("siteDetails.valuation.upgrade")}
        </button>
      </div>
    );
  } else if (loading) {
    body = <OrbitalLoader size={22} label={t("siteDetails.valuation.loading")} />;
  } else if (error || !row) {
    body = <p className="gg-muted">{t("siteDetails.valuation.unavailable")}</p>;
  } else {
    body = (
      <>
        <div className="gg-valuation" role="table" aria-label={t("siteDetails.valuation.title", { year: activeYear })}>
          <span role="columnheader" />
          <span role="columnheader" className="gg-valuation__head">EUR</span>
          <span role="columnheader" className="gg-valuation__head">RON</span>

          <span role="rowheader" className="gg-valuation__label">{t("siteDetails.valuation.pricePerM2")}</span>
          <span role="cell" className="gg-valuation__value">{money(row.price_eur_m2, "EUR", locale)}</span>
          <span role="cell" className="gg-valuation__value">{money(row.price_ron_m2, "RON", locale)}</span>

          <span role="rowheader" className="gg-valuation__label">{t("siteDetails.valuation.total")}</span>
          <span role="cell" className="gg-valuation__value gg-valuation__value--strong">{money(row.total_eur, "EUR", locale)}</span>
          <span role="cell" className="gg-valuation__value gg-valuation__value--strong">{money(row.total_ron, "RON", locale)}</span>
        </div>
        <p className="gg-muted gg-details__note">
          {t(`siteDetails.valuation.basis.${data.valuation.basis}`, { label: data.valuation.benchmark_label })}
          {" · "}
          {t("siteDetails.valuation.rate", { rate: data.valuation.eur_to_ron })}
        </p>
      </>
    );
  }

  return (
    <div className="gg-card gg-card--inset gg-card--subtle gg-details__box">
      <div className="gg-details__boxhead">
        <MetricTooltip metric="valuation">
          <span className="gg-label">{t("siteDetails.valuation.title", { year: activeYear })}</span>
        </MetricTooltip>
      </div>
      {body}
      <p className="gg-muted gg-details__note">{t("siteDetails.valuation.disclaimer")}</p>
    </div>
  );
}

/** Up to 3 nearest named stops: "Calea Șagului (Tram/Bus) · 340 m · 5 min walk". */
function TransitStops({ stops, t, locale }) {
  return (
    <div className="gg-stops">
      <p className="gg-stops__title">{t("siteDetails.transit.stopsTitle")}</p>
      <ol className="gg-stops__list">
        {stops.map((stop) => {
          const modes = (stop.modes?.length ? stop.modes : [stop.kind])
            .map((mode) => t(`siteDetails.transit.kinds.${mode}`))
            .join("/");
          const distance = stop.distance_m.toLocaleString(locale);
          return (
            <li key={`${stop.name}-${stop.distance_m}`} className="gg-stops__item">
              <span className="gg-stops__name">
                {stop.name || t("siteDetails.transit.unnamedStop")}
                <span className="gg-stops__modes"> ({modes})</span>
              </span>
              <span
                className="gg-stops__dist"
                aria-label={t("siteDetails.transit.distanceAria", { distance, minutes: stop.walk_min })}
              >
                {distance} m
                <span className="gg-stops__walk"> · {t("siteDetails.transit.walk", { minutes: stop.walk_min })}</span>
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// City modes first; mainline rail refs (e.g. "R 9613") are long, so fewer are shown.
const LINE_MODES = ["metro", "tram", "trolleybus", "bus", "train"];
const LINES_PER_MODE = { train: 3 };
const DEFAULT_LINES_PER_MODE = 6;

/** Line references serving the nearby stops, grouped by mode. */
function TransitLines({ lines, t }) {
  const groups = LINE_MODES.filter((mode) => lines?.[mode]?.length);
  if (!groups.length) return null;
  return (
    <div className="gg-lines">
      <p className="gg-stops__title">{t("siteDetails.transit.linesTitle")}</p>
      <ul className="gg-lines__list">
        {groups.map((mode) => {
          const refs = lines[mode];
          const shown = LINES_PER_MODE[mode] ?? DEFAULT_LINES_PER_MODE;
          const extra = refs.length - shown;
          return (
            <li key={mode} className="gg-lines__group">
              <span className="gg-lines__mode">{t(`siteDetails.transit.kinds.${mode}`)}</span>
              {refs.slice(0, shown).map((ref) => (
                <span key={ref} className="gg-lines__ref">{ref}</span>
              ))}
              {extra > 0 && (
                <span className="gg-lines__more">{t("siteDetails.transit.moreLines", { count: extra })}</span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function TransitBox({ insights, t, locale }) {
  const { data, loading, error } = insights;
  const transit = data?.transit;

  // Full-width strip: title, score badge and source note on the left, counts + nearest stop on the right.
  return (
    <div className="gg-card gg-card--inset gg-card--subtle gg-details__box gg-details__box--strip">
      <div className="gg-strip__head">
        <MetricTooltip metric="connectivity">
          <span className="gg-label">{t("siteDetails.transit.title")}</span>
        </MetricTooltip>
        {transit && (
          <span className={`gg-chip ${LEVEL_CHIP[transit.level] ?? ""}`.trim()}>
            <strong className="gg-score">{transit.score}</strong>/100 · {t(`siteDetails.transit.levels.${transit.level}`)}
          </span>
        )}
        {transit && (
          <p className="gg-muted gg-details__note">
            {transit.source === "estimate"
              ? t("siteDetails.transit.estimated")
              : t("siteDetails.transit.radiusNote", { radius: transit.radius_m })}
          </p>
        )}
      </div>

      <div className="gg-strip__body">
        {loading && <OrbitalLoader size={22} label={t("siteDetails.transit.loading")} />}
        {!loading && (error || !transit) && <p className="gg-muted">{t("siteDetails.transit.unavailable")}</p>}

        {transit?.counts && (
          <div className="gg-strip__data">
            <div className="gg-transit">
              {TRANSIT_KINDS.map((kind) => (
                <div key={kind} className="gg-transit__cell">
                  <span className="gg-transit__count">{transit.counts[kind] ?? 0}</span>
                  <span className="gg-transit__kind">{t(`siteDetails.transit.kinds.${kind}`)}</span>
                </div>
              ))}
            </div>
            {transit.stops?.length > 0 ? (
              <TransitStops stops={transit.stops} t={t} locale={locale} />
            ) : (
              <div className="gg-row gg-strip__nearest">
                <span>{t("siteDetails.transit.nearest")}</span>
                <span>
                  {transit.nearest_stop_m === null || transit.nearest_stop_m === undefined
                    ? t("siteDetails.transit.noneInRadius", { radius: transit.radius_m })
                    : `${transit.nearest_stop_m.toLocaleString(locale)} m · ${t(`siteDetails.transit.kinds.${transit.nearest_stop_kind}`)}`}
                </span>
              </div>
            )}
            <TransitLines lines={transit.lines} t={t} />
          </div>
        )}
      </div>
    </div>
  );
}

export default function SiteDetailsCard({ site, loading, activeYear = 2026, tier = "executive", onRequestUpgrade }) {
  const { language, t } = useLanguage();
  const locale = LOCALES[language] || "en-GB";
  const yesNo = (value) => t(value ? "common.yes" : "common.no");
  const zoning = getZoning(site);
  const insights = useParcelInsights(site, tier);
  const hasPolygon = useMemo(() => Array.isArray(site?.polygon) && site.polygon.length >= 4, [site]);

  return (
    <div className="gg-card gg-card--subtle gg-details-card">
      <div className="gg-card__head">
        <h2 className="gg-card__title">{t("siteDetails.title")}</h2>
        {site && (
          <MetricTooltip metric="signal">
            <span className={`gg-chip ${site.status === "amber" ? "gg-chip--amber" : "gg-chip--green"}`}>
              {signalLabel(t, site.latest_alert?.signal_type || (site.status === "amber" ? "CONVERSION_ACTIVE" : "BASELINE_STABLE"))}
            </span>
          </MetricTooltip>
        )}
      </div>

      {loading ? (
        <OrbitalLoader layout="block" label={t("siteDetails.loading")} />
      ) : site ? (
        <div className="gg-details">
          <div>
            <p className="gg-details__name">{site.name}</p>
            <p className="gg-muted">{site.city || site.region || "—"}</p>
          </div>

          {(hasPolygon || zoning) && (
            <div className="gg-details__grid">
              {hasPolygon && (
                <>
                  <LocationBox site={site} insights={insights} t={t} locale={locale} />
                  <ValuationBox
                    insights={insights}
                    activeYear={activeYear}
                    tier={tier}
                    onRequestUpgrade={onRequestUpgrade}
                    t={t}
                    locale={locale}
                  />
                  <TransitBox insights={insights} t={t} locale={locale} />
                </>
              )}

              {zoning && (
                <div className="gg-card gg-card--inset gg-card--subtle gg-details__box gg-details__box--wide">
                  <div className="gg-details__boxhead">
                    <MetricTooltip metric="zoning">
                      <span className="gg-label">{t("siteDetails.zoningTitle")}</span>
                    </MetricTooltip>
                  </div>
                  <div className="gg-rows gg-details__zoning">
                    <div className="gg-row"><span>{t("siteDetails.land")}</span><span>{zoning.landStatus}</span></div>
                    <div className="gg-row"><span>{t("siteDetails.urbanismPlan")}</span><span>{zoning.urbanismDoc || t("common.none")}</span></div>
                    <div className="gg-row">
                      <MetricTooltip metric="floodRisk">
                        <span>{t("siteDetails.floodRisk")}</span>
                      </MetricTooltip>
                      <span>{yesNo(zoning.floodZone)}</span>
                    </div>
                    <div className="gg-row"><span>{t("siteDetails.protectedArea")}</span><span>{zoning.protectedArea === "none" ? t("common.no") : t(`siteDetails.protectedValues.${zoning.protectedArea}`)}</span></div>
                    <div className="gg-row"><span>{t("siteDetails.utilities")}</span><span>{yesNo(zoning.utilities)}</span></div>
                    <div className="gg-row"><span>{t("siteDetails.roadAccess")}</span><span>{yesNo(zoning.roadAccess)}</span></div>
                  </div>
                  <p className="gg-muted gg-details__note">
                    {t("siteDetails.note")}
                  </p>
                </div>
              )}
            </div>
          )}

          {Array.isArray(site.alerts) &&
            site.alerts.map((alert) => (
              <div key={alert.id} className="gg-alert">
                <span className="gg-dot gg-dot--amber" />
                <div>
                  <p className="gg-alert__title">{t(`alertTitles.${alert.signal_type}`)}</p>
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
