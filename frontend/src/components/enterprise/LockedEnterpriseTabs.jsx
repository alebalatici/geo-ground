import { useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import EnterpriseAnalyticsPanel from "./EnterpriseAnalyticsPanel.jsx";
import "./lockedTabs.css";

// Same tab order as the Enterprise workspace (EnterpriseAnalyticsPanel).
const TABS = ["overview", "map", "charts", "land", "authorities", "export"];

function LockGlyph({ size = 13 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
    </svg>
  );
}

function CheckGlyph() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4">
      <path d="M5 12.5l4.2 4.2L19 7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * Executive view: the Enterprise tab bar, locked. Clicking a tab shows a blurred, inert render of the
 * real Enterprise tab behind an "Upgrade to Enterprise" card tailored to that tab.
 */
export default function LockedEnterpriseTabs({
  site,
  sites,
  selectedSiteId,
  onSelectSite,
  activeYear,
  onChangeYear,
  onUpgrade,
  onSwitchToEnterprise,
}) {
  const { t } = useLanguage();
  const [tab, setTab] = useState(null);
  const bullets = tab ? t(`lockedTabs.tabs.${tab}.bullets`) : [];

  return (
    <section className="gg-locked" aria-labelledby="gg-locked-title">
      <div className="gg-locked__head">
        <div>
          <p className="gg-locked__eyebrow">
            <LockGlyph size={11} />
            {t("lockedTabs.eyebrow")}
          </p>
          <h3 id="gg-locked-title" className="gg-locked__title">{t("lockedTabs.title")}</h3>
        </div>
        <p className="gg-muted gg-locked__hint">{t("lockedTabs.hint")}</p>
      </div>

      <div role="tablist" className="gg-tabs gg-locked__tabs" aria-label={t("lockedTabs.eyebrow")}>
        {TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`gg-locked-tab-${id}`}
            aria-selected={tab === id}
            aria-controls="gg-locked-panel"
            className="gg-tab gg-locked__tab"
            onClick={() => setTab((current) => (current === id ? null : id))}
          >
            <span className="gg-locked__lock" aria-label={t("lockedTabs.lockedBadge")}>
              <LockGlyph />
            </span>
            {t(`enterprise.tabs.${id}`)}
          </button>
        ))}
      </div>

      {tab && (
        <div
          id="gg-locked-panel"
          role="tabpanel"
          aria-labelledby={`gg-locked-tab-${tab}`}
          className="gg-locked__stage"
        >
          <div
            className="gg-locked__preview"
            inert
            aria-hidden="true"
            title={t("lockedTabs.previewLabel", { tab: t(`enterprise.tabs.${tab}`) })}
          >
            <EnterpriseAnalyticsPanel
              key={tab}
              previewTab={tab}
              site={site}
              sites={sites}
              selectedSiteId={selectedSiteId}
              onSelectSite={onSelectSite}
              activeYear={activeYear}
              onChangeYear={onChangeYear}
            />
          </div>

          <div className="gg-locked__overlay">
            <section className="gg-card gg-card--featured gg-locked__card" aria-labelledby="gg-locked-card-title">
              <button
                type="button"
                className="gg-locked__close"
                onClick={() => setTab(null)}
                aria-label={t("lockedTabs.close")}
              >
                ×
              </button>
              <span className="gg-locked__badge">
                <LockGlyph size={11} />
                {t("lockedTabs.badge")} · {t(`enterprise.tabs.${tab}`)}
              </span>
              <h4 id="gg-locked-card-title" className="gg-locked__card-title">
                {t(`lockedTabs.tabs.${tab}.title`)}
              </h4>
              <ul className="gg-locked__list">
                {Array.isArray(bullets) &&
                  bullets.map((item) => (
                    <li key={item}>
                      <span className="gg-locked__check"><CheckGlyph /></span>
                      {item}
                    </li>
                  ))}
              </ul>
              <div className="gg-locked__actions">
                <button type="button" className="gg-btn gg-btn--primary" onClick={() => onUpgrade?.("upgrade")}>
                  {t("lockedTabs.upgrade")}
                </button>
                {onSwitchToEnterprise && (
                  <button type="button" className="gg-btn gg-btn--ghost" onClick={() => onSwitchToEnterprise(tab)}>
                    {t("lockedTabs.switchView")}
                  </button>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </section>
  );
}
