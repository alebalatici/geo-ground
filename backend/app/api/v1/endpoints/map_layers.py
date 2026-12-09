from typing import Literal

from fastapi import APIRouter, HTTPException, Query, status

from app.integrations.gee.client import GEEClientError
from app.integrations.gee.map_layers import (
    LAYER_STYLES,
    LayerNotAvailableError,
    get_layer_tile_url,
    sensor_resolution_m,
)
from app.schemas.site import MapLayerLegend, MapLayerTileResponse

router = APIRouter(prefix="/map-layers", tags=["Map Layers"])


@router.get(
    "/{layer}",
    response_model=MapLayerTileResponse,
    summary="Get a satellite map layer (NDVI, SAR, LST, true colour) for one year",
)
def get_map_layer(
    layer: Literal["ndvi", "sar", "lst", "true_color"],
    year: int = Query(..., ge=2000, le=2030),
) -> MapLayerTileResponse:
    """
    Return a tile URL from Google Earth Engine that the map draws on top of the base map.
    """
    try:
        tile_url, sensor = get_layer_tile_url(layer, year)
    except LayerNotAvailableError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except GEEClientError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Satellite layers are unavailable: Google Earth Engine is not connected.",
        ) from exc

    return MapLayerTileResponse(
        layer=layer,
        year=year,
        sensor=sensor,
        resolution_m=sensor_resolution_m(sensor),
        tile_url=tile_url,
        legend=MapLayerLegend(**LAYER_STYLES[layer]),
    )
