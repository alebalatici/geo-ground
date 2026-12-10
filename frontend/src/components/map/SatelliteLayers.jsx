import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import { useMap, useMapEvent } from "react-leaflet";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { MOBILE_QUERY, useMediaQuery } from "../../hooks/useMediaQuery.js";
import { PANEL_OPEN_EVENT } from "./LayerPickerToggle.jsx";
import { HISTORICAL_LAYER_ID, SATELLITE_LAYER_IDS } from "./useSatelliteLayers.js";

const PANEL_ID = "satellite-layers";
const FADE_MS = 450;
// If some tiles never answer, the new year is shown anyway after this long.
const LOAD_TIMEOUT_MS = 5000;

const GEE_ATTRIBUTION = "Satellite layers &copy; Google Earth Engine, Copernicus, USGS";

/** Drawing order and transparency: true colour below, index overlays on top of it. */
const SATELLITE_LAYER_STYLE = {
  historical: { opacity: 1, zIndex: 100 },
  ndvi: { opacity: 0.7, zIndex: 110 },
  sar: { opacity: 0.7, zIndex: 111 },
  lst: { opacity: 0.7, zIndex: 112 },
};

// Tooltip explaining each overlay (keys of `metrics` in translations.js).
const LAYER_METRIC = { historical: "historical", ndvi: "ndvi", sar: "sar", lst: "lst" };
// The legend scale of the radar layer is the VV channel.
const LEGEND_METRIC = { ndvi: "ndvi", sar: "sarVv", lst: "lst" };

/**
 * Double-buffered GEE tile layer.
 * A new URL (new year) is added invisibly on top of the current one; once its tiles
 * have loaded it fades in (opacity 0 -> target) and only then is the old layer removed,
 * so the map never flashes white between years.
 */
export function CrossFadeTileLayer({ url, opacity = 0.7, zIndex = 100, attribution = GEE_ATTRIBUTION }) {
  const map = useMap();
  const layersOnMap = useRef([]);

  useEffect(() => {
    const stack = layersOnMap;
    return () => {
      stack.current.forEach((layer) => layer.remove());
      stack.current = [];
    };
  }, [map]);

  useEffect(() => {
    if (!url) {
      // No image for this year: fade the previous one out instead of leaving a stale year.
      const old = layersOnMap.current;
      layersOnMap.current = [];
      old.forEach((layer) => layer.setOpacity(0));
      const timer = window.setTimeout(() => old.forEach((layer) => layer.remove()), FADE_MS);
      return () => {
        window.clearTimeout(timer);
        old.forEach((layer) => layer.remove());
      };
    }

    const layer = L.tileLayer(url, { opacity: 0, zIndex, attribution, maxZoom: 19 });
    let revealed = false;

    const reveal = () => {
      if (revealed) return;
      revealed = true;
      const previous = layersOnMap.current.filter((item) => item !== layer);
      layer.setOpacity(opacity);
      // See-through overlays fade the old year out at the same time, so the colours
      // never look doubled; the opaque true-colour layer simply covers the old one.
      if (opacity < 1) previous.forEach((item) => item.setOpacity(0));
      window.setTimeout(() => {
        previous.forEach((item) => item.remove());
        layersOnMap.current = layersOnMap.current.filter((item) => !previous.includes(item));
      }, FADE_MS);
    };

    layer.on("load", reveal);
    const fallback = window.setTimeout(reveal, LOAD_TIMEOUT_MS);
    layer.addTo(map);
    const container = layer.getContainer();
    if (container) container.style.transition = `opacity ${FADE_MS}ms ease`;
    layersOnMap.current.push(layer);

    return () => {
      window.clearTimeout(fallback);
      layer.off("load", reveal);
      // A year that never finished loading is dropped; a shown one stays until the next fades in.
      if (!revealed) {
        layer.remove();
        layersOnMap.current = layersOnMap.current.filter((item) => item !== layer);
      }
    };
  }, [url, map, opacity, zIndex, attribution]);

  return null;
}

/** Renders React children inside a real Leaflet control, so it stacks with the other map controls. */
function LeafletControlPortal({ position = "topright", children }) {
  const map = useMap();
  // The base-layer control is rebuilt when the language changes; re-adding this one
  // afterwards keeps it stacked underneath instead of jumping above it.
  const { language } = useLanguage();
  const [container] = useState(() => {
    const element = L.DomUtil.create("div", "leaflet-control gg-sat-control");
    L.DomEvent.disableClickPropagation(element);
    L.DomEvent.disableScrollPropagation(element);
    return element;
  });

  useEffect(() => {
    const PortalControl = L.Control.extend({ onAdd: () => container, onRemove: () => {} });
    const control = new PortalControl({ position });
    control.addTo(map);
    // react-leaflet adds its own controls in effects that may run after this one:
    // move this panel to the end of the corner once they are in place.
    const frame = window.requestAnimationFrame(() => container.parentNode?.appendChild(container));
    return () => {
      window.cancelAnimationFrame(frame);
      control.remove();
    };
  }, [map, container, position, language]);

  return createPortal(children, container);
}

function LockIcon() {
  return (
    <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * "Satellite layers" panel (Historical Satellite, NDVI, SAR, LST) plus their tile layers.
 * Must be rendered inside <MapContainer>.
 *
 * @param {string[]} activeIds overlays switched on
 * @param {object} layers result of useSatelliteLayers().layers
 * @param {(id: string, on: boolean) => void} onToggle
 * @param {boolean} historicalLocked Executive view: the historical layer is a paywall teaser
 * @param {() => void} onLockedClick opens the sign-in / upgrade dialog
 */
export function SatelliteOverlays({ activeIds, layers, onToggle, historicalLocked = false, onLockedClick }) {
  const { t } = useLanguage();
  const map = useMap();
  const isMobile = useMediaQuery(MOBILE_QUERY);
  // Open on desktop, collapsed on phones, until the user taps the header.
  const [userExpanded, setUserExpanded] = useState(null);
  const expanded = userExpanded ?? !isMobile;
  const listId = useId();
  const lockedHintId = useId();

  // Phones have room for one open panel: opening the base-map picker folds this one, and vice versa.
  useMapEvent(PANEL_OPEN_EVENT, (event) => {
    if (isMobile && event.panel !== PANEL_ID) setUserExpanded(false);
  });

  const toggleExpanded = () => {
    if (!expanded) map.fire(PANEL_OPEN_EVENT, { panel: PANEL_ID });
    setUserExpanded(!expanded);
  };

  return (
    <>
      {activeIds.map((id) => {
        const tileUrl = layers[id]?.status === "ready" ? layers[id].result?.tile_url : null;
        const style = SATELLITE_LAYER_STYLE[id];
        return <CrossFadeTileLayer key={id} url={tileUrl} opacity={style.opacity} zIndex={style.zIndex} />;
      })}

      <LeafletControlPortal position="topright">
        <section className="gg-sat-panel" data-tour="satellite-layers" aria-label={t("map.satellitePanel.ariaLabel")}>
          <button
            type="button"
            className="gg-sat-panel__head"
            aria-expanded={expanded}
            aria-controls={listId}
            onClick={toggleExpanded}
          >
            <span>{t("map.satellitePanel.title")}</span>
            <span className="gg-sat-panel__chevron" aria-hidden="true">{expanded ? "▴" : "▾"}</span>
          </button>

          <ul id={listId} className="gg-sat-panel__list" hidden={!expanded}>
            {SATELLITE_LAYER_IDS.map((id) => {
              const name = t(`map.layers.${id}`);
              const isLocked = id === HISTORICAL_LAYER_ID && historicalLocked;
              const isOn = activeIds.includes(id);
              const busy = isOn && layers[id]?.loading;

              return (
                <li key={id} className={`gg-sat-row${isLocked ? " gg-sat-row--locked" : ""}`}>
                  {isLocked ? (
                    <button
                      type="button"
                      className="gg-sat-row__main"
                      onClick={onLockedClick}
                      aria-describedby={lockedHintId}
                    >
                      <span className="gg-sat-row__box" aria-hidden="true"><LockIcon /></span>
                      <span className="gg-sat-row__name">{name}</span>
                      <span className="gg-sat-badge">{t("map.satellitePanel.upgradeBadge")}</span>
                      <span id={lockedHintId} className="visually-hidden">{t("map.satellitePanel.lockedHint")}</span>
                    </button>
                  ) : (
                    <label className="gg-sat-row__main">
                      <input
                        type="checkbox"
                        className="gg-sat-row__check"
                        checked={isOn}
                        onChange={(event) => onToggle(id, event.target.checked)}
                      />
                      <span className="gg-sat-row__name">{name}</span>
                      {busy && <span className="gg-sat-row__spinner" aria-hidden="true" />}
                    </label>
                  )}
                  <MetricTooltip metric={LAYER_METRIC[id]} />
                </li>
              );
            })}
          </ul>
        </section>
      </LeafletControlPortal>
    </>
  );
}

function formatScaleValue(value, unit) {
  return `${value}${unit ? ` ${unit}` : ""}`;
}

/** Legend scale of an index overlay with plain-language ends ("0 (Bare soil / Concrete)"). */
export function SatelliteLegendRow({ id, entry }) {
  const { t } = useLanguage();
  if (id === HISTORICAL_LAYER_ID) return null;
  const name = t(`map.layers.${id}`);

  if (entry?.status === "error") {
    return (
      <p className="map-legend-note">
        {name}: {t(`map.layerErrors.${entry.errorCode || "failed"}`, { year: entry.year })}
      </p>
    );
  }

  if (!entry?.result) {
    return <p className="map-legend-note">{t("map.layerLoading", { layer: name })}</p>;
  }

  const { legend, sensor, year } = entry.result;

  return (
    <div className="map-legend-scale">
      <p className="map-legend-scale-title">
        <MetricTooltip metric={LEGEND_METRIC[id]}>{name}</MetricTooltip>
        <span className="map-legend-scale-meta">
          {sensor} {year}
          {entry.loading ? " …" : ""}
        </span>
      </p>
      <span
        className="map-legend-gradient"
        style={{ backgroundImage: `linear-gradient(to right, ${legend.palette.join(", ")})` }}
      />
      <p className="map-legend-scale-values">
        <span>
          <strong>{formatScaleValue(legend.min, legend.unit)}</strong>
          <small>{t(`map.legendScale.${id}.low`)}</small>
        </span>
        <span className="map-legend-scale-values__end">
          <strong>{formatScaleValue(legend.max, legend.unit)}</strong>
          <small>{t(`map.legendScale.${id}.high`)}</small>
        </span>
      </p>
    </div>
  );
}

/** "Sentinel-2 10m · 2023" badge shown while the historical layer is on (Enterprise). */
export function GeeSourceBadge({ entry, pendingYear }) {
  const { t } = useLanguage();
  if (!entry) return null;

  const result = entry.status === "ready" ? entry.result : null;
  let text;
  if (result) {
    const resolution = result.resolution_m ?? (result.sensor === "Landsat" ? 30 : 10);
    text = t("map.sourceBadge", { sensor: result.sensor, resolution, year: result.year });
  } else if (entry.status === "error") {
    text = t(`map.layerErrors.${entry.errorCode || "failed"}`, { year: entry.year });
  }

  return (
    <div className="gg-gee-badge" role="status" aria-live="polite" aria-label={t("map.sourceBadgeAriaLabel")}>
      <span className="gg-gee-badge__dot" aria-hidden="true" />
      {text && <span>{text}</span>}
      {entry.loading && (
        <span className="gg-gee-badge__pending">{t("map.sourceBadgeLoading", { year: pendingYear })}</span>
      )}
    </div>
  );
}
