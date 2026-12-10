from datetime import date, datetime
import math
from typing import Sequence, Any
import uuid

from sqlalchemy import delete, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session, selectinload

from app.models.geometry_utils import geojson_polygon_to_wkt_element
from app.models.spatial import (
    MonitoredSite,
    SatelliteSnapshot,
    SiteAlert,
    SiteCategory
)

SNAPSHOT_FLOAT_FIELDS = (
    "ndvi_mean",
    "ndvi_std",
    "lst_celsius",
    "sar_vv_db",
    "sar_vh_db",
    "valid_pixel_ratio",
)


def _finite_or_none(value: Any) -> float | None:
    """NaN / +-Inf cannot be stored meaningfully (and break JSON responses): store NULL instead."""
    if value is None:
        return None
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _escape_like(value: str) -> str:
    """Escape LIKE/ILIKE wildcards so user input is matched literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


class SiteRepository:
    """
    Data-access layer encapsulating all PostgreSQL + PostGIS queries.
    """
    def __init__(self, db: Session) -> None:
        """
        Initialize the repository with an active SQLAlchemy database session.
        :param db: the SQLAlchemy database session used to execute database operations.
        """
        self.db = db

    def create_site(self, *, name: str, city: str, category: SiteCategory,
                    area_hectares: float, geojson_boundary: dict, metadata_json: dict | None = None,
                    session_id: str | None = None, color: str | None = None) -> MonitoredSite:
        """
        Create and persist a new monitored site with its spatial boundary.
        Converts the input GeoJSON polygon into a PostGIS-compatiblw WKT element
        using SRID 4326 (WGS 84 - Word Geodetic System 1984) before committing the record to the database.
        :param name: human-readable name of the site
        :param city: city name where the site is located
        :param category: classification of the site (e.g. industrial, logistics, etc.)
        :param area_hectares: surface area of the site in hectares
        :param geojson_boundary: GeoJSON polygon defining the site's boundary
        :param metadata_json: optional metadata associated with the site (e.g. estimated Euro/sqm, zoning notes)
        :param session_id: browser session that drew the site; None for official default parcels
        :param color: polygon colour (#RRGGBB) chosen by the user
        :return: the newly created MonitoredSite object
        """
        wkt_boundary = geojson_polygon_to_wkt_element(geojson_boundary, srid=4326)
        site = MonitoredSite(
            name=name,
            city=city,
            category=category,
            area_hectares=area_hectares,
            boundary=wkt_boundary,
            # The column is NOT NULL: an explicit None would bypass the Python-side default.
            metadata_json=metadata_json or {},
            session_id=session_id,
            color=color,
        )
        self.db.add(site)
        self._commit()
        self.db.refresh(site)
        return site

    def _commit(self) -> None:
        """Commit the current transaction, rolling back on failure so the session stays usable."""
        try:
            self.db.commit()
        except SQLAlchemyError:
            self.db.rollback()
            raise

    def get_site_by_id(self, site_id: uuid.UUID) -> MonitoredSite | None:
        """
        Retrieve a single monitored site by its UUID, including its associated snapshots and alerts.
        Eagerly loads the snapshots and alerts to avoid additional database queries.
        :param site_id: the unique identifier of the site
        :return: the matching MonitoredSite instance, or None if not found
        """
        stmt = (
            select(MonitoredSite)
            .options(
                selectinload(MonitoredSite.snapshots),
                selectinload(MonitoredSite.alerts),
            )
            .where(MonitoredSite.id == site_id)
        )
        return self.db.scalars(stmt).first()

    def list_sites(self, city: str | None = None, session_id: str | None = None,
                   all_sessions: bool = False) -> Sequence[MonitoredSite]:
        """
        List monitored sites, optionally filtered by city.
        By default only the official parcels (session_id IS NULL) plus the parcels of `session_id`
        are returned, so parcels drawn in other browser sessions never leak.
        Eagerly loads the alerts for each site and orders the results from newest to oldest.
        :param city: optional city name for case-insensitive filtering
        :param session_id: the caller's browser session; None returns only the default parcels
        :param all_sessions: True returns every site (internal use: seeding, maintenance)
        :return: a sequence of MonitoredSite instances matching the filter criteria
        """
        stmt = (
            select(MonitoredSite)
            .options(selectinload(MonitoredSite.alerts))
        )
        if not all_sessions:
            if session_id:
                stmt = stmt.where(or_(MonitoredSite.session_id.is_(None), MonitoredSite.session_id == session_id))
            else:
                stmt = stmt.where(MonitoredSite.session_id.is_(None))
        if city:
            stmt = stmt.where(MonitoredSite.city.ilike(_escape_like(city.strip()), escape="\\"))
        stmt = stmt.order_by(MonitoredSite.created_at.desc())
        return self.db.scalars(stmt).all()

    def delete_session_sites(self, session_id: str) -> list[tuple[uuid.UUID, str]]:
        """
        Delete every parcel drawn in one browser session (never a default parcel).
        Snapshots and alerts go with them (ON DELETE CASCADE).
        :return: (id, name) of each deleted site
        """
        return self._delete_where(MonitoredSite.session_id == session_id)

    def delete_session_sites_created_before(self, cutoff: datetime) -> list[tuple[uuid.UUID, str]]:
        """
        Delete session parcels older than `cutoff` (safety net for sessions that never said goodbye).
        :return: (id, name) of each deleted site
        """
        return self._delete_where(
            MonitoredSite.session_id.is_not(None), MonitoredSite.created_at < cutoff
        )

    def list_unscoped_sites(self) -> Sequence[MonitoredSite]:
        """All sites without a session (the default parcels plus any legacy test parcel)."""
        stmt = select(MonitoredSite).where(MonitoredSite.session_id.is_(None)).order_by(MonitoredSite.name)
        return self.db.scalars(stmt).all()

    def delete_sites_by_ids(self, site_ids: list[uuid.UUID]) -> list[tuple[uuid.UUID, str]]:
        """Delete the given sites. :return: (id, name) of each deleted site"""
        if not site_ids:
            return []
        return self._delete_where(MonitoredSite.id.in_(site_ids))

    def _delete_where(self, *conditions: Any) -> list[tuple[uuid.UUID, str]]:
        stmt = delete(MonitoredSite).where(*conditions).returning(MonitoredSite.id, MonitoredSite.name)
        try:
            rows = [(row[0], row[1]) for row in self.db.execute(stmt)]
        except SQLAlchemyError:
            self.db.rollback()
            raise
        self._commit()
        return rows

    def upsert_snapshots(self, site_id: uuid.UUID, snapshot_data: list[dict],) -> int:
        """
        Idempotently insert or update satellite telemetry rows for a given site.
        Uses PostgreSQL's ON CONFLICT DO UPDATE against the 'uq_site_sensor_date' unique constraint
        to overwrite metrics if a record with the same site, sensor, and observation date already exists.
        :param site_id: the unique identifier of the site
        :param snapshot_data: a list of dictionaries containing telemetry metrics
        (e. g., sensor, observation_date, ndvi_mean, lst_celsius).
        :return: the total number of snapshot rows processed (inserted or updated)
        """
        if not snapshot_data:
            return 0

        # PostgreSQL rejects an INSERT ... ON CONFLICT DO UPDATE that touches the same row twice
        # ("command cannot affect row a second time"), so duplicates inside the batch are
        # collapsed first (last one wins).
        deduped: dict[tuple[str, date], dict[str, Any]] = {}
        for item in snapshot_data:
            row = {
                "id": uuid.uuid4(),
                "site_id": site_id,
                "sensor": item["sensor"],
                "observation_date": item["observation_date"],
                "raw_payload": item.get("raw_payload") or {},
            }
            for field in SNAPSHOT_FLOAT_FIELDS:
                row[field] = _finite_or_none(item.get(field))
            deduped[(row["sensor"], row["observation_date"])] = row
        rows = list(deduped.values())

        stmt = pg_insert(SatelliteSnapshot).values(rows)
        stmt = stmt.on_conflict_do_update(
            constraint="uq_site_sensor_date",
            set_={
                "ndvi_mean": stmt.excluded.ndvi_mean,
                "ndvi_std": stmt.excluded.ndvi_std,
                "lst_celsius": stmt.excluded.lst_celsius,
                "sar_vv_db": stmt.excluded.sar_vv_db,
                "sar_vh_db": stmt.excluded.sar_vh_db,
                "valid_pixel_ratio": stmt.excluded.valid_pixel_ratio,
                "raw_payload": stmt.excluded.raw_payload,
            },
        )

        try:
            self.db.execute(stmt)
        except SQLAlchemyError:
            self.db.rollback()
            raise
        self._commit()
        return len(rows)

    def get_snapshots_for_site(self, site_id: uuid.UUID,
                               start_date: date | None = None, end_date: date | None = None,
                               sensor: str | None = None,) -> Sequence[SatelliteSnapshot]:
        """
        Fetch time-series satellite snapshots for a specific site within an optional date range.
        Results are ordered chronologically by observation date (ascending).
        :param site_id: the UUID of the monitored site
        :param start_date: optional inclusive start date for filtering
        :param end_date: optional inclusive end date for filtering
        :param sensor: optional sensor identifier filter (e.g., 'Sentinel-2')
        :return: a sequence of SatelliteSnapshot records matching the query filters
        """
        stmt = select(SatelliteSnapshot).where(SatelliteSnapshot.site_id == site_id)
        if sensor:
            stmt = stmt.where(SatelliteSnapshot.sensor == sensor)
        if start_date:
            stmt = stmt.where(SatelliteSnapshot.observation_date >= start_date)
        if end_date:
            stmt = stmt.where(SatelliteSnapshot.observation_date <= end_date)
        stmt = stmt.order_by(SatelliteSnapshot.observation_date.asc())
        return self.db.scalars(stmt).all()

    def save_alert(self, alert: SiteAlert) -> SiteAlert:
        """
        Persist a new site alert to the database.
        :param alert: the SiteAlert ORM instance to be saved.
        :return: the persisted and refreshed SiteAlert instance.
        """
        self.db.add(alert)
        self._commit()
        self.db.refresh(alert)
        return alert

    def get_latest_alert(self, site_id: uuid.UUID) -> SiteAlert | None:
        """
        Retrieve the most recently detected alert for a given site.
        :param site_id: the UUID of the monitored site.
        :return: the latest SiteAlert instance, or None if the site has no alerts.
        """
        stmt = (
            select(SiteAlert)
            .where(SiteAlert.site_id == site_id)
            .order_by(SiteAlert.detected_at.desc())
            .limit(1)
        )

        return self.db.scalar(stmt)