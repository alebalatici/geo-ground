from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from fastapi.responses import StreamingResponse

from app.api.v1.dependencies import get_parcel_insight_service, get_site_service
from app.schemas.site import (
    ParcelInsightRequest,
    ParcelInsightResponse,
    SiteCreateRequest,
    SiteDetailResponse,
    SiteListItemResponse,
    SiteTimelineResponse,
    SpectralCorrelationResponse,
)
from app.services.intelligence_service import SiteNotFoundError
from app.services.parcel_insight_service import ParcelInsightService
from app.services.site_service import InvalidSitePolygonError, SiteService

router = APIRouter(prefix="/sites", tags=["Sites & EO Telemetry"])

SESSION_HEADER = "X-Session-Id"


@router.get(
    "",
    response_model=list[SiteListItemResponse],
    summary="List monitored commercial real-estate sites",
)
def list_sites(
    city: str | None = Query(
        default=None,
        description="Filter parcels by Romanian hub city (e.g., Cluj-Napoca, Bucharest, Timișoara).",
    ),
    x_session_id: str | None = Header(default=None, alias=SESSION_HEADER),
    service: SiteService = Depends(get_site_service),
) -> list[SiteListItemResponse]:
    """
    Return the default parcels plus the caller's session parcels, with GeoJSON polygons and
    latest alert badges. Parcels drawn in other browser sessions are never returned.
    """
    if x_session_id:
        return service.list_monitored_sites(city=city, session_id=x_session_id)
    return service.list_monitored_sites(city=city)


@router.post(
    "",
    response_model=SiteDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register and analyze a custom site polygon",
)
def create_site(
    payload: SiteCreateRequest,
    x_session_id: str | None = Header(default=None, alias=SESSION_HEADER),
    service: SiteService = Depends(get_site_service),
) -> SiteDetailResponse:
    """
    Validate GeoJSON polygon within Romania bounds, store in PostGIS, and run EO pipeline.
    The parcel belongs to the X-Session-Id session and is removed when that session ends.
    """
    try:
        return service.create_and_analyze_site(payload, session_id=x_session_id)
    except InvalidSitePolygonError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


def _end_session(
    service: SiteService, header_id: str | None, query_id: str | None
) -> dict[str, int]:
    session_id = header_id or query_id
    if not session_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Send the session id in the {SESSION_HEADER} header or the session_id query parameter.",
        )
    return {"deleted": service.delete_session_sites(session_id)}


@router.delete(
    "/session",
    summary="Delete the parcels drawn in one browser session",
)
def delete_session_sites(
    session_id: str | None = Query(default=None, description="Session id, for clients that cannot set headers."),
    x_session_id: str | None = Header(default=None, alias=SESSION_HEADER),
    service: SiteService = Depends(get_site_service),
) -> dict[str, int]:
    """
    Remove every non-default parcel created with this session id. Default parcels are never touched.
    """
    return _end_session(service, x_session_id, session_id)


@router.post(
    "/session/end",
    summary="Same as DELETE /sites/session, for navigator.sendBeacon (which can only POST)",
)
def end_session_beacon(
    session_id: str | None = Query(default=None),
    x_session_id: str | None = Header(default=None, alias=SESSION_HEADER),
    service: SiteService = Depends(get_site_service),
) -> dict[str, int]:
    return _end_session(service, x_session_id, session_id)


@router.post(
    "/insights",
    response_model=ParcelInsightResponse,
    summary="Parcel area, county/locality, transit connectivity and EUR/RON land-value estimate",
)
def get_parcel_insights(
    payload: ParcelInsightRequest,
    service: ParcelInsightService = Depends(get_parcel_insight_service),
) -> ParcelInsightResponse:
    """
    Describe any polygon: geodesic area, Nominatim county/locality, Overpass transit stops
    (both cached, with offline fallbacks) and a deterministic 2000–2026 valuation.
    Executive tier receives the latest 6 years; Enterprise the full series.
    """
    try:
        return service.build_insights(payload)
    except InvalidSitePolygonError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


@router.get(
    "/{site_id}",
    response_model=SiteDetailResponse,
    summary="Get detailed metadata for a monitored site",
)
def get_site_detail(
    site_id: str,
    service: SiteService = Depends(get_site_service),
) -> SiteDetailResponse:
    """
    Retrieve full site details, GeoJSON boundary, latest alert, and archive span.
    """
    try:
        return service.get_monitored_site(site_id)
    except SiteNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/{site_id}/timeline",
    response_model=SiteTimelineResponse,
    summary="Get 2000–Present historical satellite timeline",
)
def get_site_timeline(
    site_id: str,
    start_year: int = Query(default=2000, ge=2000, le=2030),
    end_year: int | None = Query(default=None, ge=2000, le=2030),
    sensor: str | None = Query(
        default=None,
        description="Optional sensor filter (LANDSAT, SENTINEL-2, SENTINEL-1).",
    ),
    service: SiteService = Depends(get_site_service),
) -> SiteTimelineResponse:
    """
    Return chronological multi-sensor snapshots for the interactive Timeline Slider.
    """
    if end_year is not None and end_year < start_year:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="end_year must be greater than or equal to start_year.",
        )
    try:
        return service.get_site_timeline(
            site_id=site_id,
            start_year=start_year,
            end_year=end_year,
            sensor=sensor.strip().upper() if sensor and sensor.strip() else None,
        )
    except SiteNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc


@router.get(
    "/{site_id}/correlations",
    response_model=SpectralCorrelationResponse,
    summary="Get multispectral NDVI vs. SAR correlation analytics",
)
def get_site_correlations(
    site_id: str,
    service: SiteService = Depends(get_site_service),
) -> SpectralCorrelationResponse:
    """
    Return aligned optical NDVI vs. radar SAR backscatter series for Enterprise Analytics.
    """
    try:
        return service.get_multispectral_correlations(site_id)
    except SiteNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc


@router.get(
    "/{site_id}/export/csv",
    summary="Export raw site satellite telemetry as CSV",
    responses={
        200: {
            "content": {"text/csv": {}},
            "description": "Downloadable CSV file containing raw sensor observations.",
        }
    },
)
def export_site_csv(
    site_id: str,
    service: SiteService = Depends(get_site_service),
) -> StreamingResponse:
    """
    Stream raw NDVI, SAR VV/VH, and thermal LST records as a downloadable CSV.
    This endpoint is intended for Enterprise Analytics use cases.
    """
    try:
        filename, csv_content = service.export_site_telemetry_csv(site_id)
    except SiteNotFoundError as exc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=str(exc),
        ) from exc

    return StreamingResponse(
        iter([csv_content]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
