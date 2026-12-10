import { useEffect } from "react";
import { useMap } from "react-leaflet";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { MOBILE_QUERY } from "../../hooks/useMediaQuery.js";

/** Map event fired when one of the floating panels opens, so the others can close (phones). */
export const PANEL_OPEN_EVENT = "gg:panel-open";
const PICKER = "layer-picker";

const isMobile = () => window.matchMedia(MOBILE_QUERY).matches;

/**
 * Companion of <LayersControl ref={controlRef}> (render it right after the control).
 * Leaflet opens its layer picker on hover and only closes it on a map tap. On phones
 * this turns the icon into a plain toggle: tap to open, tap again (or pick a base map)
 * to close. Desktop keeps Leaflet's own hover behaviour. Also localizes the labels.
 */
export default function LayerPickerToggle({ controlRef }) {
  const map = useMap();
  const { language, t } = useLanguage();
  const label = t("map.layerPickerTitle");

  useEffect(() => {
    const control = controlRef.current;
    const container = control?.getContainer?.();
    const link = container?.querySelector(".leaflet-control-layers-toggle");
    if (!link) return undefined;

    link.title = label;
    link.setAttribute("aria-label", label);
    const list = container.querySelector(".leaflet-control-layers-list");
    if (list) list.dataset.title = label;

    const isOpen = () => container.classList.contains("leaflet-control-layers-expanded");
    const setOpen = (open) => {
      if (open) {
        control.expand();
        map.fire(PANEL_OPEN_EVENT, { panel: PICKER });
      } else {
        control.collapse();
      }
    };

    // Capture phase: these run before Leaflet's own listeners on the same elements.
    // (Leaflet implements its hover opening with mouseover / mouseout.)
    const blockHover = (event) => {
      if (isMobile()) event.stopImmediatePropagation();
    };
    const onKeyDown = (event) => {
      if (!isMobile()) return;
      // Enter also produces a click, which does the toggling.
      if (event.key === "Enter" && link.contains(event.target)) event.stopPropagation();
      if (event.key === "Escape" && isOpen()) {
        event.stopPropagation();
        setOpen(false);
        link.focus();
      }
    };
    const onClick = (event) => {
      if (!isMobile() || !link.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(!isOpen());
    };
    const onChange = (event) => {
      if (isMobile() && event.target.type === "radio") setOpen(false);
    };
    const onPanelOpen = (event) => {
      if (event.panel !== PICKER && isMobile()) setOpen(false);
    };

    const syncExpanded = () => link.setAttribute("aria-expanded", String(isOpen()));
    syncExpanded();
    const observer = new MutationObserver(syncExpanded);
    observer.observe(container, { attributes: true, attributeFilter: ["class"] });

    container.addEventListener("mouseover", blockHover, true);
    container.addEventListener("mouseout", blockHover, true);
    container.addEventListener("keydown", onKeyDown, true);
    container.addEventListener("click", onClick, true);
    container.addEventListener("change", onChange);
    map.on(PANEL_OPEN_EVENT, onPanelOpen);

    return () => {
      observer.disconnect();
      container.removeEventListener("mouseover", blockHover, true);
      container.removeEventListener("mouseout", blockHover, true);
      container.removeEventListener("keydown", onKeyDown, true);
      container.removeEventListener("click", onClick, true);
      container.removeEventListener("change", onChange);
      map.off(PANEL_OPEN_EVENT, onPanelOpen);
    };
    // The control is rebuilt when the language changes (key={language}).
  }, [map, controlRef, language, label]);

  return null;
}
