import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayerGroup,
  LayersControl,
  MapContainer,
  Polygon,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import DrawSiteLayer from "./map/DrawSiteLayer";
import NewSiteForm from "./map/NewSiteForm";
import MapScrollGuard from "./map/MapScrollGuard";
import LayerPickerToggle from "./map/LayerPickerToggle.jsx";
import { ringToLatLngs } from "../utils/geo";
import { severityLabel } from "../utils/signalLabels.js";
import { useLanguage } from "../context/LanguageContext.jsx";
import useSatelliteLayers, { HISTORICAL_LAYER_ID } from "./map/useSatelliteLayers.js";
import { GeeSourceBadge, SatelliteLegendRow, SatelliteOverlays } from "./map/SatelliteLayers.jsx";
import { MapFullscreenButton, MapFullscreenSync } from "./map/MapFullscreen.jsx";
import useMapFullscreen from "./map/useMapFullscreen.js";
import TimelineSlider from "./TimelineSlider.jsx";

const DEFAULT_CENTER = [45.9432, 24.9668];
const DEFAULT_ZOOM = 7;

const BASE_LAYERS = [
  {
    id: "streets",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
    // In the Dark theme this layer is darkened with a CSS filter (see dashboard.css),
    // so the same free OpenStreetMap tiles serve both themes and no API key is needed.
    themed: true,
  },
  {
    id: "satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    attribution:
      "Tiles &copy; Esri &mdash; Source: Esri, Maxar, Earthstar Geographics, and the GIS User Community",
    maxZoom: 19,
  },
  {
    id: "terrain",
    url: "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png",
    attribution:
      'Map data: &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Map style: &copy; <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    maxZoom: 17,
  },
];

const SITE_COLORS = {
  green: "#3f8f6b",
  amber: "#c98a2b",
};

export function MapController({
  containerRef,
  selectedPositions,
  allPositions,
  recenterSignal,
}) {
  const map = useMap();

  useEffect(() => {
    const el = containerRef?.current;
    if (!el) return;

    const syncSize = () => map.invalidateSize({ pan: false });
    syncSize();
    const t1 = setTimeout(syncSize, 150);
    const t2 = setTimeout(syncSize, 400);

    const observer = new ResizeObserver(syncSize);
    observer.observe(el);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      observer.disconnect();
    };
  }, [containerRef, map]);

  useEffect(() => {
    map.invalidateSize({ pan: false });
    if (selectedPositions && selectedPositions.length >= 3) {
      map.fitBounds(selectedPositions, { padding: [40, 40], maxZoom: 13 });
    } else if (allPositions && allPositions.length >= 3) {
      map.fitBounds(allPositions, { padding: [40, 40], maxZoom: 12 });
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM);
    }
  }, [selectedPositions, allPositions, recenterSignal, map]);

  return null;
}

export default function MapPanel({
  sites = [],
  selectedSiteId,
  onSelectSite,
  recenterSignal = 0,
  onRecenter,
  activeYear,
  // Shown inside the map while it fills the screen, so the year stays adjustable.
  onChangeYear,
  onSiteCreated,
  // "executive": Historical Satellite (GEE) is a locked teaser; "enterprise": fully usable.
  tier = "executive",
  onRequestUpgrade,
}) {
  const containerRef = useRef(null);
  const layerPickerRef = useRef(null);
  const { language, t } = useLanguage();
  const historicalLocked = tier !== "enterprise";
  const [activeLayerIds, setActiveLayerIds] = useState([]);
  // A layer the user turned on while in Enterprise never stays on after switching to Executive.
  const visibleLayerIds = historicalLocked
    ? activeLayerIds.filter((id) => id !== HISTORICAL_LAYER_ID)
    : activeLayerIds;
  const { layers: satelliteData } = useSatelliteLayers(visibleLayerIds, activeYear);
  const [drawing, setDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState([]);
  const [formOpen, setFormOpen] = useState(false);
  const { isFullscreen, toggle: toggleFullscreen } = useMapFullscreen();

  const startDrawing = () => {
    setDrawPoints([]);
    setFormOpen(false);
    setDrawing(true);
  };

  const stopDrawing = () => {
    setDrawing(false);
    setFormOpen(false);
    setDrawPoints([]);
  };

  const finishDrawing = () => {
    setDrawing(false);
    setFormOpen(true);
  };

  const handleSiteSaved = (site) => {
    stopDrawing();
    onSiteCreated?.(site);
  };
  const toggleOverlay = (id, isOn) => {
    setActiveLayerIds((previous) =>
      isOn ? [...previous.filter((item) => item !== id), id] : previous.filter((item) => item !== id),
    );
  };

  const parsedSites = useMemo(() => {
    if (!Array.isArray(sites)) return [];
    return sites
      .map((site) => ({
        ...site,
        latLngs: site?.polygon ? ringToLatLngs(site.polygon) : [],
      }))
      .filter((site) => site.latLngs && site.latLngs.length >= 3);
  }, [sites]);

  const selectedSite =
    parsedSites.find((site) => site.id === selectedSiteId) || parsedSites[0] || null;

  const allPoints = useMemo(() => {
    return parsedSites.flatMap((site) => site.latLngs);
  }, [parsedSites]);

  return (
    <div className={`gg-map-wrap${isFullscreen ? " gg-map-wrap--fullscreen" : ""}`}>
      {isFullscreen && onChangeYear && <TimelineSlider activeYear={activeYear} onChangeYear={onChangeYear} />}
      <div ref={containerRef} className="gg-map">
        <MapContainer
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
        >
          <MapScrollGuard />
          <MapFullscreenSync isFullscreen={isFullscreen} />
          <MapController
            containerRef={containerRef}
            selectedPositions={selectedSite?.latLngs}
            allPositions={allPoints}
            recenterSignal={recenterSignal}
          />
          <DrawSiteLayer
            active={drawing}
            points={drawPoints}
            onAddPoint={(point) => setDrawPoints((previous) => [...previous, point])}
          />

          <LayersControl key={language} ref={layerPickerRef} position="topright">
            {BASE_LAYERS.map((layer, index) => (
              <LayersControl.BaseLayer key={layer.id} name={t(`map.baseLayers.${layer.id}`)} checked={index === 0}>
                <TileLayer
                  url={layer.url}
                  attribution={layer.attribution}
                  maxZoom={layer.maxZoom}
                  className={layer.themed ? "gg-basemap" : undefined}
                />
              </LayersControl.BaseLayer>
            ))}

            <LayersControl.Overlay name={t("map.monitoredSites")} checked>
              <LayerGroup>
                {parsedSites.map((site) => {
                  const isAmber = site.status === "amber";
                  const isSelected = site.id === selectedSite?.id;
                  // User parcels use their chosen colour; an amber alert is still shown
                  // by a dashed border (and in the popup / status badges).
                  const strokeColor = site.color || (isAmber ? SITE_COLORS.amber : SITE_COLORS.green);

                  return (
                    <Polygon
                      key={site.id}
                      positions={site.latLngs}
                      pathOptions={{
                        color: strokeColor,
                        fillColor: strokeColor,
                        fillOpacity: site.color ? (isSelected ? 0.28 : 0.14) : isSelected ? 0.35 : 0.18,
                        weight: isSelected ? 3 : 2,
                        dashArray: site.color && isAmber ? "6 4" : undefined,
                      }}
                      eventHandlers={{
                        click: () => {
                          if (!drawing) onSelectSite?.(site.id);
                        },
                      }}
                    >
                      <Popup>
                        <div className="text-slate-900">
                          <p className="font-semibold">{site.name}</p>
                          <p className="text-xs">{t("map.popupStatus", { status: severityLabel(t, site.status || "green") })}</p>
                        </div>
                      </Popup>
                    </Polygon>
                  );
                })}
              </LayerGroup>
            </LayersControl.Overlay>
          </LayersControl>
          <LayerPickerToggle controlRef={layerPickerRef} />

          <SatelliteOverlays
            activeIds={visibleLayerIds}
            layers={satelliteData}
            onToggle={toggleOverlay}
            historicalLocked={historicalLocked}
            onLockedClick={() => onRequestUpgrade?.("upgrade")}
          />
        </MapContainer>

        {visibleLayerIds.includes(HISTORICAL_LAYER_ID) && (
          <GeeSourceBadge entry={satelliteData[HISTORICAL_LAYER_ID]} pendingYear={activeYear} />
        )}

        <MapFullscreenButton isFullscreen={isFullscreen} onToggle={toggleFullscreen} />

        <div className={`map-draw-bar${drawing ? " map-draw-bar--drawing" : ""}`} data-tour="draw-site">
          {!drawing && !formOpen && (
            <button type="button" className="map-tool-button gg-action-pill" onClick={startDrawing}>
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <path
                  d="M3 12.5 5.5 3.5 12.5 5 13 11.5Z"
                  fill="currentColor"
                  fillOpacity="0.18"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
                <circle cx="3" cy="12.5" r="1.6" fill="currentColor" />
                <circle cx="5.5" cy="3.5" r="1.6" fill="currentColor" />
                <circle cx="12.5" cy="5" r="1.6" fill="currentColor" />
                <circle cx="13" cy="11.5" r="1.6" fill="currentColor" />
              </svg>
              {t("map.drawSite")}
            </button>
          )}

          {drawing && (
            <>
              <span className="map-draw-hint">
                {t("map.drawHint", { count: drawPoints.length })}
              </span>
              <button
                type="button"
                className="map-tool-button"
                onClick={() => setDrawPoints((previous) => previous.slice(0, -1))}
                disabled={drawPoints.length === 0}
              >
                {t("map.undo")}
              </button>
              <button type="button" className="map-tool-button" onClick={stopDrawing}>
                {t("map.cancel")}
              </button>
              <button
                type="button"
                className="map-tool-button map-tool-button-primary"
                onClick={finishDrawing}
                disabled={drawPoints.length < 3}
              >
                {t("map.finish")}
              </button>
            </>
          )}
        </div>

        {formOpen && <NewSiteForm points={drawPoints} onSaved={handleSiteSaved} onCancel={stopDrawing} />}

        <button
          type="button"
          onClick={() => onRecenter?.()}
          title={t("map.recenterTitle")}
          className="gg-btn gg-map__recenter"
        >
          {t("map.recenter")}
        </button>

        <div className="map-legend">
          <p className="map-legend-title">{t("map.legendTitle")}</p>
          <p className="map-legend-row">
            <span className="map-legend-swatch" style={{ backgroundColor: SITE_COLORS.green }} />
            {t("map.legendStable")}
          </p>
          <p className="map-legend-row">
            <span className="map-legend-swatch" style={{ backgroundColor: SITE_COLORS.amber }} />
            {t("map.legendChange")}
          </p>
          {visibleLayerIds.map((id) => (
            <SatelliteLegendRow key={id} id={id} entry={satelliteData[id]} />
          ))}
        </div>
      </div>

    </div>
  );
}