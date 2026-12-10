import { useEffect, useMemo, useRef, useState } from "react";
import {
  MapContainer,
  TileLayer,
  Polygon,
  Popup,
  LayersControl,
  Circle,
  CircleMarker,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { MapController } from "../MapPanel.jsx";
import MapScrollGuard from "../map/MapScrollGuard.jsx";
import LayerPickerToggle from "../map/LayerPickerToggle.jsx";
import { ringToLatLngs } from "../../utils/geo";
import { severityLabel } from "../../utils/signalLabels.js";
import { fetchLandRegistry } from "../../api/enterpriseApi.js";
import { fetchParcelInsights, fetchSiteTimeline } from "../../api/endpoints.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { MapFullscreenButton, MapFullscreenSync } from "../map/MapFullscreen.jsx";
import useMapFullscreen from "../map/useMapFullscreen.js";
import { evaluateFeasibility, loadLandEdits, mergeLandFields } from "./landPermitModel.js";
import {
  PROBE_RADII_M,
  QUALITY_COLOR,
  REGIONAL_RADIUS_KM,
  circleRing,
  distanceKm,
  idwEstimate,
  investmentQuality,
  latestSignals,
  ndviRegime,
  ringCentroid,
  valuationSummary,
} from "./workspaceModel.js";
import "./enterpriseStudio.css";
import "./enterpriseWorkspace.css";
import OrbitalLoader from "../motion/OrbitalLoader.jsx";

const QUALITY_LEVELS = ["high", "conditional", "restricted"];
const QUALITY_TIP = { high: "qualityHigh", conditional: "qualityConditional", restricted: "qualityRestricted" };
const MUTED_COLOR = "#8b94a3";
// Outer ring of the dimming mask (covers the whole map; the 50 km circle is cut out as a hole).
const WORLD_RING = [
  [85, -180],
  [85, 180],
  [-85, 180],
  [-85, -180],
];

const isNum = (v) => typeof v === "number" && Number.isFinite(v);

// Map clicks only matter in compare mode (pin drop); parcel clicks stop propagation themselves.
function CompareClickCapture({ active, onPick }) {
  useMapEvents({
    click(e) {
      if (active) onPick({ lat: e.latlng.lat, lon: e.latlng.lng });
    },
  });
  return null;
}

// When compare mode turns on (or fullscreen toggles while comparing), frame the 50 km regional market.
function FitRegion({ active, center, layoutKey }) {
  const map = useMap();
  const lat = center?.lat;
  const lon = center?.lon;
  useEffect(() => {
    if (!active || !isNum(lat) || !isNum(lon)) return undefined;
    const ring = circleRing({ lat, lon }, REGIONAL_RADIUS_KM * 1000, 24).map(([x, y]) => [y, x]);
    // Wait for the fullscreen / split layout to settle, then re-measure before fitting.
    const id = window.setTimeout(() => {
      map.invalidateSize({ pan: false });
      map.fitBounds(ring, { padding: [16, 16] });
    }, 240);
    return () => window.clearTimeout(id);
  }, [active, lat, lon, map, layoutKey]);
  return null;
}

function siteFeasibility(site, registry, insights) {
  if (!registry) return null;
  return evaluateFeasibility({
    fields: mergeLandFields(registry, loadLandEdits(site.id)),
    registry,
    site,
    transit: insights?.transit,
  });
}

export default function EnterpriseMap({
  sites,
  baselineSite,
  baselineInsights = null,
  baselineFeasibility = null,
  selectedSiteId,
  onSelectSite,
  activeYear,
}) {
  const containerRef = useRef(null);
  const layerPickerRef = useRef(null);
  const { language, t } = useLanguage();
  const locale = language === "ro" ? "ro-RO" : "en-GB";
  const [recenter, setRecenter] = useState(0);
  const [registries, setRegistries] = useState({});
  const [siteInsights, setSiteInsights] = useState({});
  const [timelines, setTimelines] = useState({});
  const [compareMode, setCompareMode] = useState(false);
  const [probeRadius, setProbeRadius] = useState(1000);
  const [rawTarget, setTarget] = useState(null); // { baselineId, kind: "pin" | "parcel", lat, lon, siteId }
  const [notice, setNotice] = useState(0); // bump to (re)show the out-of-range notice
  const [probe, setProbe] = useState({ key: null, data: null });
  const { isFullscreen, toggle: toggleFullscreen } = useMapFullscreen();

  const baseline = baselineSite || sites.find((s) => s.id === selectedSiteId) || null;
  const baselineId = baseline?.id ?? null;
  // A comparison belongs to one baseline parcel: selecting another parcel clears it.
  const target = rawTarget && rawTarget.baselineId === baselineId ? rawTarget : null;

  const siteKey = sites.map((s) => s.id).join("|");

  useEffect(() => {
    let alive = true;
    Promise.all(sites.map((s) => fetchLandRegistry(s).then((r) => [s.id, r]))).then((pairs) => {
      if (alive) setRegistries(Object.fromEntries(pairs));
    });
    // Insights (transit + valuation) per parcel, cached by the API layer; a failure leaves that parcel without them.
    Promise.all(
      sites.map((s) =>
        Array.isArray(s.polygon) && s.polygon.length >= 4
          ? fetchParcelInsights({ ring: s.polygon, tier: "enterprise", cityHint: s.city || s.region || null })
              .then((d) => [s.id, d])
              .catch(() => [s.id, null])
          : Promise.resolve([s.id, null]),
      ),
    ).then((pairs) => {
      if (alive) setSiteInsights(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reîncărcăm doar când se schimbă lista de site-uri
  }, [siteKey]);

  const baselineCenter = useMemo(() => {
    const c = baselineInsights?.centroid;
    if (c && isNum(c.lat) && isNum(c.lon)) return { lat: c.lat, lon: c.lon };
    return ringCentroid(baseline?.polygon);
  }, [baselineInsights, baseline]);

  const visible = useMemo(() => {
    return sites
      .map((s) => {
        const isBaseline = s.id === baselineId;
        const ins = isBaseline ? baselineInsights || siteInsights[s.id] : siteInsights[s.id];
        const feas = isBaseline && baselineFeasibility ? baselineFeasibility : siteFeasibility(s, registries[s.id], ins);
        const center = ringCentroid(s.polygon);
        const dist = isBaseline ? 0 : distanceKm(baselineCenter, center);
        return {
          ...s,
          latLngs: s.polygon ? ringToLatLngs(s.polygon) : [],
          center,
          insights: ins || null,
          feasibility: feas,
          distanceKm: dist,
          inRange: isBaseline || (isNum(dist) && dist <= REGIONAL_RADIUS_KM),
          quality: investmentQuality({ feasibilityScore: feas?.score, transitScore: ins?.transit?.score }),
        };
      })
      .filter((s) => s.latLngs.length >= 3);
  }, [sites, registries, siteInsights, baselineId, baselineInsights, baselineFeasibility, baselineCenter]);

  // NDVI / SAR series for the baseline and, while comparing, every parcel of the regional market.
  const timelineIds = useMemo(
    () => visible.filter((s) => s.id === baselineId || (compareMode && s.inRange)).map((s) => s.id),
    [visible, baselineId, compareMode],
  );
  const timelineKey = timelineIds.join("|");
  useEffect(() => {
    const missing = timelineIds.filter((id) => !(id in timelines));
    if (missing.length === 0) return undefined;
    let alive = true;
    Promise.all(
      missing.map((id) =>
        fetchSiteTimeline(id)
          .then(({ data }) => [id, Array.isArray(data) ? data : []])
          .catch(() => [id, []]),
      ),
    ).then((pairs) => {
      if (alive) setTimelines((prev) => ({ ...prev, ...Object.fromEntries(pairs) }));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- timelineKey rezumă lista de parcele
  }, [timelineKey]);

  // Real per-parcel metrics: valuation + transit from insights, NDVI / SAR from the timeline (alert as fallback).
  const metricsById = useMemo(() => {
    const out = {};
    for (const s of visible) {
      const sig = latestSignals(timelines[s.id], activeYear);
      const ndvi = isNum(sig.ndvi) ? sig.ndvi : isNum(s.latest_alert?.ndvi_current) ? s.latest_alert.ndvi_current : null;
      out[s.id] = {
        area: s.area_m2 || s.insights?.area_m2 || null,
        price: valuationSummary(s.insights?.valuation)?.priceEurM2 ?? null,
        ndvi,
        sar: isNum(sig.sar) ? sig.sar : null,
        transit: s.insights?.transit?.score ?? null,
        permit: s.feasibility?.score ?? null,
        quality: s.quality,
        distance: s.distanceKm,
      };
    }
    return out;
  }, [visible, timelines, activeYear]);

  const selected = visible.find((s) => s.id === selectedSiteId) || null;
  const baselineRow = visible.find((s) => s.id === baselineId) || null;
  const allPoints = useMemo(() => visible.flatMap((s) => s.latLngs), [visible]);
  const inRangeCount = visible.filter((s) => s.inRange && s.id !== baselineId).length;
  const targetParcel = target?.kind === "parcel" ? visible.find((s) => s.id === target.siteId) || null : null;

  // Probe zone: ask the parcel-insights API about the pinned circle (valid closed CCW ring, cached per ring).
  const probeRing = useMemo(
    () => (target?.kind === "pin" ? circleRing({ lat: target.lat, lon: target.lon }, probeRadius, 32) : null),
    [target, probeRadius],
  );
  const probeKey = probeRing ? JSON.stringify(probeRing) : null;
  useEffect(() => {
    if (!probeRing) return;
    let alive = true;
    fetchParcelInsights({ ring: probeRing, tier: "enterprise", cityHint: baseline?.city || baseline?.region || null })
      .then((data) => alive && setProbe({ key: probeKey, data }))
      .catch(() => alive && setProbe({ key: probeKey, data: null }));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- probeKey identifică inelul
  }, [probeKey]);
  const probeLoading = Boolean(probeKey) && probe.key !== probeKey;
  const probeData = probe.key === probeKey ? probe.data : null;

  // Regional samples for spatial estimates (inverse-distance weighting over in-range parcels).
  const samples = useMemo(
    () => visible.filter((s) => s.inRange).map((s) => ({ center: s.center, values: metricsById[s.id] })),
    [visible, metricsById],
  );

  // Pinned zone: live API values where available, otherwise distance-weighted estimates from the regional parcels.
  const pinMetrics = useMemo(() => {
    if (target?.kind !== "pin") return null;
    const point = { lat: target.lat, lon: target.lon };
    const est = (key) => idwEstimate(point, samples, key)?.value ?? null;
    const apiPrice = valuationSummary(probeData?.valuation)?.priceEurM2 ?? null;
    const apiTransit = probeData?.transit?.score ?? null;
    const price = isNum(apiPrice) ? apiPrice : est("price");
    const transit = isNum(apiTransit) ? apiTransit : est("transit");
    const permitRaw = est("permit");
    const permit = isNum(permitRaw) ? Math.round(permitRaw / 5) * 5 : null;
    return {
      area: Math.PI * probeRadius * probeRadius,
      price,
      priceEst: !isNum(apiPrice) && isNum(price),
      ndvi: est("ndvi"),
      ndviEst: true,
      sar: est("sar"),
      sarEst: true,
      transit: isNum(transit) ? Math.round(transit) : null,
      transitEst: !isNum(apiTransit) && isNum(transit),
      permit,
      permitEst: true,
      quality: investmentQuality({ feasibilityScore: permit, transitScore: transit }),
      distance: distanceKm(baselineCenter, point),
      updating: probeLoading,
    };
  }, [target, samples, probeData, probeRadius, baselineCenter, probeLoading]);

  useEffect(() => {
    if (!notice) return undefined;
    const id = setTimeout(() => setNotice(0), 4200);
    return () => clearTimeout(id);
  }, [notice]);

  function toggleCompare() {
    if (compareMode) setTarget(null);
    setCompareMode(!compareMode);
    setNotice(0);
  }

  function pickPoint(point) {
    const d = distanceKm(baselineCenter, point);
    if (!isNum(d) || d > REGIONAL_RADIUS_KM) {
      setNotice((n) => n + 1);
      return;
    }
    setNotice(0);
    setTarget({ baselineId, kind: "pin", lat: point.lat, lon: point.lon });
  }

  function clickParcel(site) {
    if (!compareMode) {
      onSelectSite?.(site.id);
      return;
    }
    if (site.id === baselineId) return;
    if (!site.inRange) {
      setNotice((n) => n + 1);
      return;
    }
    setNotice(0);
    setTarget({ baselineId, kind: "parcel", siteId: site.id });
  }

  function styleFor(site) {
    const isBaseline = site.id === baselineId;
    const isTarget = targetParcel?.id === site.id;
    const muted = compareMode && !site.inRange;
    const color = muted ? MUTED_COLOR : QUALITY_COLOR[site.quality];
    return {
      color,
      fillColor: color,
      fillOpacity: muted ? 0.08 : isBaseline || isTarget ? 0.42 : 0.22,
      opacity: muted ? 0.45 : 1,
      weight: isBaseline || isTarget ? 3 : 2,
      dashArray: isTarget ? "6 4" : null,
    };
  }

  const fmt = (v, digits = 0) =>
    isNum(v) ? new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits }).format(v) : null;
  const radiusLabel = (m) => (m >= 1000 ? `${fmt(m / 1000)} km` : `${m} m`);
  const regionHole = useMemo(
    () =>
      baselineCenter ? circleRing(baselineCenter, REGIONAL_RADIUS_KM * 1000, 96).map(([x, y]) => [y, x]) : null,
    [baselineCenter],
  );

  const baseMetrics = baselineRow ? metricsById[baselineRow.id] : null;
  const otherMetrics = target?.kind === "pin" ? pinMetrics : targetParcel ? metricsById[targetParcel.id] : null;
  const showCard = compareMode && target && baselineRow && baseMetrics && otherMetrics;

  const card = showCard ? (
    <ComparisonCard
      baselineName={baselineRow.name}
      isPin={target.kind === "pin"}
      targetName={targetParcel?.name}
      base={baseMetrics}
      other={otherMetrics}
      probeRadius={probeRadius}
      locale={locale}
      radiusLabel={radiusLabel}
      onClear={() => setTarget(null)}
    />
  ) : null;

  return (
    <div className={isFullscreen ? "gg-map-wrap gg-map-wrap--fullscreen gg-ws gg-ws--fs" : "gg-ws"}>
      <div className="gg-ws__toolbar" role="toolbar" aria-label={t("enterprise.map.toolbarLabel")}>
        <button
          type="button"
          className="gg-action-pill"
          aria-pressed={compareMode}
          onClick={toggleCompare}
          disabled={!baselineCenter}
        >
          {compareMode ? (
            <span className="gg-action-pill__live" aria-hidden="true" />
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 2v12M11 2v12M2 5h6M8 11h6" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
          )}
          {compareMode ? t("enterprise.map.compareOn") : t("enterprise.map.compare")}
        </button>

        <div className="gg-ws__group">
          <span className="gg-ws__caption">{t("enterprise.map.probeRadius")}</span>
          <div className="gg-seg gg-seg--sm" role="radiogroup" aria-label={t("enterprise.map.probeRadius")}>
            {PROBE_RADII_M.map((r) => (
              <button
                key={r}
                type="button"
                role="radio"
                aria-checked={probeRadius === r}
                className="gg-seg__btn"
                onClick={() => setProbeRadius(r)}
              >
                {radiusLabel(r)}
              </button>
            ))}
          </div>
        </div>

        <div className="gg-ws__legend" aria-label={t("enterprise.map.legendLabel")}>
          {QUALITY_LEVELS.map((q) => (
            <MetricTooltip key={q} metric={QUALITY_TIP[q]} askAi={false} className="gg-ws__legend-item">
              <span className="gg-ws__swatch" style={{ background: QUALITY_COLOR[q] }} aria-hidden="true" />
              {t(`enterprise.quality.${q}`)}
            </MetricTooltip>
          ))}
          <span className={`gg-ws__legend-item gg-ws__radius ${compareMode ? "is-active" : ""}`}>
            <span className="gg-ws__ring" aria-hidden="true" />
            {t("enterprise.map.regionalRadius", { km: REGIONAL_RADIUS_KM })}
          </span>
        </div>

        <span className="gg-ws__count">
          {compareMode
            ? t("enterprise.map.inRangeCount", { count: inRangeCount, km: REGIONAL_RADIUS_KM })
            : t("enterprise.map.parcelCount", { count: visible.length })}
        </span>

        {isFullscreen && (
          <button type="button" className="gg-btn gg-btn--ghost gg-btn--sm" onClick={toggleFullscreen}>
            {t("map.fullscreenExit")}
          </button>
        )}
      </div>

      <div className="gg-ws__stage">
        <div ref={containerRef} className={`gg-map gg-ws__map ${compareMode ? "gg-map--compare" : ""}`}>
          <MapContainer
            center={[45.9432, 24.9668]}
            zoom={7}
            style={{ height: "100%", width: "100%" }}
            scrollWheelZoom={false}
          >
            <MapScrollGuard />
            <MapFullscreenSync isFullscreen={isFullscreen} />
            <LayersControl key={language} ref={layerPickerRef} position="topright">
              <LayersControl.BaseLayer checked name={t("enterprise.map.streetMap")}>
                <TileLayer
                  attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                  className="gg-basemap"
                />
              </LayersControl.BaseLayer>
              <LayersControl.BaseLayer name={t("enterprise.map.satellite")}>
                <TileLayer
                  attribution="Tiles &copy; Esri"
                  url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"
                />
              </LayersControl.BaseLayer>
            </LayersControl>
            <LayerPickerToggle controlRef={layerPickerRef} />

            <MapController
              containerRef={containerRef}
              selectedPositions={selected?.latLngs}
              allPositions={allPoints}
              recenterSignal={recenter}
            />
            <CompareClickCapture active={compareMode} onPick={pickPoint} />
            <FitRegion active={compareMode} center={baselineCenter} layoutKey={isFullscreen} />

            {compareMode && regionHole && (
              <>
                <Polygon
                  positions={[WORLD_RING, regionHole]}
                  interactive={false}
                  pathOptions={{ stroke: false, fillColor: "#0b1220", fillOpacity: 0.32 }}
                />
                <Circle
                  center={[baselineCenter.lat, baselineCenter.lon]}
                  radius={REGIONAL_RADIUS_KM * 1000}
                  interactive={false}
                  pathOptions={{ color: "#e2e8f0", weight: 2, dashArray: "10 8", fill: false, opacity: 0.95 }}
                />
              </>
            )}

            {visible.map((site) => (
              <Polygon
                key={site.id}
                positions={site.latLngs}
                bubblingMouseEvents={false}
                pathOptions={styleFor(site)}
                eventHandlers={{ click: () => clickParcel(site) }}
              >
                {!compareMode && (
                  <Popup>
                    <div className="text-slate-900">
                      <p className="font-semibold">{site.name}</p>
                      <p className="text-xs">{t("enterprise.map.popupQuality", { value: t(`enterprise.quality.${site.quality}`) })}</p>
                      <p className="text-xs">{t("enterprise.map.popupSignal", { value: severityLabel(t, site.status || "green") })}</p>
                    </div>
                  </Popup>
                )}
              </Polygon>
            ))}

            {compareMode && target?.kind === "pin" && (
              <>
                <Circle
                  center={[target.lat, target.lon]}
                  radius={probeRadius}
                  interactive={false}
                  pathOptions={{ color: "#6366f1", weight: 2, fillColor: "#6366f1", fillOpacity: 0.14, dashArray: "4 4" }}
                />
                <CircleMarker
                  center={[target.lat, target.lon]}
                  radius={7}
                  interactive={false}
                  pathOptions={{ color: "#ffffff", weight: 2, fillColor: "#6366f1", fillOpacity: 1 }}
                />
              </>
            )}
          </MapContainer>

          {compareMode && !target && !notice && (
            <div className="gg-ws__banner" role="status">
              {t("enterprise.map.comparePrompt", { km: REGIONAL_RADIUS_KM, name: baseline?.name || "" })}
            </div>
          )}
          {notice > 0 && (
            <div key={notice} className="gg-ws__banner gg-ws__banner--warn" role="alert">
              {t("enterprise.map.outOfRange", { km: REGIONAL_RADIUS_KM })}
            </div>
          )}

          {!isFullscreen && <MapFullscreenButton isFullscreen={isFullscreen} onToggle={toggleFullscreen} />}
        </div>

        {isFullscreen ? (
          <aside className="gg-ws__side" aria-label={t("enterprise.compare.title")}>
            {card || (
              <div className="gg-ws__placeholder">
                <p className="gg-charts__eyebrow">{t("enterprise.compare.eyebrow")}</p>
                <p className="gg-charts__title">{t("enterprise.compare.title")}</p>
                <p className="gg-charts__desc">
                  {compareMode
                    ? t("enterprise.map.comparePrompt", { km: REGIONAL_RADIUS_KM, name: baseline?.name || "" })
                    : t("enterprise.compare.startHint")}
                </p>
              </div>
            )}
          </aside>
        ) : (
          card
        )}
      </div>

      {!isFullscreen && (
        <div className="gg-ws__footer">
          <p className="gg-ws__hint">
            {compareMode ? t("enterprise.map.compareHint", { radius: radiusLabel(probeRadius) }) : t("enterprise.map.qualityHint")}
          </p>
          <button type="button" className="gg-btn gg-btn--secondary" onClick={() => setRecenter((n) => n + 1)}>
            {t("enterprise.map.recenter")}
          </button>
        </div>
      )}
    </div>
  );
}

// Executive 3-column matrix: Metric | Baseline parcel | Compared target + delta pill.
function ComparisonCard({ baselineName, isPin, targetName, base, other, probeRadius, locale, radiusLabel, onClear }) {
  const { t } = useLanguage();
  const nf = (digits = 0) => new Intl.NumberFormat(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const est = (flag) => (flag ? <span className="gg-cmp__est">{t("enterprise.compare.estimated")}</span> : null);

  const areaText = (m2, radius) => {
    if (!isNum(m2)) return "—";
    const ha = `${nf(m2 >= 100000 ? 0 : 2).format(m2 / 10000)} ha`;
    return radius ? `${t("enterprise.compare.radiusArea", { radius: radiusLabel(radius) })} · ${ha}` : `${nf(0).format(m2)} m² · ${ha}`;
  };
  const ndviText = (v) => (isNum(v) ? `${nf(2).format(v)} · ${t(`enterprise.compare.regime.${ndviRegime(v)}`)}` : "—");

  // better: "up" = higher is better (green + / amber −); "neutral" = informative only.
  const rows = [
    { id: "area", base: areaText(base.area), other: areaText(other.area, isPin ? probeRadius : null) },
    {
      id: "price",
      base: isNum(base.price) ? `${nf(0).format(base.price)} €/m²` : "—",
      other: isNum(other.price) ? `${nf(0).format(other.price)} €/m²` : "—",
      est: other.priceEst,
      delta: isNum(base.price) && isNum(other.price) && base.price > 0 ? { v: (other.price - base.price) / base.price, kind: "pct" } : null,
      better: "neutral",
    },
    {
      id: "ndvi",
      base: ndviText(base.ndvi),
      other: ndviText(other.ndvi),
      est: other.ndviEst && isNum(other.ndvi),
      delta: isNum(base.ndvi) && isNum(other.ndvi) ? { v: other.ndvi - base.ndvi, kind: "abs", digits: 2 } : null,
      better: "up",
    },
    {
      id: "sar",
      base: isNum(base.sar) ? `${nf(1).format(base.sar)} dB` : "—",
      other: isNum(other.sar) ? `${nf(1).format(other.sar)} dB` : "—",
      est: other.sarEst && isNum(other.sar),
      delta: isNum(base.sar) && isNum(other.sar) ? { v: other.sar - base.sar, kind: "abs", digits: 1, unit: " dB" } : null,
      better: "neutral",
    },
    {
      id: "transit",
      base: isNum(base.transit) ? `${base.transit} / 100` : "—",
      other: isNum(other.transit) ? `${other.transit} / 100` : "—",
      est: other.transitEst,
      delta: isNum(base.transit) && isNum(other.transit) ? { v: other.transit - base.transit, kind: "abs", digits: 0, unit: " pt" } : null,
      better: "up",
    },
    {
      id: "permit",
      base: isNum(base.permit) ? `${base.permit}%` : "—",
      other: isNum(other.permit) ? `${other.permit}%` : "—",
      est: other.permitEst && isNum(other.permit),
      delta: isNum(base.permit) && isNum(other.permit) ? { v: other.permit - base.permit, kind: "abs", digits: 0, unit: " pp" } : null,
      better: "up",
    },
    { id: "quality", base: <QualityBadge level={base.quality} />, other: <QualityBadge level={other.quality} /> },
    {
      id: "distance",
      base: "0 km",
      other: isNum(other.distance) ? `${nf(1).format(other.distance)} km` : "—",
    },
  ];

  function deltaView(d, better) {
    if (!d) return null;
    const sign = d.v > 0 ? "+" : d.v < 0 ? "−" : "±";
    const abs = Math.abs(d.v);
    const text = d.kind === "pct" ? `${sign}${nf(1).format(abs * 100)}%` : `${sign}${nf(d.digits ?? 0).format(abs)}${d.unit || ""}`;
    const tone = better === "up" && d.v !== 0 ? (d.v > 0 ? "up" : "down") : "neutral";
    return <span className={`gg-delta gg-delta--${tone}`}>{text}</span>;
  }

  const targetTitle = isPin ? t("enterprise.compare.zoneTitle", { radius: radiusLabel(probeRadius) }) : targetName || "—";

  return (
    <section className="gg-card gg-card--featured gg-cmp" aria-labelledby="gg-cmp-title">
      <div className="gg-cmp__head">
        <div>
          <p className="gg-charts__eyebrow">{t("enterprise.compare.eyebrow")}</p>
          <h3 id="gg-cmp-title" className="gg-charts__title">{t("enterprise.compare.title")}</h3>
          <p className="gg-charts__desc">
            {isNum(other.distance)
              ? t("enterprise.compare.distance", { km: nf(1).format(other.distance) })
              : t("enterprise.compare.subtitle")}
            {other.updating && (
              <span className="gg-cmp__updating">
                {" · "}
                <OrbitalLoader size={16} label={t("enterprise.compare.updating")} className="gg-orbital--tiny" />
              </span>
            )}
          </p>
        </div>
        <button type="button" className="gg-btn gg-btn--ghost gg-btn--sm" onClick={onClear}>
          {t("enterprise.compare.clear")}
        </button>
      </div>

      <div className="gg-cmp__scroll">
        <table className="gg-cmp__table">
          <colgroup>
            <col className="gg-cmp__col-metric" />
            <col />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th scope="col" className="gg-cmp__th gg-cmp__th--metric">{t("enterprise.compare.metric")}</th>
              <th scope="col" className="gg-cmp__th">
                <span className="gg-cmp__col-label">{t("enterprise.compare.baseline")}</span>
                <span className="gg-cmp__col-name">{baselineName}</span>
              </th>
              <th scope="col" className="gg-cmp__th gg-cmp__th--target">
                <span className="gg-cmp__col-label">{t("enterprise.compare.target")}</span>
                <span className="gg-cmp__col-name">{targetTitle}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row">{t(`enterprise.compare.rows.${r.id}`)}</th>
                <td>{r.base}</td>
                <td>
                  <span className="gg-cmp__val">
                    <span>{r.other}</span>
                    {est(r.est)}
                    {deltaView(r.delta, r.better)}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="gg-cmp__note">{isPin ? t("enterprise.compare.notePin") : t("enterprise.compare.noteParcel")}</p>
    </section>
  );
}

function QualityBadge({ level }) {
  const { t } = useLanguage();
  return (
    <span className={`gg-quality gg-quality--${level}`}>
      <span className="gg-quality__dot" aria-hidden="true" />
      {t(`enterprise.quality.${level}`)}
    </span>
  );
}
