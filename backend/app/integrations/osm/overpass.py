"""Public transit stops around a point, from the OpenStreetMap Overpass API."""

from __future__ import annotations

import math
from typing import Any

from app.integrations.osm.client import OsmServiceError, RateLimiter, TtlCache, request_json

# The main instance is often overloaded; public mirrors are tried next.
OVERPASS_URLS = (
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
)
OVERPASS_TIMEOUT_S = 8.0
DEFAULT_RADIUS_M = 900
TRANSIT_KINDS = ("bus", "tram", "metro", "train")

_limiter = RateLimiter(min_interval_s=1.0)
_cache = TtlCache()
# After every endpoint failed, do not retry the same spot for a while (keeps the card fast).
_failures = TtlCache(ttl_s=10 * 60)


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres."""
    r = 6_371_008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _build_query(lat: float, lon: float, radius_m: int) -> str:
    around = f"around:{radius_m},{lat:.6f},{lon:.6f}"
    return (
        "[out:json][timeout:20];("
        f'node({around})["highway"="bus_stop"];'
        f'node({around})["public_transport"="platform"]["trolleybus"="yes"];'
        f'node({around})["railway"="tram_stop"];'
        f'node({around})["station"="subway"];'
        f'node({around})["railway"="station"];'
        f'node({around})["railway"="halt"];'
        ");out body;"
    )


def classify_stop(tags: dict[str, Any]) -> str | None:
    """Map OSM tags to one of bus / tram / metro / train (None when not a passenger stop)."""
    if tags.get("station") == "subway" or tags.get("subway") == "yes":
        return "metro"
    if tags.get("railway") == "tram_stop" or tags.get("tram") == "yes":
        return "tram"
    if tags.get("railway") in ("station", "halt"):
        if tags.get("usage") == "industrial" or tags.get("railway:traffic_mode") == "freight":
            return None
        return "train"
    if tags.get("highway") == "bus_stop" or tags.get("bus") == "yes" or tags.get("trolleybus") == "yes":
        return "bus"
    return None


def parse_stops(payload: Any, lat: float, lon: float) -> list[dict[str, Any]]:
    """
    Turn an Overpass JSON answer into a de-duplicated list of stops sorted by distance.
    Both directions of a street often have their own stop node with the same name:
    they count as one stop.
    """
    elements = payload.get("elements") if isinstance(payload, dict) else None
    if not isinstance(elements, list):
        raise OsmServiceError("Overpass returned an unexpected payload.")

    seen: set[tuple[str, str]] = set()
    stops: list[dict[str, Any]] = []
    for element in elements:
        if not isinstance(element, dict):
            continue
        e_lat, e_lon = element.get("lat"), element.get("lon")
        if not isinstance(e_lat, (int, float)) or not isinstance(e_lon, (int, float)):
            continue
        tags = element.get("tags") or {}
        kind = classify_stop(tags)
        if kind is None:
            continue
        name = (tags.get("name") or "").strip().lower()
        identity = (kind, name or f"{e_lat:.4f},{e_lon:.4f}")
        if identity in seen:
            continue
        seen.add(identity)
        stops.append(
            {
                "kind": kind,
                "name": tags.get("name"),
                "distance_m": round(haversine_m(lat, lon, e_lat, e_lon)),
            }
        )
    stops.sort(key=lambda s: s["distance_m"])
    return stops


def fetch_transit_stops(lat: float, lon: float, radius_m: int = DEFAULT_RADIUS_M) -> list[dict[str, Any]]:
    """
    Bus, tram, metro and train stops within `radius_m` of a point (cached per ~100 m cell).
    :return: [{"kind": "bus", "name": str | None, "distance_m": int}, ...] nearest first
    :raises OsmServiceError: when Overpass is unreachable or overloaded
    """
    key = (round(lat, 3), round(lon, 3), radius_m)
    hit, cached = _cache.get(key)
    if hit:
        return cached
    failed, _ = _failures.get(key)
    if failed:
        raise OsmServiceError("Overpass recently unavailable for this location.")

    query = _build_query(lat, lon, radius_m)
    last_error: OsmServiceError | None = None
    for url in OVERPASS_URLS:
        try:
            payload = request_json(
                "POST", url, data={"data": query}, limiter=_limiter, timeout_s=OVERPASS_TIMEOUT_S
            )
            stops = parse_stops(payload, lat, lon)
            break
        except OsmServiceError as exc:
            last_error = exc
    else:
        _failures.set(key, True)
        raise last_error or OsmServiceError("No Overpass endpoint answered.")
    _cache.set(key, stops)
    return stops


def clear_cache() -> None:
    _cache.clear()
    _failures.clear()
