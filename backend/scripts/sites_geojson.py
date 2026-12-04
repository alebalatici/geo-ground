"""

Expected file format: a GeoJSON FeatureCollection. Each Feature is one site:

    {
      "type": "Feature",
      "geometry": {"type": "Polygon", "coordinates": [[[lon, lat], ..., [lon, lat]]]},
      "properties": {
        "name": "Tetarom III Industrial Park",       # required, unique
        "city": "Cluj-Napoca",                       # required
        "category": "INDUSTRIAL",                    # optional, see SiteCategory
        "profile": "STRUCTURAL_EXPANSION",           # optional, demo archive shape
        "area_hectares": 18.4,                       # optional, computed if missing
        "construction_start": "2023-04",             # optional, ground truth
        "completion_date": "2025-09",                # optional, ground truth
        "evidence": "https://...",                   # optional, source link / note
        "metadata": {"est_eur_sqm": 85}              # optional, free-form
      }
    }

Coordinates must be [lon, lat] (GeoJSON order) and inside Romania.
"""

import json
from pathlib import Path
from typing import Any

from app.integrations.gee.validator import InvalidPolygonError, validate_romania_polygon

VALID_PROFILES = {
    "BASELINE_STABLE",
    "LAND_CLEARING",
    "STRUCTURAL_EXPANSION",
    "CONVERSION_ACTIVE",
}

# Properties copied into metadata_json so the ground truth travels with the site.
GROUND_TRUTH_KEYS = ("construction_start", "completion_date", "evidence")


class SitesFileError(ValueError):
    """Raised when the sites GeoJSON file is missing, malformed or has invalid sites."""


def _feature_label(index: int, properties: dict[str, Any]) -> str:
    name = str(properties.get("name") or "").strip()
    return f"feature #{index + 1}" + (f" ({name!r})" if name else "")


def parse_site_feature(index: int, feature: dict[str, Any]) -> dict[str, Any]:
    """
    Turn one GeoJSON Feature into the hub dict used by the seed script.
    :raises SitesFileError: with a message naming the broken feature.
    """
    if not isinstance(feature, dict) or feature.get("type") != "Feature":
        raise SitesFileError(f"feature #{index + 1}: expected an object with type 'Feature'.")

    properties = feature.get("properties") or {}
    label = _feature_label(index, properties)

    name = str(properties.get("name") or "").strip()
    city = str(properties.get("city") or "").strip()
    if not name:
        raise SitesFileError(f"{label}: property 'name' is required.")
    if not city:
        raise SitesFileError(f"{label}: property 'city' is required.")

    geometry = feature.get("geometry")
    try:
        metrics = validate_romania_polygon(geometry if isinstance(geometry, dict) else [])
    except InvalidPolygonError as exc:
        raise SitesFileError(f"{label}: invalid polygon: {exc}") from exc

    profile = str(properties.get("profile") or "BASELINE_STABLE").upper()
    if profile not in VALID_PROFILES:
        raise SitesFileError(
            f"{label}: unknown profile {profile!r}. Use one of {sorted(VALID_PROFILES)}."
        )

    area = properties.get("area_hectares")
    area_hectares = float(area) if area is not None else metrics["area_hectares"]

    metadata = dict(properties.get("metadata") or {})
    for key in GROUND_TRUTH_KEYS:
        if properties.get(key) is not None:
            metadata[key] = properties[key]

    return {
        "name": name,
        "city": city,
        "category_name": str(properties.get("category") or "INDUSTRIAL").upper(),
        "area_hectares": area_hectares,
        "geometry": geometry,
        "profile": profile,
        "metadata": metadata,
    }


def load_sites_geojson(path: str | Path) -> list[dict[str, Any]]:
    """
    Read and validate a FeatureCollection of sites.
    Every problem in the file is collected and reported together, so a broken
    file can be fixed in one pass.
    :raises SitesFileError: if the file is unreadable or any feature is invalid.
    """
    file_path = Path(path)
    try:
        data = json.loads(file_path.read_text(encoding="utf-8"))
    except FileNotFoundError as exc:
        raise SitesFileError(f"Sites file not found: {file_path}") from exc
    except json.JSONDecodeError as exc:
        raise SitesFileError(f"{file_path} is not valid JSON: {exc}") from exc

    if not isinstance(data, dict) or data.get("type") != "FeatureCollection":
        raise SitesFileError(f"{file_path}: top level must be a GeoJSON FeatureCollection.")

    features = data.get("features") or []
    if not features:
        raise SitesFileError(f"{file_path}: the FeatureCollection has no features.")

    sites: list[dict[str, Any]] = []
    errors: list[str] = []
    seen_names: set[str] = set()
    for index, feature in enumerate(features):
        try:
            site = parse_site_feature(index, feature)
        except SitesFileError as exc:
            errors.append(str(exc))
            continue
        if site["name"] in seen_names:
            errors.append(f"feature #{index + 1}: duplicate site name {site['name']!r}.")
            continue
        seen_names.add(site["name"])
        sites.append(site)

    if errors:
        raise SitesFileError(
            f"{len(errors)} problem(s) in {file_path}:\n  - " + "\n  - ".join(errors)
        )
    return sites
