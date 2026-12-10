from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.db.session import init_db
from app.integrations.gee.client import init_gee, check_gee_connection, GEEClientError
from app.api.v1.router import api_router
from app.services.startup_seed import seed_if_empty
from app.services.site_cleanup import purge_legacy_test_sites, purge_stale_session_sites

logger = logging.getLogger("uvicorn")
settings = get_settings()

@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        init_gee()
        logger.info("Google Earth Engine initialized successfully.")
    except GEEClientError as e:
        logger.error(f"Error: {e}")
    try:
        # Creates the PostGIS extension and any missing table, then adds missing columns.
        # Before, only the columns were patched, so a fresh database had no tables at all.
        init_db()
    except Exception as e:
        logger.error(f"Could not initialise the database: {e}")
    try:
        # Purge before seeding: if only test parcels were left, the defaults are seeded again.
        if settings.PURGE_LEGACY_TEST_SITES:
            removed = purge_legacy_test_sites()
            if removed:
                logger.info(
                    "Removed %d legacy test parcel(s): %s",
                    len(removed), ", ".join(name for _, name in removed),
                )
        purge_stale_session_sites()
    except Exception as e:
        logger.error(f"Could not purge test / expired session parcels: {e}")
    try:
        if settings.AUTO_SEED_EMPTY_DB:
            created = seed_if_empty()
            if created:
                logger.info(f"Empty database: seeded {created} initial sites.")
    except Exception as e:
        logger.error(f"Could not seed the database: {e}")
    yield

app = FastAPI(
    title=settings.PROJECT_NAME,
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=(
        r"^http://(localhost|127\.0\.0\.1)(:\d+)?$"
        if settings.ENVIRONMENT == "development"
        else r"^https://geoground[a-z0-9-]*\.vercel\.app$"
    ),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/", tags=["System"])
def root():
    """Lightweight liveness check. Does not contact Google Earth Engine (see /health for that)."""
    return {"status": "ok", "service": settings.PROJECT_NAME}


@app.get("/health", tags=["System"])
def health_check():
    """Checks the health of the server and the connection to Google Earth Engine."""
    gee_status = check_gee_connection()
    return {
        "status": "ok" if gee_status["connected"] else "degraded",
        "environment": settings.ENVIRONMENT,
        "gee": gee_status,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, reload=True)