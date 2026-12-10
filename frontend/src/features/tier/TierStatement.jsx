import { useLanguage } from '../../context/LanguageContext.jsx';
import useInView from '../../hooks/useInView.js';
import './tierStatement.css';

/**
 * Editorial pause between the orbital hero and the analytics workspace.
 * Copy depends on the tier (`executive` | `enterprise`), see translations `tierStatement.*`.
 */
export default function TierStatement({ tier = 'executive' }) {
  const { t } = useLanguage();
  const [ref, inView] = useInView({ threshold: 0.2 });
  const key = tier === 'enterprise' ? 'enterprise' : 'executive';
  const titleId = `gg-tier-title-${key}`;

  return (
    <section
      ref={ref}
      className={`gg-tier gg-tier--${key}${inView ? ' gg-tier--visible' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="gg-tier__inner">
        <div className="gg-tier__lead">
          <p className="gg-tier__eyebrow">{t(`tierStatement.${key}.eyebrow`)}</p>
          <h2 id={titleId} className="gg-tier__title">
            {t(`tierStatement.${key}.title`)}
          </h2>
        </div>
        <p className="gg-tier__subtitle">{t(`tierStatement.${key}.subtitle`)}</p>
      </div>
    </section>
  );
}
