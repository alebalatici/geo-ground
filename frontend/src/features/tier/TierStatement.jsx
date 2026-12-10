import { useLanguage } from '../../context/LanguageContext.jsx';
import TextReveal from '../../components/motion/TextReveal.jsx';
import './tierStatement.css';

/**
 * Editorial pause between the orbital hero and the analytics workspace.
 * Copy depends on the tier (`executive` | `enterprise`), see translations `tierStatement.*`.
 */
export default function TierStatement({ tier = 'executive' }) {
  const { t } = useLanguage();
  const key = tier === 'enterprise' ? 'enterprise' : 'executive';
  const titleId = `gg-tier-title-${key}`;
  const eyebrow = t(`tierStatement.${key}.eyebrow`);
  const title = t(`tierStatement.${key}.title`);
  const subtitle = t(`tierStatement.${key}.subtitle`);

  // Same TextReveal mechanism as the hero headline. Every unit keeps its place while hidden,
  // so the section never shifts; the `key`s restart the typing when the tier or language changes.
  return (
    <section className={`gg-tier gg-tier--${key}`} aria-labelledby={titleId}>
      <div className="gg-tier__inner">
        <div className="gg-tier__lead">
          <TextReveal key={`e-${eyebrow}`} as="p" mode="chars" className="gg-tier__eyebrow" text={eyebrow} step={28} />
          <TextReveal key={`t-${title}`} as="h2" mode="chars" id={titleId} className="gg-tier__title" text={title} delay={380} step={13} />
        </div>
        <TextReveal key={`s-${subtitle}`} as="p" className="gg-tier__subtitle" text={subtitle} delay={1150} step={18} />
      </div>
    </section>
  );
}
