from datetime import date, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

DEFAULT_SITE_COLOR = "#10b981"
HEX_COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"

class GeoJSONPolygon(BaseModel):
    """
    RFC 7946 GeoJSON Polygon geometry in EPSG:4326 ([lon, lat]).
    """
    type: Literal["Polygon"] = "Polygon"
    coordinates: list[list[list[float]]] = Field(
        ...,
        min_length=1,
        description="Linear rings of [longitude, latitude] coordinate pairs.",
    )


class SiteCreateRequest(BaseModel):
    """
    Payload for registering and analyzing a custom commercial real-estate parcel.
    The geometry must be a valid GeoJSON Polygon in EPSG:4326.
    """
    # "   " must not pass min_length as a valid name / city.
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(..., min_length=2, max_length=160)
    city: str | None = Field(
        default=None,
        max_length=80,
        description="Optional: resolved from the polygon (reverse geocoding) when omitted.",
    )
    sector_type: str | None = Field(
        default=None,
        max_length=80,
        description="Optional CRE asset class (e.g., Industrial & Logistics, Retail Park). Defaults to Industrial.",
    )
    color: str = Field(
        default=DEFAULT_SITE_COLOR,
        pattern=HEX_COLOR_PATTERN,
        description="Polygon colour on the map, as #RRGGBB.",
    )
    geometry: GeoJSONPolygon
    run_live_gee: bool = Field(
        default=True,
        description="When True, triggers live Google Earth Engine multi-sensor extraction on creation.",
    )


class AlertSummarySchema(BaseModel):
    """
    Latest anomaly detection classification for a monitored site.
    """
    signal_type: str = "BASELINE_STABLE"
    severity: Literal["GREEN", "AMBER"] = "GREEN"
    confidence_score: float = Field(default=0.0, ge=0.0, le=1.0)
    ndvi_baseline: float | None = None
    ndvi_current: float | None = None
    ndvi_delta: float | None = None
    sar_vv_delta_db: float | None = None
    sar_vh_delta_db: float | None = None
    lst_current_c: float | None = None
    lst_delta_c: float | None = None
    observation_window: str | None = None
    evaluated_at: datetime | None = None
    change_duration_days: int | None = None
    confirmed_by_radar: bool | None = None
    winter_uncertain: bool | None = None


class SiteListItemResponse(BaseModel):
    """
    Compact site representation used for map markers, polygons, and portfolio tables.
    Includes basic parcel metadata and the latest anomaly detection classification.
    """
    id: str
    name: str
    city: str
    sector_type: str | None = None
    area_hectares: float | None = None
    geometry: dict[str, Any]
    latest_alert: AlertSummarySchema
    created_at: datetime | None = None
    color: str | None = Field(default=None, description="User-chosen polygon colour (#RRGGBB); None = status colour.")
    is_default: bool = Field(default=True, description="True for official parcels, False for session parcels.")


class SiteDetailResponse(SiteListItemResponse):
    """
    Full parcel metadata returned when inspecting an individual site.
    """
    snapshot_count: int = 0
    archive_start_year: int | None = None
    archive_end_year: int | None = None


class TimelinePoint(BaseModel):
    """
    Single chronological observation point for the 2000–Present Timeline Slider.
    """
    observation_date: date
    year: int
    sensor: str
    ndvi: float | None = None
    sar_vv_db: float | None = None
    sar_vh_db: float | None = None
    lst_c: float | None = None
    cloud_cover_pct: float | None = None


class SiteTimelineResponse(BaseModel):
    """
    Chronological 2000–present telemetry series powering the Timeline Slider.
    """
    site_id: str
    site_name: str
    city: str
    start_year: int
    end_year: int
    total_points: int
    points: list[TimelinePoint]


class SpectralCorrelationPoint(BaseModel):
    """
    Aligned optical vs. radar vs. thermal telemetry record for Enterprise Analytics charts.
    """
    period: str
    observation_date: date
    ndvi: float | None = None
    sar_vv_db: float | None = None
    sar_vh_db: float | None = None
    lst_c: float | None = None
    regime_label: str = "BASELINE"


class SpectralCorrelationResponse(BaseModel):
    """
    Multispectral correlation dataset (NDVI vs. SAR VV/VH) + summary statistics.
    """
    site_id: str
    site_name: str
    pearson_ndvi_vs_vv: float | None = Field(
        default=None,
        description="Pearson correlation coefficient between optical NDVI and SAR VV backscatter.",
    )
    interpretation: str
    series: list[SpectralCorrelationPoint]

class MapLayerLegend(BaseModel):
    """
    Colour scale of a satellite map layer, used by the map legend.
    """
    label: str
    unit: str
    min: float
    max: float
    palette: list[str]


class MapLayerTileResponse(BaseModel):
    """
    Tile URL of a satellite map layer for one year of the timeline.
    """
    layer: Literal["ndvi", "sar", "lst", "true_color"]
    year: int
    sensor: str
    resolution_m: int | None = Field(None, description="Ground size of one pixel in metres (10 or 30).")
    tile_url: str = Field(..., description="Leaflet tile template with {z}/{x}/{y}.")
    legend: MapLayerLegend


class ParcelInsightRequest(BaseModel):
    """
    A parcel polygon to describe: area, administrative location, transit access and land value.
    Works for any polygon, saved or not.
    """
    geometry: GeoJSONPolygon
    tier: Literal["executive", "enterprise"] = Field(
        default="executive",
        description="Executive returns the latest 6 valuation years; Enterprise the full 2000–2026 series.",
    )
    city_hint: str | None = Field(default=None, max_length=80)


class ParcelCentroid(BaseModel):
    lat: float
    lon: float


class ParcelLocation(BaseModel):
    county: str | None = None
    locality: str | None = None
    source: Literal["nominatim", "local_bounds", "unknown"]


class ParcelTransitStop(BaseModel):
    name: str | None = Field(None, description="Stop or station name from OpenStreetMap (None when unnamed).")
    modes: list[str] = Field(default_factory=list, description="Modes served: bus, trolleybus, tram, metro, train.")
    kind: str = Field(..., description="Main mode: metro, train, tram or bus.")
    distance_m: int = Field(..., description="Straight-line distance from the parcel centroid.")
    walk_m: int = Field(..., description="Estimated walking distance (street detour factor applied).")
    walk_min: int = Field(..., description="Estimated walking time in minutes (~4.8 km/h).")


class ParcelTransit(BaseModel):
    source: Literal["overpass", "estimate"]
    radius_m: int
    counts: dict[str, int] | None = Field(
        None, description="Stops by kind: bus (incl. trolleybus), tram, metro, train."
    )
    stop_count: int | None = Field(None, description="Distinct stops within the radius.")
    nearest_stop_m: int | None = None
    nearest_stop_kind: str | None = None
    nearest_stop_name: str | None = None
    stops: list[ParcelTransitStop] = Field(
        default_factory=list, description="Up to 3 nearest named stops / stations, nearest first."
    )
    lines: dict[str, list[str]] = Field(
        default_factory=dict, description="Line references serving the nearby stops, per mode."
    )
    modes: list[str] = Field(default_factory=list, description="Modes available within the radius.")
    score: int = Field(..., ge=0, le=100)
    level: Literal["high", "moderate", "car_dependent"]


class ParcelValuationYear(BaseModel):
    year: int
    index: float
    price_eur_m2: float
    price_ron_m2: float
    total_eur: float
    total_ron: float


class ParcelValuation(BaseModel):
    basis: Literal["city", "county", "national"]
    benchmark_label: str
    benchmark_eur_m2: float
    size_factor: float
    connectivity_factor: float
    eur_to_ron: float
    latest_year: int
    unlocked_from_year: int = Field(..., description="First year included in `years` for this tier.")
    years: list[ParcelValuationYear]


class ParcelInsightResponse(BaseModel):
    area_m2: float
    area_hectares: float
    centroid: ParcelCentroid
    location: ParcelLocation
    transit: ParcelTransit
    valuation: ParcelValuation
