import { useLanguage } from '../../context/LanguageContext.jsx';
import { AVAILABLE_LANGUAGES } from '../../i18n/translations.js';

/*
 * Small inline SVG flags: emoji flags render as plain letters on Windows,
 * so the flags are drawn here and stay crisp in both themes.
 */
function FlagGB() {
  return (
    <svg viewBox="0 0 60 30" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
      <clipPath id="gg-flag-gb-clip"><path d="M30 15h30v15zv15H0zH0V0zV0h30z" /></clipPath>
      <path d="M0 0v30h60V0z" fill="#012169" />
      <path d="M0 0l60 30m0-30L0 30" stroke="#fff" strokeWidth="6" />
      <path d="M0 0l60 30m0-30L0 30" clipPath="url(#gg-flag-gb-clip)" stroke="#C8102E" strokeWidth="4" />
      <path d="M30 0v30M0 15h60" stroke="#fff" strokeWidth="10" />
      <path d="M30 0v30M0 15h60" stroke="#C8102E" strokeWidth="6" />
    </svg>
  );
}

function FlagRO() {
  return (
    <svg viewBox="0 0 3 2" aria-hidden="true" focusable="false" preserveAspectRatio="xMidYMid slice">
      <path d="M0 0h1v2H0z" fill="#002B7F" />
      <path d="M1 0h1v2H1z" fill="#FCD116" />
      <path d="M2 0h1v2H2z" fill="#CE1126" />
    </svg>
  );
}

const FLAGS = { en: FlagGB, ro: FlagRO };

/**
 * EN | RO segmented pill, styled like the view switcher and sized like the
 * theme toggle so the two controls sit together in the top bar.
 */
export default function LanguageSwitcher({ className = '' }) {
  const { language, setLanguage, t } = useLanguage();

  return (
    <div
      className={`lang-switch${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={t('language.groupLabel')}
    >
      {AVAILABLE_LANGUAGES.map((code) => {
        const Flag = FLAGS[code];
        const active = code === language;
        const name = t(`language.names.${code}`);
        return (
          <button
            key={code}
            type="button"
            lang={code}
            className={`lang-switch__button${active ? ' lang-switch__button--active' : ''}`}
            aria-pressed={active}
            aria-label={active ? name : t('language.switchTo', { name })}
            title={active ? name : t('language.switchTo', { name })}
            onClick={() => setLanguage(code)}
          >
            <span className="lang-switch__flag"><Flag /></span>
            <span className="lang-switch__code">{code.toUpperCase()}</span>
          </button>
        );
      })}
    </div>
  );
}
