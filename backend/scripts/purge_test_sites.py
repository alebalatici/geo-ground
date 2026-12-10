"""
List, then optionally delete, the legacy test parcels (no session, not an official default seed).

    python -m scripts.purge_test_sites          # dry run: only lists what would be deleted
    python -m scripts.purge_test_sites --apply  # deletes them

The same purge also runs on application startup when PURGE_LEGACY_TEST_SITES is true.
"""

import argparse
import logging

from app.services.site_cleanup import purge_legacy_test_sites

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--apply", action="store_true", help="delete the parcels instead of only listing them")
    args = parser.parse_args(argv)

    rows = purge_legacy_test_sites(dry_run=not args.apply)
    verb = "Deleted" if args.apply else "Would delete"
    print(f"{verb} {len(rows)} parcel(s):")
    for site_id, name in rows:
        print(f"  - {name}  ({site_id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
