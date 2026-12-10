"""
Removes parcels that should not stay in the database:
- legacy test parcels saved before parcels were session-scoped (session_id IS NULL but not an
  official default seed);
- session parcels whose browser session ended without telling the server (older than 24 h).
Both run on application startup (see app/main.py); the legacy purge can also be run by hand,
with a dry run first: `python -m scripts.purge_test_sites`.
"""

from datetime import datetime, timedelta, timezone
import json
import logging
from pathlib import Path
from typing import Any

from app.db.session import SessionLocal
from app.repositories.site_repository import SiteRepository

logger = logging.getLogger(__name__)

STALE_SESSION_HOURS = 24
DEFAULT_SITES_FILE = Path(__file__).resolve().parents[2] / "data" / "sites.geojson"


def default_site_names() -> set[str]:
    """Names of the official parcels: the built-in hubs plus data/sites.geojson."""
    # Imported here so the seeding script is loaded only when it is needed.
    from scripts.seed_romania_hubs import ROMANIA_DEMO_HUBS

    names = {hub["name"] for hub in ROMANIA_DEMO_HUBS}
    try:
        features = json.loads(DEFAULT_SITES_FILE.read_text(encoding="utf-8")).get("features", [])
        names.update(
            str(f["properties"]["name"]).strip()
            for f in features
            if isinstance(f, dict) and (f.get("properties") or {}).get("name")
        )
    except (OSError, ValueError, AttributeError) as exc:
        logger.warning("Could not read %s for default site names: %s", DEFAULT_SITES_FILE, exc)
    return names


def _is_default(site: Any, names: set[str]) -> bool:
    meta = getattr(site, "metadata_json", None) or {}
    return site.name in names or bool(meta.get("default_seed"))


def find_legacy_test_sites(repo: SiteRepository) -> list[Any]:
    """Sites without a session that are not official default parcels."""
    names = default_site_names()
    return [site for site in repo.list_unscoped_sites() if not _is_default(site, names)]


def purge_legacy_test_sites(dry_run: bool = False) -> list[tuple[Any, str]]:
    """
    Delete (or with dry_run only list) the legacy test parcels. Each one is logged by name.
    :return: (id, name) of every site that was (or would be) deleted
    """
    with SessionLocal() as db:
        repo = SiteRepository(db=db)
        targets = [(site.id, site.name) for site in find_legacy_test_sites(repo)]
        for site_id, name in targets:
            logger.info("%s legacy test parcel %r (%s)", "Would delete" if dry_run else "Deleting", name, site_id)
        if dry_run or not targets:
            return targets
        return repo.delete_sites_by_ids([site_id for site_id, _ in targets])


def purge_stale_session_sites(max_age_hours: int = STALE_SESSION_HOURS) -> int:
    """Delete session parcels created more than `max_age_hours` ago. :return: count deleted"""
    cutoff = datetime.now(timezone.utc) - timedelta(hours=max_age_hours)
    with SessionLocal() as db:
        deleted = SiteRepository(db=db).delete_session_sites_created_before(cutoff)
    if deleted:
        logger.info("Removed %d session parcel(s) older than %d h.", len(deleted), max_age_hours)
    return len(deleted)
