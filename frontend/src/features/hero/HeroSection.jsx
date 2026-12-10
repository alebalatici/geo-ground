import { useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import TextReveal from '../../components/motion/TextReveal.jsx';
import AmbientHeroBackDrop from './AmbientHeroBackDrop.jsx';
import './hero.css';

/*
 * Opening screen. It has no buttons of its own: "See plans" and "Our mission"
 * already live in the top navigation bar, so the hero is just the message and
 * the animated orbital artwork.
 */
export default function HeroSection() {
  const { t } = useLanguage();
  const { eyebrow, title, headline, description } = t('hero');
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
      </div>
    </section>
  );
}
