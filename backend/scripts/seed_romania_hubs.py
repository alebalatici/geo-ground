import argparse
from datetime import date, datetime, timedelta, timezone
import logging
from pathlib import Path
import sys
from typing import Any

from app.db.session import SessionLocal, init_db
from app.integrations.gee.aggregator import bundle_to_snapshot_rows, fetch_full_site_telemetry
from app.integrations.gee.validator import validate_romania_polygon
from app.models.spatial import AlertSeverity, SiteAlert, SiteCategory
from app.repositories.site_repository import SiteRepository
from app.services.alert_engine import evaluate_site_anomalies
from scripts.sites_geojson import SitesFileError, load_sites_geojson

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")
logger = logging.getLogger(__name__)


def _box_polygon(min_lon: float, min_lat: float, max_lon: float, max_lat: float) -> dict[str, Any]:
    """
    Construct a closed counter-clockwise GeoJSON Polygon in EPSG:4326.
    :param min_lon: minimum longitude
    :param min_lat: minimum latitude
    :param max_lon: maximum longitude
    :param max_lat: maximum latitude
    :return: GeoJSON Polygon
    """
    return {
        "type": "Polygon",
        "coordinates": [
            [
                [min_lon, min_lat],
                [max_lon, min_lat],
                [max_lon, max_lat],
                [min_lon, max_lat],
                [min_lon, min_lat],
            ]
        ],
    }


def _resolve_category(preferred_names: list[str]) -> SiteCategory | str:
    """
    Safely resolve a SiteCategory enum member regardless of exact enum naming.
    :param preferred_names: list of preferred names to match
    :return: SiteCategory enum member
    """
    members = {m.name.upper(): m for m in SiteCategory}
    for name in preferred_names:
        if name.upper() in members:
            return members[name.upper()]
    return next(iter(SiteCategory))


ROMANIA_DEMO_HUBS: list[dict[str, Any]] = [
    {
        "name": "Tetarom III Industrial & Logistics Corridor (Jucu)",
        "city": "Cluj-Napoca",
        "category": _resolve_category(["INDUSTRIAL"]),
        "geometry": _box_polygon(23.7810, 46.8420, 23.7865, 46.8460),
        "profile": "STRUCTURAL_EXPANSION",
        "metadata": {"sector": "Industrial & Logistics", "est_eur_sqm": 85},
    },
    {
        "name": "Lomb / Cluj Innovation Park North Expansion",
        "city": "Cluj-Napoca",
        "category": _resolve_category(["OFFICE_HUB"]),
        "geometry": _box_polygon(23.5650, 46.8100, 23.5698, 46.8135),
        "profile": "CONVERSION_ACTIVE",
        "metadata": {"sector": "Mixed-Use & Tech Campus", "est_eur_sqm": 140},
    },
    {
        "name": "Florești West Retail & Warehousing Zone",
        "city": "Cluj-Napoca",
        "category": _resolve_category(["RETAIL_PARK"]),
        "geometry": _box_polygon(23.4820, 46.7445, 23.4862, 46.7475),
        "profile": "LAND_CLEARING",
        "metadata": {"sector": "Retail Park", "est_eur_sqm": 115},
    },
    {
        "name": "Pipera Nord Commercial & Logistics Hub",
        "city": "Bucharest",
        "category": _resolve_category(["RETAIL_PARK"]),
        "geometry": _box_polygon(26.1190, 44.5005, 26.1238, 44.5038),
        "profile": "CONVERSION_ACTIVE",
        "metadata": {"sector": "Commercial & Retail", "est_eur_sqm": 260},
    },
    {
        "name": "A1 West Logistics Park (Chiajna Corridor)",
        "city": "Bucharest",
        "category": _resolve_category(["LOGISTICS"]),
        "geometry": _box_polygon(25.9510, 44.4530, 25.9570, 44.4570),
        "profile": "BASELINE_STABLE",
        "metadata": {"sector": "Industrial & Logistics", "est_eur_sqm": 110},
    },
    {
        "name": "Dumbrăvița / Giarmata Airport Logistics Hub",
        "city": "Timișoara",
        "category": _resolve_category(["LOGISTICS"]),
        "geometry": _box_polygon(21.2720, 45.8030, 21.2772, 45.8068),
        "profile": "STRUCTURAL_EXPANSION",
        "metadata": {"sector": "Industrial & Logistics", "est_eur_sqm": 78},
    },
    {
        "name": "Calea Șagului South Retail & Distribution Park",
        "city": "Timișoara",
        "category": _resolve_category(["RETAIL_PARK"]),
        "geometry": _box_polygon(21.1920, 45.7105, 21.1965, 45.7138),
        "profile": "BASELINE_STABLE",
        "metadata": {"sector": "Retail Park", "est_eur_sqm": 95},
    },
]

# Areas are measured from the polygons, so they always match the map and the valuation.
for _hub in ROMANIA_DEMO_HUBS:
    _hub["area_hectares"] = validate_romania_polygon(_hub["geometry"]["coordinates"])["area_hectares"]


def build_calibrated_archive(profile: str) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Generate a realistic 2000–2026 multi-sensor archive + alert matching the hub's activity profile.
    :param profile: the hub's activity profile
    :return: a tuple of (snapshots, alert_data)
    """
    snapshots: list[dict[str, Any]] = []

    # 1. Historical Landsat summer archive (2000–2015)
    for year in range(2000, 2016, 3):
        snapshots.append(
            {
                "observation_date": date(year, 7, 15),
                "sensor": "LANDSAT",
                "ndvi_mean": 0.66 if profile != "BASELINE_STABLE" else 0.28,
                "sar_vv_db": None,
                "sar_vh_db": None,
                "lst_celsius": 27.4 if profile != "BASELINE_STABLE" else 31.0,
                "valid_pixel_ratio": 0.95,
            }
        )

    # 2. Modern Sentinel-2 + Sentinel-1 era (2018–2026)
    modern_years = [2018, 2020, 2022, 2024, 2025, 2026]
    for year in modern_years:
        is_recent = year >= 2025

        if profile == "CONVERSION_ACTIVE":
            ndvi = 0.21 if is_recent else 0.63
            vv = -7.8 if is_recent else -11.4
            vh = -13.9 if is_recent else -17.2
            lst = 32.1 if is_recent else 28.2
        elif profile == "LAND_CLEARING":
            ndvi = 0.23 if is_recent else 0.65
            vv = -10.9 if is_recent else -11.3
            vh = -16.8 if is_recent else -17.1
            lst = 31.4 if is_recent else 27.9
        elif profile == "STRUCTURAL_EXPANSION":
            ndvi = 0.29 if is_recent else 0.34
            vv = -7.2 if is_recent else -10.5
            vh = -13.1 if is_recent else -16.4
            lst = 33.0 if is_recent else 30.8
        else:  # BASELINE_STABLE
            ndvi = 0.27
            vv = -8.4
            vh = -14.5
            lst = 31.2

        snapshots.append(
            {
                "observation_date": date(year, 8, 10),
                "sensor": "SENTINEL-2",
                "ndvi_mean": ndvi,
                "sar_vv_db": None,
                "sar_vh_db": None,
                "lst_celsius": lst,
                "valid_pixel_ratio": 0.97,
            }
        )
        snapshots.append(
            {
                "observation_date": date(year, 8, 12),
                "sensor": "SENTINEL-1",
                "ndvi_mean": None,
                "sar_vv_db": vv,
                "sar_vh_db": vh,
                "lst_celsius": None,
                "valid_pixel_ratio": 1.0,
            }
        )

    alert_map: dict[str, dict[str, Any]] = {
        "CONVERSION_ACTIVE": {
            "signal_type": "CONVERSION_ACTIVE",
            "severity": AlertSeverity.AMBER,
            "confidence_score": 0.93,
            "ndvi_delta_pct": -67.19,
            "sar_vv_delta_db": 3.6,
            "change_duration_days": 150,
            "confirmed_by_radar": True,
            "winter_uncertain": False,
        },
        "LAND_CLEARING": {
            "signal_type": "LAND_CLEARING",
            "severity": AlertSeverity.GREEN,
            "confidence_score": 0.89,
            "ndvi_delta_pct": -64.62,
            "sar_vv_delta_db": 0.4,
            "change_duration_days": 120,
            "confirmed_by_radar": False,
            "winter_uncertain": False,
        },
        "STRUCTURAL_EXPANSION": {
            "signal_type": "STRUCTURAL_EXPANSION",
            "severity": AlertSeverity.AMBER,
            "confidence_score": 0.91,
            "ndvi_delta_pct": -14.71,
            "sar_vv_delta_db": 3.3,
            "change_duration_days": 180,
            "confirmed_by_radar": True,
            "winter_uncertain": False,
        },
        "BASELINE_STABLE": {
            "signal_type": "BASELINE_STABLE",
            "severity": AlertSeverity.GREEN,
            "confidence_score": 0.95,
            "ndvi_delta_pct": -3.57,
            "sar_vv_delta_db": 0.1,
            "change_duration_days": 0,
            "confirmed_by_radar": False,
            "winter_uncertain": False,
        },
    }

    return snapshots, alert_map[profile]


DEFAULT_SITES_FILE = Path(__file__).resolve().parent.parent / "data" / "sites.geojson"


def hubs_from_sites_file(path: str | Path) -> list[dict[str, Any]]:
    """
    Load real sites from a GeoJSON file and convert them into
    the same hub dicts as ROMANIA_DEMO_HUBS.
    :param path: path to a GeoJSON FeatureCollection (see scripts/sites_geojson.py)
    :return: list of hub dicts ready for seed_romania_hubs
    """
    hubs = []
    for site in load_sites_geojson(path):
        site = dict(site)
        site["category"] = _resolve_category([site.pop("category_name"), "INDUSTRIAL"])
        hubs.append(site)
    return hubs


def _demo_alert(site_id: Any, alert_data: dict[str, Any]) -> SiteAlert:
    """Build the calibrated alert row that matches a hub's demo archive."""
    return SiteAlert(
        site_id=site_id,
        severity=alert_data["severity"],
        signal_type=alert_data["signal_type"],
        ndvi_delta_pct=alert_data["ndvi_delta_pct"],
        sar_vv_delta_db=alert_data["sar_vv_delta_db"],
        confidence_score=alert_data["confidence_score"],
        change_duration_days=alert_data["change_duration_days"],
        confirmed_by_radar=alert_data["confirmed_by_radar"],
        winter_uncertain=alert_data["winter_uncertain"],
    )


def seed_romania_hubs(
    use_live_gee: bool = False,
    hubs: list[dict[str, Any]] | None = None,
) -> int:
    """
    Insert Romanian hubs if not already present. Returns count of newly created sites.
    :param use_live_gee: if True, fetch live GEE telemetry instead of calibrated demo archives
    :param hubs: sites to insert; defaults to the built-in ROMANIA_DEMO_HUBS
    :return: count of newly created sites
    """
    hubs = ROMANIA_DEMO_HUBS if hubs is None else hubs
    init_db()
    with SessionLocal() as db:
        repo = SiteRepository(db=db)
        created_count = 0

        existing_sites = repo.list_sites()
        existing_by_name = {s.name: s for s in existing_sites}

        for hub in hubs:
            polygon_coords = hub["geometry"]["coordinates"]
            validate_romania_polygon(polygon_coords)
            area_hectares = hub["area_hectares"]

            existing = existing_by_name.get(hub["name"])
            if existing is not None:
                # Older seeds stored hand-typed areas that did not match the polygon.
                if abs(existing.area_hectares - area_hectares) > 0.005:
                    existing.area_hectares = area_hectares
                    db.commit()
                    logger.info("Corrected the area of %s to %.2f ha.", hub["name"], area_hectares)
                logger.info("Skipping existing hub: %s", hub["name"])
                continue

            created_count += 1

            site = repo.create_site(
                name=hub["name"],
                city=hub["city"],
                category=hub["category"],
                area_hectares=area_hectares,
                geojson_boundary=hub["geometry"],
                # default_seed + session_id=None mark the official parcels: the startup purge
                # (app/services/site_cleanup.py) never removes them.
                metadata_json={**(hub.get("metadata") or {}), "default_seed": True},
                session_id=None,
            )

            if not use_live_gee:
                snapshots, alert_data = build_calibrated_archive(hub["profile"])
                repo.upsert_snapshots(site.id, snapshots)
                repo.save_alert(_demo_alert(site.id, alert_data))
                logger.info("Seeded %s with %d calibrated snapshots.", hub["name"], len(snapshots))
            else:
                logger.info("Fetching live GEE telemetry for %s...", hub["name"])
                today = datetime.now(timezone.utc).date()
                bundle = fetch_full_site_telemetry(
                    polygon_coords=polygon_coords,
                    recent_start_date=(today - timedelta(days=365)).isoformat(),
                    recent_end_date=today.isoformat(),
                    historical_start_year=2000,
                    historical_end_year=today.year,
                    include_historical=True,
                )
                snapshots = bundle_to_snapshot_rows(bundle)

                if snapshots:
                    repo.upsert_snapshots(site.id, snapshots)
                    orm_snapshots = repo.get_snapshots_for_site(site.id)
                    alert_obj = evaluate_site_anomalies(site.id, orm_snapshots)
                    repo.save_alert(alert_obj)

        return created_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Seed GeoGround with monitored sites.")
    parser.add_argument(
        "--sites-file",
        default=None,
        help=f"GeoJSON FeatureCollection of real sites (e.g. {DEFAULT_SITES_FILE}). "
        "Without it, the built-in demo hubs are used.",
    )
    parser.add_argument(
        "--live-gee",
        action="store_true",
        help="Fetch live Earth Engine telemetry instead of calibrated demo archives.",
    )
    parser.add_argument(
        "--check-only",
        action="store_true",
        help="Only validate the sites file and print a summary; do not touch the database.",
    )
    args = parser.parse_args(argv)

    hubs = None
    if args.sites_file:
        try:
            hubs = hubs_from_sites_file(args.sites_file)
        except SitesFileError as exc:
            logger.error("%s", exc)
            return 1
        logger.info("Loaded %d valid site(s) from %s", len(hubs), args.sites_file)

    if args.check_only:
        for hub in hubs or ROMANIA_DEMO_HUBS:
            logger.info(
                "OK  %-55s %-14s %7.2f ha  %s",
                hub["name"], hub["city"], hub["area_hectares"], hub["profile"],
            )
        return 0

    created = seed_romania_hubs(use_live_gee=args.live_gee, hubs=hubs)
    logger.info("Done: %d new site(s) created.", created)
    return 0


if __name__ == "__main__":
    sys.exit(main())
