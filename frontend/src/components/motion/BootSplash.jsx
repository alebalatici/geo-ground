import { useEffect, useState } from 'react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import OrbitalLoader from './OrbitalLoader.jsx';

const FADE_MS = 420;

/**
 * Full-screen orbital splash shown when the workspace first mounts.
 * Stays at least `minDuration` ms and until `ready`, then fades out and unmounts.
 */
export default function BootSplash({ ready, minDuration = 700 }) {
  const { t } = useLanguage();
  const [minDone, setMinDone] = useState(false);
  const [gone, setGone] = useState(false);
  const leaving = ready && minDone;

  useEffect(() => {
    const id = setTimeout(() => setMinDone(true), minDuration);
    return () => clearTimeout(id);
  }, [minDuration]);

  useEffect(() => {
    if (!leaving) return undefined;
    const id = setTimeout(() => setGone(true), FADE_MS);
    return () => clearTimeout(id);
  }, [leaving]);

  if (gone) return null;

  return (
    <div className={`gg-boot${leaving ? ' gg-boot--leaving' : ''}`} aria-hidden={leaving || undefined}>
      <div className="gg-boot__inner">
        <OrbitalLoader size={76} layout="block" label={t('loader.boot')} className="gg-boot__loader" />
        <p className="gg-boot__brand">GeoGround</p>
      </div>
    </div>
  );
}
