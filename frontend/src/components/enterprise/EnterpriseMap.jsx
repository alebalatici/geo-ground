import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Polygon, Popup, LayersControl } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { MapController } from "../MapPanel.jsx";
import MapScrollGuard from "../map/MapScrollGuard.jsx";
import { ringToLatLngs } from "../../utils/geo";
import { fetchLandRegistry } from "../../api/enterpriseApi.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import useSatelliteLayers, { HISTORICAL_LAYER_ID } from "../map/useSatelliteLayers.js";
import { GeeSourceBadge, SatelliteLegendRow, SatelliteOverlays } from "../map/SatelliteLayers.jsx";
import { MapFullscreenButton, MapFullscreenSync } from "../map/MapFullscreen.jsx";
import useMapFullscreen from "../map/useMapFullscreen.js";
import TimelineSlider from "../TimelineSlider.jsx";

const OWNERSHIP_COLOR = {
  private: "#5b7fa6",
  state: "#b04a4a",
  municipal: "#c98a2b",
  unknown: "#94a3b8",
};

// Labels come from translations (enterprise.ownershipShort.<type>).
const OWNERSHIP_TYPES = ["private", "state", "municipal", "unknown"];

export default function EnterpriseMap({ sites, selectedSiteId, onSelectSite, activeYear, onChangeYear }) {
  const containerRef = useRef(null);
  const { language, t } = useLanguage();
  const ownershipLabel = (type) => t(`enterprise.ownershipShort.${type}`);
  const [colorBy, setColorBy] = useState("ownership"); // "ownership" | "signal"
  const [ownershipFilter, setOwnershipFilter] = useState("all");
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const [recenter, setRecenter] = useState(0);
  const [registries, setRegistries] = useState({});
  const { isFullscreen, toggle: toggleFullscreen } = useMapFullscreen();
  // Enterprise: every satellite overlay, Historical Satellite (GEE) included, is unlocked.
  const [activeLayerIds, setActiveLayerIds] = useState([]);
  const { layers: satelliteData } = useSatelliteLayers(activeLayerIds, activeYear);
  const toggleOverlay = (id, isOn) => {
    setActiveLayerIds((previous) =>
      isOn ? [...previous.filter((item) => item !== id), id] : previous.filter((item) => item !== id),
    );
  };
  const legendIds = activeLayerIds.filter((id) => id !== HISTORICAL_LAYER_ID);

  const siteKey = sites.map((s) => s.id).join("|");

  useEffect(() => {
    let alive = true;
    Promise.all(sites.map((s) => fetchLandRegistry(s).then((r) => [s.id, r]))).then((pairs) => {
      if (alive) setRegistries(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reîncărcăm doar când se schimbă lista de site-uri
  }, [siteKey]);

  const visible = useMemo(() => {
    return sites
      .map((s) => ({
        ...s,
        latLngs: s.polygon ? ringToLatLngs(s.polygon) : [],
        ownership: registries[s.id]?.ownership?.type || "unknown",
      }))
      .filter((s) => s.latLngs.length >= 3)
      .filter((s) => ownershipFilter === "all" || s.ownership === ownershipFilter)
      .filter((s) => !onlyAlerts || s.status === "amber");
  }, [sites, registries, ownershipFilter, onlyAlerts]);

  const selected = visible.find((s) => s.id === selectedSiteId) || null;
  const allPoints = useMemo(() => visible.flatMap((s) => s.latLngs), [visible]);

  function colorFor(site) {
    if (colorBy === "signal") return site.status === "amber" ? "#c98a2b" : "#3f8f6b";
    return OWNERSHIP_COLOR[site.ownership];
  }

  return (
    <div className={isFullscreen ? "gg-map-wrap gg-map-wrap--fullscreen" : "space-y-3"}>
      {isFullscreen && onChangeYear && <TimelineSlider activeYear={activeYear} onChangeYear={onChangeYear} />}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border-subtle bg-surface-elevated px-3 py-2 text-xs text-text-secondary">
        <label className="flex items-center gap-1.5">
          {t("enterprise.map.colorBy")}
          <select
            value={colorBy}
            onChange={(e) => setColorBy(e.target.value)}
            className="rounded border border-border-subtle bg-surface-base px-1.5 py-1 text-text-primary"
          >
            <option value="ownership">{t("enterprise.map.colorOwnership")}</option>
            <option value="signal">{t("enterprise.map.colorSignal")}</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          {t("enterprise.map.ownership")}
          <select
            value={ownershipFilter}
            onChange={(e) => setOwnershipFilter(e.target.value)}
            className="rounded border border-border-subtle bg-surface-base px-1.5 py-1 text-text-primary"
          >
            <option value="all">{t("enterprise.map.all")}</option>
            {OWNERSHIP_TYPES.map((type) => (
              <option key={type} value={type}>{ownershipLabel(type)}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={onlyAlerts}
            onChange={(e) => setOnlyAlerts(e.target.checked)}
            className="accent-amber-500"
          />
          {t("enterprise.map.onlyAlerts")}
        </label>
        <span className="ml-auto font-mono text-[11px] text-text-muted">
          {t("enterprise.map.count", { visible: visible.length, total: sites.length })}
        </span>
      </div>

      <div
        ref={containerRef}
        className="gg-map"
      >
        <MapContainer
          center={[45.9432, 24.9668]}
          zoom={7}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
        >
          <MapScrollGuard />
          <MapFullscreenSync isFullscreen={isFullscreen} />
          <LayersControl key={language} position="topright">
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

          <SatelliteOverlays activeIds={activeLayerIds} layers={satelliteData} onToggle={toggleOverlay} />

          <MapController
            containerRef={containerRef}
            selectedPositions={selected?.latLngs}
            allPositions={allPoints}
            recenterSignal={recenter}
          />

          {visible.map((site) => {
            const color = colorFor(site);
            const isSelected = site.id === selectedSiteId;
            return (
              <Polygon
                key={site.id}
                positions={site.latLngs}
                pathOptions={{
                  color,
                  fillColor: color,
                  fillOpacity: isSelected ? 0.4 : 0.2,
                  weight: isSelected ? 3 : 2,
                }}
                eventHandlers={{ click: () => onSelectSite?.(site.id) }}
              >
                <Popup>
                  <div className="text-slate-900">
                    <p className="font-semibold">{site.name}</p>
                    <p className="text-xs">{t("enterprise.map.popupOwnership", { value: ownershipLabel(site.ownership) })}</p>
                    <p className="text-xs">{t("enterprise.map.popupSignal", { value: site.status })}</p>
                  </div>
                </Popup>
              </Polygon>
            );
          })}
        </MapContainer>

        {activeLayerIds.includes(HISTORICAL_LAYER_ID) && (
          <GeeSourceBadge entry={satelliteData[HISTORICAL_LAYER_ID]} pendingYear={activeYear} />
        )}

        <MapFullscreenButton isFullscreen={isFullscreen} onToggle={toggleFullscreen} />

        {legendIds.length > 0 && (
          <div className="map-legend">
            {legendIds.map((id) => (
              <SatelliteLegendRow key={id} id={id} entry={satelliteData[id]} />
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-3 text-[11px] text-text-muted">
          {colorBy === "ownership"
            ? OWNERSHIP_TYPES.map((k) => (
                <span key={k} className="flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: OWNERSHIP_COLOR[k] }} />
                  {ownershipLabel(k)}
                </span>
              ))
            : (
              <>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#c98a2b]" />{t("enterprise.map.alert")}</span>
                <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-sm bg-[#3f8f6b]" />{t("enterprise.map.stable")}</span>
              </>
            )}
        </div>
        <button
          type="button"
          onClick={() => setRecenter((n) => n + 1)}
          className="rounded-lg border-2 border-accent-amber bg-surface-elevated px-5 py-2 text-sm font-bold text-accent-amber shadow-md transition hover:bg-accent-amber hover:text-slate-950 active:scale-95"
        >
          {t("enterprise.map.recenter")}
        </button>
      </div>
    </div>
  );
}
