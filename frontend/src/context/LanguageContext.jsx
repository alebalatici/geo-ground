import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  AVAILABLE_LANGUAGES,
  DEFAULT_LANGUAGE,
  translate,
} from '../i18n/translations.js';

const LANGUAGE_STORAGE_KEY = 'geoground-language';

const LanguageContext = createContext(null);

function readStoredLanguage() {
  try {
    const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    if (AVAILABLE_LANGUAGES.includes(storedLanguage)) {
      return storedLanguage;
    }
  } catch {
    // localStorage can be blocked (private mode); fall back to the default.
  }
  return DEFAULT_LANGUAGE;
}

/**
 * Holds the active UI language ('en' | 'ro'), persists it in localStorage and
 * keeps <html lang> in sync (screen readers, hyphenation, spell-check).
 */
export function LanguageProvider({ children }) {
  const [language, setLanguageState] = useState(readStoredLanguage);

  // Layout effect: <html lang> is correct before the browser paints.
  useLayoutEffect(() => {
    document.documentElement.setAttribute('lang', language);
    try {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    } catch {
      // Ignore storage errors; the language still works for this session.
    }
  }, [language]);

  const setLanguage = useCallback((next) => {
    if (AVAILABLE_LANGUAGES.includes(next)) setLanguageState(next);
  }, []);

  const toggleLanguage = useCallback(() => {
    setLanguageState((current) => (current === 'en' ? 'ro' : 'en'));
  }, []);

  const t = useCallback((key, vars) => translate(language, key, vars), [language]);

  const value = useMemo(
    () => ({ language, setLanguage, toggleLanguage, t }),
    [language, setLanguage, toggleLanguage, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) {
    throw new Error('useLanguage must be used inside <LanguageProvider>.');
  }
  return context;
}

/** Shortcut when a component only needs the translate function. */
// eslint-disable-next-line react-refresh/only-export-components
export function useT() {
  return useLanguage().t;
}
