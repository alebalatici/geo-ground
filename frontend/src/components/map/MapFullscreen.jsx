import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { useLanguage } from "../../context/LanguageContext.jsx";

const TOUCH_QUERY = "(pointer: coarse)";

function ExpandIcon({ exit }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {exit ? (
        <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
      ) : (
        <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      )}
    </svg>
  );
}

/** Button placed under Leaflet's + / − zoom control. */
export function MapFullscreenButton({ isFullscreen, onToggle }) {
  const { t } = useLanguage();
  return (
    <button
      type="button"
      className="map-tool-button gg-map__fullscreen"
      onClick={onToggle}
      aria-pressed={isFullscreen}
      title={t(isFullscreen ? "map.fullscreenExitTitle" : "map.fullscreenEnterTitle")}
    >
      <ExpandIcon exit={isFullscreen} />
      <span>{t(isFullscreen ? "map.fullscreenExit" : "map.fullscreenEnter")}</span>
    </button>
  );
}

/**
 * Lives inside <MapContainer>: re-measures the map when fullscreen toggles so tiles fill the
 * new size with no grey gaps, and frees wheel / drag navigation while the map fills the screen.
 */
export function MapFullscreenSync({ isFullscreen }) {
  const map = useMap();

  useEffect(() => {
    const sync = () => map.invalidateSize({ pan: false, debounceMoveend: true });
    const frame = window.requestAnimationFrame(sync);
    const late = window.setTimeout(sync, 220);

    if (isFullscreen) {
      map.scrollWheelZoom.enable();
      map.dragging.enable();
    } else {
      map.scrollWheelZoom.disable();
      if (window.matchMedia?.(TOUCH_QUERY).matches) map.dragging.disable();
    }

    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(late);
    };
  }, [isFullscreen, map]);

  return null;
}
