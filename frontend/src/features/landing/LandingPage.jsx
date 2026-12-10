import { Link, useNavigationType } from 'react-router-dom';
import { useEffect } from 'react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import TextReveal from '../../components/motion/TextReveal.jsx';
import useInView from '../../hooks/useInView.js';
import HeroSection from '../hero/HeroSection.jsx';
import TopNavbar from '../header/TopNavbar.jsx';
import SatelliteArt from './SatelliteArt.jsx';
import './landing.css';

// Texts (name, price, features…) live in i18n/translations.js under landing.plans.
const PLANS = [
  { id: 'executive', to: '/executive' },
  { id: 'enterprise', to: '/enterprise', featured: true },
];

function PlanIcon({ enterprise }) {
  return enterprise ? (
    <svg viewBox="0 0 32 32" width="25" height="25" fill="none" aria-hidden="true"><circle cx="16" cy="16" r="10" stroke="currentColor" strokeWidth="1.5"/><ellipse cx="16" cy="16" rx="14" ry="5.5" transform="rotate(-28 16 16)" stroke="currentColor" strokeWidth="1.5"/><circle cx="26" cy="10" r="2.3" fill="currentColor"/></svg>
  ) : (
    <svg viewBox="0 0 32 32" width="25" height="25" fill="none" aria-hidden="true"><path d="M5 24.5 12.2 17l4.6 4.6L27 10.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><path d="M20 10.5h7v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"/><circle cx="8" cy="10" r="3" stroke="currentColor" strokeWidth="1.5"/><circle cx="8" cy="10" r=".8" fill="currentColor"/></svg>
  );
}

function PlanCard({ plan }) {
  const { t } = useLanguage();
  const copy = t(`landing.plans.${plan.id}`);
  return <article className={`plan-card ${plan.featured ? 'plan-card--featured gg-card--featured' : 'gg-card--subtle'}`}>
    <div className="plan-card__top"><div className="plan-card__identity"><span className="plan-card__icon"><PlanIcon enterprise={plan.featured} /></span><div><p className="plan-card__eyebrow">{t(plan.featured ? 'landing.eyebrowFeatured' : 'landing.eyebrowDefault')}</p><h3>{copy.name}</h3></div></div></div>
    <p className="plan-card__audience">{copy.audience}</p>
    <p className="plan-card__price"><strong>{copy.price}</strong>{copy.cadence && <span>{copy.cadence}</span>}</p>
    <p className="plan-card__summary">{copy.summary}</p>
    <h4>{t(plan.featured ? 'landing.plusTitle' : 'landing.includedTitle')}</h4>
    <ul>{copy.items.map((item) => <li key={item}><span aria-hidden="true">{plan.featured ? '+' : '✓'}</span>{item}</li>)}</ul>
    <Link className={`plan-card__action${plan.featured ? '' : ' plan-card__action--secondary'}`} to={plan.to}>{copy.action}<span aria-hidden="true">→</span></Link>
  </article>;
}

function DataSourcesSection({ content }) {
  const { satellites, attributionTitle, attributions } = content;
  return (
    <section id="data-sources" className="landing-sources" aria-labelledby="data-sources-title">
      <div className="landing-section-heading"><SectionHeading content={content} titleId="data-sources-title" centered /></div>
      <div className="sat-grid">
        {satellites.map((sat) => (
          <article key={sat.id} className="sat-card">
            <div className="sat-card__art"><SatelliteArt id={sat.id} label={`${sat.name} · ${sat.sensor}`} /></div>
            <p className="sat-card__agency">{sat.agency}</p>
            <h3>{sat.name}</h3>
            <p className="sat-card__text">{sat.description}</p>
          </article>
        ))}
      </div>
      <aside className="landing-sources__attribution" aria-label={attributionTitle}>
        <p className="landing-sources__attribution-title">{attributionTitle}</p>
        {attributions.map((a) => <p key={a.provider}><strong>{a.provider}.</strong> {a.note}</p>)}
      </aside>
    </section>
  );
}

function SectionHeading({ content, titleId, centered = false }) {
  return (
    <>
      <TextReveal key={`k-${content.kicker}`} as="p" mode="chars" className="landing-kicker" text={content.kicker} />
      <TextReveal key={`t-${content.title}`} as="h2" id={titleId} text={content.title} delay={centered ? 220 : 260} />
      <TextReveal key={`d-${content.description}`} as="p" className="landing-section__text" text={content.description} delay={420} step={14} />
    </>
  );
}

export default function LandingPage({ onSignIn }) {
  const { t } = useLanguage();
  const { plansSection, missionSection, dataSourcesSection, footerTagline } = t('landing');
  const [planGridRef, planGridVisible] = useInView({ threshold: 0.15 });

  const navigationType = useNavigationType();

  useEffect(() => {
    if (!window.location.hash) {
      // Coming from the dashboard (Home / logo): open on the hero, not at the old scroll position.
      // Browser back / forward and reload (POP) keep their own restored position.
      if (navigationType !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const target = document.getElementById(window.location.hash.slice(1));
    target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the page opens
  }, []);

  return <div className="landing-page"><TopNavbar variant="landing" onSignIn={onSignIn} /><HeroSection />
    <main>
      <section id="plans" className="landing-plans" aria-labelledby="plans-title">
        <div id="platform" className="landing-section-heading"><SectionHeading content={plansSection} titleId="plans-title" centered /></div>
        <div ref={planGridRef} className={`plan-grid${planGridVisible ? ' plan-grid--visible' : ''}`}>{PLANS.map((plan) => <PlanCard key={plan.id} plan={plan} />)}</div>
      </section>
      <section id="mission" className="landing-mission" aria-labelledby="mission-title">
        <div>
          <TextReveal key={`k-${missionSection.kicker}`} as="p" mode="chars" className="landing-kicker" text={missionSection.kicker} />
          <TextReveal key={`t-${missionSection.title}`} as="h2" id="mission-title" text={missionSection.title} delay={260} />
        </div>
        <TextReveal key={`d-${missionSection.description}`} as="p" className="landing-mission__text" text={missionSection.description} delay={480} step={14} />
      </section>
      <DataSourcesSection content={dataSourcesSection} />
    </main>
    <footer className="landing-footer"><Link className="landing-brand" to="/"><span className="landing-brand__mark" aria-hidden="true" />GeoGround</Link><span>{footerTagline}</span></footer>
  </div>;
}
