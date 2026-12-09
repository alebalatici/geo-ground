"""Satellite map layers (NDVI, radar, surface heat, true colour) served as map tiles from Google Earth Engine."""

from datetime import datetime, timezone
import time

import ee

from app.integrations.gee.client import GEEClientError
from app.integrations.gee.landsat import _mask_landsat_c2_clouds, _prep_landsat_7, _prep_landsat_8_9
from app.integrations.gee.sentinel2 import _add_ndvi_band, _mask_s2_clouds
from app.integrations.gee.validator import (
    ROMANIA_LAT_MAX,
    ROMANIA_LAT_MIN,
    ROMANIA_LON_MAX,
    ROMANIA_LON_MIN,
)

LAYER_NDVI = "ndvi"
LAYER_SAR = "sar"
LAYER_LST = "lst"
LAYER_TRUE_COLOR = "true_color"

FIRST_SENTINEL2_YEAR = 2017
FIRST_SENTINEL1_YEAR = 2015
FIRST_LANDSAT_YEAR = 2000
# Historical true colour: Sentinel-2 from 2015 (launch year), Landsat 7/8/9 before.
FIRST_SENTINEL2_RGB_YEAR = 2015
# The surface-reflectance archive (S2_SR_HARMONIZED) covers Europe from 2017;
# 2015-2016 use the top-of-atmosphere archive, which has the same RGB bands.
FIRST_SENTINEL2_SR_YEAR = 2017

SENSOR_RESOLUTION_M = {"Sentinel-2": 10, "Sentinel-1": 10, "Landsat": 30}

CACHE_SECONDS = 60 * 60
tile_url_cache: dict[tuple[str, int], tuple[float, str, str]] = {}

LAYER_STYLES = {
    LAYER_NDVI: {
        "label": "Vegetation (NDVI)",
        "unit": "",
        "min": 0.0,
        "max": 0.8,
        "palette": ["#8c510a", "#d8b365", "#f6e8c3", "#c7e9c0", "#41ab5d", "#00441b"],
    },
    LAYER_SAR: {
        "label": "Radar backscatter (SAR VV)",
        "unit": "dB",
        "min": -20.0,
        "max": 0.0,
        "palette": ["#0d0887", "#7e03a8", "#cc4778", "#f89540", "#f0f921"],
    },
    LAYER_LST: {
        "label": "Surface temperature (LST)",
        "unit": "°C",
        "min": 15.0,
        "max": 45.0,
        "palette": ["#313695", "#74add1", "#fee090", "#f46d43", "#a50026"],
    },
    LAYER_TRUE_COLOR: {
        "label": "Historical satellite (true colour)",
        "unit": "",
        "min": 0.0,
        "max": 0.3,
        "palette": [],
    },
}

# Reflectance range drawn as black..white for the R, G, B bands of the true-colour layer.
TRUE_COLOR_BANDS = ["R", "G", "B"]
TRUE_COLOR_GAMMA = 1.2


class LayerNotAvailableError(ValueError):
    """Thrown when there are no satellite images for the asked layer in the asked year."""


def romania_area() -> ee.Geometry:
    """The rectangle around Romania; images are cut to it so tiles load faster."""
    return ee.Geometry.Rectangle([ROMANIA_LON_MIN, ROMANIA_LAT_MIN, ROMANIA_LON_MAX, ROMANIA_LAT_MAX])


def summer_dates(year: int) -> tuple[str, str]:
    """June to August of the year, the same window the Landsat timeline uses."""
    return f"{year}-06-01", f"{year}-09-01"


def landsat_summer_image(year: int) -> ee.Image:
    """
    Median Landsat 7/8/9 summer image with the NDVI and LST_C bands.
    :param year: the year to build the image for
    :return: the median image cut to Romania
    """
    area = romania_area()
    start, end = summer_dates(year)

    l7 = (
        ee.ImageCollection("LANDSAT/LE07/C02/T1_L2")
        .filterBounds(area)
        .filterDate(start, end)
        .filter(ee.Filter.lt("CLOUD_COVER", 35))
        .map(_prep_landsat_7)
    )
    l8 = (
        ee.ImageCollection("LANDSAT/LC08/C02/T1_L2")
        .filterBounds(area)
        .filterDate(start, end)
        .filter(ee.Filter.lt("CLOUD_COVER", 35))
        .map(_prep_landsat_8_9)
    )
    l9 = (
        ee.ImageCollection("LANDSAT/LC09/C02/T1_L2")
        .filterBounds(area)
        .filterDate(start, end)
        .filter(ee.Filter.lt("CLOUD_COVER", 35))
        .map(_prep_landsat_8_9)
    )

    if year < 2013:
        collection = l7
    elif year < 2022:
        collection = l8
    else:
        collection = l8.merge(l9)

    return collection.median().clip(area)


def sentinel2_ndvi_image(year: int) -> ee.Image:
    """
    Median Sentinel-2 summer image with only the NDVI band.
    :param year: the year to build the image for
    :return: the NDVI image cut to Romania
    """
    area = romania_area()
    start, end = summer_dates(year)

    collection = (
        ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
        .filterBounds(area)
        .filterDate(start, end)
        .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 30))
        .map(_mask_s2_clouds)
        .map(_add_ndvi_band)
        .select("NDVI")
    )
    return collection.median().clip(area)


def growing_season_dates(year: int) -> tuple[str, str]:
    """April to October: a longer window than summer, so the RGB composite has fewer cloud gaps."""
    return f"{year}-04-01", f"{year}-11-01"


def _mask_s2_toa_clouds(image: ee.Image) -> ee.Image:
    """
    Cloud mask for the Sentinel-2 top-of-atmosphere archive (2015-2016) with the QA60 band
    (bit 10 = opaque clouds, bit 11 = cirrus), scaled to reflectance in [0, 1].
    :param image: the image to mask
    :return: the masked image
    """
    qa = image.select("QA60")
    clear = qa.bitwiseAnd(1 << 10).eq(0).And(qa.bitwiseAnd(1 << 11).eq(0))
    return image.updateMask(clear).divide(10000)


def sentinel2_true_color_image(year: int) -> ee.Image:
    """
    Cloud-masked median Sentinel-2 RGB image (B4, B3, B2 at 10 m) as reflectance.
    :param year: the year to build the image for (2015 or later)
    :return: the image with the R, G, B bands cut to Romania
    """
    area = romania_area()
    start, end = growing_season_dates(year)

    if year >= FIRST_SENTINEL2_SR_YEAR:
        collection = (
            ee.ImageCollection("COPERNICUS/S2_SR_HARMONIZED")
            .filterBounds(area)
            .filterDate(start, end)
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 30))
            .map(_mask_s2_clouds)
        )
    else:
        collection = (
            ee.ImageCollection("COPERNICUS/S2_HARMONIZED")
            .filterBounds(area)
            .filterDate(start, end)
            .filter(ee.Filter.lt("CLOUDY_PIXEL_PERCENTAGE", 30))
            .map(_mask_s2_toa_clouds)
        )
    return collection.select(["B4", "B3", "B2"], TRUE_COLOR_BANDS).median().clip(area)


def _landsat_rgb(bands: list[str]):
    """
    Builds a function that cloud-masks a Landsat Collection 2 Level 2 image and
    returns its red, green and blue bands scaled to surface reflectance.
    :param bands: the red, green and blue band names of the sensor
    :return: the function to map over the collection
    """

    def prepare(image: ee.Image) -> ee.Image:
        masked = _mask_landsat_c2_clouds(image)
        return masked.select(bands, TRUE_COLOR_BANDS).multiply(0.0000275).add(-0.2)

    return prepare


def landsat_true_color_image(year: int) -> ee.Image:
    """
    Cloud-masked median Landsat RGB image (30 m) as reflectance.
    Landsat 7 (SR_B3, SR_B2, SR_B1) until 2012, Landsat 8 (SR_B4, SR_B3, SR_B2) from 2013,
    Landsat 8 + 9 from 2022.
    :param year: the year to build the image for
    :return: the image with the R, G, B bands cut to Romania
    """
    area = romania_area()
    start, end = growing_season_dates(year)

    def collection(asset: str, bands: list[str]) -> ee.ImageCollection:
        return (
            ee.ImageCollection(asset)
            .filterBounds(area)
            .filterDate(start, end)
            .filter(ee.Filter.lt("CLOUD_COVER", 35))
            .map(_landsat_rgb(bands))
        )

    if year < 2013:
        images = collection("LANDSAT/LE07/C02/T1_L2", ["SR_B3", "SR_B2", "SR_B1"])
    else:
        images = collection("LANDSAT/LC08/C02/T1_L2", ["SR_B4", "SR_B3", "SR_B2"])
        if year >= 2022:
            images = images.merge(collection("LANDSAT/LC09/C02/T1_L2", ["SR_B4", "SR_B3", "SR_B2"]))

    return images.median().clip(area)


def sentinel1_vv_image(year: int) -> ee.Image:
    """
    Median Sentinel-1 VV radar image for the whole year.
    Radar works through clouds, so the whole year is used, not only the summer.
    :param year: the year to build the image for
    :return: the VV image (dB) cut to Romania
    """
    area = romania_area()

    collection = (
        ee.ImageCollection("COPERNICUS/S1_GRD")
        .filterBounds(area)
        .filterDate(f"{year}-01-01", f"{year + 1}-01-01")
        .filter(ee.Filter.eq("instrumentMode", "IW"))
        .filter(ee.Filter.listContains("transmitterReceiverPolarisation", "VV"))
        .select("VV")
    )
    return collection.median().clip(area)


def build_layer(layer: str, year: int) -> tuple[ee.Image, str]:
    """
    Picks the right satellite for the layer and year.
    NDVI uses Sentinel-2 (10 m) from 2017 and Landsat (30 m) before that.
    True colour uses Sentinel-2 (10 m) from 2015 and Landsat 7/8/9 (30 m) before that.
    :param layer: one of "ndvi", "sar", "lst", "true_color"
    :param year: the year from the timeline slider
    :return: the image with one band and the name of the satellite used
    """
    if year > datetime.now(timezone.utc).year:
        # Future years have no imagery: answer "not available" instead of a GEE failure (503).
        raise LayerNotAvailableError(f"No {layer} images for {year}: the year is in the future.")

    if layer == LAYER_NDVI:
        if year >= FIRST_SENTINEL2_YEAR:
            return sentinel2_ndvi_image(year), "Sentinel-2"
        if year >= FIRST_LANDSAT_YEAR:
            return landsat_summer_image(year).select("NDVI"), "Landsat"

    if layer == LAYER_SAR and year >= FIRST_SENTINEL1_YEAR:
        return sentinel1_vv_image(year), "Sentinel-1"

    if layer == LAYER_LST and year >= FIRST_LANDSAT_YEAR:
        return landsat_summer_image(year).select("LST_C"), "Landsat"

    if layer == LAYER_TRUE_COLOR:
        if year >= FIRST_SENTINEL2_RGB_YEAR:
            return sentinel2_true_color_image(year), "Sentinel-2"
        if year >= FIRST_LANDSAT_YEAR:
            return landsat_true_color_image(year), "Landsat"

    raise LayerNotAvailableError(f"No {layer} images for {year}.")


def sensor_resolution_m(sensor: str) -> int | None:
    """Ground resolution of one pixel for the satellite, in metres."""
    return SENSOR_RESOLUTION_M.get(sensor)


def visualization_params(layer: str) -> dict:
    """Earth Engine drawing options: a colour ramp for one band, or plain RGB for true colour."""
    style = LAYER_STYLES[layer]
    if layer == LAYER_TRUE_COLOR:
        return {
            "bands": TRUE_COLOR_BANDS,
            "min": style["min"],
            "max": style["max"],
            "gamma": TRUE_COLOR_GAMMA,
        }
    return {"min": style["min"], "max": style["max"], "palette": style["palette"]}


def get_layer_tile_url(layer: str, year: int) -> tuple[str, str]:
    """
    Asks Earth Engine for a tile URL that the map can load directly.
    The answer is kept for one hour, so moving the slider back to a year is instant.
    Earth Engine links stop working after a few hours, so they are not kept longer.
    :param layer: one of "ndvi", "sar", "lst", "true_color"
    :param year: the year from the timeline slider
    :return: the tile URL template with {z}/{x}/{y} and the satellite name
    """
    style = LAYER_STYLES.get(layer)
    if style is None:
        raise LayerNotAvailableError(f"Unknown map layer {layer!r}. Expected one of {sorted(LAYER_STYLES)}.")

    cached = tile_url_cache.get((layer, year))
    if cached and time.monotonic() - cached[0] < CACHE_SECONDS:
        return cached[1], cached[2]

    try:
        image, sensor = build_layer(layer, year)
        map_id = image.getMapId(visualization_params(layer))
    except LayerNotAvailableError:
        raise
    except Exception as exc:
        raise GEEClientError(f"Error creating the {layer} map layer: {exc}") from exc

    try:
        tile_url = map_id["tile_fetcher"].url_format
    except (KeyError, AttributeError, TypeError) as exc:
        raise GEEClientError(f"Earth Engine returned no tile URL for the {layer} layer.") from exc
    tile_url_cache[(layer, year)] = (time.monotonic(), tile_url, sensor)
    return tile_url, sensor
