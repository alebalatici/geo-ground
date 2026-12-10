import { useEffect, useMemo, useState } from "react";
import { ringToLatLngs, formatAreaM2 } from "../../utils/geo";
import { fetchLandRegistry } from "../../api/enterpriseApi.js";
import { fetchParcelInsights } from "../../api/endpoints.js";
import ChartsTab from "./ChartsTab.jsx";
import EnterpriseMap from "./EnterpriseMap.jsx";
import LandPermitTab from "./LandPermitTab.jsx";
import AuthorityChannelTab from "./AuthorityChannelTab.jsx";
import ExportTab from "./ExportTab.jsx";
import MapPanel from "../MapPanel";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { TUTORIAL_TAB_EVENT } from "../tutorial/tutorialSteps.js";
import {
  evaluateFeasibility,
  loadLandEdits,
  mergeLandFields,
  saveLandEdits,
} from "./landPermitModel.js";
import {
  HORIZON_YEARS,
  STRATEGIES,
  coordinatesToTsv,
  copyText,
  investmentQuality,
  projectInvestment,
  valuationSummary,
} from "./workspaceModel.js";
import "./enterpriseStudio.css";
import "./enterpriseWorkspace.css";

// Tab labels come from translations (enterprise.tabs.<id>).
const TABS = ["overview", "map", "charts", "land", "authorities", "export"];
// Tutorial anchor (data-tour) of each tab's content; the Enterprise tour points at these.
const TAB_TOUR_IDS = {
  overview: "enterprise-overview",
  map: "enterprise-map",
  charts: "enterprise-charts",
  land: "enterprise-permit",
  authorities: "enterprise-requests",
  export: "enterprise-export",
};

// Props noi (opționale): `sites` și `onSelectSite` pentru harta cu toate parcelele.
export default function EnterpriseAnalyticsPanel({
  site,
  activeYear,
  onChangeYear,
  sites = [],
  selectedSiteId,
  onSelectSite,
  recenterSignal = 0,
  onRecenter,
  // Called with the new site after "Save site" on the main map (appends + selects it in App).
  onSiteCreated,
  insights = null,
  // Optional: tab to open first (e.g. when coming from the Executive locked preview).
  initialTab = "overview",
  // Optional: render only this tab's content (no map, insights or tab bar), used blurred by the Executive locked preview.
  previewTab = null,
}) {
  const { t } = useLanguage();
  const [selectedTab, setTab] = useState(TABS.includes(initialTab) ? initialTab : "overview");
  const tab = previewTab || selectedTab;
  const [presetTemplate, setPresetTemplate] = useState(null);
  const [reg, setReg] = useState({ siteId: null, data: null });
  const [ins, setIns] = useState({ siteId: null, data: null });
  // Land & Permit overrides typed by the user (sparse), persisted per site in localStorage.
  const [landEdits, setLandEdits] = useState({ siteId: null, values: {} });

  const siteId = site?.id;
  const registryLoading = Boolean(siteId) && reg.siteId !== siteId;
  const registry = reg.siteId === siteId ? reg.data : null;
  const insightsLoading = Boolean(siteId) && ins.siteId !== siteId;
  const parcelInsights = ins.siteId === siteId ? ins.data : null;
  const storedEdits = useMemo(
    () => (landEdits.siteId === siteId ? landEdits.values : loadLandEdits(siteId)),
    [landEdits, siteId],
  );
  const landFields = useMemo(
    () => (registry ? mergeLandFields(registry, storedEdits) : null),
    [registry, storedEdits],
  );
  const feasibility = useMemo(
    () =>
      landFields
        ? evaluateFeasibility({
            fields: landFields,
            registry,
            site,
            transit: parcelInsights?.transit,
            insightsLoading,
          })
        : null,
    [landFields, registry, site, parcelInsights, insightsLoading],
  );

  // The Enterprise tutorial opens the tab that matches its current step.
  useEffect(() => {
    if (previewTab) return undefined;
    const handleTutorialTab = (event) => {
      const id = event.detail?.tab;
      if (!TABS.includes(id)) return;
      setPresetTemplate(null);
      setTab(id);
    };
    window.addEventListener(TUTORIAL_TAB_EVENT, handleTutorialTab);
    return () => window.removeEventListener(TUTORIAL_TAB_EVENT, handleTutorialTab);
  }, [previewTab]);

  useEffect(() => {
    if (!site) return;
    let alive = true;
    fetchLandRegistry(site).then((data) => {
      if (alive) setReg({ siteId: site.id, data });
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- doar la schimbarea parcelei
  }, [siteId]);

  // Parcel insights (county / city, centroid, transit score) feed the permit engine and the requests.
  useEffect(() => {
    if (!site) return;
    let alive = true;
    const ring = Array.isArray(site.polygon) ? site.polygon : [];
    fetchParcelInsights({ ring, tier: "enterprise", cityHint: site.city || site.region || null })
      .then((data) => alive && setIns({ siteId: site.id, data }))
      .catch(() => alive && setIns({ siteId: site.id, data: null }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- doar la schimbarea parcelei
  }, [siteId]);

  // Same drawing + "Save site" flow as Executive: the new parcel is appended and auto-selected.
  const mainMap = (mapSitesList, activeId) => (
    <MapPanel
      sites={mapSitesList}
      activeYear={activeYear}
      selectedSiteId={activeId}
      onSelectSite={onSelectSite}
      recenterSignal={recenterSignal}
      onRecenter={onRecenter}
      onChangeYear={onChangeYear}
      onSiteCreated={onSiteCreated}
      tier="enterprise"
    />
  );

  if (!site) {
    const emptyCard = (
      <div className="gg-card gg-card--subtle gg-empty">
        <p className="gg-card__title">{t("enterprise.title")}</p>
        <p className="gg-muted">
          {t("enterprise.emptyDescription")}
        </p>
      </div>
    );
    if (previewTab) return emptyCard;
    // Keep the map so a first parcel can still be drawn and saved in Enterprise.
    return (
      <div className="gg-stack">
        {mainMap(Array.isArray(sites) ? sites : [], selectedSiteId ?? null)}
        {emptyCard}
      </div>
    );
  }

  const polygonLatLngs = site.polygon ? ringToLatLngs(site.polygon) : [];
  const rawCoords = Array.isArray(site.polygon) ? site.polygon : [];
  const mapSites = Array.isArray(sites) && sites.length > 0 ? sites : [site];

  function selectTab(id) {
    setPresetTemplate(null);
    setTab(id);
  }

  function draftRequest(templateId) {
    setPresetTemplate(templateId);
    setTab("authorities");
  }

  function changeLandFields(patch) {
    const next = { ...storedEdits, ...patch };
    saveLandEdits(site.id, next);
    setLandEdits({ siteId: site.id, values: next });
  }

  function resetLandFields() {
    saveLandEdits(site.id, {});
    setLandEdits({ siteId: site.id, values: {} });
  }

  const content = (
    <>
      {tab === "overview" && (
        <OverviewTab
          site={site}
          registry={registry}
          registryLoading={registryLoading}
          insights={parcelInsights}
          insightsLoading={insightsLoading}
          feasibility={feasibility}
          polygonCount={polygonLatLngs.length}
          rawCoords={rawCoords}
          onOpenLand={() => selectTab("land")}
        />
      )}

      {tab === "map" && (
        <EnterpriseMap
          sites={mapSites}
          baselineSite={site}
          baselineInsights={parcelInsights}
          baselineFeasibility={feasibility}
          selectedSiteId={site.id}
          onSelectSite={onSelectSite}
          activeYear={activeYear}
          onChangeYear={onChangeYear}
        />
      )}
      {tab === "charts" && <ChartsTab site={site} activeYear={activeYear} insights={parcelInsights} />}
      {tab === "land" && (
        <LandPermitTab
          registry={registry}
          loading={registryLoading}
          fields={landFields}
          feasibility={feasibility}
          hasEdits={Object.keys(storedEdits).length > 0}
          onChangeFields={changeLandFields}
          onResetFields={resetLandFields}
          onDraftRequest={draftRequest}
        />
      )}
      {tab === "authorities" && (
        <AuthorityChannelTab
          site={site}
          insights={parcelInsights}
          landFields={landFields}
          initialTemplate={presetTemplate}
        />
      )}
      {tab === "export" && <ExportTab site={site} activeYear={activeYear} registry={registry} />}
    </>
  );

  if (previewTab) return <div className="gg-stack">{content}</div>;

  return (
    <div className="gg-stack">
      {mainMap(mapSites, selectedSiteId ?? site.id)}
      {insights}

      <div role="tablist" className="gg-tabs" data-tour="enterprise-tabs">
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => selectTab(id)}
            className="gg-tab"
          >
            {t(`enterprise.tabs.${id}`)}
          </button>
        ))}
      </div>

      <div className="gg-tour-anchor" data-tour={TAB_TOUR_IDS[tab]}>
        {content}
      </div>
    </div>
  );
}
const PERMIT_TONE = { likely: "passed", conditional: "action", unlikely: "blocked" };
const PERMIT_KPI = { likely: "good", conditional: "warn", unlikely: "bad" };

function useFormatters(language) {
  return useMemo(() => {
    const locale = language === "ro" ? "ro-RO" : "en-GB";
    const eur = new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
    const num = (digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
    return {
      eur: (v) => (Number.isFinite(v) ? eur.format(v) : "—"),
      eurCompact: (v) =>
        Number.isFinite(v)
          ? new Intl.NumberFormat(locale, { style: "currency", currency: "EUR", notation: "compact", maximumFractionDigits: 2 }).format(v)
          : "—",
      num: (v, digits = 0) => (Number.isFinite(v) ? num(digits).format(v) : "—"),
      pct: (v, digits = 1) => (Number.isFinite(v) ? `${v >= 0 ? "+" : "−"}${num(digits).format(Math.abs(v * 100))}%` : "—"),
    };
  }, [language]);
}

// Overview: executive KPIs + investment / horizon estimator on top, real telemetry + boundary table below.
function OverviewTab({ site, registry, registryLoading, insights, insightsLoading, feasibility, polygonCount, rawCoords, onOpenLand }) {
  const { language, t } = useLanguage();
  const f = useFormatters(language);
  const [strategy, setStrategy] = useState("landBanking");
  const [horizon, setHorizon] = useState(3);
  const [copied, setCopied] = useState(null); // null | "ok" | "fail"

  const areaM2 = Number.isFinite(insights?.area_m2) ? insights.area_m2 : site.area_m2;
  const summary = useMemo(() => valuationSummary(insights?.valuation), [insights]);
  const transit = insights?.transit || null;
  const quality = investmentQuality({ feasibilityScore: feasibility?.score, transitScore: transit?.score });
  const scenario = useMemo(
    () => projectInvestment({ summary, strategy, horizon, feasibility }),
    [summary, strategy, horizon, feasibility],
  );
  const pending = (loading) => (loading ? "…" : "—");

  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(null), 2200);
    return () => clearTimeout(id);
  }, [copied]);

  async function copyCoordinates() {
    const header = [t("enterprise.overview.vertex"), t("enterprise.overview.longitude"), t("enterprise.overview.latitude")];
    const ok = await copyText(coordinatesToTsv(rawCoords, header));
    setCopied(ok ? "ok" : "fail");
  }

  return (
    <div className="gg-ov">
      <div className="gg-kpis">
        <div className="gg-kpi gg-kpi--accent">
          <p className="gg-kpi__label">{t("enterprise.overview.kpiArea")}</p>
          <p className="gg-kpi__value">{Number.isFinite(areaM2) ? `${f.num(areaM2)} m²` : "—"}</p>
          <p className="gg-kpi__sub">{Number.isFinite(areaM2) ? `${f.num(areaM2 / 10000, 2)} ha` : t("common.notAvailable")}</p>
        </div>
        <div className="gg-kpi">
          <p className="gg-kpi__label">{t("enterprise.overview.kpiValue")}</p>
          <p className="gg-kpi__value">{summary ? `${f.num(summary.priceEurM2)} €/m²` : pending(insightsLoading)}</p>
          <p className="gg-kpi__sub">
            {summary
              ? t("enterprise.overview.kpiValueSub", { total: f.eur(summary.totalEur), year: summary.latestYear })
              : insightsLoading
                ? t("enterprise.overview.loadingInsights")
                : t("enterprise.overview.valuationMissing")}
          </p>
        </div>
        <div className={`gg-kpi ${feasibility ? `gg-kpi--${PERMIT_KPI[feasibility.status]}` : ""}`}>
          <p className="gg-kpi__label">{t("enterprise.overview.kpiPermit")}</p>
          <p className="gg-kpi__value">{feasibility ? `${feasibility.score}%` : pending(registryLoading)}</p>
          <p className="gg-kpi__sub gg-ov__kpi-sub">
            {feasibility ? (
              <>
                <span className={`gg-status gg-status--${PERMIT_TONE[feasibility.status]}`}>
                  {t(`enterprise.permitShort.${feasibility.status}`)}
                </span>
                <button type="button" className="gg-ov__link" onClick={onOpenLand}>
                  {t("enterprise.overview.openLand")}
                </button>
              </>
            ) : (
              t("common.notAvailable")
            )}
          </p>
        </div>
        <div className={`gg-kpi ${transit ? (transit.score >= 50 ? "gg-kpi--good" : "gg-kpi--warn") : ""}`}>
          <p className="gg-kpi__label">{t("enterprise.overview.kpiTransit")}</p>
          <p className="gg-kpi__value">{transit ? `${transit.score} / 100` : pending(insightsLoading)}</p>
          <p className="gg-kpi__sub">
            {transit ? t(`enterprise.overview.transitLevel.${transit.level}`) : t("common.notAvailable")}
          </p>
        </div>
      </div>

      <section className="gg-card gg-card--featured gg-ov__calc" aria-labelledby="gg-ov-calc-title">
        <div className="gg-ov__calc-head">
          <div>
            <p className="gg-charts__eyebrow">{t("enterprise.overview.calcEyebrow")}</p>
            <h3 id="gg-ov-calc-title" className="gg-charts__title">{t("enterprise.overview.calcTitle")}</h3>
            <p className="gg-charts__desc">
              {summary && Number.isFinite(summary.cagr)
                ? t("enterprise.overview.calcDesc", { from: summary.firstYear, to: summary.latestYear, rate: f.pct(summary.cagr) })
                : t("enterprise.overview.calcDescMissing")}
            </p>
          </div>
          <span className={`gg-quality gg-quality--${quality}`}>
            <span className="gg-quality__dot" aria-hidden="true" />
            {t(`enterprise.quality.${quality}`)}
          </span>
        </div>

        <div className="gg-ov__controls">
          <div className="gg-ov__control">
            <MetricTooltip
              metric="strategy"
              className="gg-ov__tip"
              askLabel={t("enterprise.overview.strategyAskLabel")}
              askPrompt={t("enterprise.overview.strategyAskPrompt", {
                name: site.name,
                status: feasibility ? t(`enterprise.permitShort.${feasibility.status}`) : t("common.unknown"),
                rate: summary && Number.isFinite(summary.cagr) ? f.pct(summary.cagr) : "—",
              })}
            >
              <span className="gg-label">{t("enterprise.overview.strategy")}</span>
            </MetricTooltip>
            <div className="gg-seg" role="radiogroup" aria-label={t("enterprise.overview.strategy")}>
              {STRATEGIES.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={strategy === id}
                  className="gg-seg__btn"
                  onClick={() => setStrategy(id)}
                >
                  {t(`enterprise.overview.strategies.${id}`)}
                </button>
              ))}
            </div>
          </div>
          <div className="gg-ov__control">
            <MetricTooltip metric="horizon" className="gg-ov__tip" askAi={false}>
              <span className="gg-label">{t("enterprise.overview.horizon")}</span>
            </MetricTooltip>
            <div className="gg-seg" role="radiogroup" aria-label={t("enterprise.overview.horizon")}>
              {HORIZON_YEARS.map((y) => (
                <button
                  key={y}
                  type="button"
                  role="radio"
                  aria-checked={horizon === y}
                  className="gg-seg__btn gg-seg__btn--num"
                  onClick={() => setHorizon(y)}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        </div>

        {scenario ? (
          <>
            <div className="gg-ov__results">
              <div className="gg-ov__result">
                <span className="gg-label">{t("enterprise.overview.acquisition")}</span>
                <strong>{f.eur(scenario.acquisition)}</strong>
                <small>{`${f.num(summary.priceEurM2)} €/m²`}</small>
              </div>
              <div className="gg-ov__result gg-ov__result--main">
                <MetricTooltip metric="projectedValue" className="gg-ov__tip" askAi={false}>
                  <span className="gg-label">{t("enterprise.overview.projected", { count: horizon })}</span>
                </MetricTooltip>
                <strong>{f.eur(scenario.projected)}</strong>
                <small>{`${f.num(scenario.projectedEurM2)} €/m²`}</small>
              </div>
              <div className={`gg-ov__result ${scenario.gain >= 0 ? "gg-ov__result--up" : "gg-ov__result--down"}`}>
                <MetricTooltip metric="projectedAppreciation" className="gg-ov__tip" askAi={false}>
                  <span className="gg-label">{t("enterprise.overview.appreciation")}</span>
                </MetricTooltip>
                <strong>{`${scenario.gain >= 0 ? "+" : "−"}${f.eur(Math.abs(scenario.gain))}`}</strong>
                <small>{f.pct(scenario.gainPct)}</small>
              </div>
            </div>
            <p className="gg-ov__note">
              {strategy === "development"
                ? t("enterprise.overview.noteDevelopment", {
                    uplift: f.num(scenario.uplift * 100),
                    status: feasibility ? t(`enterprise.permitShort.${feasibility.status}`) : t("common.unknown"),
                    months: feasibility?.months || "—",
                  })
                : t("enterprise.overview.noteLandBanking", { rate: f.pct(scenario.annualRate) })}
              {" "}
              {t("enterprise.overview.disclaimer")}
            </p>
          </>
        ) : (
          <p className="gg-ov__empty">
            {insightsLoading ? t("enterprise.overview.loadingInsights") : t("enterprise.overview.calcUnavailable")}
          </p>
        )}
      </section>

      <div className="gg-grid-2">
        <div className="gg-card gg-card--subtle">
          <h3 className="gg-card__title">{t("enterprise.overview.telemetrySummary")}</h3>
          <div className="gg-rows">
            <div className="gg-row"><span>{t("enterprise.overview.totalArea")}</span><span>{formatAreaM2(site.area_m2)}</span></div>
            <div className="gg-row">
              <MetricTooltip metric="signal">{t("enterprise.overview.signalStatus")}</MetricTooltip>
              <span className={`gg-chip ${site.status === "amber" ? "gg-chip--amber" : "gg-chip--green"}`}>
                {site.status?.toUpperCase() || "STABLE"}
              </span>
            </div>
            <div className="gg-row"><span>{t("enterprise.overview.ownership")}</span><span>{registryLoading ? "…" : registry?.ownership?.type ? t(`enterprise.ownershipShort.${registry.ownership.type}`) : t("common.unknown")}</span></div>
            <div className="gg-row"><span>{t("enterprise.overview.permit")}</span><span>{registryLoading ? "…" : feasibility ? `${t(`enterprise.permitShort.${feasibility.status}`)} · ${feasibility.score}%` : t("common.notAvailable")}</span></div>
            <div className="gg-row"><span>{t("enterprise.overview.crs")}</span><span>EPSG:4326 (WGS 84)</span></div>
            <div className="gg-row"><span>{t("enterprise.overview.vertices")}</span><span>{t("enterprise.overview.verticesValue", { count: polygonCount })}</span></div>
          </div>
        </div>

        <div className="gg-card gg-card--subtle">
          <div className="gg-ov__boundary-head">
            <h3 className="gg-card__title">{t("enterprise.overview.boundary")}</h3>
            <button
              type="button"
              className="gg-btn gg-btn--secondary gg-btn--sm"
              onClick={copyCoordinates}
              disabled={rawCoords.length === 0}
            >
              {copied === "ok"
                ? t("enterprise.overview.copied")
                : copied === "fail"
                  ? t("enterprise.overview.copyFailed")
                  : t("enterprise.overview.copyCoordinates")}
            </button>
          </div>
          <div className="gg-table-scroll">
            <table className="gg-table">
              <thead>
                <tr>
                  <th>{t("enterprise.overview.vertex")}</th>
                  <th>{t("enterprise.overview.longitude")}</th>
                  <th>{t("enterprise.overview.latitude")}</th>
                </tr>
              </thead>
              <tbody>
                {rawCoords.map(([lon, lat], idx) => (
                  <tr key={idx}>
                    <td>#{idx + 1}</td>
                    <td>{Number(lon).toFixed(5)}</td>
                    <td>{Number(lat).toFixed(5)}</td>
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
