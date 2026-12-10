"""
Parcel intelligence for the "Site details" card: geodesic area, county / locality,
public-transit connectivity and a timeline-aware EUR/RON land-value estimate.

External data comes from free OpenStreetMap services (Nominatim, Overpass). Both are cached
and optional: when they cannot be reached, the service falls back to local hub bounds and an
estimated connectivity score, so the card always renders.
"""

from __future__ import annotations

import logging
from typing import Any, Callable

from shapely.geometry import Polygon

from app.integrations.gee.validator import (
    ROMANIA_LAT_MAX,
    ROMANIA_LAT_MIN,
    ROMANIA_LON_MAX,
    ROMANIA_LON_MIN,
)
from app.integrations.osm import nominatim, overpass
from app.integrations.osm.client import OsmServiceError
from app.schemas.site import (
    ParcelCentroid,
    ParcelInsightRequest,
    ParcelInsightResponse,
    ParcelLocation,
    ParcelTransit,
    ParcelTransitStop,
    ParcelValuation,
    ParcelValuationYear,
)
from app.services import parcel_valuation as pv
from app.services.site_service import InvalidSitePolygonError

logger = logging.getLogger(__name__)

TRANSIT_RADIUS_M = overpass.DEFAULT_RADIUS_M
TOP_STOPS = 3

Geocoder = Callable[[float, float], dict[str, Any]]
# Returns {"stops": [grouped stops, nearest first], "lines": {mode: [refs]}}.
TransitFetcher = Callable[[float, float, int], dict[str, Any]]


class ParcelInsightService:
    def __init__(
        self,
        geocoder: Geocoder | None = None,
        transit_fetcher: TransitFetcher | None = None,
    ) -> None:
        self.geocoder = geocoder or nominatim.reverse_geocode
        self.transit_fetcher = transit_fetcher or overpass.fetch_transit

    def build_insights(self, payload: ParcelInsightRequest) -> ParcelInsightResponse:
        ring = self._outer_ring(payload.geometry.coordinates)
        area_m2 = pv.ring_geodesic_area_m2(ring)
        centroid = Polygon(ring).centroid
        lat, lon = centroid.y, centroid.x

        location = self._locate(lat, lon)
        benchmark = pv.resolve_benchmark(location.locality, location.county, payload.city_hint)
        transit = self._transit(lat, lon, benchmark["basis"])

        first_year = (
            pv.FIRST_INDEX_YEAR
            if payload.tier == "enterprise"
            else pv.LATEST_INDEX_YEAR - pv.EXECUTIVE_HISTORY_YEARS
        )
        valuation = pv.build_valuation(area_m2, benchmark, transit.score, first_year=first_year)

        return ParcelInsightResponse(
            area_m2=round(area_m2, 1),
            area_hectares=round(area_m2 / 10_000, 4),
            centroid=ParcelCentroid(lat=round(lat, 6), lon=round(lon, 6)),
            location=location,
            transit=transit,
            valuation=ParcelValuation(
                **{k: v for k, v in valuation.items() if k != "years"},
                unlocked_from_year=first_year,
                years=[ParcelValuationYear(**row) for row in valuation["years"]],
            ),
        )

    @staticmethod
    def _outer_ring(coordinates: list[list[list[float]]]) -> list[list[float]]:
        ring = coordinates[0] if coordinates else []
        if len(ring) < 4:
            raise InvalidSitePolygonError("The polygon needs at least 3 corners.")
        for point in ring:
            if len(point) < 2:
                raise InvalidSitePolygonError("Every coordinate must be a [longitude, latitude] pair.")
            lon, lat = point[0], point[1]
            if not (ROMANIA_LON_MIN <= lon <= ROMANIA_LON_MAX and ROMANIA_LAT_MIN <= lat <= ROMANIA_LAT_MAX):
                raise InvalidSitePolygonError("The polygon must lie within Romania.")
        polygon = Polygon(ring)
        if polygon.is_empty or not polygon.is_valid or polygon.area == 0:
            raise InvalidSitePolygonError("The polygon is not a valid, non-self-intersecting shape.")
        return [[float(p[0]), float(p[1])] for p in ring]

    def _locate(self, lat: float, lon: float) -> ParcelLocation:
        try:
            found = self.geocoder(lat, lon)
            if found.get("county") or found.get("locality"):
                return ParcelLocation(county=found.get("county"), locality=found.get("locality"), source="nominatim")
        except OsmServiceError as exc:
            logger.info("Reverse geocoding unavailable, using local bounds: %s", exc)
        fallback = pv.locate_from_bounds(lat, lon)
        if fallback:
            return ParcelLocation(**fallback, source="local_bounds")
        return ParcelLocation(source="unknown")

    def _transit(self, lat: float, lon: float, basis: str) -> ParcelTransit:
        try:
            snapshot = self.transit_fetcher(lat, lon, TRANSIT_RADIUS_M)
        except OsmServiceError as exc:
            logger.info("Transit data unavailable, using an estimate: %s", exc)
            score = pv.estimated_connectivity_score(basis)
            return ParcelTransit(
                source="estimate",
                radius_m=TRANSIT_RADIUS_M,
                score=score,
                level=pv.connectivity_level(score),
            )

        stops = snapshot.get("stops") or []
        lines = snapshot.get("lines") or {}

        counts = {kind: 0 for kind in overpass.TRANSIT_KINDS}
        for stop in stops:
            for mode in stop.get("modes") or [stop["kind"]]:
                kind = "bus" if mode == "trolleybus" else mode
                if kind in counts:
                    counts[kind] += 1
        nearest = stops[0] if stops else None
        line_count = sum(len(refs) for refs in lines.values())
        score = pv.connectivity_score(stops, line_count, TRANSIT_RADIUS_M, overpass.WALK_DETOUR_FACTOR)
        named = [stop for stop in stops if stop.get("name")][:TOP_STOPS]
        return ParcelTransit(
            source="overpass",
            radius_m=TRANSIT_RADIUS_M,
            counts=counts,
            stop_count=len(stops),
            nearest_stop_m=nearest["distance_m"] if nearest else None,
            nearest_stop_kind=nearest["kind"] if nearest else None,
            nearest_stop_name=nearest.get("name") if nearest else None,
            stops=[ParcelTransitStop(**stop) for stop in named],
            lines=lines,
            modes=[m for m in overpass.TRANSIT_MODES if any(m in (s.get("modes") or []) for s in stops)],
            score=score,
            level=pv.connectivity_level(score),
        )
