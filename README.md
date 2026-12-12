# GeoGround

**Satellite intelligence for land and real estate decisions in Romania.**

GeoGround tells you what is physically happening on a parcel: whether vegetation is being cleared, whether something is being built, how the land has changed since 2000, what it is roughly worth and how ready it is for a building permit. It combines radar, optical and thermal satellite data with OpenStreetMap and turns the result into plain-language answers, in English and Romanian.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
![Python 3.11+](https://img.shields.io/badge/Python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![PostGIS](https://img.shields.io/badge/PostgreSQL%2016-PostGIS%203.4-4169E1?logo=postgresql&logoColor=white)

## Live site: https://geoground.build-space.workers.dev/

> [!NOTE]
> **Cold start notice (Executive & Enterprise views):** The frontend is hosted on Cloudflare and loads immediately, while the backend API runs on a Render free-tier instance that spins down after periods of inactivity. On the first visit after an idle window, loading live data, satellite timelines, or AI briefs in the **Executive** and **Enterprise** views may take **30–50 seconds** while the Render container wakes up. Subsequent requests run at normal speed.

## Contents

- [What it does](#what-it-does)
- [Satellite data and methodology](#satellite-data-and-methodology)
- [Executive and Enterprise](#executive-and-enterprise)
- [Architecture](#architecture)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [API reference](#api-reference)
- [Scope and limitations](#scope-and-limitations)
- [Attribution and context](#attribution-and-context)

## What it does

| Need | What GeoGround provides |
| --- | --- |
| **Spot construction early** | An alert engine compares recent vegetation (NDVI) and radar (SAR) readings with the parcel's own baseline and flags clearing, new structures or both. |
| **See the full history** | A 2000–2026 timeline for every parcel, with vegetation, surface temperature and, from Sentinel-1 onwards, radar. |
| **Estimate land value** | A transparent EUR and RON benchmark per m², adjusted for city, year, parcel size and public transport access. |
| **Check permit readiness** | A rule-based feasibility score for Romanian urbanism requirements, plus pre-filled official request drafts. |
| **Understand the signals** | An AI brief and a site chat that answer from the parcel's measured data, with guardrails against invented prices, owners, permits and figures. |

You can use the seven built-in Romanian sites or draw your own parcel anywhere in Romania.

## Satellite data and methodology

All imagery is processed in [Google Earth Engine](https://earthengine.google.com/). Only the resulting per-parcel statistics and map tiles reach the app.

| Source | Earth Engine collection | Used for | Resolution | Period in the app |
| --- | --- | --- | --- | --- |
| **Sentinel-1** (ESA Copernicus) | `COPERNICUS/S1_GRD` | C-band SAR backscatter, VV and VH, in dB | 10 m | Map layer from 2015 |
| **Sentinel-2** (ESA Copernicus) | `COPERNICUS/S2_SR_HARMONIZED` | NDVI, true color | 10 m | NDVI map layer from 2017 |
| **Landsat 7, 8, 9** (NASA/USGS) | `LANDSAT/{LE07,LC08,LC09}/C02/T1_L2` | NDVI, land surface temperature (LST) | 30 m | Summer composites, 2000–2026 |
| **OpenStreetMap** | Overpass API, Nominatim | Transit stops and lines, county and locality | – | Current |

### Signals

- **NDVI** is `(B8 − B4) / (B8 + B4)` on Sentinel-2. Scenes have under 30% cloud cover, and clouds and shadows are removed with the scene classification (SCL) mask. A sharp drop means vegetation was removed.
- **SAR VV / VH** comes from descending Sentinel-1 IW passes. Values are averaged in linear power, then converted to dB. A sustained rise means new hard surfaces or structures. Radar works through clouds and at night.
- **LST** comes from the Landsat thermal band, in °C. Each year is a June–August median composite with `QA_PIXEL` cloud masking.

### Change detection

The alert engine (`backend/app/services/alert_engine.py`) splits observations into a 70% baseline and a 30% recent window.

| Signal | Meaning | Severity |
| --- | --- | --- |
| `BASELINE_STABLE` | No meaningful change | Green |
| `CHANGE_PENDING` | A change that has not lasted long enough yet | Green |
| `LAND_CLEARING` | NDVI fell by 35% or more, not confirmed by radar | Green |
| `STRUCTURAL_EXPANSION` | Radar rose by at least 2.5 dB (VV) or 2.0 dB (VH) | Amber |
| `CONVERSION_ACTIVE` | Vegetation loss and radar rise together | Amber |

A change must persist for at least 90 days. Confidence is multiplied by 0.8 in winter (December–February), when vegetation is naturally low.

### Land value benchmark

```text
price per m² = 2026 city benchmark × year index × size factor × connectivity factor
```

The connectivity score (0–100) uses OpenStreetMap stops within 1,200 m: proximity (35 points), density (30), transport modes (20) and lines (15). Amounts in RON use a fixed rate of 1 EUR = 4.97 RON. The result is a screening estimate, not an appraisal.

### Permit feasibility

Four checks are worth 25% each: private ownership, zoning that allows construction, no environmental constraints, and infrastructure access (a connectivity score of at least 50). You can enter cadastral and zoning details; they are saved in your browser and update the score.

## Executive and Enterprise

| Feature | Executive | Enterprise |
| --- | :---: | :---: |
| Interactive map, parcel selector, custom-colored parcel drawing | ✓ | ✓ |
| 2000–2026 timeline | ✓ | ✓ |
| NDVI, SAR and LST map layers | ✓ | ✓ |
| Historical true-color satellite layer | – | ✓ |
| AI executive brief and site analyst chat | ✓ | ✓ |
| Transit, zoning and site details | ✓ | ✓ |
| Land value benchmark | 2021–2026 | 2000–2026 |
| Overview KPIs and 1–5 year horizon simulator | Preview | ✓ |
| Regional map: 50 km comparison and 500 m / 1 km / 2 km probes | Preview | ✓ |
| Multi-sensor charts, including the NDVI/SAR regime trajectory | Preview | ✓ |
| Land and permit workspace | Preview | ✓ |
| Official request drafter (urbanism certificate, land book extract, zoning, utilities) | Preview | ✓ |
| A4 PDF dossier, CSV and GeoJSON export | Preview | ✓ |

Both views share:

- **English and Romanian**, including AI answers and exports. Official request drafts are always in Romanian.
- **Tutorial Mode**, a guided tour that is separate for each view and remembers its own state.
- **Session-isolated parcels.** A parcel you draw is visible only in your browser tab. It is deleted when you close or refresh the tab, and the server removes leftovers older than 24 hours at startup.
- **Light and dark themes** and responsive layouts.

## Architecture

```mermaid
flowchart LR
    UI["React app<br/>Executive · Enterprise"] -->|"REST /api/v1<br/>X-Session-Id"| API["FastAPI"]
    API --> SVC["Services<br/>alerts · valuation · AI guardrails"]
    SVC --> DB[("PostgreSQL<br/>+ PostGIS")]
    SVC --> GEE["Google Earth Engine<br/>Sentinel-1/2 · Landsat"]
    SVC --> OSM["OpenStreetMap<br/>Overpass · Nominatim"]
    SVC --> LLM["Groq → Gemini<br/>→ rule-based text"]
    GEE -.->|map tiles| UI
```

**When you draw a parcel**, the API validates the polygon, extracts the last 365 days of Sentinel data and the Landsat archive since 2000, stores the snapshots in PostGIS and runs the alert engine. This usually takes under a minute.

**Every external service has a fallback.** Without an AI provider, the brief and chat use rule-based text. If Overpass is unavailable, transit is estimated and labelled as such. If the API cannot be reached, the frontend shows a labelled demo dataset.

The PDF dossier, permit feasibility score and official request drafts are generated in the browser.

### Repository structure

```text
geo-ground/
├── docker-compose.yml          PostgreSQL 16 + PostGIS 3.4
├── .env.example                Backend and database settings template
├── backend/
│   ├── app/
│   │   ├── main.py             App entry point, CORS, startup tasks, health check
│   │   ├── core/               Settings and bilingual signal labels
│   │   ├── api/v1/             Routes: sites, intelligence, map layers
│   │   ├── services/           Alert engine, valuation, insights, AI and guardrails, seeding
│   │   ├── integrations/
│   │   │   ├── gee/            Sentinel-1, Sentinel-2, Landsat, map tiles, polygon validation
│   │   │   ├── osm/            Overpass transit and Nominatim geocoding
│   │   │   └── llm/            Groq and Gemini client, prompts
│   │   ├── repositories/       Database access
│   │   ├── models/             SQLAlchemy and PostGIS models
│   │   ├── schemas/            Request and response models
│   │   └── db/                 Engine, session, table creation
│   ├── data/sites.geojson      The seven built-in sites
│   ├── scripts/                Seeding and cleanup commands
│   └── tests/
└── frontend/
    ├── src/
    │   ├── api/                Backend client and demo dataset
    │   ├── components/
    │   │   ├── ai/             Executive brief and site analyst
    │   │   ├── enterprise/     Workspace tabs, charts, permit model, exports
    │   │   ├── map/            Drawing, satellite layers, fullscreen
    │   │   └── tutorial/       Tutorial Mode
    │   ├── features/           Landing page, hero, header, view switching
    │   ├── i18n/               English and Romanian text
    │   ├── context/            Language and theme
    │   └── config/             API, satellite and theme settings
    ├── vite.config.js
    └── wrangler.jsonc          Cloudflare static hosting
```

### Tech stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 7, Leaflet, Recharts, jsPDF, html2canvas |
| Backend | Python, FastAPI, Pydantic Settings, SQLAlchemy 2, GeoAlchemy2, Shapely, httpx |
| Data | PostgreSQL 16, PostGIS 3.4, Google Earth Engine |
| AI | Groq (primary), Google Gemini (fallback) |

## Local setup

### Prerequisites

- Python 3.11 or newer
- Node.js 20.19+ or 22.12+
- Docker, or your own PostgreSQL with PostGIS
- A Google Cloud project [registered for Earth Engine](https://developers.google.com/earth-engine/guides/access)
- Optional: a Groq or Gemini API key

### 1. Configure and start the database

```bash
git clone https://github.com/alebalatici/geo-ground.git
cd geo-ground
cp .env.example .env
```

In `.env`, set `POSTGRES_PASSWORD`, use the same password in `DATABASE_URL`, and set `GEE_PROJECT_ID`. Then start PostGIS, which listens on port **5433**:

```bash
docker compose up -d
```

### 2. Start the backend

```bash
python -m venv .venv
source .venv/bin/activate        # Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
earthengine authenticate         # not needed with a service account key

cd backend
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000`, with interactive docs at `/docs`. On first start it creates the tables and adds the seven built-in sites. `GET /health` reports whether Earth Engine is connected.

### 3. Start the frontend

In a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. No frontend configuration is needed for local development.

### Useful commands

| Run from | Command | Purpose |
| --- | --- | --- |
| `frontend/` | `npm run build` | Production build in `dist/` |
| `frontend/` | `npm run preview` | Serve the production build locally |
| `frontend/` | `npm run lint` | ESLint |
| `backend/` | `python -m pytest` | Backend tests; four of them call Earth Engine and need valid access |
| `backend/` | `python -m scripts.seed_romania_hubs` | Add missing built-in sites and correct their stored areas |
| `backend/` | `python -m scripts.seed_romania_hubs --sites-file data/sites.geojson --check-only` | Validate a sites file without touching the database |
| `backend/` | `python -m scripts.seed_romania_hubs --live-gee` | Add missing sites with live Earth Engine data |
| `backend/` | `python -m scripts.purge_test_sites` | List leftover test parcels; add `--apply` to delete them |

## Environment variables

### Backend

Read from `backend/.env`, then the root `.env`. Real environment variables take priority.

| Variable | Required | Default | Purpose |
| --- | :---: | --- | --- |
| `GEE_PROJECT_ID` | **Yes** | – | Google Cloud project registered for Earth Engine |
| `DATABASE_URL` | With Docker | `…@localhost:5432/geoground` | PostgreSQL connection. Docker Compose uses port 5433. |
| `POSTGRES_PASSWORD` | With Docker | – | Database container password |
| `POSTGRES_USER`, `POSTGRES_DB` | No | `geoground` | Database container user and name |
| `GEE_SERVICE_ACCOUNT_KEY_PATH` | No | – | Service account key file. Empty uses your `earthengine authenticate` login. |
| `GROQ_API_KEY` | No | – | Primary AI provider |
| `GEMINI_API_KEY` | No | – | Fallback AI provider |
| `LLM_MODEL_GROQ` | No | `llama-3.3-70b-versatile` | Groq model |
| `LLM_MODEL_GEMINI` | No | `gemini-3.8-flash` | Gemini model |
| `LLM_TIMEOUT_SECONDS` | No | `15.0` | AI request timeout |
| `ENVIRONMENT` | No | `development` | `development` accepts requests from any localhost port |
| `BACKEND_CORS_ORIGINS` | No | localhost:5173 | JSON list of allowed frontend origins |
| `AUTO_SEED_EMPTY_DB` | No | `True` | Add the built-in sites to an empty database |
| `PURGE_LEGACY_TEST_SITES` | No | `True` | Remove leftover test parcels at startup |
| `DB_ECHO` | No | `False` | Log SQL statements |

### Frontend

| Variable | Required | Default | Purpose |
| --- | :---: | --- | --- |
| `VITE_API_BASE_URL` | No | `http://localhost:8000` in development, the hosted API in production builds | Backend address. `/api/v1` is added when missing. |

To build for your own backend, set `VITE_API_BASE_URL` before `npm run build` and add your frontend's address to `BACKEND_CORS_ORIGINS`.

## API reference

All routes below start with `/api/v1`. Full schemas are at `/docs`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/sites` | Built-in sites plus the session's own parcels. Optional `?city=`. |
| `POST` | `/sites` | Save a drawn parcel: `name`, GeoJSON `geometry`, optional `color` (`#RRGGBB`), `city`, `sector_type`, `run_live_gee`. |
| `DELETE` | `/sites/session` | Delete all parcels of the session |
| `POST` | `/sites/session/end` | Same, for the browser's page-close beacon. Takes `?session_id=`. |
| `POST` | `/sites/insights` | Area, location, transit and valuation for a polygon. `tier` is `executive` or `enterprise`. |
| `GET` | `/sites/{id}` | Site details and latest alert |
| `GET` | `/sites/{id}/timeline` | Satellite observations. Optional `start_year`, `end_year`, `sensor`. |
| `GET` | `/sites/{id}/correlations` | NDVI and SAR correlation series |
| `GET` | `/sites/{id}/export/csv` | Raw telemetry as CSV |
| `GET` | `/sites/{id}/executive-summary` | AI brief. `?language=en` or `ro`. |
| `POST` | `/sites/{id}/chat` | Ask the site analyst: `message`, `active_year`, `history`, `language` |
| `GET` | `/map-layers/{layer}` | Map tile URL for `ndvi`, `sar`, `lst` or `true_color`. Takes `?year=`. |

Outside the prefix, `GET /` is a liveness check and `GET /health` tests the Earth Engine connection.

**Sessions.** Send a random ID in the `X-Session-Id` header when creating, listing or deleting drawn parcels. Both views use the same endpoints.

```bash
curl -X POST http://localhost:8000/api/v1/sites \
  -H "Content-Type: application/json" \
  -H "X-Session-Id: 3f0c1b9e-5a53-4c57-9c0e-0d6f5f1f7a11" \
  -d '{
    "name": "Cluj test parcel",
    "color": "#3b82f6",
    "geometry": {
      "type": "Polygon",
      "coordinates": [[[23.600, 46.770], [23.602, 46.770], [23.602, 46.772], [23.600, 46.772], [23.600, 46.770]]]
    }
  }'
```

Polygons must be closed, must not cross themselves, must lie in Romania, and must measure between 100 m² and 50 km². Anything else returns `422`.

## Scope and limitations

- **Built-in sites use demonstration data.** Their archives are synthetic series calibrated to typical activity patterns, not measurements. Parcels you draw use live satellite data.
- **Radar and Sentinel-2 history for drawn parcels covers the last 365 days.** Earlier years come from Landsat.
- **Zoning and flood information is illustrative.** Always confirm it with an Urbanism Certificate and a land registry extract.
- **There is no authentication.** The sign-in window is a preview, and both views are open.
- **Request drafts are never sent.** You copy or download them and submit them yourself.

GeoGround supports early screening. It does not replace an appraisal, a legal check or an official document.

## Attribution and context

GeoGround began as a student geospatial engineering and Earth observation project, and is built for analysis and demonstration.

- Contains modified Copernicus Sentinel data, processed in Google Earth Engine. Sentinel-1 and Sentinel-2 are missions of the European Union's Copernicus programme, operated by ESA.
- Landsat 7, 8 and 9 data courtesy of NASA and the U.S. Geological Survey.
- Map data, transit and geocoding © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL.
- Additional basemaps: Esri World Imagery and OpenTopoMap.

Released under the [MIT License](LICENSE). © 2026 Alexandra Bălătici.
