"""Unit tests for loading and validating the sites GeoJSON file."""

import json
from pathlib import Path
import tempfile
import unittest

from app.integrations.gee.validator import validate_romania_polygon
from scripts.sites_geojson import (
    SitesFileError,
    load_sites_geojson,
    parse_site_feature,
)

# A small box in Cluj-Napoca, in GeoJSON [lon, lat] order.
CLUJ_BOX = [[
    [23.7810, 46.8420],
    [23.7865, 46.8420],
    [23.7865, 46.8460],
    [23.7810, 46.8460],
    [23.7810, 46.8420],
]]

# A small box near Budapest, outside Romania.
BUDAPEST_BOX = [[
    [19.0400, 47.4900],
    [19.0450, 47.4900],
    [19.0450, 47.4940],
    [19.0400, 47.4940],
    [19.0400, 47.4900],
]]

# The Cluj box with each point written [lat, lon] by mistake.
CLUJ_BOX_SWAPPED = [[[lat, lon] for lon, lat in CLUJ_BOX[0]]]

SHIPPED_SITES_FILE = Path(__file__).resolve().parent.parent / "data" / "sites.geojson"


def make_feature(coordinates=None, **properties):
    """Build one GeoJSON Feature; properties default to a valid Cluj site."""
    props = {"name": "Tetarom III", "city": "Cluj-Napoca"}
    props.update(properties)
    return {
        "type": "Feature",
        "geometry": {"type": "Polygon", "coordinates": coordinates or CLUJ_BOX},
        "properties": props,
    }


class SitesFileTestCase(unittest.TestCase):
    """Writes GeoJSON content to a temporary file for each test."""

    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self._tmp.cleanup)

    def write_file(self, content) -> Path:
        path = Path(self._tmp.name) / "sites.geojson"
        text = content if isinstance(content, str) else json.dumps(content)
        path.write_text(text, encoding="utf-8")
        return path

    def write_features(self, *features) -> Path:
        return self.write_file({"type": "FeatureCollection", "features": list(features)})


class TestParseSiteFeature(unittest.TestCase):
    """One feature in, one clean hub dict out (or a clear error)."""

    def test_valid_feature_becomes_hub_dict(self) -> None:
        site = parse_site_feature(0, make_feature(category="logistics", profile="conversion_active"))

        self.assertEqual(site["name"], "Tetarom III")
        self.assertEqual(site["city"], "Cluj-Napoca")
        self.assertEqual(site["category_name"], "LOGISTICS")
        self.assertEqual(site["profile"], "CONVERSION_ACTIVE")
        self.assertEqual(site["geometry"]["coordinates"], CLUJ_BOX)

    def test_defaults_when_optional_fields_missing(self) -> None:
        site = parse_site_feature(0, make_feature())

        self.assertEqual(site["category_name"], "INDUSTRIAL")
        self.assertEqual(site["profile"], "BASELINE_STABLE")
        self.assertEqual(site["metadata"], {})

    def test_area_is_computed_from_polygon_when_missing(self) -> None:
        site = parse_site_feature(0, make_feature())

        expected = validate_romania_polygon({"type": "Polygon", "coordinates": CLUJ_BOX})
        self.assertAlmostEqual(site["area_hectares"], expected["area_hectares"])

    def test_area_from_file_is_kept(self) -> None:
        site = parse_site_feature(0, make_feature(area_hectares=18.4))
        self.assertEqual(site["area_hectares"], 18.4)

    def test_ground_truth_is_copied_into_metadata(self) -> None:
        site = parse_site_feature(
            0,
            make_feature(
                construction_start="2023-04",
                completion_date="2025-09",
                evidence="https://example.org/permit",
                metadata={"est_eur_sqm": 85},
            ),
        )

        self.assertEqual(
            site["metadata"],
            {
                "est_eur_sqm": 85,
                "construction_start": "2023-04",
                "completion_date": "2025-09",
                "evidence": "https://example.org/permit",
            },
        )

    def test_null_ground_truth_is_not_copied(self) -> None:
        site = parse_site_feature(0, make_feature(construction_start=None))
        self.assertNotIn("construction_start", site["metadata"])

    def test_name_and_city_are_trimmed(self) -> None:
        site = parse_site_feature(0, make_feature(name="  Tetarom III ", city=" Cluj-Napoca  "))
        self.assertEqual(site["name"], "Tetarom III")
        self.assertEqual(site["city"], "Cluj-Napoca")

    def test_missing_name_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"feature #3: property 'name' is required"):
            parse_site_feature(2, make_feature(name="   "))

    def test_missing_city_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"feature #1 \('Tetarom III'\): property 'city'"):
            parse_site_feature(0, make_feature(city=None))

    def test_polygon_outside_romania_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"invalid polygon: .*outside the Romanian territory"):
            parse_site_feature(0, make_feature(coordinates=BUDAPEST_BOX))

    def test_swapped_lat_lon_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"invalid polygon: .*\[lat, lon\] instead of \[lon, lat\]"):
            parse_site_feature(0, make_feature(coordinates=CLUJ_BOX_SWAPPED))

    def test_missing_geometry_is_rejected(self) -> None:
        feature = make_feature()
        feature["geometry"] = None
        with self.assertRaisesRegex(SitesFileError, r"invalid polygon"):
            parse_site_feature(0, feature)

    def test_unknown_profile_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"unknown profile 'BUILDING'"):
            parse_site_feature(0, make_feature(profile="building"))

    def test_non_feature_is_rejected(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"expected an object with type 'Feature'"):
            parse_site_feature(0, {"type": "Point"})


class TestLoadSitesGeojson(SitesFileTestCase):
    """The whole file: read, validate every feature, report all problems together."""

    def test_valid_file_returns_all_sites_in_order(self) -> None:
        path = self.write_features(
            make_feature(name="Site A"),
            make_feature(name="Site B", profile="LAND_CLEARING"),
        )

        sites = load_sites_geojson(path)

        self.assertEqual([s["name"] for s in sites], ["Site A", "Site B"])
        self.assertEqual(sites[1]["profile"], "LAND_CLEARING")

    def test_duplicate_names_are_rejected(self) -> None:
        path = self.write_features(make_feature(name="Same"), make_feature(name="Same"))

        with self.assertRaisesRegex(SitesFileError, r"feature #2: duplicate site name 'Same'"):
            load_sites_geojson(path)

    def test_all_problems_are_reported_together(self) -> None:
        path = self.write_features(
            make_feature(name="Good"),
            make_feature(name="No City", city=""),
            make_feature(name="Abroad", coordinates=BUDAPEST_BOX),
            make_feature(name="Good"),
        )

        with self.assertRaises(SitesFileError) as ctx:
            load_sites_geojson(path)

        message = str(ctx.exception)
        self.assertIn("3 problem(s)", message)
        self.assertIn("feature #2 ('No City'): property 'city' is required", message)
        self.assertIn("feature #3 ('Abroad'): invalid polygon", message)
        self.assertIn("feature #4: duplicate site name 'Good'", message)

    def test_missing_file_is_reported(self) -> None:
        with self.assertRaisesRegex(SitesFileError, r"Sites file not found"):
            load_sites_geojson(Path(self._tmp.name) / "nope.geojson")

    def test_invalid_json_is_reported(self) -> None:
        path = self.write_file('{"type": "FeatureCollection", "features": [')
        with self.assertRaisesRegex(SitesFileError, r"is not valid JSON"):
            load_sites_geojson(path)

    def test_top_level_must_be_feature_collection(self) -> None:
        path = self.write_file(make_feature())
        with self.assertRaisesRegex(SitesFileError, r"must be a GeoJSON FeatureCollection"):
            load_sites_geojson(path)

    def test_empty_feature_collection_is_rejected(self) -> None:
        path = self.write_features()
        with self.assertRaisesRegex(SitesFileError, r"has no features"):
            load_sites_geojson(path)

    def test_shipped_sites_file_is_valid(self) -> None:
        sites = load_sites_geojson(SHIPPED_SITES_FILE)

        self.assertGreaterEqual(len(sites), 1)
        self.assertEqual(len({s["name"] for s in sites}), len(sites))


if __name__ == "__main__":
    unittest.main()
