import { useEffect, useState } from "react";
import { fetchSiteTimeline } from "../../api/endpoints.js";

// Încarcă seria de timp a unei parcele; `loading` e true cât timp rezultatul aparține altei parcele.
export default function useTimeline(siteId) {
  const [state, setState] = useState({ siteId: null, points: [], source: "" });

  useEffect(() => {
    if (!siteId) return undefined;
    let alive = true;
    fetchSiteTimeline(siteId).then(({ data, source }) => {
      if (alive) setState({ siteId, points: data, source });
    });
    return () => {
      alive = false;
    };
  }, [siteId]);

  const loading = Boolean(siteId) && state.siteId !== siteId;
  return { points: loading ? [] : state.points, source: state.source, loading };
}

// Slider moves are debounced before any satellite tile request, so dragging
// across ten years asks Earth Engine for one year, not ten.
export const SLIDER_DEBOUNCE_MS = 250;

/**
 * Returns `value` only after it has stopped changing for `delay` ms.
 * @param {*} value the fast-changing value (e.g. the slider year)
 * @param {number} delay wait time in milliseconds
 */
export function useDebouncedValue(value, delay = SLIDER_DEBOUNCE_MS) {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}
