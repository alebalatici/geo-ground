"""
Deterministic, transparent land-value estimate for Romanian parcels (2000–2026).

price_eur_m2(year) = benchmark_2026 × index(year) × size_factor × connectivity_factor

- benchmark_2026: indicative 2026 asking price for urban land (EUR/m²) in the hub city,
  a reduced peri-urban value in the hub's county, or a national default elsewhere.
- index(year): a smoothed Romanian land/real-estate price curve (2026 = 1.00) that follows
  the 2000–2008 boom, the 2009–2013 correction and the 2014–2026 recovery.
- size_factor: large parcels trade at a lower unit price than small plots.
- connectivity_factor: good public transit adds up to +15 %, car-dependent land loses up to −15 %.

These are algorithmic market estimates for screening, not appraisals.
"""

from __future__ import annotations

import math
import unicodedata
from dataclasses import dataclass
from typing import Any

EUR_TO_RON = 4.97
LATEST_INDEX_YEAR = 2026
FIRST_INDEX_YEAR = 2000
# Executive view shows the latest year and the 5 before it; older years are Enterprise-only.
EXECUTIVE_HISTORY_YEARS = 5

PRICE_INDEX: dict[int, float] = {
    2000: 0.12, 2001: 0.14, 2002: 0.17, 2003: 0.22, 2004: 0.30, 2005: 0.42,
    2006: 0.62, 2007: 0.88, 2008: 1.00, 2009: 0.70, 2010: 0.56, 2011: 0.50,
    2012: 0.47, 2013: 0.46, 2014: 0.47, 2015: 0.50, 2016: 0.54, 2017: 0.59,
    2018: 0.65, 2019: 0.71, 2020: 0.74, 2021: 0.80, 2022: 0.88, 2023: 0.93,
    2024: 0.96, 2025: 0.98, 2026: 1.00,
}

NATIONAL_DEFAULT_EUR_M2 = 25.0
PERI_URBAN_SHARE = 0.30


@dataclass(frozen=True)
class Hub:
    name: str
    county: str
    bbox: tuple[float, float, float, float]  # lon_min, lat_min, lon_max, lat_max
    benchmark_eur_m2: float
    aliases: tuple[str, ...] = ()


HUBS: tuple[Hub, ...] = (
    Hub("București", "București", (25.96, 44.33, 26.24, 44.54), 480, ("bucharest", "bucuresti")),
    Hub("Cluj-Napoca", "Cluj", (23.49, 46.72, 23.70, 46.82), 420, ("cluj",)),
    Hub("Brașov", "Brașov", (25.53, 45.60, 25.66, 45.70), 230, ("brasov",)),
    Hub("Timișoara", "Timiș", (21.15, 45.70, 21.32, 45.80), 210, ("timisoara",)),
    Hub("Constanța", "Constanța", (28.56, 44.10, 28.68, 44.25), 210, ("constanta",)),
    Hub("Iași", "Iași", (27.50, 47.12, 27.66, 47.20), 190, ("iasi",)),
    Hub("Sibiu", "Sibiu", (24.08, 45.76, 24.20, 45.82), 170),
    Hub("Oradea", "Bihor", (21.87, 47.02, 21.99, 47.10), 150),
    Hub("Craiova", "Dolj", (23.73, 44.28, 23.88, 44.36), 120),
    Hub("Arad", "Arad", (21.24, 46.14, 21.39, 46.21), 110),
    Hub("Ploiești", "Prahova", (25.97, 44.90, 26.08, 44.98), 110, ("ploiesti",)),
    Hub("Galați", "Galați", (27.95, 45.39, 28.08, 45.48), 90, ("galati",)),
)

# Ilfov surrounds Bucharest and is priced well above a generic peri-urban ring.
ILFOV_BBOX = (25.85, 44.25, 26.35, 44.65)
ILFOV_BENCHMARK_EUR_M2 = 140.0


def normalize_name(value: str | None) -> str:
    """'Timișoara' / 'TIMISOARA' / 'Municipiul Timişoara' -> 'timisoara'."""
    if not value:
        return ""
    text = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode("ascii").lower()
    for prefix in ("municipiul ", "judetul ", "orasul ", "comuna "):
        if text.startswith(prefix):
            text = text[len(prefix):]
    return text.strip()


def _hub_by_name(name: str | None) -> Hub | None:
    key = normalize_name(name)
    if not key:
        return None
    for hub in HUBS:
        if key == normalize_name(hub.name) or key in hub.aliases:
            return hub
    return None


def _in_bbox(lat: float, lon: float, bbox: tuple[float, float, float, float]) -> bool:
    lon_min, lat_min, lon_max, lat_max = bbox
    return lon_min <= lon <= lon_max and lat_min <= lat <= lat_max


def locate_from_bounds(lat: float, lon: float) -> dict[str, str | None] | None:
    """Offline fallback: county/locality from the bounding boxes of the main Romanian hubs."""
    for hub in HUBS:
        if _in_bbox(lat, lon, hub.bbox):
            return {"county": hub.county, "locality": hub.name}
    if _in_bbox(lat, lon, ILFOV_BBOX):
        return {"county": "Ilfov", "locality": None}
    return None


def resolve_benchmark(
    locality: str | None, county: str | None, city_hint: str | None = None
) -> dict[str, Any]:
    """
    Pick the 2026 benchmark price for a parcel.
    :return: {"basis": "city" | "county" | "national", "label": str, "eur_m2": float}
    """
    hub = _hub_by_name(locality) or (_hub_by_name(city_hint) if not locality else None)
    if hub:
        return {"basis": "city", "label": hub.name, "eur_m2": hub.benchmark_eur_m2}

    county_key = normalize_name(county)
    if county_key == "ilfov":
        return {"basis": "county", "label": "Ilfov", "eur_m2": ILFOV_BENCHMARK_EUR_M2}
    for hub in HUBS:
        if county_key and county_key == normalize_name(hub.county):
            return {
                "basis": "county",
                "label": hub.county,
                "eur_m2": round(max(hub.benchmark_eur_m2 * PERI_URBAN_SHARE, NATIONAL_DEFAULT_EUR_M2), 1),
            }
    return {"basis": "national", "label": "România", "eur_m2": NATIONAL_DEFAULT_EUR_M2}


def size_factor(area_m2: float) -> float:
    """1.00 at 1,000 m²; ~0.83 at 1 ha; ~0.69 at 10 ha; capped to [0.60, 1.15]."""
    if area_m2 <= 0:
        return 1.0
    return round(min(max((area_m2 / 1000.0) ** -0.08, 0.60), 1.15), 3)


def connectivity_factor(score: int | float) -> float:
    """0.85 for score 0 (car-dependent) up to 1.15 for score 100."""
    return round(0.85 + 0.003 * min(max(float(score), 0.0), 100.0), 3)


# Diversity points per mode present (capped at 20): rail-based modes weigh more than buses.
MODE_DIVERSITY_POINTS = {"bus": 6, "trolleybus": 3, "tram": 6, "metro": 9, "train": 6}


def connectivity_score(
    stops: list[dict[str, Any]],
    line_count: int,
    radius_m: int,
    walk_factor: float = 1.25,
) -> int:
    """
    0–100 transit connectivity index from real stops (each with `walk_m` and `modes`):

    - proximity (35): walking distance to the nearest stop; full marks up to 150 m,
      zero at the edge of the search radius (walked);
    - density (30): stops within reach, each weighted by how close it is (6 close stops = full);
    - diversity (20): modes served (bus, trolleybus, tram, metro, train);
    - lines (15): distinct line references (15 lines = full). When OSM has no route
      relations for the area, the number of stops stands in for it.
    """
    if not stops:
        return 0
    reach_m = max(radius_m * walk_factor, 1.0)

    nearest_walk = min(stop["walk_m"] for stop in stops)
    proximity = 35.0 * max(0.0, 1.0 - max(nearest_walk - 150.0, 0.0) / max(reach_m - 150.0, 1.0))

    weights = sum(max(0.0, 1.0 - stop["walk_m"] / reach_m) for stop in stops)
    density = 30.0 * min(weights, 6.0) / 6.0

    modes = {mode for stop in stops for mode in stop.get("modes", [])}
    diversity = min(sum(MODE_DIVERSITY_POINTS.get(mode, 0) for mode in modes), 20)

    lines = 15.0 * min(line_count, 15) / 15.0 if line_count else min(len(stops) * 1.5, 7.5)

    return int(round(min(proximity + density + diversity + lines, 100.0)))


def estimated_connectivity_score(basis: str) -> int:
    """Offline fallback when transit data cannot be fetched: a typical score for the area type."""
    return {"city": 55, "county": 30}.get(basis, 15)


def connectivity_level(score: int) -> str:
    if score >= 65:
        return "high"
    if score >= 35:
        return "moderate"
    return "car_dependent"


def _round_price(value: float) -> float:
    return round(value, 1) if value < 100 else float(round(value))


def build_valuation(
    area_m2: float,
    benchmark: dict[str, Any],
    score: int,
    first_year: int = FIRST_INDEX_YEAR,
) -> dict[str, Any]:
    """Year-by-year EUR and RON estimate (price per m² and total) from `first_year` to 2026."""
    s_factor = size_factor(area_m2)
    c_factor = connectivity_factor(score)
    years = []
    for year in range(max(first_year, FIRST_INDEX_YEAR), LATEST_INDEX_YEAR + 1):
        index = PRICE_INDEX[year]
        eur_m2 = benchmark["eur_m2"] * index * s_factor * c_factor
        total_eur = eur_m2 * area_m2
        years.append(
            {
                "year": year,
                "index": index,
                "price_eur_m2": _round_price(eur_m2),
                "price_ron_m2": _round_price(eur_m2 * EUR_TO_RON),
                "total_eur": float(round(total_eur, -2)) if total_eur >= 1000 else float(round(total_eur)),
                "total_ron": float(round(total_eur * EUR_TO_RON, -2))
                if total_eur * EUR_TO_RON >= 1000
                else float(round(total_eur * EUR_TO_RON)),
            }
        )
    return {
        "basis": benchmark["basis"],
        "benchmark_label": benchmark["label"],
        "benchmark_eur_m2": benchmark["eur_m2"],
        "size_factor": s_factor,
        "connectivity_factor": c_factor,
        "eur_to_ron": EUR_TO_RON,
        "latest_year": LATEST_INDEX_YEAR,
        "years": years,
    }


def ring_geodesic_area_m2(ring: list[list[float]]) -> float:
    """
    Area of a [lon, lat] ring on the WGS84 sphere (spherical-excess method used by Turf.js);
    within ~0.3 % of the ellipsoidal area at Romanian latitudes.
    """
    radius = 6_378_137.0
    points = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
    n = len(points)
    if n < 3:
        return 0.0
    total = 0.0
    for i in range(n):
        lon_prev = points[i - 1][0]
        lat_mid = points[i][1]
        lon_next = points[(i + 1) % n][0]
        total += math.radians(lon_next - lon_prev) * math.sin(math.radians(lat_mid))
    return abs(total * radius * radius / 2.0)
