"""
Shared HTTP plumbing for the public OpenStreetMap services.

- A generic User-Agent that names the application only (no personal details), as the
  Nominatim and Overpass usage policies require an identifying agent.
- A small in-memory TTL cache so the same parcel never triggers repeated external calls.
- A per-service minimum interval between calls (Nominatim allows at most 1 request/second).
"""

from __future__ import annotations

import logging
import threading
import time
from typing import Any, Callable

import httpx

logger = logging.getLogger(__name__)

USER_AGENT = "GeoGround/1.0 (parcel-intelligence; OpenStreetMap data)"
REQUEST_TIMEOUT_S = 12.0
CACHE_TTL_S = 7 * 24 * 60 * 60  # OSM addresses and stops change slowly
CACHE_MAX_ENTRIES = 2000


class OsmServiceError(Exception):
    """Raised when an OpenStreetMap service cannot be reached or returns unusable data."""


class TtlCache:
    """Thread-safe dictionary whose entries expire after `ttl_s` seconds."""

    def __init__(self, ttl_s: float = CACHE_TTL_S, max_entries: int = CACHE_MAX_ENTRIES) -> None:
        self.ttl_s = ttl_s
        self.max_entries = max_entries
        self._data: dict[Any, tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get(self, key: Any) -> tuple[bool, Any]:
        with self._lock:
            entry = self._data.get(key)
            if entry is None:
                return False, None
            stored_at, value = entry
            if time.monotonic() - stored_at > self.ttl_s:
                del self._data[key]
                return False, None
            return True, value

    def set(self, key: Any, value: Any) -> None:
        with self._lock:
            if len(self._data) >= self.max_entries:
                # Drop the oldest entry; the cache only needs to stop unbounded growth.
                oldest = min(self._data, key=lambda k: self._data[k][0])
                del self._data[oldest]
            self._data[key] = (time.monotonic(), value)

    def clear(self) -> None:
        with self._lock:
            self._data.clear()


class RateLimiter:
    """Blocks so that two calls are at least `min_interval_s` apart."""

    def __init__(self, min_interval_s: float) -> None:
        self.min_interval_s = min_interval_s
        self._last = 0.0
        self._lock = threading.Lock()

    def wait(self) -> None:
        with self._lock:
            delay = self.min_interval_s - (time.monotonic() - self._last)
            if delay > 0:
                time.sleep(delay)
            self._last = time.monotonic()


def request_json(
    method: str,
    url: str,
    *,
    params: dict[str, Any] | None = None,
    data: dict[str, Any] | None = None,
    limiter: RateLimiter | None = None,
    timeout_s: float = REQUEST_TIMEOUT_S,
    client_factory: Callable[..., httpx.Client] = httpx.Client,
) -> Any:
    """
    Perform one HTTP call and return the decoded JSON body.
    :raises OsmServiceError: on network errors, non-2xx responses or invalid JSON
    """
    if limiter is not None:
        limiter.wait()
    try:
        with client_factory(
            timeout=timeout_s,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"},
        ) as client:
            response = client.request(method, url, params=params, data=data)
            response.raise_for_status()
            return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        logger.info("OpenStreetMap request to %s failed: %s", url, exc)
        raise OsmServiceError(str(exc)) from exc
