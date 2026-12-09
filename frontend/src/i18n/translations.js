/**
 * ============================================================================
 * translations.js — EN / RO dictionary for the whole interface
 * ============================================================================
 *
 * - `en` re-uses the editable texts from config/appContent.js (header, hero,
 *   landing) and adds every label that used to be hard-coded in components.
 * - `ro` mirrors the same keys in Romanian. A key missing in `ro` falls back to
 *   English, so a forgotten translation never shows a blank label.
 * - Placeholders in curly braces ({year}, {count}, …) are filled in by t().
 * - Technical acronyms and units stay identical in both languages:
 *   NDVI, SAR, VV, VH, LST, CSV, GEE, GeoJSON, EPSG, dB, °C, %.
 *
 * Usage in a component:
 *   const { t } = useLanguage();
 *   t('map.drawSite')                     -> "Draw a site" / "Desenează un teren"
 *   t('telemetry.title', { year: 2024 })  -> "Telemetry · 2024"
 *   t('assistant.quickPrompts')           -> array of strings
 */
import {
  HEADER_CONTENT,
  HERO_CONTENT,
  LANDING_CONTENT,
} from '../config/appContent.js';

export const AVAILABLE_LANGUAGES = ['en', 'ro'];
export const DEFAULT_LANGUAGE = 'en';

/** BCP-47 locales used for dates and numbers. */
export const LOCALES = { en: 'en-GB', ro: 'ro-RO' };

const ENTERPRISE_PRICE = import.meta.env.VITE_ENTERPRISE_PRICE || '€49';

const en = {
  language: {
    groupLabel: 'Interface language',
    switchTo: 'Switch the interface to {name}',
    names: { en: 'English', ro: 'Română' },
  },

  common: {
    yes: 'Yes',
    no: 'No',
    none: 'none',
    cancel: 'Cancel',
    loading: 'Loading…',
    unknown: 'unknown',
    notAvailable: 'n/a',
  },

  header: {
    ...HEADER_CONTENT,
    homeAriaLabel: 'GeoGround home',
    landingNavAriaLabel: 'Landing page navigation',
    plansLink: 'Plans',
    missionLink: 'Our Mission',
    signIn: 'Sign In',
    siteSelector: {
      hiddenLabel: 'Monitored site',
      ariaLabel: 'Select monitored site',
      loading: 'Loading monitored sites…',
      demoUnavailable: 'Demo sites unavailable',
      empty: 'No monitored sites',
      placeholder: 'Select a site',
    },
  },

  headerBar: {
    subtitle: 'Commercial Real Estate & Site Intelligence',
    source: 'Source: {source}',
    loading: 'loading...',
  },

  hero: {
    ...HERO_CONTENT,
    explorePlans: 'Explore Plans',
  },

  landing: {
    ...LANDING_CONTENT,
    eyebrowDefault: 'For confident decisions',
    eyebrowFeatured: 'Early preview',
    previewBadge: 'PREVIEW',
    featuredNote: 'Indicative pricing · capabilities in development',
    includedTitle: 'Included',
    plannedTitle: 'Planned for Enterprise',
    plans: {
      executive: {
        name: 'Executive',
        audience: 'For investors, agents, and decision-makers tracking property opportunities.',
        price: 'Free',
        summary: 'Monitor sites, review satellite signals, and get a concise AI brief.',
        items: [
          'Interactive satellite map',
          'Site monitoring and available alerts',
          'Year selector and historical context',
          'AI executive brief and site assistant',
        ],
        action: 'Explore Executive',
      },
      enterprise: {
        name: 'Enterprise',
        audience: 'For GIS specialists, analysts, and real estate teams working at scale.',
        price: ENTERPRISE_PRICE,
        cadence: '/ month',
        summary: 'An early look at advanced geospatial intelligence for professional teams.',
        items: [
          'Advanced satellite telemetry and analytics',
          'NDVI and SAR analysis workflows',
          'Detailed change detection and monitoring',
          'Advanced AI intelligence features',
        ],
        action: 'Explore Enterprise Demo',
      },
    },
  },

  auth: {
    closeAriaLabel: 'Close sign-in dialog',
    closeTitle: 'Close',
    eyebrow: 'GEOSPATIAL INTELLIGENCE',
    title: 'Welcome to GeoGround',
    description: 'Sign in to access your geospatial intelligence workspace.',
    previewNotice: 'Sign-in is unavailable in this preview.',
    upgradeNotice:
      'Historical Satellite (GEE) imagery and land valuations from 2000 to 2026 are part of the Enterprise plan. Sign in with an Enterprise account to unlock them.',
    emailLabel: 'Email address',
    emailPlaceholder: 'name@company.com',
    passwordLabel: 'Password',
    passwordPlaceholder: 'Enter your password',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    rememberMe: 'Remember me',
    notAvailableYet: 'Not available yet',
    submit: 'Sign In',
    forgotPassword: 'Forgot password?',
    createAccount: 'Create account',
    forgotNotice: 'Password recovery is not available yet.',
    createNotice: 'Account registration is not available yet.',
    errors: {
      emailRequired: 'Please enter your email address.',
      emailInvalid: 'Please enter a valid email address.',
      passwordRequired: 'Please enter your password.',
    },
  },

  newSite: {
    title: 'New site',
    name: 'Name',
    namePlaceholder: 'e.g. Teren Florești Est',
    city: 'City',
    cityPlaceholder: 'e.g. Cluj-Napoca',
    type: 'Type',
    sectors: {
      Logistics: 'Logistics',
      Industrial: 'Industrial',
      'Retail Park': 'Retail Park',
      'Office Hub': 'Office Hub',
      Residential: 'Residential',
    },
    saving: 'Saving and downloading satellite data (2000 – today)… this can take up to a minute.',
    cancel: 'Cancel',
    save: 'Save site',
    analyzing: 'Analyzing…',
  },

  map: {
    baseLayers: { streets: 'Streets', satellite: 'Satellite', terrain: 'Terrain' },
    layers: {
      historical: 'Historical Satellite (GEE)',
      ndvi: 'Vegetation (NDVI)',
      sar: 'Radar (SAR)',
      lst: 'Surface heat (LST)',
    },
    satellitePanel: {
      title: 'Satellite layers',
      ariaLabel: 'Satellite map layers',
      upgradeBadge: 'Upgrade to Enterprise',
      lockedHint: 'Historical Satellite (GEE) is an Enterprise feature. Sign in to unlock it.',
    },
    sourceBadge: '{sensor} {resolution}m · {year}',
    sourceBadgeLoading: 'Loading {year} imagery…',
    sourceBadgeAriaLabel: 'Historical image source and resolution',
    layerErrors: {
      noImages: 'no images for {year}',
      notConnected: 'Earth Engine not connected',
      failed: 'layer could not be loaded',
    },
    legendScale: {
      ndvi: { low: 'Bare soil / Concrete', high: 'Dense vegetation' },
      sar: { low: 'Flat / Open land', high: 'Buildings / Structures' },
      lst: { low: 'Cool / Green area', high: 'Heat island / Asphalt' },
    },
    monitoredSites: 'Monitored sites',
    layerLoading: '{layer}: loading…',
    drawSite: 'Draw a site',
    drawHint: 'Click on the map to add corners · {count} added',
    undo: 'Undo',
    cancel: 'Cancel',
    finish: 'Finish',
    recenter: 'Recenter',
    recenterTitle: 'Recenter map on selected site',
    legendTitle: 'Site status',
    legendStable: 'Stable',
    legendChange: 'Change detected',
    popupStatus: 'Status: {status}',
    scrollHint: 'Click the map to zoom with the scroll wheel',
    touchHint: 'Tap the map to move it · pinch to zoom',
    fullscreenEnter: 'Expand',
    fullscreenExit: 'Exit Fullscreen',
    fullscreenEnterTitle: 'Expand the map to the whole screen (easier polygon drawing)',
    fullscreenExitTitle: 'Exit fullscreen (Esc)',
  },

  filters: {
    title: 'Land filters',
    activeCount: '{count} active',
    shown: '{shown} of {total} parcels',
    reset: 'Reset',
    show: 'Show',
    hide: 'Hide',
    minArea: 'Minimum area',
    landStatus: 'Land status',
    all: 'All',
    intravilan: 'Intravilan (built-up area)',
    extravilan: 'Extravilan (outside built-up area)',
    excludeFlood: 'Exclude flood-risk zones',
    excludeProtected: 'Exclude protected areas',
    utilities: 'Utilities nearby',
    roadAccess: 'Public road access',
    disclaimer:
      'Illustrative zoning data. Satellite signals do not replace the Urbanism Certificate ' +
      '(Certificat de Urbanism) or the land registry extract; verify both with the local city hall.',
  },

  timeline: {
    label: 'Timeline',
    ariaLabel: 'Focus year',
  },

  metrics: {
    whatLabel: 'What it is',
    readLabel: 'How to read it',
    triggerAriaLabel: 'What does {metric} mean?',
    askAi: 'Ask AI about {metric}',
    askPrompt: 'What is {metric}?',
    historical: {
      name: 'Historical Satellite (GEE)',
      what: 'Real-colour satellite photos of the land for any year from 2000 to 2026, as you would see it from a plane.',
      read:
        'Move the timeline to compare years: new roofs, roads or cleared land appear as grey, white or brown patches ' +
        'where green used to be. 2000–2014 images come from Landsat (30 m per pixel, whole parcels); ' +
        '2015–2026 images come from Sentinel-2 (10 m per pixel, finer detail).',
    },
    ndvi: {
      name: 'NDVI',
      what: 'A score from satellite images that shows how much living green vegetation covers the land.',
      read:
        'Near 0 means bare soil, concrete or roofs; above 0.5 means dense, healthy greenery. ' +
        'A drop of more than about 0.1–0.15 compared with previous years often signals land clearing or construction.',
    },
    sar: {
      name: 'SAR',
      what: 'Satellite radar that sees through clouds and at night, measuring how strongly the ground bounces the signal back.',
      read:
        'Around -20 dB means flat, open land such as fields or water; closer to 0 dB means buildings, metal and structures. ' +
        'A rise of 2–3 dB or more usually means new structures or construction machinery on site.',
    },
    sarVv: {
      name: 'SAR VV',
      what: 'The radar channel most sensitive to walls, roofs and other hard, upright surfaces.',
      read:
        'Low values (about -20 dB) mean open, flat land; high values (near 0 dB) mean buildings. ' +
        'A steady rise of 2–3 dB is a strong sign that something is being built.',
    },
    sarVh: {
      name: 'SAR VH',
      what: 'The radar channel most sensitive to the volume of plants, such as crops, bushes and trees.',
      read:
        'Higher values mean more vegetation structure. A sharp drop in VH together with a rise in VV ' +
        'suggests vegetation was replaced by buildings.',
    },
    lst: {
      name: 'LST',
      what: 'Land surface temperature: how hot the ground itself gets in summer, measured by satellite heat sensors.',
      read:
        'Around 15–25 °C means cool, shaded or green areas; 35–45 °C means heat islands such as asphalt, roofs or bare soil. ' +
        'A summer rise of several degrees over the years often follows paving or building.',
    },
    signal: {
      name: 'Change signal',
      what: 'A simple flag that combines vegetation (NDVI) and radar (SAR) changes into one status for the parcel.',
      read:
        'Green means no change above the thresholds. Amber means vegetation dropped or radar rose enough ' +
        'to suggest clearing or construction; it is strongest when optical and radar agree.',
    },
    connectivity: {
      name: 'Connectivity index',
      what:
        'A 0–100 score for how well the parcel is linked to public transit: the distance to the nearest stop ' +
        'and the number of bus, tram, metro and train stops within about 900 m.',
      read:
        'Above 65 means high connectivity, 35–65 moderate, below 35 car-dependent. ' +
        'Good transit access usually raises land value and makes a site more attractive for housing, offices and retail.',
    },
    valuation: {
      name: 'Land value estimate',
      what:
        'An indicative EUR and RON value built from the city or county benchmark price, ' +
        'adjusted for parcel size, connectivity and a historical Romanian price index (2000–2026).',
      read:
        'Use it for quick comparison and screening, not as an appraisal. Large parcels have a lower price per m²; ' +
        '2007–2008 marks the market peak, followed by the 2009–2013 correction.',
    },
  },

  siteDetails: {
    title: 'Site details',
    loading: 'Loading sites…',
    empty: 'Select a parcel on the map to inspect alerts and telemetry.',
    zoningTitle: 'Zoning · illustrative',
    land: 'Land',
    urbanismPlan: 'Urbanism plan',
    floodRisk: 'Flood risk',
    protectedArea: 'Protected area',
    utilities: 'Utilities',
    roadAccess: 'Road access',
    protectedValues: { natura2000: 'Natura 2000', 'monument-zone': 'Monument zone' },
    note: 'Confirm with the Urbanism Certificate and land registry extract.',
    confirmedByRadar: 'Confirmed by radar',
    unconfirmed: 'Unconfirmed',
    monthsActive: ' · {count} months active',
    winterUncertain: ' · Uncertain (winter data)',
    parcel: {
      title: 'Location & area',
      area: 'Parcel area',
      county: 'County',
      locality: 'City / Locality',
      centroid: 'Centroid',
      resolving: 'Resolving…',
      approxLocation: 'Approximate location from local city bounds (address lookup unavailable).',
    },
    valuation: {
      title: 'Estimated valuation ({year})',
      pricePerM2: 'Price per m²',
      total: 'Total parcel value',
      loading: 'Estimating land value…',
      unavailable: 'Valuation unavailable: the analysis service could not be reached.',
      basis: {
        city: 'Benchmark: {label} urban land',
        county: 'Benchmark: {label} county, peri-urban land',
        national: 'Benchmark: national average',
      },
      rate: '1 EUR = {rate} RON',
      disclaimer:
        'Algorithmic market estimate from city benchmarks, parcel size, transit access and a Romanian price index. Not an appraisal.',
      lockedTitle: 'Historical valuation is an Enterprise feature',
      lockedBody: 'Executive view includes estimates from {from} onwards. Upgrade to see the full 2000–2026 history.',
      upgrade: 'Upgrade to Enterprise',
    },
    transit: {
      title: 'Transit & connectivity',
      loading: 'Checking nearby public transit…',
      unavailable: 'Transit data unavailable.',
      kinds: { bus: 'Bus', tram: 'Tram', metro: 'Metro', train: 'Train' },
      nearest: 'Nearest stop',
      noneInRadius: 'None within {radius} m',
      radiusNote: 'OpenStreetMap stops within {radius} m of the parcel centre.',
      estimated: 'Live transit data unavailable right now; score estimated from the area type.',
      levels: { high: 'High connectivity', moderate: 'Moderate', car_dependent: 'Car-dependent' },
    },
  },

  telemetry: {
    title: 'Telemetry · {year}',
    observations: '{count} obs',
    loading: 'Loading timeline…',
    empty: 'No archived telemetry for {year}.',
  },

  brief: {
    title: 'AI executive brief',
    noSite: 'Select a monitored parcel on the map to generate an executive intelligence brief.',
    error: 'Failed to synthesize executive summary: {error}',
  },

  assistant: {
    fab: 'Ask analyst',
    ariaLabel: 'Site analyst',
    title: 'Site analyst',
    focus: 'Focus {year}',
    closeAriaLabel: 'Close site analyst',
    noParcel: 'No parcel selected',
    selectHint: 'Select a parcel from the map or portfolio list to ask questions about it.',
    connected: 'Connected to {name} ({location}). How can I help you?',
    defaultLocation: 'Romania',
    error: 'Telemetry query error: {error}. Make sure the FastAPI backend is running on port 8000.',
    analysing: 'Analysing…',
    suggested: 'Suggested',
    quickPrompts: [
      'Summarize physical ground changes on this parcel.',
      'How do optical NDVI and SAR radar signals correlate here?',
      'Compare current activity against the 2000–2015 baseline.',
    ],
    placeholder: 'Ask about NDVI, SAR radar, or history…',
    placeholderNoSite: 'Select a site first…',
    ask: 'Ask',
    confidenceShort: 'Conf',
  },

  provider: {
    demo: 'Demo data',
    offline: 'Rule-based · Offline',
  },

  alerts: {
    loading: 'Loading site alerts...',
    empty: 'Select a parcel on the map to inspect active alerts.',
    title: 'Site Alerts & Signal Detection',
    countOne: '{count} Alert',
    countOther: '{count} Alerts',
    none: 'No physical anomalies or construction alerts detected for this site.',
    confirmedBySar: '✓ Confirmed by SAR Radar',
    opticalOnly: '• Optical Signal Only',
    monthsActive: '{count} months active',
    recentlyDetected: 'Recently detected',
    detected: 'Detected: {date}',
  },

  analysis: {
    structural: { label: 'Land conversion / structural buildup', agreement: 'Optical + radar agree' },
    vegetation: { label: 'Vegetation loss (optical only)', agreement: 'Optical only – may be seasonal' },
    radar: { label: 'Radar change (not seen by optical)', agreement: 'Radar only – verify on site' },
    stable: { label: 'Stable', agreement: 'No signal above thresholds' },
  },

  enterprise: {
    title: 'Enterprise analytics',
    emptyDescription:
      'Select a monitored parcel to view telemetry, land ownership, permit feasibility and reports.',
    focusLine: 'Focus year {year} · {region}',
    defaultRegion: 'Romania',
    tabs: {
      overview: 'Overview',
      map: 'Map',
      charts: 'Charts',
      land: 'Land & Permit',
      authorities: 'Authorities',
      team: 'Team',
      export: 'Export',
    },
    overview: {
      telemetrySummary: 'Telemetry summary',
      totalArea: 'Total surface area',
      signalStatus: 'Signal status',
      ownership: 'Ownership',
      permit: 'Permit feasibility',
      crs: 'CRS reference',
      vertices: 'Boundary vertices',
      verticesValue: '{count} points',
      boundary: 'Boundary coordinates',
      vertex: 'Vertex',
      longitude: 'Longitude',
      latitude: 'Latitude',
    },
    ownershipShort: { private: 'Private', state: 'State', municipal: 'Municipal', unknown: 'Unverified' },
    permitShort: { likely: 'likely', conditional: 'conditional', unlikely: 'unlikely' },
    map: {
      colorBy: 'Color by',
      colorOwnership: 'Ownership',
      colorSignal: 'Signal status',
      ownership: 'Ownership',
      all: 'All',
      onlyAlerts: 'Only parcels with alerts',
      count: '{visible}/{total} parcels',
      streetMap: 'Street map',
      satellite: 'Satellite',
      popupOwnership: 'Ownership: {value}',
      popupSignal: 'Signal: {value}',
      alert: 'Alert',
      stable: 'Stable',
      recenter: 'Recenter Map',
    },
    charts: {
      loading: 'Loading telemetry...',
      empty: 'No timeline data for this parcel.',
      ndviChange: 'NDVI change',
      sarChange: 'SAR VV change',
      focusYear: 'Focus year',
      ndviVsSar: 'NDVI (vegetation) vs SAR VV (radar) over time',
      lst: 'Land surface temperature (°C)',
      correlation: 'NDVI / SAR correlation',
      source: 'Data source: {source}',
    },
    land: {
      loading: 'Loading land registry data...',
      empty: 'No land registry data available.',
      ownershipTitle: 'Ownership',
      ownership: {
        private: 'Private',
        state: 'State-owned',
        municipal: 'Municipal / local council',
        unknown: 'Unverified',
      },
      permitStatus: {
        likely: 'Permit likely obtainable',
        conditional: 'Conditional – extra approvals needed',
        unlikely: 'Permit unlikely in current state',
      },
      holder: 'Holder',
      cadastral: 'Cadastral no.',
      landBook: 'Land book',
      landUse: 'Land use',
      zoningTitle: 'Zoning',
      plan: 'Plan',
      buildable: 'Buildable',
      pot: 'POT (max footprint)',
      cut: 'CUT (max density)',
      maxHeight: 'Max height',
      permitTitle: 'Building Permit Feasibility',
      estimatedTimeline: 'Estimated timeline: {months} months',
      askCityHall: 'Ask City Hall',
      requestExtract: 'Request land book extract',
      source: 'Source: {provider}.',
    },
    authorities: {
      newRequest: 'New request',
      authority: 'Authority',
      subject: 'Subject',
      message: 'Message',
      sending: 'Sending...',
      send: 'Send request',
      history: 'Conversation history',
      loading: 'Loading...',
      empty: 'No requests sent for this parcel yet.',
      to: 'To: {name}',
      sent: 'sent',
      template: 'Regarding parcel "{name}" ({region}).\n\nWe kindly request: {request}.\n\nBest regards,',
    },
    team: {
      invalidEmail: 'Please enter a valid email address.',
      inviteLabel: 'Invite by email',
      emailPlaceholder: 'name@company.com',
      role: 'Role',
      sendInvite: 'Send invitation',
      members: 'Team members',
      loading: 'Loading team...',
      name: 'Name',
      email: 'Email',
      status: 'Status',
      remove: 'Remove',
      roles: { owner: 'owner', admin: 'admin', analyst: 'analyst', viewer: 'viewer' },
      statuses: { active: 'active', invited: 'invited' },
    },
    export: {
      csvTitle: 'CSV report',
      csvDescription: 'Parcel data, boundary vertices, full satellite timeline and land registry summary.',
      preparing: 'Preparing...',
      downloadCsv: 'Download CSV',
      geojsonTitle: 'GeoJSON',
      geojsonDescription: 'Parcel polygon with land registry properties, ready for GIS tools.',
      downloadGeojson: 'Download GeoJSON',
      pdfTitle: 'Printable report (PDF)',
      pdfDescription: 'Opens a clean report; choose “Save as PDF” in the print dialog.',
      openReport: 'Open report',
      csv: {
        site: 'Site',
        region: 'Region',
        focusYear: 'Focus year',
        status: 'Status',
        ownership: 'Ownership',
        cadastral: 'Cadastral no.',
        permit: 'Permit feasibility',
        vertexHeader: 'Vertex,Longitude,Latitude',
        timelineHeader: 'Year,Date,Sensor,NDVI,SAR VV (dB),LST (C)',
      },
      report: {
        documentTitle: 'GeoGround report',
        summaryLine: 'Region: {region} • Focus year: {year} • Signal: {status}',
        landTitle: 'Land &amp; ownership',
        ownership: 'Ownership',
        cadastral: 'Cadastral no.',
        zoning: 'Zoning',
        permitTitle: 'Building permit feasibility',
      },
    },
    ai: {
      analyses: {
        drivers: {
          title: 'Explain change drivers',
          prompt: 'Explain what is driving the physical change on this parcel, using NDVI and SAR evidence.',
        },
        risk: {
          title: 'Construction risk assessment',
          prompt: 'Assess the likelihood and stage of construction activity on this parcel and what to monitor next.',
        },
        baseline: {
          title: 'Compare with 2000–2015 baseline',
          prompt: 'Compare current activity against the 2000–2015 baseline and highlight deviations.',
        },
        dd: {
          title: 'Due-diligence summary',
          prompt: 'Write a due-diligence summary for an investor: physical changes, ownership, zoning and permit outlook.',
        },
      },
      heading: 'AI analyses for {name} • focus {year}',
      running: 'Running...',
      rerun: 'Re-run',
      run: 'Run',
      failed: 'Analysis failed: {error}',
      note: 'Without the backend, answers are placeholders. For follow-up questions use the Site Analyst chat on the right.',
    },
    change: {
      loading: 'Loading change detection...',
      empty: 'No timeline data for this parcel.',
      compareTitle: 'Compare two moments in time',
      fromYear: 'From year',
      to: 'to',
      sliderNote: '(timeline slider)',
      ndvi: 'NDVI (vegetation)',
      sar: 'SAR VV (radar, dB)',
      lst: 'Surface temperature',
      yoyTitle: 'Year-over-year NDVI change',
      onset: 'Change onset detected: {year} (vs 2000–2015 baseline)',
      noOnset: 'No sustained change vs 2000–2015 baseline',
      barName: 'NDVI Δ vs previous year',
      legend: 'Grey = within normal range • Yellow = single-signal change • Red = optical and radar agree',
      eventsTitle: 'Detected events & alerts',
      onsetEvent: '– sustained deviation from baseline begins (historical context).',
      recent: 'recent',
      radarConfirmed: ' (radar-confirmed)',
      opticalOnly: ' (optical only)',
      noEvents: 'No change events detected for this parcel.',
    },
    monitoring: {
      monitored: 'Monitored parcels',
      withSignal: 'With active signal',
      openAlerts: 'Open alerts',
      alertsFor: 'Alerts — {name}',
      none: 'No physical anomalies or construction alerts for this site.',
      notifications: 'Notifications for this parcel',
      inApp: 'In-app alerts',
      email: 'Email alerts',
      prefsNote: 'Preferences are saved in this browser. Email delivery needs the backend.',
      watchlist: 'Portfolio watchlist',
      parcel: 'Parcel',
      status: 'Status',
      alerts: 'Alerts',
    },
    workflow: {
      loading: 'Loading analysis...',
      empty: 'No timeline data for this parcel.',
      baselineTitle: 'Baseline period',
      baselineTo: 'Baseline: 2000 to',
      baselineStats: '{n} observations • NDVI μ {ndviMean} (σ {ndviStd}) • SAR μ {sarMean} dB',
      thresholdsTitle: 'Detection thresholds',
      ndviDrop: 'NDVI drop ≥',
      sarRise: 'SAR VV rise ≥',
      resultTitle: 'Result for {year}',
      flaggedCount: '{flagged} of {total} years flagged',
      onset: ' • onset {year}',
      ndviChart: 'NDVI vs baseline − threshold',
      sarChart: 'SAR VV vs baseline + threshold',
      flaggedTitle: 'Flagged years',
      noneFlagged: 'No year exceeds the current thresholds.',
      year: 'Year',
      classification: 'Classification',
    },
  },
};

const ro = {
  language: {
    groupLabel: 'Limba interfeței',
    switchTo: 'Schimbă interfața în {name}',
    names: { en: 'English', ro: 'Română' },
  },

  common: {
    yes: 'Da',
    no: 'Nu',
    none: 'niciunul',
    cancel: 'Anulează',
    loading: 'Se încarcă…',
    unknown: 'necunoscut',
    notAvailable: 'n/d',
  },

  header: {
    brandName: 'GeoGround',
    brandSubtitle: 'Imobiliare comerciale și analiză satelitară',
    brandAriaLabel: 'GeoGround — înapoi sus',
    navAriaLabel: 'Navigare principală',
    navLinks: [
      { label: 'Platformă', targetId: 'platform' },
      { label: 'Misiunea noastră', targetId: 'mission' },
    ],
    dataSourceBadge: {
      live: 'Live',
      demo: 'Demo',
      loading: 'Conectare…',
      liveTooltip: 'Datele vin în timp real din baza PostGIS și din Google Earth Engine.',
      demoTooltip: 'Backend-ul nu este conectat. Se afișează un set de date demonstrativ.',
      loadingTooltip: 'Se verifică conexiunea cu backend-ul…',
    },
    viewSwitcher: {
      ariaLabel: 'Alege modul de afișare',
      executiveLabel: 'Executive',
      enterpriseLabel: 'Enterprise',
    },
    themeToggle: {
      ariaLabel: 'Schimbă tema de culori',
      switchToLightTooltip: 'Treci la tema luminoasă',
      switchToDarkTooltip: 'Treci la tema întunecată',
    },
    mobileMenu: {
      openLabel: 'Deschide meniul',
      closeLabel: 'Închide meniul',
      homeLabel: 'Acasă',
      plansLabel: 'Planuri',
      missionLabel: 'Misiunea noastră',
    },
    authSlot: { ariaLabel: 'Acțiuni cont' },
    homeAriaLabel: 'GeoGround — pagina principală',
    landingNavAriaLabel: 'Navigare pagina de prezentare',
    plansLink: 'Planuri',
    missionLink: 'Misiunea noastră',
    signIn: 'Autentificare',
    siteSelector: {
      hiddenLabel: 'Teren monitorizat',
      ariaLabel: 'Alege terenul monitorizat',
      loading: 'Se încarcă terenurile…',
      demoUnavailable: 'Terenurile demo nu sunt disponibile',
      empty: 'Niciun teren monitorizat',
      placeholder: 'Alege un teren',
    },
  },

  headerBar: {
    subtitle: 'Imobiliare comerciale și analiză de teren',
    source: 'Sursă: {source}',
    loading: 'se încarcă...',
  },

  hero: {
    eyebrow: '',
    title: 'GeoGround',
    headline: 'Descoperă extinderea urbană și construcțiile noi înainte să apară pe piață.',
    description:
      'GeoGround combină date Sentinel-1, Sentinel-2 și Landsat pentru a detecta din timp defrișările și construcțiile de pe parcelele monitorizate, ca să decizi pe baza realității verificate din teren.',
    primaryButton: { label: 'Explorează datele', targetId: 'platform' },
    secondaryButton: { label: 'Misiunea noastră', targetId: 'mission' },
    explorePlans: 'Vezi planurile',
  },

  landing: {
    plansSection: {
      kicker: 'Alege perspectiva',
      title: 'Ia următoarea decizie pe baza unor informații mai bune.',
      description:
        'Explorează astăzi monitorizarea practică a terenurilor și vezi ce pregătim pentru echipele profesioniste.',
    },
    missionSection: {
      kicker: 'Misiunea noastră',
      title: 'Facem vizibilă povestea terenului.',
      description:
        'GeoGround ajută profesioniștii din imobiliare să înțeleagă cum se schimbă terenurile și proprietățile în timp, aducând într-un singur loc observațiile din satelit și analiza amplasamentului.',
    },
    footerTagline: 'Date satelitare pentru decizii imobiliare informate.',
    eyebrowDefault: 'Pentru decizii sigure',
    eyebrowFeatured: 'Previzualizare timpurie',
    previewBadge: 'PREVIEW',
    featuredNote: 'Preț orientativ · funcționalități în dezvoltare',
    includedTitle: 'Inclus',
    plannedTitle: 'Planificat pentru Enterprise',
    plans: {
      executive: {
        name: 'Executive',
        audience: 'Pentru investitori, agenți imobiliari și factori de decizie care urmăresc oportunități.',
        price: 'Gratuit',
        summary: 'Monitorizează terenuri, analizează semnalele din satelit și primește un rezumat AI concis.',
        items: [
          'Hartă satelitară interactivă',
          'Monitorizarea terenurilor și alertele disponibile',
          'Selector de an și context istoric',
          'Rezumat executiv AI și asistent pentru teren',
        ],
        action: 'Explorează Executive',
      },
      enterprise: {
        name: 'Enterprise',
        audience: 'Pentru specialiști GIS, analiști și echipe imobiliare care lucrează la scară mare.',
        price: ENTERPRISE_PRICE,
        cadence: '/ lună',
        summary: 'O primă privire asupra analizei geospațiale avansate pentru echipe profesioniste.',
        items: [
          'Telemetrie și analiză satelitară avansată',
          'Fluxuri de analiză NDVI și SAR',
          'Detecție și monitorizare detaliată a schimbărilor',
          'Funcții AI avansate de analiză',
        ],
        action: 'Explorează demo-ul Enterprise',
      },
    },
  },

  auth: {
    closeAriaLabel: 'Închide fereastra de autentificare',
    closeTitle: 'Închide',
    eyebrow: 'ANALIZĂ GEOSPAȚIALĂ',
    title: 'Bine ai venit în GeoGround',
    description: 'Autentifică-te pentru a accesa spațiul tău de lucru geospațial.',
    previewNotice: 'Autentificarea nu este disponibilă în această versiune preview.',
    upgradeNotice:
      'Imaginile Satelit istoric (GEE) și estimările de preț din 2000 până în 2026 fac parte din planul Enterprise. Autentifică-te cu un cont Enterprise pentru a le debloca.',
    emailLabel: 'Adresă de email',
    emailPlaceholder: 'nume@companie.ro',
    passwordLabel: 'Parolă',
    passwordPlaceholder: 'Introdu parola',
    showPassword: 'Arată parola',
    hidePassword: 'Ascunde parola',
    rememberMe: 'Ține-mă minte',
    notAvailableYet: 'Încă indisponibil',
    submit: 'Autentificare',
    forgotPassword: 'Ai uitat parola?',
    createAccount: 'Creează cont',
    forgotNotice: 'Recuperarea parolei nu este disponibilă încă.',
    createNotice: 'Crearea de conturi nu este disponibilă încă.',
    errors: {
      emailRequired: 'Introdu adresa de email.',
      emailInvalid: 'Introdu o adresă de email validă.',
      passwordRequired: 'Introdu parola.',
    },
  },

  newSite: {
    title: 'Teren nou',
    name: 'Nume',
    namePlaceholder: 'ex. Teren Florești Est',
    city: 'Localitate',
    cityPlaceholder: 'ex. Cluj-Napoca',
    type: 'Tip',
    sectors: {
      Logistics: 'Logistică',
      Industrial: 'Industrial',
      'Retail Park': 'Parc comercial',
      'Office Hub': 'Clădiri de birouri',
      Residential: 'Rezidențial',
    },
    saving: 'Se salvează și se descarcă datele din satelit (2000 – azi)… poate dura până la un minut.',
    cancel: 'Anulează',
    save: 'Salvează terenul',
    analyzing: 'Se analizează…',
  },

  map: {
    baseLayers: { streets: 'Străzi', satellite: 'Satelit', terrain: 'Relief' },
    layers: {
      historical: 'Satelit istoric (GEE)',
      ndvi: 'Vegetație (NDVI)',
      sar: 'Radar (SAR)',
      lst: 'Temperatura solului (LST)',
    },
    satellitePanel: {
      title: 'Straturi satelitare',
      ariaLabel: 'Straturi satelitare ale hărții',
      upgradeBadge: 'Upgrade la Enterprise',
      lockedHint: 'Satelitul istoric (GEE) este o funcție Enterprise. Autentifică-te pentru a o debloca.',
    },
    sourceBadge: '{sensor} {resolution}m · {year}',
    sourceBadgeLoading: 'Se încarcă imaginile din {year}…',
    sourceBadgeAriaLabel: 'Sursa și rezoluția imaginii istorice',
    layerErrors: {
      noImages: 'nu există imagini pentru {year}',
      notConnected: 'Earth Engine nu este conectat',
      failed: 'stratul nu a putut fi încărcat',
    },
    legendScale: {
      ndvi: { low: 'Sol gol / Beton', high: 'Vegetație densă' },
      sar: { low: 'Teren plat / Liber', high: 'Clădiri / Structuri' },
      lst: { low: 'Zonă rece / Verde', high: 'Insulă de căldură / Asfalt' },
    },
    monitoredSites: 'Terenuri monitorizate',
    layerLoading: '{layer}: se încarcă…',
    drawSite: 'Desenează un teren',
    drawHint: 'Dă clic pe hartă pentru a adăuga colțuri · {count} adăugate',
    undo: 'Anulează ultimul',
    cancel: 'Renunță',
    finish: 'Finalizează',
    recenter: 'Recentrează',
    recenterTitle: 'Recentrează harta pe terenul selectat',
    legendTitle: 'Starea terenului',
    legendStable: 'Stabil',
    legendChange: 'Schimbare detectată',
    popupStatus: 'Stare: {status}',
    scrollHint: 'Dă clic pe hartă ca să folosești rotița pentru zoom',
    touchHint: 'Atinge harta ca s-o muți · ciupește pentru zoom',
    fullscreenEnter: 'Extinde',
    fullscreenExit: 'Ieși din ecran complet',
    fullscreenEnterTitle: 'Extinde harta pe tot ecranul (desenare mai ușoară a poligonului)',
    fullscreenExitTitle: 'Ieși din ecran complet (Esc)',
  },

  filters: {
    title: 'Filtre teren',
    activeCount: '{count} active',
    shown: '{shown} din {total} parcele',
    reset: 'Resetează',
    show: 'Arată',
    hide: 'Ascunde',
    minArea: 'Suprafață minimă',
    landStatus: 'Încadrarea terenului',
    all: 'Toate',
    intravilan: 'Intravilan (în zona construită)',
    extravilan: 'Extravilan (în afara zonei construite)',
    excludeFlood: 'Exclude zonele inundabile',
    excludeProtected: 'Exclude ariile protejate',
    utilities: 'Utilități în apropiere',
    roadAccess: 'Acces la drum public',
    disclaimer:
      'Date de zonare orientative. Semnalele din satelit nu înlocuiesc Certificatul de Urbanism ' +
      'sau extrasul de carte funciară; verifică-le pe amândouă la primăria locală.',
  },

  timeline: {
    label: 'Cronologie',
    ariaLabel: 'Anul analizat',
  },

  metrics: {
    whatLabel: 'Ce este',
    readLabel: 'Cum citești valorile',
    triggerAriaLabel: 'Ce înseamnă {metric}?',
    askAi: 'Întreabă AI despre {metric}',
    askPrompt: 'Ce este {metric}?',
    historical: {
      name: 'Satelit istoric (GEE)',
      what: 'Fotografii din satelit în culori reale ale terenului, pentru orice an din 2000 până în 2026, cum l-ai vedea din avion.',
      read:
        'Mută cronologia ca să compari anii: acoperișurile, drumurile noi sau terenul defrișat apar ca pete gri, albe sau maro ' +
        'acolo unde înainte era verde. Imaginile din 2000–2014 provin de la Landsat (30 m pe pixel, parcele întregi); ' +
        'cele din 2015–2026 provin de la Sentinel-2 (10 m pe pixel, detalii mai fine).',
    },
    ndvi: {
      name: 'NDVI',
      what: 'Un scor calculat din imagini satelitare care arată câtă vegetație verde, vie, acoperă terenul.',
      read:
        'Aproape de 0 înseamnă sol gol, beton sau acoperișuri; peste 0,5 înseamnă vegetație densă și sănătoasă. ' +
        'O scădere de peste aproximativ 0,1–0,15 față de anii anteriori semnalează adesea defrișare sau construcții.',
    },
    sar: {
      name: 'SAR',
      what: 'Radar satelitar care vede prin nori și noaptea, măsurând cât de puternic reflectă solul semnalul înapoi.',
      read:
        'În jur de -20 dB înseamnă teren plat și liber, cum ar fi câmpuri sau apă; aproape de 0 dB înseamnă clădiri, metal și structuri. ' +
        'O creștere de 2–3 dB sau mai mult indică de obicei structuri noi sau utilaje de construcții pe teren.',
    },
    sarVv: {
      name: 'SAR VV',
      what: 'Canalul radar cel mai sensibil la pereți, acoperișuri și alte suprafețe dure, verticale.',
      read:
        'Valorile mici (în jur de -20 dB) înseamnă teren liber, plat; valorile mari (aproape de 0 dB) înseamnă clădiri. ' +
        'O creștere constantă de 2–3 dB este un semn puternic că se construiește ceva.',
    },
    sarVh: {
      name: 'SAR VH',
      what: 'Canalul radar cel mai sensibil la volumul plantelor, cum ar fi culturi, tufișuri și copaci.',
      read:
        'Valorile mai mari înseamnă mai multă vegetație. O scădere bruscă a VH împreună cu o creștere a VV ' +
        'sugerează că vegetația a fost înlocuită de clădiri.',
    },
    lst: {
      name: 'LST',
      what: 'Temperatura suprafeței terenului: cât de cald devine solul vara, măsurată de senzorii termici ai sateliților.',
      read:
        'În jur de 15–25 °C înseamnă zone răcoroase, umbrite sau verzi; 35–45 °C înseamnă insule de căldură precum asfalt, acoperișuri sau sol gol. ' +
        'O creștere de câteva grade vara, de-a lungul anilor, urmează adesea asfaltării sau construcțiilor.',
    },
    signal: {
      name: 'Semnal de schimbare',
      what: 'Un indicator simplu care combină schimbările de vegetație (NDVI) și radar (SAR) într-o singură stare a parcelei.',
      read:
        'Verde înseamnă nicio schimbare peste praguri. Chihlimbar înseamnă că vegetația a scăzut sau radarul a crescut suficient ' +
        'cât să sugereze defrișare sau construcții; semnalul e cel mai puternic când opticul și radarul concordă.',
    },
    connectivity: {
      name: 'Indice de conectivitate',
      what:
        'Un scor 0–100 care măsoară cât de bine este legată parcela de transportul public: distanța până la cea mai apropiată stație ' +
        'și numărul de stații de autobuz, tramvai, metrou și tren pe o rază de circa 900 m.',
      read:
        'Peste 65 înseamnă conectivitate ridicată, 35–65 moderată, sub 35 zonă dependentă de mașină. ' +
        'Accesul bun la transport crește de obicei valoarea terenului și atractivitatea pentru locuințe, birouri și retail.',
    },
    valuation: {
      name: 'Estimare preț teren',
      what:
        'O valoare orientativă în EUR și RON calculată din prețul de referință al orașului sau județului, ' +
        'ajustată după suprafața parcelei, conectivitate și un indice istoric al prețurilor din România (2000–2026).',
      read:
        'Folosește-o pentru comparații și filtrare rapidă, nu ca evaluare. Parcelele mari au un preț pe m² mai mic; ' +
        'anii 2007–2008 marchează vârful pieței, urmat de corecția din 2009–2013.',
    },
  },

  siteDetails: {
    title: 'Detalii teren',
    loading: 'Se încarcă terenurile…',
    empty: 'Selectează o parcelă pe hartă pentru a vedea alertele și telemetria.',
    zoningTitle: 'Zonare · orientativ',
    land: 'Teren',
    urbanismPlan: 'Plan urbanistic',
    floodRisk: 'Risc de inundații',
    protectedArea: 'Arie protejată',
    utilities: 'Utilități',
    roadAccess: 'Acces drum',
    protectedValues: { natura2000: 'Natura 2000', 'monument-zone': 'Zonă de monumente' },
    note: 'Confirmă cu Certificatul de Urbanism și extrasul de carte funciară.',
    confirmedByRadar: 'Confirmat de radar',
    unconfirmed: 'Neconfirmat',
    monthsActive: ' · activă de {count} luni',
    winterUncertain: ' · Incert (date de iarnă)',
    parcel: {
      title: 'Localizare și suprafață',
      area: 'Suprafață teren',
      county: 'Județ',
      locality: 'Oraș / Localitate',
      centroid: 'Centroid',
      resolving: 'Se identifică…',
      approxLocation: 'Localizare aproximativă din limitele locale ale orașelor (căutarea adresei nu este disponibilă).',
    },
    valuation: {
      title: 'Estimare preț ({year})',
      pricePerM2: 'Preț pe m²',
      total: 'Valoare totală teren',
      loading: 'Se estimează valoarea terenului…',
      unavailable: 'Estimarea nu este disponibilă: serviciul de analiză nu a putut fi contactat.',
      basis: {
        city: 'Referință: teren urban {label}',
        county: 'Referință: județul {label}, teren periurban',
        national: 'Referință: medie națională',
      },
      rate: '1 EUR = {rate} RON',
      disclaimer:
        'Estimare algoritmică de piață din repere pe orașe, suprafața parcelei, accesul la transport și un indice de prețuri din România. Nu este o evaluare autorizată.',
      lockedTitle: 'Istoricul de prețuri este o funcție Enterprise',
      lockedBody: 'Vizualizarea Executive include estimări începând cu {from}. Treci la Enterprise pentru tot istoricul 2000–2026.',
      upgrade: 'Upgrade la Enterprise',
    },
    transit: {
      title: 'Transport și conectivitate',
      loading: 'Se verifică transportul public din apropiere…',
      unavailable: 'Datele de transport nu sunt disponibile.',
      kinds: { bus: 'Autobuz', tram: 'Tramvai', metro: 'Metrou', train: 'Tren' },
      nearest: 'Cea mai apropiată stație',
      noneInRadius: 'Niciuna pe o rază de {radius} m',
      radiusNote: 'Stații OpenStreetMap pe o rază de {radius} m de centrul parcelei.',
      estimated: 'Datele de transport în timp real nu sunt disponibile acum; scorul este estimat după tipul zonei.',
      levels: { high: 'Conectivitate ridicată', moderate: 'Moderată', car_dependent: 'Dependent de mașină' },
    },
  },

  telemetry: {
    title: 'Telemetrie · {year}',
    observations: '{count} obs.',
    loading: 'Se încarcă cronologia…',
    empty: 'Nu există telemetrie arhivată pentru {year}.',
  },

  brief: {
    title: 'Rezumat executiv AI',
    noSite: 'Selectează o parcelă monitorizată pe hartă pentru a genera rezumatul executiv.',
    error: 'Rezumatul executiv nu a putut fi generat: {error}',
  },

  assistant: {
    fab: 'Întreabă analistul',
    ariaLabel: 'Analist teren',
    title: 'Analist teren',
    focus: 'An {year}',
    closeAriaLabel: 'Închide analistul',
    noParcel: 'Nicio parcelă selectată',
    selectHint: 'Selectează o parcelă de pe hartă sau din portofoliu ca să pui întrebări despre ea.',
    connected: 'Conectat la {name} ({location}). Cu ce te pot ajuta?',
    defaultLocation: 'România',
    error: 'Eroare la interogarea datelor: {error}. Verifică dacă backend-ul FastAPI rulează pe portul 8000.',
    analysing: 'Se analizează…',
    suggested: 'Sugestii',
    quickPrompts: [
      'Rezumă schimbările fizice de pe această parcelă.',
      'Cum se corelează aici semnalele optice NDVI cu cele radar SAR?',
      'Compară activitatea actuală cu referința 2000–2015.',
    ],
    placeholder: 'Întreabă despre NDVI, radar SAR sau istoric…',
    placeholderNoSite: 'Alege mai întâi un teren…',
    ask: 'Trimite',
    confidenceShort: 'Încr.',
  },

  provider: {
    demo: 'Date demo',
    offline: 'Pe bază de reguli · Offline',
  },

  alerts: {
    loading: 'Se încarcă alertele...',
    empty: 'Selectează o parcelă pe hartă pentru a vedea alertele active.',
    title: 'Alerte și detecție de semnal',
    countOne: '{count} alertă',
    countOther: '{count} alerte',
    none: 'Nu au fost detectate anomalii fizice sau construcții pe acest teren.',
    confirmedBySar: '✓ Confirmat de radarul SAR',
    opticalOnly: '• Doar semnal optic',
    monthsActive: 'activă de {count} luni',
    recentlyDetected: 'Detectată recent',
    detected: 'Detectată: {date}',
  },

  analysis: {
    structural: { label: 'Conversie de teren / construcții noi', agreement: 'Optic și radar concordă' },
    vegetation: { label: 'Pierdere de vegetație (doar optic)', agreement: 'Doar optic – poate fi sezonier' },
    radar: { label: 'Schimbare radar (nevăzută optic)', agreement: 'Doar radar – verifică pe teren' },
    stable: { label: 'Stabil', agreement: 'Niciun semnal peste praguri' },
  },

  enterprise: {
    title: 'Analiză Enterprise',
    emptyDescription:
      'Selectează o parcelă monitorizată pentru telemetrie, proprietate, fezabilitatea autorizației și rapoarte.',
    focusLine: 'An analizat {year} · {region}',
    defaultRegion: 'România',
    tabs: {
      overview: 'Prezentare',
      map: 'Hartă',
      charts: 'Grafice',
      land: 'Teren și autorizație',
      authorities: 'Autorități',
      team: 'Echipă',
      export: 'Export',
    },
    overview: {
      telemetrySummary: 'Sinteză telemetrie',
      totalArea: 'Suprafață totală',
      signalStatus: 'Starea semnalului',
      ownership: 'Proprietate',
      permit: 'Fezabilitate autorizație',
      crs: 'Sistem de coordonate',
      vertices: 'Vârfuri contur',
      verticesValue: '{count} puncte',
      boundary: 'Coordonatele conturului',
      vertex: 'Vârf',
      longitude: 'Longitudine',
      latitude: 'Latitudine',
    },
    ownershipShort: { private: 'Privat', state: 'Stat', municipal: 'Municipal', unknown: 'Neverificat' },
    permitShort: { likely: 'probabilă', conditional: 'condiționată', unlikely: 'improbabilă' },
    map: {
      colorBy: 'Colorează după',
      colorOwnership: 'Proprietate',
      colorSignal: 'Starea semnalului',
      ownership: 'Proprietate',
      all: 'Toate',
      onlyAlerts: 'Doar parcelele cu alerte',
      count: '{visible}/{total} parcele',
      streetMap: 'Hartă stradală',
      satellite: 'Satelit',
      popupOwnership: 'Proprietate: {value}',
      popupSignal: 'Semnal: {value}',
      alert: 'Alertă',
      stable: 'Stabil',
      recenter: 'Recentrează harta',
    },
    charts: {
      loading: 'Se încarcă telemetria...',
      empty: 'Nu există date istorice pentru această parcelă.',
      ndviChange: 'Variație NDVI',
      sarChange: 'Variație SAR VV',
      focusYear: 'An analizat',
      ndviVsSar: 'NDVI (vegetație) vs SAR VV (radar) în timp',
      lst: 'Temperatura suprafeței solului (°C)',
      correlation: 'Corelație NDVI / SAR',
      source: 'Sursa datelor: {source}',
    },
    land: {
      loading: 'Se încarcă datele de carte funciară...',
      empty: 'Nu există date de carte funciară.',
      ownershipTitle: 'Proprietate',
      ownership: {
        private: 'Proprietate privată',
        state: 'Proprietatea statului',
        municipal: 'Municipal / consiliul local',
        unknown: 'Neverificat',
      },
      permitStatus: {
        likely: 'Autorizație probabil obținută',
        conditional: 'Condiționat – necesită avize suplimentare',
        unlikely: 'Autorizație puțin probabilă în starea actuală',
      },
      holder: 'Titular',
      cadastral: 'Nr. cadastral',
      landBook: 'Carte funciară',
      landUse: 'Categorie de folosință',
      zoningTitle: 'Zonare',
      plan: 'Plan',
      buildable: 'Construibil',
      pot: 'POT (procent de ocupare)',
      cut: 'CUT (coeficient de utilizare)',
      maxHeight: 'Înălțime maximă',
      permitTitle: 'Fezabilitatea autorizației de construire',
      estimatedTimeline: 'Durată estimată: {months} luni',
      askCityHall: 'Întreabă primăria',
      requestExtract: 'Solicită extras de carte funciară',
      source: 'Sursă: {provider}.',
    },
    authorities: {
      newRequest: 'Solicitare nouă',
      authority: 'Autoritate',
      subject: 'Subiect',
      message: 'Mesaj',
      sending: 'Se trimite...',
      send: 'Trimite solicitarea',
      history: 'Istoric conversație',
      loading: 'Se încarcă...',
      empty: 'Nicio solicitare trimisă încă pentru această parcelă.',
      to: 'Către: {name}',
      sent: 'trimis',
      template:
        'Referitor la parcela „{name}” ({region}).\n\nVă rugăm respectuos: {request}.\n\nCu stimă,',
    },
    team: {
      invalidEmail: 'Introdu o adresă de email validă.',
      inviteLabel: 'Invită prin email',
      emailPlaceholder: 'nume@companie.ro',
      role: 'Rol',
      sendInvite: 'Trimite invitația',
      members: 'Membrii echipei',
      loading: 'Se încarcă echipa...',
      name: 'Nume',
      email: 'Email',
      status: 'Stare',
      remove: 'Elimină',
      roles: { owner: 'proprietar', admin: 'administrator', analyst: 'analist', viewer: 'vizualizator' },
      statuses: { active: 'activ', invited: 'invitat' },
    },
    export: {
      csvTitle: 'Raport CSV',
      csvDescription: 'Datele parcelei, vârfurile conturului, istoricul satelitar complet și sinteza de carte funciară.',
      preparing: 'Se pregătește...',
      downloadCsv: 'Descarcă CSV',
      geojsonTitle: 'GeoJSON',
      geojsonDescription: 'Poligonul parcelei cu proprietățile de carte funciară, gata pentru instrumente GIS.',
      downloadGeojson: 'Descarcă GeoJSON',
      pdfTitle: 'Raport printabil (PDF)',
      pdfDescription: 'Deschide un raport curat; alege „Salvează ca PDF” în fereastra de imprimare.',
      openReport: 'Deschide raportul',
      csv: {
        site: 'Teren',
        region: 'Regiune',
        focusYear: 'An analizat',
        status: 'Stare',
        ownership: 'Proprietate',
        cadastral: 'Nr. cadastral',
        permit: 'Fezabilitate autorizație',
        vertexHeader: 'Vârf,Longitudine,Latitudine',
        timelineHeader: 'An,Dată,Senzor,NDVI,SAR VV (dB),LST (C)',
      },
      report: {
        documentTitle: 'Raport GeoGround',
        summaryLine: 'Regiune: {region} • An analizat: {year} • Semnal: {status}',
        landTitle: 'Teren și proprietate',
        ownership: 'Proprietate',
        cadastral: 'Nr. cadastral',
        zoning: 'Zonare',
        permitTitle: 'Fezabilitatea autorizației de construire',
      },
    },
    ai: {
      analyses: {
        drivers: {
          title: 'Explică cauzele schimbării',
          prompt: 'Explică ce determină schimbarea fizică de pe această parcelă, folosind dovezile NDVI și SAR.',
        },
        risk: {
          title: 'Evaluarea riscului de construcție',
          prompt: 'Evaluează probabilitatea și stadiul construcțiilor de pe această parcelă și ce ar trebui urmărit în continuare.',
        },
        baseline: {
          title: 'Compară cu referința 2000–2015',
          prompt: 'Compară activitatea actuală cu referința 2000–2015 și evidențiază abaterile.',
        },
        dd: {
          title: 'Rezumat de due diligence',
          prompt: 'Scrie un rezumat de due diligence pentru un investitor: schimbări fizice, proprietate, zonare și perspectiva autorizației.',
        },
      },
      heading: 'Analize AI pentru {name} • anul {year}',
      running: 'Rulează...',
      rerun: 'Rulează din nou',
      run: 'Rulează',
      failed: 'Analiza a eșuat: {error}',
      note: 'Fără backend, răspunsurile sunt doar exemple. Pentru întrebări suplimentare folosește chatul Analist teren din dreapta.',
    },
    change: {
      loading: 'Se încarcă detecția schimbărilor...',
      empty: 'Nu există date istorice pentru această parcelă.',
      compareTitle: 'Compară două momente în timp',
      fromYear: 'Din anul',
      to: 'până în',
      sliderNote: '(cronologie)',
      ndvi: 'NDVI (vegetație)',
      sar: 'SAR VV (radar, dB)',
      lst: 'Temperatura solului',
      yoyTitle: 'Variația NDVI de la an la an',
      onset: 'Începutul schimbării: {year} (față de referința 2000–2015)',
      noOnset: 'Nicio schimbare susținută față de referința 2000–2015',
      barName: 'Δ NDVI față de anul anterior',
      legend: 'Gri = în limite normale • Galben = schimbare pe un singur semnal • Roșu = optic și radar concordă',
      eventsTitle: 'Evenimente și alerte detectate',
      onsetEvent: '– începe o abatere susținută de la referință (context istoric).',
      recent: 'recent',
      radarConfirmed: ' (confirmat de radar)',
      opticalOnly: ' (doar optic)',
      noEvents: 'Nu au fost detectate schimbări pe această parcelă.',
    },
    monitoring: {
      monitored: 'Parcele monitorizate',
      withSignal: 'Cu semnal activ',
      openAlerts: 'Alerte deschise',
      alertsFor: 'Alerte — {name}',
      none: 'Nicio anomalie fizică sau alertă de construcție pentru acest teren.',
      notifications: 'Notificări pentru această parcelă',
      inApp: 'Alerte în aplicație',
      email: 'Alerte pe email',
      prefsNote: 'Preferințele se salvează în acest browser. Trimiterea pe email necesită backend-ul.',
      watchlist: 'Portofoliu urmărit',
      parcel: 'Parcelă',
      status: 'Stare',
      alerts: 'Alerte',
    },
    workflow: {
      loading: 'Se încarcă analiza...',
      empty: 'Nu există date istorice pentru această parcelă.',
      baselineTitle: 'Perioada de referință',
      baselineTo: 'Referință: 2000 până în',
      baselineStats: '{n} observații • NDVI μ {ndviMean} (σ {ndviStd}) • SAR μ {sarMean} dB',
      thresholdsTitle: 'Praguri de detecție',
      ndviDrop: 'Scădere NDVI ≥',
      sarRise: 'Creștere SAR VV ≥',
      resultTitle: 'Rezultat pentru {year}',
      flaggedCount: '{flagged} din {total} ani semnalați',
      onset: ' • început {year}',
      ndviChart: 'NDVI vs referință − prag',
      sarChart: 'SAR VV vs referință + prag',
      flaggedTitle: 'Ani semnalați',
      noneFlagged: 'Niciun an nu depășește pragurile actuale.',
      year: 'An',
      classification: 'Clasificare',
    },
  },
};

export const translations = { en, ro };

function lookup(dictionary, key) {
  return key.split('.').reduce(
    (node, part) => (node !== null && node !== undefined ? node[part] : undefined),
    dictionary,
  );
}

function interpolate(text, vars) {
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name) =>
    vars[name] !== undefined && vars[name] !== null ? String(vars[name]) : match,
  );
}

/**
 * Translate a dotted key. Strings get their {placeholders} filled in; arrays and
 * objects (quick prompts, plan feature lists) are returned as they are.
 * Missing keys fall back to English, then to the key itself.
 */
export function translate(language, key, vars) {
  let value = lookup(translations[language] || translations[DEFAULT_LANGUAGE], key);
  if (value === undefined) value = lookup(translations[DEFAULT_LANGUAGE], key);
  if (value === undefined) return key;
  return typeof value === 'string' ? interpolate(value, vars) : value;
}
