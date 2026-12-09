"""Reverse geocoding (coordinates -> county + locality) with OpenStreetMap Nominatim."""

from __future__ import annotations

import re

from app.integrations.osm.client import OsmServiceError, RateLimiter, TtlCache, request_json

NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse"

# Nominatim policy: at most one request per second, results must be cached.
_limiter = RateLimiter(min_interval_s=1.1)
_cache = TtlCache()

_LOCALITY_KEYS = ("city", "town", "municipality", "village", "suburb", "hamlet")
_COUNTY_PREFIX = re.compile(r"^(jude[țţt]ul|municipiul)\s+", re.IGNORECASE)


def _clean_county(value: str | None) -> str | None:
    if not value:
        return None
    return _COUNTY_PREFIX.sub("", value.strip()) or None


def _clean_locality(value: str | None) -> str | None:
    if not value:
        return None
    return re.sub(r"^municipiul\s+", "", value.strip(), flags=re.IGNORECASE) or None


def reverse_geocode(lat: float, lon: float) -> dict[str, str | None]:
    """
    Resolve the county (județ) and locality (oraș / localitate) of a point in Romania.
    Results are cached per ~100 m cell, so the same parcel is looked up once.
    :return: {"county": str | None, "locality": str | None}
    :raises OsmServiceError: when Nominatim is unreachable or returns no address
    """
    key = (round(lat, 3), round(lon, 3))
    hit, cached = _cache.get(key)
    if hit:
        return cached

    payload = request_json(
        "GET",
        NOMINATIM_REVERSE_URL,
        params={
            "format": "jsonv2",
            "lat": f"{lat:.6f}",
            "lon": f"{lon:.6f}",
            "zoom": 14,
            "addressdetails": 1,
            "accept-language": "ro",
        },
        limiter=_limiter,
    )
    address = payload.get("address") if isinstance(payload, dict) else None
    if not isinstance(address, dict):
        raise OsmServiceError("Nominatim returned no address for this point.")

    locality = next((_clean_locality(address.get(k)) for k in _LOCALITY_KEYS if address.get(k)), None)
    county = _clean_county(address.get("county") or address.get("state_district"))
    # Bucharest is a municipality with county rank: OSM has no "county" tag for it.
    if county is None and locality and locality.lower() in ("bucurești", "bucuresti"):
        county = "București"

    result = {"county": county, "locality": locality}
    _cache.set(key, result)
    return result


def clear_cache() -> None:
    _cache.clear()
