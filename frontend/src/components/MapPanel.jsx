import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayerGroup,
  LayersControl,
  MapContainer,
  Polygon,
  Popup,
  TileLayer,
  useMap,
  useMapEvents,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { fetchMapLayer } from "../api/endpoints";
import DrawSiteLayer from "./map/DrawSiteLayer";
import NewSiteForm from "./map/NewSiteForm";
import MapScrollGuard from "./map/MapScrollGuard";
import { ringToLatLngs } from "../utils/geo";
import { useLanguage } from "../context/LanguageContext.jsx";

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

// Display names come from translations (map.layers.<id>).
const SATELLITE_LAYERS = [{ id: "ndvi" }, { id: "sar" }, { id: "lst" }];

const SATELLITE_OPACITY = 0.7;
const SATELLITE_Z_INDEX = 100;
const SLIDER_WAIT_MS = 400;

function OverlayWatcher({ onToggle }) {
  useMapEvents({
    overlayadd: (event) => onToggle(event.name, true),
    overlayremove: (event) => onToggle(event.name, false),
  });
  return null;
}

function SatelliteLegendRow({ layer, data }) {
  const { t } = useLanguage();
  if (!data || data.status === "loading") {
    return <p className="map-legend-note">{t("map.layerLoading", { layer: layer.name })}</p>;
  }

  if (data.status === "error") {
    return (
      <p className="map-legend-note">
        {layer.name}: {data.error}
      </p>
    );
  }

  const { legend, sensor, year } = data.result;
  const unit = legend.unit ? ` ${legend.unit}` : "";

  return (
    <div className="map-legend-scale">
      <p className="map-legend-scale-title">
        {legend.label} · {sensor} {year}
      </p>
      <span
        className="map-legend-gradient"
        style={{ backgroundImage: `linear-gradient(to right, ${legend.palette.join(", ")})` }}
      />
      <p className="map-legend-scale-values">
        <span>
          {legend.min}
          {unit}
        </span>
        <span>
          {legend.max}
          {unit}
        </span>
      </p>
    </div>
  );
}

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
  onSiteCreated,
}) {
  const containerRef = useRef(null);
  const { language, t } = useLanguage();
  const satelliteLayers = SATELLITE_LAYERS.map((layer) => ({ ...layer, name: t(`map.layers.${layer.id}`) }));
  const [drawing, setDrawing] = useState(false);
  const [drawPoints, setDrawPoints] = useState([]);
  const [formOpen, setFormOpen] = useState(false);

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
  // Leaflet's layer control is rebuilt when the language changes (its labels are
  // set once on mount), which unchecks every overlay. The active overlays are
  // therefore remembered per language, so a switch starts from a clean state.
  const [overlayState, setOverlayState] = useState({ language, ids: [] });
  const activeLayerIds = useMemo(
    () => (overlayState.language === language ? overlayState.ids : []),
    [overlayState, language],
  );
  const [layerData, setLayerData] = useState({});

  const toggleOverlay = (name, isOn) => {
    const layer = satelliteLayers.find((item) => item.name === name);
    if (!layer) return;

    setOverlayState((previous) => {
      const ids = previous.language === language ? previous.ids : [];
      return {
        language,
        ids: isOn ? [...ids.filter((id) => id !== layer.id), layer.id] : ids.filter((id) => id !== layer.id),
      };
    });
  };

  useEffect(() => {
    if (!activeYear || activeLayerIds.length === 0) return;

    let cancelled = false;

    const timer = setTimeout(() => {
      activeLayerIds.forEach((layerId) => {
        setLayerData((previous) => ({
          ...previous,
          [layerId]: { ...previous[layerId], status: "loading" },
        }));

        fetchMapLayer(layerId, activeYear)
          .then((result) => {
            if (cancelled) return;
            setLayerData((previous) => ({ ...previous, [layerId]: { status: "ready", result } }));
          })
          .catch((err) => {
            if (cancelled) return;
            setLayerData((previous) => ({
              ...previous,
              [layerId]: { status: "error", error: err.message },
            }));
          });
      });
    }, SLIDER_WAIT_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeLayerIds, activeYear]);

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
    <div className="gg-map-wrap">
      <div ref={containerRef} className="gg-map">
        <MapContainer
          center={DEFAULT_CENTER}
          zoom={DEFAULT_ZOOM}
          style={{ height: "100%", width: "100%" }}
          scrollWheelZoom={false}
        >
          <MapScrollGuard />
          <MapController
            containerRef={containerRef}
            selectedPositions={selectedSite?.latLngs}
            allPositions={allPoints}
            recenterSignal={recenterSignal}
          />
          <OverlayWatcher onToggle={toggleOverlay} />
          <DrawSiteLayer
            active={drawing}
            points={drawPoints}
            onAddPoint={(point) => setDrawPoints((previous) => [...previous, point])}
          />

          <LayersControl key={language} position="topright">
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

            {satelliteLayers.map((layer) => {
              const tileUrl = layerData[layer.id]?.result?.tile_url;

              return (
                <LayersControl.Overlay key={layer.id} name={layer.name}>
                  <LayerGroup>
                    {tileUrl && (
                      <TileLayer
                        key={tileUrl}
                        url={tileUrl}
                        opacity={SATELLITE_OPACITY}
                        zIndex={SATELLITE_Z_INDEX}
                        attribution="Satellite layers &copy; Google Earth Engine, Copernicus, USGS"
                      />
                    )}
                  </LayerGroup>
                </LayersControl.Overlay>
              );
            })}

            <LayersControl.Overlay name={t("map.monitoredSites")} checked>
              <LayerGroup>
                {parsedSites.map((site) => {
                  const isAmber = site.status === "amber";
                  const isSelected = site.id === selectedSite?.id;

                  return (
                    <Polygon
                      key={site.id}
                      positions={site.latLngs}
                      pathOptions={{
                        color: isAmber ? SITE_COLORS.amber : SITE_COLORS.green,
                        fillColor: isAmber ? SITE_COLORS.amber : SITE_COLORS.green,
                        fillOpacity: isSelected ? 0.35 : 0.18,
                        weight: isSelected ? 3 : 2,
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
                          <p className="text-xs">{t("map.popupStatus", { status: site.status || "green" })}</p>
                        </div>
                      </Popup>
                    </Polygon>
                  );
                })}
              </LayerGroup>
            </LayersControl.Overlay>
          </LayersControl>
        </MapContainer>

        <div className="map-draw-bar">
          {!drawing && !formOpen && (
            <button type="button" className="map-tool-button map-tool-button-primary" onClick={startDrawing}>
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
          {satelliteLayers.filter((layer) => activeLayerIds.includes(layer.id)).map((layer) => (
            <SatelliteLegendRow key={layer.id} layer={layer} data={layerData[layer.id]} />
          ))}
        </div>
      </div>

    </div>
  );
}