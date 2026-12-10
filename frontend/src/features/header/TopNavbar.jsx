import { useCallback, useEffect, useId, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { scrollToSection, scrollToTop } from '../../utils/scrollHelpers.js';
import LanguageSwitcher from './LanguageSwitcher.jsx';
import ThemeToggleButton from './ThemeToggleButton.jsx';
import './navbar.css';

const VIEW_OPTIONS = [
  { value: 'executive', labelKey: 'header.viewSwitcher.executiveLabel' },
  { value: 'enterprise', labelKey: 'header.viewSwitcher.enterpriseLabel' },
];

// Shown only while the built-in demo dataset is displayed. With live data (or while
// connecting) nothing is rendered, so the production interface stays clean.
function DataBadge({ dataSource, isLoading }) {
  const { t } = useLanguage();
  if (isLoading || dataSource === 'api') return null;
  return (
    <span className="data-badge" title={t('header.dataSourceBadge.demoTooltip')} role="status">
      {t('header.dataSourceBadge.demo')}
    </span>
  );
}

// Tutorial: ON / OFF pill. Each tier (Executive / Enterprise) keeps its own setting.
function TutorialToggle({ on, onToggle, tier, placement }) {
  const { t } = useLanguage();
  const state = t(on ? 'tutorial.toggle.on' : 'tutorial.toggle.off');
  return (
    <button
      type="button"
      className={`tutorial-toggle tutorial-toggle--${placement}${on ? ' tutorial-toggle--on' : ''}`}
      data-tour="tutorial-toggle"
      aria-pressed={on}
      aria-label={t(on ? 'tutorial.toggle.ariaOn' : 'tutorial.toggle.ariaOff', { tier: t(`tutorial.eyebrow.${tier}`) })}
      title={t(on ? 'tutorial.toggle.ariaOn' : 'tutorial.toggle.ariaOff', { tier: t(`tutorial.eyebrow.${tier}`) })}
      onClick={onToggle}
    >
      <span className="tutorial-toggle__dot" aria-hidden="true" />
      <span className="tutorial-toggle__glyph" aria-hidden="true">?</span>
      <span className="tutorial-toggle__label">{t('tutorial.toggle.label')}:</span>
      <span className="tutorial-toggle__state">{state}</span>
    </button>
  );
}

// Must match the breakpoint in navbar.css where the hamburger button appears.
const MOBILE_MENU_QUERY = '(max-width: 720px)';

function MenuIcon({ open }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {open ? (
        <path d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
  );
}

// Back to the landing page (hero, plans, mission, data sources), next to the view switcher.
function HomeButton() {
  const { t } = useLanguage();
  const label = t('header.mobileMenu.homeLabel');
  return (
    <Link to="/" className="navbar-home" title={label} aria-label={label}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3.5 11 12 4l8.5 7" />
        <path d="M6 9.5V20h12V9.5" />
        <path d="M10 20v-5.5h4V20" />
      </svg>
      <span className="navbar-home__label">{label}</span>
    </Link>
  );
}

/**
 * Small-screen menu: a panel that drops down under the bar, with large touch
 * targets. Closes on Escape, on a link tap, on a tap outside and when the
 * window grows past the mobile breakpoint.
 */
function MobileMenu({ open, onClose, menuId, isLanding, onSignIn }) {
  const { t } = useLanguage();
  const labels = t('header.mobileMenu');

  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    const media = window.matchMedia(MOBILE_MENU_QUERY);
    const handleMedia = (event) => {
      if (!event.matches) onClose();
    };
    document.addEventListener('keydown', handleKey);
    media.addEventListener('change', handleMedia);
    document.documentElement.classList.add('gg-menu-open');
    return () => {
      document.removeEventListener('keydown', handleKey);
      media.removeEventListener('change', handleMedia);
      document.documentElement.classList.remove('gg-menu-open');
    };
  }, [open, onClose]);

  if (!open) return null;

  const sectionLink = (targetId, label) => (isLanding ? (
    <a
      className="mobile-menu__link"
      href={`#${targetId}`}
      onClick={(event) => {
        event.preventDefault();
        onClose();
        // Scroll once the menu has closed and the page is scrollable again.
        requestAnimationFrame(() => scrollToSection(targetId));
      }}
    >
      {label}
    </a>
  ) : (
    <Link className="mobile-menu__link" to={`/#${targetId}`} onClick={onClose}>{label}</Link>
  ));

  return (
    <>
      <div className="mobile-menu__backdrop" onClick={onClose} aria-hidden="true" />
      <nav id={menuId} className="mobile-menu" aria-label={t('header.navAriaLabel')}>
        {!isLanding && <Link className="mobile-menu__link" to="/" onClick={onClose}>{labels.homeLabel}</Link>}
        {sectionLink('plans', labels.plansLabel)}
        {sectionLink('mission', labels.missionLabel)}
        {sectionLink('data-sources', t('header.sourcesLink'))}
        <button className="mobile-menu__sign-in" type="button" onClick={() => { onClose(); onSignIn?.(); }}>
          {t('header.signIn')}
        </button>
      </nav>
    </>
  );
}

export default function TopNavbar({
  variant = 'dashboard',
  viewMode = 'executive',
  onViewModeChange,
  dataSource = 'mock',
  isLoading = false,
  sites = [],
  selectedSiteId = '',
  onSelectSite,
  onSignIn,
  tutorialOn = false,
  onToggleTutorial,
}) {
  const location = useLocation();
  const { t } = useLanguage();
  const isLanding = variant === 'landing';
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const menuId = useId();
  const selectedSite = sites.find((site) => String(site.id) === String(selectedSiteId));
  const selectorLabel = isLoading
    ? t('header.siteSelector.loading')
    : sites.length === 0
      ? t(dataSource === 'mock' ? 'header.siteSelector.demoUnavailable' : 'header.siteSelector.empty')
      : t('header.siteSelector.placeholder');

  function handleSectionLink(event, targetId) {
    if (isLanding && location.pathname === '/') {
      const target = document.getElementById(targetId);
      if (target) {
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }
  }

  // From the dashboard the link navigates; on the landing page itself it scrolls back to the hero.
  function handleBrandClick() {
    closeMenu();
    if (isLanding) requestAnimationFrame(scrollToTop);
  }

  return (
    <header className={`top-navbar${isLanding ? ' top-navbar--landing' : ''}${menuOpen ? ' top-navbar--menu-open' : ''}`}>
      <div className="top-navbar__inner">
        <div className="top-navbar__left">
          <Link to="/" className="top-navbar__brand" aria-label={t('header.homeAriaLabel')} onClick={handleBrandClick}>
            <span className="top-navbar__brand-mark" aria-hidden="true" />GeoGround
          </Link>
          {!isLanding && <DataBadge dataSource={dataSource} isLoading={isLoading} />}
        </div>
        {isLanding ? (
          <nav className="top-navbar__links top-navbar__links--landing" aria-label={t('header.landingNavAriaLabel')}>
            <a className="top-navbar__link" href="#plans" onClick={(event) => handleSectionLink(event, 'plans')}>{t('header.plansLink')}</a>
            <a className="top-navbar__link" href="#mission" onClick={(event) => handleSectionLink(event, 'mission')}>{t('header.missionLink')}</a>
            <a className="top-navbar__link" href="#data-sources" onClick={(event) => handleSectionLink(event, 'data-sources')}>{t('header.sourcesLink')}</a>
          </nav>
        ) : (
          <div className="top-navbar__center">
            <HomeButton />
            <div className="view-switcher" role="group" aria-label={t('header.viewSwitcher.ariaLabel')}>
              {VIEW_OPTIONS.map((option) => <button key={option.value} type="button" className={`view-switcher__button${viewMode === option.value ? ' view-switcher__button--active' : ''}`} aria-pressed={viewMode === option.value} onClick={() => onViewModeChange?.(option.value)}>{t(option.labelKey)}</button>)}
            </div>
            <label className="site-selector" data-tour="site-selector"><span className="visually-hidden">{t('header.siteSelector.hiddenLabel')}</span><select aria-label={t('header.siteSelector.ariaLabel')} value={selectedSite ? String(selectedSite.id) : ''} onChange={(event) => { const site = sites.find((item) => String(item.id) === event.target.value); if (site) onSelectSite?.(site.id); }} disabled={isLoading || sites.length === 0}><option value="" disabled>{selectorLabel}</option>{sites.map((site) => <option key={site.id} value={String(site.id)}>{site.name}</option>)}</select><span className="site-selector__chevron" aria-hidden="true">⌄</span></label>
            {/* Phones: the pill moves into this second row, where there is room for it. */}
            {onToggleTutorial && <TutorialToggle on={tutorialOn} onToggle={onToggleTutorial} tier={viewMode} placement="row" />}
          </div>
        )}
        <div className="top-navbar__right">
          {!isLanding && onToggleTutorial && (
            <TutorialToggle on={tutorialOn} onToggle={onToggleTutorial} tier={viewMode} placement="bar" />
          )}
          <LanguageSwitcher />
          <ThemeToggleButton />
          <button className="navbar-sign-in" type="button" onClick={onSignIn}>{t('header.signIn')}</button>
          <button
            className="navbar-menu-button"
            type="button"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={t(menuOpen ? 'header.mobileMenu.closeLabel' : 'header.mobileMenu.openLabel')}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <MenuIcon open={menuOpen} />
          </button>
        </div>
      </div>
      <MobileMenu
        open={menuOpen}
        onClose={closeMenu}
        menuId={menuId}
        isLanding={isLanding}
        onSignIn={onSignIn}
      />
    </header>
  );
}
