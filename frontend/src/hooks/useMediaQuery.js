import { useCallback, useSyncExternalStore } from "react";

/** Phones: keep in sync with the `max-width: 767px` blocks in hero.css and map.css. */
export const MOBILE_QUERY = "(max-width: 767px)";

/** True while the viewport matches the CSS media query; updates on resize / rotation. */
export function useMediaQuery(query) {
  const subscribe = useCallback(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}
