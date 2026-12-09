import { useEffect, useState } from "react";
import { fetchMapLayer } from "../../api/endpoints";
import { useDebouncedValue } from "../enterprise/useTimeline.js";

/** Satellite overlays shown in the "Satellite layers" panel, in display order. */
export const SATELLITE_LAYER_IDS = ["historical", "ndvi", "sar", "lst"];

/** The Enterprise-only layer; in Executive view it is a locked teaser. */
export const HISTORICAL_LAYER_ID = "historical";

// UI id -> backend layer name (/api/v1/map-layers/{layer}).
const API_LAYER = { historical: "true_color", ndvi: "ndvi", sar: "sar", lst: "lst" };

/**
 * Fetches the GEE tile URL of every active overlay for the (debounced) slider year.
 *
 * The last finished answer of each layer is kept while the next year loads, so the
 * map can keep showing the previous year's tiles and cross-fade to the new ones.
 *
 * @param {string[]} activeIds overlays switched on
 * @param {number} activeYear year from the timeline slider (changes on every drag step)
 * @returns {{ year: number, layers: Record<string, {status?: string, result?: object, errorCode?: string, year?: number, loading: boolean}> }}
 */
export default function useSatelliteLayers(activeIds, activeYear) {
  const year = useDebouncedValue(activeYear);
  const [entries, setEntries] = useState({});
  const idsKey = activeIds.join("|");

  useEffect(() => {
    const ids = idsKey ? idsKey.split("|") : [];
    if (!year || ids.length === 0) return undefined;

    let cancelled = false;
    ids.forEach((id) => {
      fetchMapLayer(API_LAYER[id], year)
        .then((result) => {
          if (!cancelled) setEntries((previous) => ({ ...previous, [id]: { year, status: "ready", result } }));
        })
        .catch((err) => {
          if (!cancelled) {
            setEntries((previous) => ({
              ...previous,
              [id]: { year, status: "error", errorCode: err.code || "failed" },
            }));
          }
        });
    });

    return () => {
      cancelled = true;
    };
  }, [idsKey, year]);

  const layers = {};
  activeIds.forEach((id) => {
    const entry = entries[id];
    layers[id] = { ...entry, loading: !entry || entry.year !== activeYear };
  });

  return { year, layers };
}
