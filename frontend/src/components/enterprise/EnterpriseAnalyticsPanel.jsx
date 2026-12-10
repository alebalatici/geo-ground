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
import {
  evaluateFeasibility,
  loadLandEdits,
  mergeLandFields,
  saveLandEdits,
} from "./landPermitModel.js";

// Tab labels come from translations (enterprise.tabs.<id>).
const TABS = ["overview", "map", "charts", "land", "authorities", "export"];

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
  insights = null,
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState("overview");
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

  if (!site) {
    return (
      <div className="gg-card gg-empty">
        <p className="gg-card__title">{t("enterprise.title")}</p>
        <p className="gg-muted">
          {t("enterprise.emptyDescription")}
        </p>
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

  return (
    <div className="gg-stack">
      <MapPanel
        sites={mapSites}
        activeYear={activeYear}
        selectedSiteId={selectedSiteId ?? site.id}
        onSelectSite={onSelectSite}
        recenterSignal={recenterSignal}
        onRecenter={onRecenter}
        onChangeYear={onChangeYear}
        tier="enterprise"
      />
      {insights}
      <div className="gg-card gg-enterprise-head">
        <div>
          <p className="gg-label">{t("enterprise.title")}</p>
          <h2 className="gg-enterprise-head__title">{site.name}</h2>
          <p className="gg-muted">
            {t("enterprise.focusLine", { year: activeYear, region: site.region || t("enterprise.defaultRegion") })}
          </p>
        </div>
      </div>

      <div role="tablist" className="gg-tabs">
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

      {tab === "overview" && (
        <div className="gg-grid-2">
          <div className="gg-card">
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
              <div className="gg-row"><span>{t("enterprise.overview.vertices")}</span><span>{t("enterprise.overview.verticesValue", { count: polygonLatLngs.length })}</span></div>
            </div>
          </div>

          <div className="gg-card">
            <h3 className="gg-card__title">{t("enterprise.overview.boundary")}</h3>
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
      )}

      {tab === "map" && (
        <EnterpriseMap
          sites={mapSites}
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
    </div>
  );
}