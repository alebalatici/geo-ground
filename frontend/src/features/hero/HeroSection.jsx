import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { Link } from 'react-router-dom';
import { scrollToSection } from '../../utils/scrollHelpers.js';
import TextReveal from '../../components/motion/TextReveal.jsx';
import AmbientHeroBackDrop from './AmbientHeroBackDrop.jsx';
import './hero.css';

function handleSectionClick(event, targetId) {
  if (scrollToSection(targetId)) {
    event.preventDefault();
  }
}

export default function HeroSection({ missionHref, primaryLabel, primaryTargetId }) {
  const { t } = useLanguage();
  const { eyebrow, title, headline, description, primaryButton, secondaryButton } = t('hero');
  const resolvedPrimaryTarget = primaryTargetId || primaryButton.targetId;
  // The colour sweep runs once; afterwards the title goes back to a plain
  // theme colour (no clipped gradient left behind on the text).
  const [sweepDone, setSweepDone] = useState(false);

  return (
    <section className="hero" aria-labelledby="hero-title">
      <AmbientHeroBackDrop />

      <div className="hero__content">
        {eyebrow ? <p className="hero__eyebrow hero__intro">{eyebrow}</p> : null}
        <h1
          id="hero-title"
          className={`hero__title${sweepDone ? '' : ' hero__title--sweep'}`}
          onAnimationEnd={(event) => {
            if (event.animationName === 'hero-title-sweep') setSweepDone(true);
          }}
        >
          {title}
        </h1>
        <TextReveal key={headline} as="p" className="hero__headline" text={headline} delay={320} step={30} />
        <p className="hero__description hero__intro hero__intro--description">{description}</p>

        <div className="hero__actions hero__intro hero__intro--actions">
          <a
            href={`#${resolvedPrimaryTarget}`}
            className="hero__button hero__button--primary"
            onClick={(event) => handleSectionClick(event, resolvedPrimaryTarget)}
          >
            {primaryLabel || primaryButton.label}
          </a>
          {missionHref ? <Link
            to={missionHref}
            className="hero__button hero__button--secondary"
          >{secondaryButton.label}</Link> : <a
            href={`#${secondaryButton.targetId}`}
            className="hero__button hero__button--secondary"
            onClick={(event) => handleSectionClick(event, secondaryButton.targetId)}
          >
            {secondaryButton.label}
          </a>}
        </div>
      </div>
    </section>
  );
}
