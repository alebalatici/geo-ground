import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { fetchSites } from "./api/endpoints";
import ExecutiveBriefCard from "./components/ai/ExecutiveBriefCard";
import SiteAssistantSidebar from "./components/ai/SiteAssistantSidebar";
import EnterpriseAnalyticsPanel from "./components/enterprise/EnterpriseAnalyticsPanel";
import SiteFilterPanel from "./components/filters/SiteFilterPanel";
import MapPanel from "./components/MapPanel";
import SiteDetailsCard from "./components/SiteDetailsCard";
import SiteTimelinePanel from "./components/SiteTimelinePanel";
import TimelineSlider from "./components/TimelineSlider";
import TopNavbar from "./features/header/TopNavbar.jsx";
import HeroSection from "./features/hero/HeroSection.jsx";
import LandingPage from "./features/landing/LandingPage.jsx";
import LoginModal from "./components/auth/LoginModal.jsx";
import { DEFAULT_FILTERS, filterSites } from "./utils/siteFilters";

const DashboardContext = createContext(null);

function DashboardPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const viewMode = location.pathname === "/enterprise" ? "enterprise" : "executive";
  const {
    sites,
    dataSource,
    selectedSiteId,
    setSelectedSiteId,
    activeYear,
    setActiveYear,
    loadingSites,
    recenterSignal,
    setRecenterSignal,
    addSite,
    onSignIn,
  } = useContext(DashboardContext);

  const selectedSite = sites.find((site) => site.id === selectedSiteId) || null;
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const filteredSites = useMemo(() => filterSites(sites, filters), [sites, filters]);

  const insights = (
    <div className="gg-insights">
      <ExecutiveBriefCard siteId={selectedSite?.id} />
      <SiteDetailsCard
        site={selectedSite}
        loading={loadingSites}
        activeYear={activeYear}
        tier={viewMode}
        onRequestUpgrade={onSignIn}
      />
      <SiteTimelinePanel
        siteId={selectedSite?.id}
        activeYear={activeYear}
        onChangeYear={setActiveYear}
      />
    </div>
  );

  return (
    <div className="app-shell">
      <TopNavbar
        viewMode={viewMode}
        onViewModeChange={(mode) => navigate(`/${mode}`)}
        dataSource={dataSource}
        isLoading={loadingSites}
        sites={sites}
        selectedSiteId={selectedSiteId}
        onSelectSite={(id) => {
          setSelectedSiteId(id);
          setRecenterSignal((previous) => previous + 1);
        }}
        onSignIn={onSignIn}
      />
      <HeroSection missionHref="/#mission" />
      <main id="platform" className="platform-workspace gg-workspace">
        <section className="gg-stack">
          <SiteFilterPanel
            filters={filters}
            onChange={setFilters}
            shownCount={filteredSites.length}
            totalCount={sites.length}
          />
          <TimelineSlider activeYear={activeYear} onChangeYear={setActiveYear} />
          {viewMode === "executive" ? (
            <>
              <MapPanel
                sites={filteredSites}
                activeYear={activeYear}
                onChangeYear={setActiveYear}
                selectedSiteId={selectedSiteId}
                onSelectSite={setSelectedSiteId}
                recenterSignal={recenterSignal}
                onRecenter={() => setRecenterSignal((previous) => previous + 1)}
                onSiteCreated={addSite}
                tier="executive"
                onRequestUpgrade={onSignIn}
              />
              {insights}
            </>
          ) : (
            <EnterpriseAnalyticsPanel
              sites={filteredSites}
              site={selectedSite}
              selectedSiteId={selectedSiteId}
              onSelectSite={setSelectedSiteId}
              recenterSignal={recenterSignal}
              onRecenter={() => setRecenterSignal((previous) => previous + 1)}
              activeYear={activeYear}
              onChangeYear={setActiveYear}
              insights={insights}
            />
          )}
        </section>
        <SiteAssistantSidebar activeSite={selectedSite} activeYear={activeYear} />
      </main>
    </div>
  );
}

function AppRoutes() {
  const location = useLocation();
  const [sites, setSites] = useState([]);
  const [dataSource, setDataSource] = useState("mock");
  const [selectedSiteId, setSelectedSiteId] = useState(null);
  const [activeYear, setActiveYear] = useState(2026);
  const [loadingSites, setLoadingSites] = useState(true);
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [loginOpen, setLoginOpen] = useState(false);
  // Why the sign-in dialog was opened: null (header button) or "upgrade" (locked Enterprise feature).
  const [loginReason, setLoginReason] = useState(null);
  const openLogin = (reason = null) => {
    setLoginReason(typeof reason === "string" ? reason : null);
    setLoginOpen(true);
  };
  const loadedSites = useRef(false);

  useEffect(() => {
    if (!location.pathname.startsWith("/executive") && !location.pathname.startsWith("/enterprise")) return;
    if (loadedSites.current) return;
    loadedSites.current = true;
    fetchSites()
      .then(({ data, source }) => {
        setSites(data);
        setDataSource(source);
        setSelectedSiteId((previous) => previous ?? data[0]?.id ?? null);
      })
      .finally(() => setLoadingSites(false));
  }, [location.pathname]);

  return (
    <DashboardContext.Provider
      value={{
        sites,
        dataSource,
        selectedSiteId,
        setSelectedSiteId,
        activeYear,
        setActiveYear,
        loadingSites,
        recenterSignal,
        setRecenterSignal,
        addSite: (site) => {
          setSites((previous) => [...previous, site]);
          setSelectedSiteId(site.id);
          setRecenterSignal((previous) => previous + 1);
        },
        onSignIn: openLogin,
      }}
    >
      <Routes>
        <Route path="/" element={<LandingPage onSignIn={() => openLogin()} />} />
        <Route path="/executive" element={<DashboardPage />} />
        <Route path="/enterprise" element={<DashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <LoginModal open={loginOpen} reason={loginReason} onClose={() => setLoginOpen(false)} />
    </DashboardContext.Provider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}