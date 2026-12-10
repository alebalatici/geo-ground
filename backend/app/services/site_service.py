from collections import defaultdict
import csv
from datetime import date, datetime, timedelta, timezone
import io
import logging
import math
import re
import unicodedata
from typing import Any
from uuid import UUID, uuid4
from sqlalchemy.orm import Session

from sqlalchemy.exc import SQLAlchemyError

from app.integrations.gee.client import GEEClientError
from app.integrations.gee.aggregator import bundle_to_snapshot_rows, fetch_full_site_telemetry
from app.integrations.gee.validator import InvalidPolygonError, validate_romania_polygon
from app.integrations.osm import nominatim
from app.models.geometry_utils import wkb_element_to_geojson
from app.models.spatial import SiteCategory
from app.repositories.site_repository import SiteRepository
from app.schemas.site import (
    AlertSummarySchema,
    SiteCreateRequest,
    SiteDetailResponse,
    SiteListItemResponse,
    SiteTimelineResponse,
    SpectralCorrelationPoint,
    SpectralCorrelationResponse,
    TimelinePoint,
)
from app.services.alert_engine import evaluate_site_anomalies
from app.services.intelligence_service import SiteNotFoundError
from app.services.parcel_valuation import locate_from_bounds


logger = logging.getLogger(__name__)

LIVE_RECENT_DAYS = 365

# Browser session ids are crypto.randomUUID() values; anything else is ignored.
SESSION_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{8,64}$")
FALLBACK_CITY = "România"


def normalize_session_id(value: str | None) -> str | None:
    """Return a safe session id, or None when the header is missing or malformed."""
    if not value:
        return None
    value = value.strip()
    return value if SESSION_ID_PATTERN.match(value) else None


class InvalidSitePolygonError(Exception):
    """
    Raised when a submitted GeoJSON polygon fails geometric or Romania bounds validation.
    """

class SiteService:
    """
    Orchestrates SiteRepository, GEE validation/extraction, and AlertEngine.
    Provides a RESTful API for site management and telemetry.
    """
    def __init__(
        self,
        db: Session,
        site_repository: SiteRepository | None = None,
    ) -> None:
        self.db = db
        self.site_repo = site_repository or SiteRepository(db=self.db)

    def list_monitored_sites(
        self, city: str | None = None, session_id: str | None = None
    ) -> list[SiteListItemResponse]:
        """
        Return the default parcels plus the caller's own session parcels (optionally filtered by city).
        Parcels drawn in other browser sessions are never returned.
        """
        sites = self.site_repo.list_sites(city=city, session_id=normalize_session_id(session_id))
        return [self._serialize_site_item(site) for site in sites]

    def get_monitored_site(self, site_id: UUID | str) -> SiteDetailResponse:
        """
        Return detailed parcel metadata, geometry, latest alert, and archive span.
        """
        site_uuid = self._parse_site_id(site_id)
        site = self.site_repo.get_site_by_id(site_uuid)
        if site is None:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.")

        snapshots = self.site_repo.get_snapshots_for_site(site_uuid)
        years = [
            d.year
            for s in snapshots
            if (d := self._extract_date(s)) is not None
        ]

        base_item = self._serialize_site_item(site)
        return SiteDetailResponse(
            **base_item.model_dump(),
            snapshot_count=len(snapshots),
            archive_start_year=min(years) if years else None,
            archive_end_year=max(years) if years else None,
        )

    def create_and_analyze_site(
        self, payload: SiteCreateRequest, session_id: str | None = None
    ) -> SiteDetailResponse:
        """
        Validate a custom GeoJSON polygon, persist in PostGIS, and run EO + Alert pipeline.
        The site belongs to the caller's browser session and is deleted when that session ends.
        :param payload: the SiteCreateRequest payload
        :param session_id: the X-Session-Id of the caller
        """
        geojson_dict = payload.geometry.model_dump()
        try:
            validation_info = validate_romania_polygon(payload.geometry.coordinates)
        except (InvalidPolygonError, ValueError) as exc:
            raise InvalidSitePolygonError(str(exc)) from exc

        area_ha = (
            validation_info.get("area_hectares")
            if isinstance(validation_info, dict)
            else 10.0
        )

        category = self._resolve_site_category(payload.sector_type)

        city = payload.city or self._resolve_city(payload.geometry.coordinates)
        # A user parcel is never a default parcel: without a valid session it gets a private one,
        # so it is hidden from every list and removed by the 24 h startup purge.
        owner_session = normalize_session_id(session_id) or uuid4().hex

        try:
            site = self.site_repo.create_site(
                name=payload.name,
                city=city,
                category=category,
                area_hectares=area_ha or 10.0,
                geojson_boundary=geojson_dict,
                metadata_json={"sector": payload.sector_type} if payload.sector_type else None,
                session_id=owner_session,
                color=payload.color.lower(),
            )
        except ValueError as exc:
            # e.g. a self-intersecting ring that passes the bounds check but is not a valid polygon
            raise InvalidSitePolygonError(str(exc)) from exc

        if payload.run_live_gee:
            # The site is already saved: a satellite / alert failure must not turn into a 500.
            try:
                self._load_live_telemetry(site.id, payload.geometry.coordinates)
            except (GEEClientError, ValueError, SQLAlchemyError) as exc:
                logger.warning("Site %s saved without satellite data: %s", site.id, exc)

        return self.get_monitored_site(site.id)

    def delete_session_sites(self, session_id: str | None) -> int:
        """
        Delete the parcels drawn in one browser session. Default parcels are never touched.
        :return: number of deleted sites (0 for a missing / malformed session id)
        """
        session = normalize_session_id(session_id)
        if session is None:
            return 0
        deleted = self.site_repo.delete_session_sites(session)
        if deleted:
            logger.info("Session ended: removed %d parcel(s).", len(deleted))
        return len(deleted)

    @staticmethod
    def _resolve_city(coordinates: list[list[list[float]]]) -> str:
        """
        City / locality of a drawn polygon, from its centre: Nominatim first, then the offline
        bounding boxes of the main hubs, then a generic fallback. Never raises.
        """
        ring = coordinates[0] if coordinates else []
        points = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
        if not points:
            return FALLBACK_CITY
        lon = sum(p[0] for p in points) / len(points)
        lat = sum(p[1] for p in points) / len(points)
        try:
            found = nominatim.reverse_geocode(lat, lon)
            name = found.get("locality") or found.get("county")
            if name:
                return str(name)[:80]
        except Exception as exc:  # network / parsing: fall back to offline bounds
            logger.info("Reverse geocoding unavailable for a new site: %s", exc)
        fallback = locate_from_bounds(lat, lon) or {}
        return str(fallback.get("locality") or fallback.get("county") or FALLBACK_CITY)[:80]

    def _load_live_telemetry(self, site_id: UUID, polygon_coords: list[list[list[float]]]) -> int:
        """
        Downloads the satellite history of a new site from Earth Engine, saves it and runs the alert engine.
        Recent year: Sentinel-2 NDVI and Sentinel-1 radar. History: Landsat summers from 2000.
        :param site_id: the id of the site that was just created
        :param polygon_coords: the polygon in GeoJSON format [[[lon, lat], ...]]
        :return: the number of snapshot rows saved
        """
        today = datetime.now(timezone.utc).date()
        bundle = fetch_full_site_telemetry(
            polygon_coords=polygon_coords,
            recent_start_date=(today - timedelta(days=LIVE_RECENT_DAYS)).isoformat(),
            recent_end_date=today.isoformat(),
            historical_start_year=2000,
            historical_end_year=today.year,
            include_historical=True,
        )
        rows = bundle_to_snapshot_rows(bundle)
        if not rows:
            return 0

        self.site_repo.upsert_snapshots(site_id, rows)
        orm_snapshots = self.site_repo.get_snapshots_for_site(site_id)
        if len(orm_snapshots) >= 2:
            self.site_repo.save_alert(evaluate_site_anomalies(site_id, orm_snapshots))
        return len(rows)

    def get_site_timeline(
        self,
        site_id: UUID | str,
        start_year: int = 2000,
        end_year: int | None = None,
        sensor: str | None = None,
    ) -> SiteTimelineResponse:
        """Return chronological multi-sensor observations for the 2000–Present Timeline Slider."""
        site_uuid = self._parse_site_id(site_id)
        site = self.site_repo.get_site_by_id(site_uuid)
        if site is None:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.")

        effective_end_year = end_year or datetime.now(timezone.utc).year
        if effective_end_year < start_year:
            raise ValueError("end_year must be greater than or equal to start_year.")
        start_dt = date(start_year, 1, 1)
        end_dt = date(effective_end_year, 12, 31)

        snapshots = self.site_repo.get_snapshots_for_site(
            site_uuid,
            start_date=start_dt,
            end_date=end_dt,
            sensor=sensor,
        )

        points: list[TimelinePoint] = []
        for snap in snapshots:
            obs_date = self._extract_date(snap)
            if obs_date is None:
                continue
            points.append(
                TimelinePoint(
                    observation_date=obs_date,
                    year=obs_date.year,
                    sensor=str(getattr(snap, "sensor", "UNKNOWN")),
                    # _first_present keeps real 0.0 values that an `a or b` chain would drop
                    ndvi=self._safe_float(self._first_present(snap, "ndvi_mean", "ndvi")),
                    sar_vv_db=self._safe_float(self._first_present(snap, "sar_vv_db", "vv_mean")),
                    sar_vh_db=self._safe_float(self._first_present(snap, "sar_vh_db", "vh_mean")),
                    lst_c=self._safe_float(self._first_present(snap, "lst_celsius", "lst_c")),
                    cloud_cover_pct=self._safe_float(
                        getattr(snap, "cloud_cover_pct", None)
                    ),
                )
            )

        points.sort(key=lambda p: p.observation_date)

        return SiteTimelineResponse(
            site_id=str(site.id),
            site_name=site.name,
            city=site.city,
            start_year=start_year,
            end_year=effective_end_year,
            total_points=len(points),
            points=points,
        )

    def get_multispectral_correlations(
        self, site_id: UUID | str
    ) -> SpectralCorrelationResponse:
        """Align optical NDVI and radar SAR backscatter by month/year and compute Pearson r."""
        site_uuid = self._parse_site_id(site_id)
        site = self.site_repo.get_site_by_id(site_uuid)
        if site is None:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.")

        snapshots = self.site_repo.get_snapshots_for_site(site_uuid)

        # Bucket observations by YYYY-MM so Sentinel-2 (optical) and Sentinel-1 (SAR) align cleanly
        buckets: dict[str, dict[str, Any]] = defaultdict(
            lambda: {
                "dates": [],
                "ndvi": [],
                "vv": [],
                "vh": [],
                "lst": [],
            }
        )

        for snap in snapshots:
            obs_date = self._extract_date(snap)
            if obs_date is None:
                continue
            period_key = f"{obs_date.year:04d}-{obs_date.month:02d}"
            buckets[period_key]["dates"].append(obs_date)

            ndvi = self._safe_float(self._first_present(snap, "ndvi_mean", "ndvi"))
            vv = self._safe_float(self._first_present(snap, "sar_vv_db", "vv_mean"))
            vh = self._safe_float(self._first_present(snap, "sar_vh_db", "vh_mean"))
            lst = self._safe_float(self._first_present(snap, "lst_celsius", "lst_c"))

            if ndvi is not None:
                buckets[period_key]["ndvi"].append(ndvi)
            if vv is not None:
                buckets[period_key]["vv"].append(vv)
            if vh is not None:
                buckets[period_key]["vh"].append(vh)
            if lst is not None:
                buckets[period_key]["lst"].append(lst)

        series: list[SpectralCorrelationPoint] = []
        paired_ndvi: list[float] = []
        paired_vv: list[float] = []

        for period_key in sorted(buckets.keys()):
            b = buckets[period_key]
            avg_ndvi = self._mean(b["ndvi"])
            avg_vv = self._mean(b["vv"])
            avg_vh = self._mean(b["vh"])
            avg_lst = self._mean(b["lst"])
            rep_date = min(b["dates"])

            if avg_ndvi is not None and avg_vv is not None:
                paired_ndvi.append(avg_ndvi)
                paired_vv.append(avg_vv)

            regime = self._classify_point_regime(avg_ndvi, avg_vv)
            series.append(
                SpectralCorrelationPoint(
                    period=period_key,
                    observation_date=rep_date,
                    ndvi=round(avg_ndvi, 4) if avg_ndvi is not None else None,
                    sar_vv_db=round(avg_vv, 3) if avg_vv is not None else None,
                    sar_vh_db=round(avg_vh, 3) if avg_vh is not None else None,
                    lst_c=round(avg_lst, 2) if avg_lst is not None else None,
                    regime_label=regime,
                )
            )

        pearson_r = self._compute_pearson(paired_ndvi, paired_vv)
        interpretation = self._interpret_correlation(pearson_r, len(paired_ndvi))

        return SpectralCorrelationResponse(
            site_id=str(site.id),
            site_name=site.name,
            pearson_ndvi_vs_vv=pearson_r,
            interpretation=interpretation,
            series=series,
        )

    def export_site_telemetry_csv(
        self, site_id: UUID | str
    ) -> tuple[str, str]:
        """Generate a raw telemetry CSV string and filename for Enterprise Analytics export."""
        timeline = self.get_site_timeline(site_id=site_id, start_year=2000)

        buffer = io.StringIO()
        writer = csv.writer(buffer)
        writer.writerow(
            [
                "site_id",
                "site_name",
                "city",
                "observation_date",
                "year",
                "sensor",
                "sensor_source",
                "ndvi",
                "sar_vv_db",
                "sar_vh_db",
                "lst_c",
                "cloud_cover_pct",
            ]
        )

        for pt in timeline.points:
            writer.writerow(
                [
                    timeline.site_id,
                    self._csv_safe_text(timeline.site_name),
                    self._csv_safe_text(timeline.city),
                    pt.observation_date.isoformat(),
                    pt.year,
                    self._csv_safe_text(pt.sensor),
                    self._sensor_source(pt.sensor),
                    pt.ndvi if pt.ndvi is not None else "",
                    pt.sar_vv_db if pt.sar_vv_db is not None else "",
                    pt.sar_vh_db if pt.sar_vh_db is not None else "",
                    pt.lst_c if pt.lst_c is not None else "",
                    pt.cloud_cover_pct if pt.cloud_cover_pct is not None else "",
                ]
            )

        # The name goes into the Content-Disposition header, which must be ASCII / latin-1 and
        # must not contain quotes: "Timișoara" or a '"' in the name would break the response.
        ascii_name = (
            unicodedata.normalize("NFKD", timeline.site_name)
            .encode("ascii", "ignore")
            .decode("ascii")
            .lower()
        )
        safe_slug = re.sub(r"[^a-z0-9]+", "_", ascii_name).strip("_") or "site"
        filename = f"geoground_{safe_slug}_telemetry.csv"
        return filename, buffer.getvalue()

    def _serialize_site_item(self, site: Any) -> SiteListItemResponse:
        """Convert ORM MonitoredSite + eager-loaded alert into Pydantic response."""
        raw_geom = (
            getattr(site, "boundary", None)
            or getattr(site, "geometry", None)
            or getattr(site, "geom", None)
        )
        if isinstance(raw_geom, dict):
            geojson = raw_geom
        elif raw_geom is not None:
            geojson = wkb_element_to_geojson(raw_geom)
        else:
            geojson = {"type": "Polygon", "coordinates": []}

        latest_alert = getattr(site, "latest_alert", None)
        if latest_alert is None:
            alerts = getattr(site, "alerts", None) or []
            latest_alert = alerts[0] if alerts else None

        meta = getattr(site, "metadata_json", None) or {}
        cat = getattr(site, "category", None)
        sector = (
            getattr(site, "sector_type", None)
            or meta.get("sector")
            or (cat.value if hasattr(cat, "value") else str(cat) if cat else None)
        )

        severity_val = getattr(latest_alert, "severity", "GREEN") if latest_alert else "GREEN"
        if hasattr(severity_val, "value"):
            severity_val = severity_val.value
        if severity_val not in ("GREEN", "AMBER"):
            severity_val = "GREEN"

        alert_schema = AlertSummarySchema(
            signal_type=getattr(latest_alert, "signal_type", "BASELINE_STABLE")
            if latest_alert
            else "BASELINE_STABLE",
            severity=severity_val,
            confidence_score=min(
                max(self._safe_float(getattr(latest_alert, "confidence_score", 0.0)) or 0.0, 0.0),
                1.0,
            ),
            ndvi_baseline=self._safe_float(getattr(latest_alert, "ndvi_baseline", None)),
            ndvi_current=self._safe_float(getattr(latest_alert, "ndvi_current", None)),
            # Absolute NDVI delta only: the stored ndvi_delta_pct is a percentage (e.g. -42.0)
            # and must not be shown as an NDVI index delta.
            ndvi_delta=self._safe_float(getattr(latest_alert, "ndvi_delta", None)),
            sar_vv_delta_db=self._safe_float(
                self._first_present(latest_alert, "sar_vv_delta_db", "vv_delta_db")
            ),
            sar_vh_delta_db=self._safe_float(
                self._first_present(latest_alert, "sar_vh_delta_db", "vh_delta_db")
            ),
            lst_current_c=self._safe_float(getattr(latest_alert, "lst_current_c", None)),
            lst_delta_c=self._safe_float(getattr(latest_alert, "lst_delta_c", None)),
            observation_window=getattr(latest_alert, "observation_window", None),
            evaluated_at=getattr(latest_alert, "detected_at", None)
            or getattr(latest_alert, "created_at", None),
            change_duration_days=getattr(latest_alert, "change_duration_days", None),
            confirmed_by_radar=getattr(latest_alert, "confirmed_by_radar", None),
            winter_uncertain=getattr(latest_alert, "winter_uncertain", None),
        )

        return SiteListItemResponse(
            id=str(site.id),
            name=site.name,
            city=site.city,
            sector_type=sector,
            area_hectares=self._safe_float(getattr(site, "area_hectares", None)),
            geometry=geojson,
            latest_alert=alert_schema,
            created_at=getattr(site, "created_at", None),
            color=color if isinstance(color := getattr(site, "color", None), str) else None,
            is_default=not isinstance(getattr(site, "session_id", None), str),
        )

    @staticmethod
    def _parse_site_id(site_id: UUID | str) -> UUID:
        """A malformed id cannot match any site: report it as "not found" instead of a 500."""
        try:
            return UUID(str(site_id))
        except (ValueError, TypeError, AttributeError) as exc:
            raise SiteNotFoundError(f"Monitored site '{site_id}' was not found.") from exc

    @staticmethod
    def _first_present(obj: Any, *names: str) -> Any:
        """Return the first attribute that is not None (a real 0.0 is kept)."""
        if obj is None:
            return None
        for name in names:
            value = getattr(obj, name, None)
            if value is not None:
                return value
        return None

    @staticmethod
    def _sensor_source(sensor: Any) -> str:
        """Earth Engine dataset attribution for one telemetry row (CSV `sensor_source` column)."""
        name = str(sensor or "").upper().replace("_", "-")
        if "SENTINEL-1" in name:
            return "Sentinel-1 COPERNICUS/S1_GRD (10 m C-band SAR)"
        if "SENTINEL-2" in name:
            return "Sentinel-2 COPERNICUS/S2_SR_HARMONIZED (10 m optical)"
        if "LANDSAT" in name:
            return "Landsat 7/8/9 LANDSAT/C02/T1_L2 (30 m optical + thermal)"
        return ""

    @staticmethod
    def _csv_safe_text(value: Any) -> str:
        """Neutralise spreadsheet formula injection (=, +, -, @ at the start of a text cell)."""
        text = "" if value is None else str(value)
        if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
            return "'" + text
        return text

    @staticmethod
    def _resolve_site_category(sector_type: str | None) -> SiteCategory | str:
        if sector_type:
            upper = sector_type.upper().replace("_", " ")
            for member in SiteCategory:
                name = member.name.replace("_", " ")
                if name in upper or upper in name:
                    return member
        return next(iter(SiteCategory))

    @staticmethod
    def _extract_date(snap: Any) -> date | None:
        val = getattr(snap, "observation_date", None) or getattr(snap, "date", None)
        if isinstance(val, datetime):
            return val.date()
        if isinstance(val, date):
            return val
        return None

    @staticmethod
    def _safe_float(value: Any) -> float | None:
        """
        Convert a value to a finite float.
        :param value: the raw value (number, numeric string, None)
        :return: the float, or None when missing, not numeric, NaN or infinite
        """
        if value is None:
            return None
        try:
            number = float(value)
        except (TypeError, ValueError):
            return None
        return number if math.isfinite(number) else None

    @staticmethod
    def _mean(values: list[float]) -> float | None:
        """
        Return the mean of a list of values.
        :param values: the list of values
        :return: the mean value, or None if the list is empty
        """
        return sum(values) / len(values) if values else None

    @staticmethod
    def _classify_point_regime(ndvi: float | None, vv: float | None) -> str:
        """
        Classify the spectral regime of a given point based on its NDVI and SAR VV.
        :param ndvi: the NDVI value at the point
        :param vv: the SAR VV value at the point
        :return: the spectral regime label (e.g. "VEGETATED_BASELINE", "STRUCTURAL_BUILDUP")
        """
        if ndvi is None:
            # Without optical data the period cannot be called "vegetated".
            return "INSUFFICIENT_DATA"
        if ndvi < 0.30:
            if vv is not None and vv > -9.5:
                return "STRUCTURAL_BUILDUP"
            return "EXPOSED_SOIL_OR_PAVED"
        return "VEGETATED_BASELINE"

    @staticmethod
    def _compute_pearson(xs: list[float], ys: list[float]) -> float | None:
        """
        Compute the Pearson correlation coefficient between two sets of paired observations.
        :param xs: the first set of paired observations
        :param ys: the second set of paired observations
        :return: the Pearson correlation coefficient, or None if insufficient observations
        """
        n = len(xs)
        if n < 3 or len(ys) != n:
            return None
        if not all(math.isfinite(v) for v in (*xs, *ys)):
            return None
        mean_x = sum(xs) / n
        mean_y = sum(ys) / n
        num = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys))
        den_x = sum((x - mean_x) ** 2 for x in xs)
        den_y = sum((y - mean_y) ** 2 for y in ys)
        denom = math.sqrt(den_x * den_y)
        # A (near-)constant series has no defined correlation; float noise must not yield r = +/-1.
        if denom <= 1e-12:
            return None
        # Rounding errors can push |r| slightly above 1.
        return round(max(-1.0, min(1.0, num / denom)), 4)

    @staticmethod
    def _interpret_correlation(pearson_r: float | None, sample_count: int) -> str:
        """
        Return a human-readable interpretation of the Pearson correlation coefficient.
        :param pearson_r: the Pearson correlation coefficient, or None if insufficient observations
        :param sample_count: the number of overlapping periods (e.g. 12 months)
        :return: a human-readable string describing the correlation
        """
        if pearson_r is None:
            return (
                f"Insufficient paired optical/SAR observations ({sample_count} overlapping periods) "
                "to establish a statistically valid correlation."
            )
        if pearson_r <= -0.5:
            return (
                f"Strong inverse correlation (r = {pearson_r:+.2f}): declining vegetation (NDVI) "
                "coincides with rising radar backscatter (SAR VV), characteristic of active construction."
            )
        if pearson_r >= 0.5:
            return (
                f"Positive correlation (r = {pearson_r:+.2f}): optical and radar signals co-vary "
                "with seasonal surface moisture rather than structural conversion."
            )
        return (
            f"Weak or decoupled spectral relationship (r = {pearson_r:+.2f}): surface structure "
            "and vegetation canopy are evolving independently."
        )