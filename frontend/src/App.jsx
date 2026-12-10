import { createContext, useContext, useEffect, useRef, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { fetchSites } from "./api/endpoints";
import ExecutiveBriefCard from "./components/ai/ExecutiveBriefCard";
import SiteAssistantSidebar from "./components/ai/SiteAssistantSidebar";
import EnterpriseAnalyticsPanel from "./components/enterprise/EnterpriseAnalyticsPanel";
import LockedEnterpriseTabs from "./components/enterprise/LockedEnterpriseTabs.jsx";
import MapPanel from "./components/MapPanel";
import SiteDetailsCard from "./components/SiteDetailsCard";
import SiteTimelinePanel from "./components/SiteTimelinePanel";
import TimelineSlider from "./components/TimelineSlider";
import TopNavbar from "./features/header/TopNavbar.jsx";
import HeroSection from "./features/hero/HeroSection.jsx";
import LandingPage from "./features/landing/LandingPage.jsx";
import TierStatement from "./features/tier/TierStatement.jsx";
import LoginModal from "./components/auth/LoginModal.jsx";
import BootSplash from "./components/motion/BootSplash.jsx";
import { useLanguage } from "./context/LanguageContext.jsx";
import TutorialOverlay from "./components/tutorial/TutorialOverlay.jsx";
import { useTutorial } from "./components/tutorial/useTutorial.js";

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

  const { t } = useLanguage();
  const selectedSite = sites.find((site) => site.id === selectedSiteId) || null;
  // Enterprise: the single-year telemetry card is hidden by default (the Charts tab and Overview KPIs cover it).
  const [showRawTelemetry, setShowRawTelemetry] = useState(false);
  // Guided tour of the current tier only (Executive and Enterprise are independent).
  const tutorial = useTutorial(viewMode);

  const siteDetails = (
    <SiteDetailsCard
      site={selectedSite}
      loading={loadingSites}
      activeYear={activeYear}
      tier={viewMode}
      onRequestUpgrade={onSignIn}
    />
  );

  const telemetry = (
    <SiteTimelinePanel
      siteId={selectedSite?.id}
      activeYear={activeYear}
      onChangeYear={setActiveYear}
    />
  );

  // Cards rendered right below the map in both tiers.
  const belowMap =
    viewMode === "executive" ? (
      <>
        {siteDetails}
        {telemetry}
      </>
    ) : (
      <>
        {siteDetails}
        {selectedSite && (
          <div className="gg-raw-toggle">
            <button
              type="button"
              className="gg-raw-toggle__btn"
              aria-expanded={showRawTelemetry}
              onClick={() => setShowRawTelemetry((previous) => !previous)}
            >
              <span className="gg-raw-toggle__chevron" aria-hidden="true">›</span>
              {t(showRawTelemetry ? "telemetry.hideRaw" : "telemetry.showRaw")}
            </button>
          </div>
        )}
        {showRawTelemetry && telemetry}
      </>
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
        tutorialOn={tutorial.on}
        onToggleTutorial={tutorial.toggle}
      />
      <HeroSection missionHref="/#mission" />
      <TierStatement key={viewMode} tier={viewMode} />
      <main id="platform" className="platform-workspace gg-workspace">
        <section className="gg-stack">
          <ExecutiveBriefCard siteId={selectedSite?.id} />
          <TimelineSlider activeYear={activeYear} onChangeYear={setActiveYear} />
          {viewMode === "executive" ? (
            <>
              <MapPanel
                sites={sites}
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
              {belowMap}
              <LockedEnterpriseTabs
                site={selectedSite}
                sites={sites}
                selectedSiteId={selectedSiteId}
                onSelectSite={setSelectedSiteId}
                activeYear={activeYear}
                onChangeYear={setActiveYear}
                onUpgrade={onSignIn}
              />
            </>
          ) : (
            <EnterpriseAnalyticsPanel
              sites={sites}
              site={selectedSite}
              selectedSiteId={selectedSiteId}
              onSelectSite={setSelectedSiteId}
              recenterSignal={recenterSignal}
              onRecenter={() => setRecenterSignal((previous) => previous + 1)}
              activeYear={activeYear}
              onChangeYear={setActiveYear}
              insights={belowMap}
              initialTab={location.state?.tab}
            />
          )}
        </section>
        <SiteAssistantSidebar activeSite={selectedSite} activeYear={activeYear} />
      </main>
      <footer className="gg-footnote">
        <p className="gg-footnote__text">{t("academicFooter.text")}</p>
      </footer>
      {tutorial.on && !loadingSites && (
        <TutorialOverlay
          key={viewMode}
          tier={viewMode}
          steps={tutorial.steps}
          step={tutorial.step}
          onNext={tutorial.next}
          onBack={tutorial.back}
          onClose={tutorial.close}
        />
      )}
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
  const onDashboard = location.pathname.startsWith("/executive") || location.pathname.startsWith("/enterprise");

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
      {onDashboard && <BootSplash ready={!loadingSites} />}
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