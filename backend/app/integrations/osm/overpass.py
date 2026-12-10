"""
Public transit around a point, from the OpenStreetMap Overpass API.

One Overpass call returns the stop nodes within the radius (bus stops, platforms, tram stops,
metro and railway stations) and the route relations that serve them (bus, trolleybus, tram,
metro and train lines). The answer is turned into:

- grouped stops: the platforms / stop positions of one named stop (both directions of a
  street, a tram stop with a bus platform next to it) become one stop with all its modes;
- the line references per mode ("tram": ["1", "2", "8"], ...).

Overpass is a free public service whose instances are often overloaded, so calls are
cached per ~100 m cell, every endpoint gets a short timeout, an endpoint that failed is
skipped for a few minutes, the last endpoint that answered is tried first, and the whole
lookup has an overall time budget. Callers fall back to an estimate when it raises.
"""

from __future__ import annotations

import math
import re
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from concurrent.futures import TimeoutError as FutureTimeout
from typing import Any

from app.integrations.osm.client import OsmServiceError, RateLimiter, TtlCache, request_json

# Tried in order (the last one that answered goes first). All are public instances of the
# same API; the main one (overpass-api.de) is often overloaded, so a mirror leads.
OVERPASS_URLS = (
    "https://overpass.openstreetmap.fr/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
)
OVERPASS_TIMEOUT_S = 6.0
LOOKUP_BUDGET_S = 6.0  # the request waits at most this long; the lookup may finish later
ENDPOINT_COOLDOWN_S = 2 * 60
DEFAULT_RADIUS_M = 1200

# Modes shown to the user; trolleybus is its own mode but counts as "bus" in `counts`.
TRANSIT_KINDS = ("bus", "tram", "metro", "train")
TRANSIT_MODES = ("bus", "trolleybus", "tram", "metro", "train")
ROUTE_MODES = {
    "bus": "bus",
    "minibus": "bus",
    "trolleybus": "trolleybus",
    "tram": "tram",
    "light_rail": "tram",
    "subway": "metro",
    "train": "train",
}

# Straight-line distance → walking distance along streets (typical urban detour factor).
WALK_DETOUR_FACTOR = 1.25
WALK_SPEED_M_PER_MIN = 80.0  # ~4.8 km/h
# Same-name nodes closer than this are one stop (both platforms, tram + bus side, ...).
SAME_STOP_MERGE_M = 250
UNNAMED_MERGE_M = 40

_limiter = RateLimiter(min_interval_s=1.0)
_cache = TtlCache()
# After every endpoint failed, do not retry the same spot for a while (keeps the card fast).
_failures = TtlCache(ttl_s=3 * 60)
_endpoint_down = TtlCache(ttl_s=ENDPOINT_COOLDOWN_S)
_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="overpass")
_inflight: dict[tuple, Future] = {}
_inflight_lock = threading.Lock()
_preferred_lock = threading.Lock()
_preferred_url: str | None = None


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in metres."""
    r = 6_371_008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def walking_distance_m(straight_m: float) -> int:
    return int(round(straight_m * WALK_DETOUR_FACTOR))


def walking_minutes(walk_m: float) -> int:
    return max(1, int(math.ceil(walk_m / WALK_SPEED_M_PER_MIN)))


def _build_query(lat: float, lon: float, radius_m: int) -> str:
    around = f"around:{radius_m},{lat:.6f},{lon:.6f}"
    return (
        "[out:json][timeout:12];("
        f'node({around})["highway"="bus_stop"];'
        f'node({around})["public_transport"="platform"];'
        f'node({around})["public_transport"="stop_position"]["name"];'
        f'node({around})["public_transport"="station"];'
        f'node({around})["railway"~"^(tram_stop|station|halt)$"];'
        f'node({around})["station"="subway"];'
        ")->.stops;"
        ".stops out body;"
        'rel(bn.stops)["route"~"^(bus|minibus|trolleybus|tram|light_rail|subway|train)$"];'
        "out tags;"
    )


def stop_modes(tags: dict[str, Any]) -> list[str]:
    """
    Every passenger mode a stop node serves, from its OSM tags (empty when it is not a
    passenger stop, e.g. a freight station).
    """
    modes: set[str] = set()
    railway = tags.get("railway")
    if tags.get("station") == "subway" or tags.get("subway") == "yes":
        modes.add("metro")
    if railway == "tram_stop" or tags.get("tram") == "yes" or tags.get("light_rail") == "yes":
        modes.add("tram")
    if railway in ("station", "halt") and "metro" not in modes:
        if tags.get("usage") == "industrial" or tags.get("railway:traffic_mode") == "freight":
            return []
        modes.add("train")
    if tags.get("train") == "yes" and "metro" not in modes:
        # Metro stop positions are often also tagged train=yes; they are not mainline rail.
        modes.add("train")
    if tags.get("trolleybus") == "yes":
        modes.add("trolleybus")
    if tags.get("highway") == "bus_stop" or tags.get("bus") == "yes" or tags.get("minibus") == "yes":
        modes.add("bus")
    if not modes and tags.get("public_transport") in ("platform", "station"):
        # An untyped platform / station is almost always a bus stop in Romanian OSM data.
        modes.add("bus")
    return [mode for mode in TRANSIT_MODES if mode in modes]


def classify_stop(tags: dict[str, Any]) -> str | None:
    """Main kind of a stop for counting: metro > train > tram > bus (trolleybus counts as bus)."""
    modes = stop_modes(tags)
    return _primary_kind(modes) if modes else None


def _natural_key(ref: str) -> tuple:
    """Sort "2" before "10" and "E1" after "33": digits compare as numbers, text as text."""
    return tuple(
        (0, int(part), "") if part.isdigit() else (1, 0, part.lower())
        for part in re.split(r"(\d+)", ref)
        if part
    )


def parse_transit(payload: Any, lat: float, lon: float) -> dict[str, Any]:
    """
    Turn an Overpass JSON answer into grouped stops (nearest first) and line refs per mode.
    :return: {"stops": [{"name", "modes", "kind", "distance_m", "walk_m", "walk_min"}, ...],
              "lines": {"bus": ["33", "E1"], "tram": ["1", "2"], ...}}
    """
    elements = payload.get("elements") if isinstance(payload, dict) else None
    if not isinstance(elements, list):
        raise OsmServiceError("Overpass returned an unexpected payload.")
    remark = payload.get("remark") if isinstance(payload, dict) else None
    if not elements and isinstance(remark, str) and "error" in remark.lower():
        raise OsmServiceError(f"Overpass error: {remark[:160]}")

    nodes: list[dict[str, Any]] = []
    lines: dict[str, set[str]] = {}
    for element in elements:
        if not isinstance(element, dict):
            continue
        tags = element.get("tags") or {}
        if element.get("type") == "relation":
            mode = ROUTE_MODES.get(tags.get("route"))
            ref = (tags.get("ref") or "").strip()
            if mode and ref and len(ref) <= 12:
                lines.setdefault(mode, set()).add(ref)
            continue
        e_lat, e_lon = element.get("lat"), element.get("lon")
        if not isinstance(e_lat, (int, float)) or not isinstance(e_lon, (int, float)):
            continue
        modes = stop_modes(tags)
        if not modes:
            continue
        name = (tags.get("name") or "").strip() or None
        nodes.append(
            {
                "name": name,
                "modes": modes,
                "lat": float(e_lat),
                "lon": float(e_lon),
                "distance_m": haversine_m(lat, lon, e_lat, e_lon),
            }
        )

    nodes.sort(key=lambda n: n["distance_m"])
    groups: list[dict[str, Any]] = []
    for node in nodes:
        key = node["name"].casefold() if node["name"] else None
        limit = SAME_STOP_MERGE_M if key else UNNAMED_MERGE_M
        match = next(
            (
                g
                for g in groups
                if g["key"] == key and haversine_m(g["lat"], g["lon"], node["lat"], node["lon"]) <= limit
            ),
            None,
        )
        if match is None:
            groups.append({**node, "key": key, "modes": set(node["modes"])})
        else:
            match["modes"].update(node["modes"])

    stops = []
    for group in groups:
        modes = [mode for mode in TRANSIT_MODES if mode in group["modes"]]
        distance = int(round(group["distance_m"]))
        walk = walking_distance_m(group["distance_m"])
        stops.append(
            {
                "name": group["name"],
                "modes": modes,
                "kind": _primary_kind(modes),
                "distance_m": distance,
                "walk_m": walk,
                "walk_min": walking_minutes(walk),
            }
        )
    stops.sort(key=lambda s: s["distance_m"])
    return {
        "stops": stops,
        "lines": {mode: sorted(refs, key=_natural_key) for mode, refs in lines.items() if refs},
    }


def _primary_kind(modes: list[str]) -> str:
    for kind in ("metro", "train", "tram"):
        if kind in modes:
            return kind
    return "bus"


def _ordered_endpoints() -> list[str]:
    """Last endpoint that answered first; endpoints cooling down after a failure go last."""
    with _preferred_lock:
        preferred = _preferred_url
    urls = list(OVERPASS_URLS)
    if preferred in urls:
        urls.remove(preferred)
        urls.insert(0, preferred)
    healthy = [url for url in urls if _endpoint_down.get(url) != (True, True)]
    cooling = [url for url in urls if url not in healthy]
    return healthy + cooling


def _lookup(key: tuple, lat: float, lon: float, radius_m: int) -> dict[str, Any]:
    """Try the endpoints one by one (runs in a worker thread); caches the first good answer."""
    global _preferred_url
    query = _build_query(lat, lon, radius_m)
    last_error: OsmServiceError | None = None
    try:
        for url in _ordered_endpoints():
            try:
                payload = request_json(
                    "POST", url, data={"data": query}, limiter=_limiter, timeout_s=OVERPASS_TIMEOUT_S
                )
                result = parse_transit(payload, lat, lon)
            except (KeyError, TypeError, ValueError) as exc:
                # Malformed data must never break the card: treat it like an unavailable mirror.
                last_error = OsmServiceError(f"Unusable Overpass answer: {exc}")
                _endpoint_down.set(url, True)
                continue
            except OsmServiceError as exc:
                last_error = exc
                _endpoint_down.set(url, True)
                continue
            with _preferred_lock:
                _preferred_url = url
            _endpoint_down.set(url, False)
            _cache.set(key, result)
            return result
        _failures.set(key, True)
        raise last_error or OsmServiceError("No Overpass endpoint answered.")
    finally:
        with _inflight_lock:
            _inflight.pop(key, None)


def fetch_transit(lat: float, lon: float, radius_m: int = DEFAULT_RADIUS_M) -> dict[str, Any]:
    """
    Grouped stops and line refs within `radius_m` of a point (cached per ~100 m cell).

    The lookup runs in a small worker pool and the caller waits at most LOOKUP_BUDGET_S.
    When that is not enough, the caller gets an error (and falls back to an estimate) while
    the lookup carries on in the background and fills the cache for the next request.
    :raises OsmServiceError: when no Overpass endpoint answers within the time budget
    """
    key = (round(lat, 3), round(lon, 3), radius_m)
    hit, cached = _cache.get(key)
    if hit:
        return cached
    failed, _ = _failures.get(key)
    if failed:
        raise OsmServiceError("Overpass recently unavailable for this location.")

    with _inflight_lock:
        future = _inflight.get(key)
        if future is None:
            future = _executor.submit(_lookup, key, lat, lon, radius_m)
            _inflight[key] = future
    try:
        return future.result(timeout=LOOKUP_BUDGET_S)
    except FutureTimeout as exc:
        raise OsmServiceError("Overpass is slow right now; the lookup continues in the background.") from exc


def fetch_transit_stops(lat: float, lon: float, radius_m: int = DEFAULT_RADIUS_M) -> list[dict[str, Any]]:
    """Grouped stops only, nearest first (kept for callers that need just the list)."""
    return fetch_transit(lat, lon, radius_m)["stops"]


def clear_cache() -> None:
    global _preferred_url
    _cache.clear()
    _failures.clear()
    _endpoint_down.clear()
    with _inflight_lock:
        _inflight.clear()
    with _preferred_lock:
        _preferred_url = None
