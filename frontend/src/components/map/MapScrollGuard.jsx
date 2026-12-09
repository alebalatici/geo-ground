import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import { useLanguage } from "../../context/LanguageContext.jsx";
const HINT_MS = 1400;
// Phones and tablets, where the main pointer is a finger.
const TOUCH_QUERY = "(pointer: coarse)";

/**
 * Keeps the page scrollable while the cursor (or a finger) is over the map.
 *
 * Mouse: Leaflet captures the wheel, so scrolling the page above the map
 * would zoom it instead. Wheel zoom stays off until the map is clicked and
 * turns off again when the cursor leaves. A short hint explains this.
 *
 * Touch: one-finger dragging stays off until the map is tapped, so a swipe
 * over the map scrolls the page like everywhere else. Pinch-zoom always
 * works. Touching anywhere outside the map locks it again.
 */
export default function MapScrollGuard() {
  const map = useMap();
  const { t } = useLanguage();
  const hintText = t("map.scrollHint");
  const touchHintText = t("map.touchHint");
  // The hint element lives outside React; keep its text in sync with the language
  // without re-running the (expensive) listener setup below.
  const hintRef = useRef(null);
  const textsRef = useRef({ hintText, touchHintText });

  useEffect(() => {
    textsRef.current = { hintText, touchHintText };
    const hint = hintRef.current;
    if (hint) hint.textContent = hint.dataset.touch === "1" ? touchHintText : hintText;
  }, [hintText, touchHintText]);

  useEffect(() => {
    const container = map.getContainer();
    const isTouch = window.matchMedia?.(TOUCH_QUERY).matches ?? false;
    const hint = document.createElement("div");
    hint.className = "gg-map__hint";
    hint.dataset.touch = isTouch ? "1" : "0";
    hint.textContent = isTouch ? textsRef.current.touchHintText : textsRef.current.hintText;
    hintRef.current = hint;
    container.appendChild(hint);

    let timer = null;
    let active = false;
    let touchStart = null;

    const showHint = () => {
      hint.classList.add("gg-map__hint--visible");
      clearTimeout(timer);
      timer = setTimeout(hide, HINT_MS);
    };
    function hide() {
      hint.classList.remove("gg-map__hint--visible");
      clearTimeout(timer);
    }
    const enable = () => {
      active = true;
      if (isTouch) map.dragging.enable();
      else map.scrollWheelZoom.enable();
      hide();
    };
    const disable = () => {
      active = false;
      if (isTouch) map.dragging.disable();
      else map.scrollWheelZoom.disable();
      hide();
    };
    const onWheel = () => {
      if (!active) showHint();
    };

    // Touch: a one-finger swipe while locked scrolls the page. A mostly
    // sideways swipe looks like an attempt to pan the map, so explain how.
    const onTouchStart = (event) => {
      touchStart = event.touches.length === 1
        ? { x: event.touches[0].clientX, y: event.touches[0].clientY }
        : null;
    };
    const onTouchMove = (event) => {
      if (active || !touchStart || event.touches.length !== 1) return;
      const dx = Math.abs(event.touches[0].clientX - touchStart.x);
      const dy = Math.abs(event.touches[0].clientY - touchStart.y);
      if (dx > 24 && dx > dy) {
        touchStart = null;
        showHint();
      }
    };
    const onOutsideTouch = (event) => {
      if (active && !container.contains(event.target)) disable();
    };

    disable();
    if (isTouch) {
      map.on("click", enable);
      container.addEventListener("touchstart", onTouchStart, { passive: true });
      container.addEventListener("touchmove", onTouchMove, { passive: true });
      document.addEventListener("touchstart", onOutsideTouch, { passive: true });
    } else {
      map.on("mousedown click focus", enable);
      container.addEventListener("mouseleave", disable);
      container.addEventListener("wheel", onWheel, { passive: true });
    }

    return () => {
      clearTimeout(timer);
      if (isTouch) {
        map.off("click", enable);
        container.removeEventListener("touchstart", onTouchStart);
        container.removeEventListener("touchmove", onTouchMove);
        document.removeEventListener("touchstart", onOutsideTouch);
        map.dragging.enable();
      } else {
        map.off("mousedown click focus", enable);
        container.removeEventListener("mouseleave", disable);
        container.removeEventListener("wheel", onWheel);
      }
      hint.remove();
    };
  }, [map]);

  return null;
}
