"""Unit tests for seeding from a sites GeoJSON file and saving snapshots + alerts."""

import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import MagicMock, patch
import uuid

from app.models.spatial import AlertSeverity, SiteAlert, SiteCategory
from scripts.seed_romania_hubs import (
    ROMANIA_DEMO_HUBS,
    build_calibrated_archive,
    hubs_from_sites_file,
    main,
    seed_romania_hubs,
)

CLUJ_BOX = [[
    [23.7810, 46.8420],
    [23.7865, 46.8420],
    [23.7865, 46.8460],
    [23.7810, 46.8460],
    [23.7810, 46.8420],
]]


def write_sites_file(folder: str, features: list[dict]) -> Path:
    path = Path(folder) / "sites.geojson"
    path.write_text(json.dumps({"type": "FeatureCollection", "features": features}), encoding="utf-8")
    return path


def feature(name: str, city: str = "Cluj-Napoca", **props) -> dict:
    return {
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": CLUJ_BOX},
        "properties": {"name": name, "city": city, **props},
    }


class TestHubsFromSitesFile(unittest.TestCase):
    def test_category_text_becomes_enum(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = write_sites_file(tmp, [
                feature("A", category="LOGISTICS"),
                feature("B", category="NOT_A_CATEGORY"),
            ])
            hubs = hubs_from_sites_file(path)

        self.assertEqual(hubs[0]["category"], SiteCategory.LOGISTICS)
        self.assertEqual(hubs[1]["category"], SiteCategory.INDUSTRIAL)
        self.assertNotIn("category_name", hubs[0])

    def test_hub_has_same_keys_as_demo_hubs(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            hubs = hubs_from_sites_file(write_sites_file(tmp, [feature("A")]))

        self.assertEqual(set(hubs[0]), set(ROMANIA_DEMO_HUBS[0]))


@patch("scripts.seed_romania_hubs.init_db")
@patch("scripts.seed_romania_hubs.SessionLocal")
@patch("scripts.seed_romania_hubs.SiteRepository")
class TestSeedSavesSnapshotsAndAlerts(unittest.TestCase):
    """Demo mode must save the site, its snapshot archive and its alert."""

    def _empty_repo(self, mock_repo_cls: MagicMock) -> MagicMock:
        repo = MagicMock()
        repo.list_sites.return_value = []
        repo.create_site.side_effect = lambda **kwargs: MagicMock(id=uuid.uuid4(), name=kwargs["name"])
        mock_repo_cls.return_value = repo
        return repo

    def test_every_hub_gets_snapshots_and_alert(self, mock_repo_cls, _session, _init_db) -> None:
        repo = self._empty_repo(mock_repo_cls)

        created = seed_romania_hubs(use_live_gee=False)

        self.assertEqual(created, len(ROMANIA_DEMO_HUBS))
        self.assertEqual(repo.upsert_snapshots.call_count, len(ROMANIA_DEMO_HUBS))
        self.assertEqual(repo.save_alert.call_count, len(ROMANIA_DEMO_HUBS))

    def test_snapshots_and_alert_belong_to_created_site(self, mock_repo_cls, _session, _init_db) -> None:
        repo = self._empty_repo(mock_repo_cls)
        hub = ROMANIA_DEMO_HUBS[0]

        seed_romania_hubs(use_live_gee=False, hubs=[hub])

        site_id, snapshots = repo.upsert_snapshots.call_args.args
        alert = repo.save_alert.call_args.args[0]
        expected_snapshots, expected_alert = build_calibrated_archive(hub["profile"])

        self.assertEqual(len(snapshots), len(expected_snapshots))
        self.assertIsInstance(alert, SiteAlert)
        self.assertEqual(alert.site_id, site_id)
        self.assertEqual(alert.signal_type, expected_alert["signal_type"])
        self.assertEqual(alert.severity, expected_alert["severity"])

    def test_given_hubs_replace_demo_hubs(self, mock_repo_cls, _session, _init_db) -> None:
        repo = self._empty_repo(mock_repo_cls)
        with tempfile.TemporaryDirectory() as tmp:
            hubs = hubs_from_sites_file(write_sites_file(tmp, [
                feature("Real Site", construction_start="2023-04", profile="BASELINE_STABLE"),
            ]))

        created = seed_romania_hubs(use_live_gee=False, hubs=hubs)

        self.assertEqual(created, 1)
        kwargs = repo.create_site.call_args.kwargs
        self.assertEqual(kwargs["name"], "Real Site")
        self.assertEqual(kwargs["metadata_json"]["construction_start"], "2023-04")
        self.assertEqual(repo.save_alert.call_args.args[0].severity, AlertSeverity.GREEN)


class TestMain(unittest.TestCase):
    @patch("scripts.seed_romania_hubs.seed_romania_hubs")
    def test_check_only_does_not_touch_database(self, mock_seed: MagicMock) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = write_sites_file(tmp, [feature("A")])
            code = main(["--sites-file", str(path), "--check-only"])

        self.assertEqual(code, 0)
        mock_seed.assert_not_called()

    @patch("scripts.seed_romania_hubs.seed_romania_hubs")
    def test_invalid_file_exits_with_error_before_seeding(self, mock_seed: MagicMock) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = write_sites_file(tmp, [feature("A", city="")])
            code = main(["--sites-file", str(path)])

        self.assertEqual(code, 1)
        mock_seed.assert_not_called()

    @patch("scripts.seed_romania_hubs.seed_romania_hubs", return_value=1)
    def test_sites_file_is_passed_to_seed(self, mock_seed: MagicMock) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            path = write_sites_file(tmp, [feature("A")])
            code = main(["--sites-file", str(path)])

        self.assertEqual(code, 0)
        hubs = mock_seed.call_args.kwargs["hubs"]
        self.assertEqual([h["name"] for h in hubs], ["A"])
        self.assertFalse(mock_seed.call_args.kwargs["use_live_gee"])


if __name__ == "__main__":
    unittest.main()
