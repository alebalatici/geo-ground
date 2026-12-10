import { useEffect, useState } from 'react';
import { fetchExecutiveSummary } from "../../api/intelligenceApi.js";
import { signalLabel } from "../../utils/signalLabels.js";
import { formatAiProvider } from "../../utils/aiProvider.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { detectMetric } from "../common/askAi.js";
import OrbitalLoader from "../motion/OrbitalLoader.jsx";

export default function ExecutiveBriefCard({ siteId }) {
    const { language, t } = useLanguage();
    // result of the last finished request: which site + language it was for, plus the summary or the error
    const [result, setResult] = useState({ siteId: null, language: null, attempt: 0, brief: null, error: null });
    // bumped by "Generate again" to request a fresh brief for the same site + language
    const [attempt, setAttempt] = useState(0);
    // still loading while the finished result belongs to another site/language/attempt (or to none yet)
    const loading = result.siteId !== siteId || result.language !== language || result.attempt !== attempt;
    const brief = loading ? null : result.brief;
    const error = loading ? null : result.error;

    // executes automatically when the siteId changes
    useEffect(() => {
        // if no site id is selected, return - we don't send any request to the backend
        if (!siteId) return;

        // flag for assurance: prevents updating state after unmount or after the site changed
        let isMounted = true;

        // fetch the AI summary from the backend, in the active UI language
        fetchExecutiveSummary(siteId, language, { fresh: attempt > 0 })
            .then((data) => {
                if (isMounted) setResult({ siteId, language, attempt, brief: data, error: null });
            })
            .catch((err) => {
                if (isMounted) setResult({ siteId, language, attempt, brief: null, error: err.message });
            });

        // cleanup function: when the component is unmounted, set the flag to false
        return () => {
            isMounted = false;
        };
    }, [siteId, language, attempt]);

    // if no site is selected, show a message
    if (!siteId) {
        return (
            <div className="gg-card gg-card--featured gg-brief gg-muted" data-tour="executive-brief">
                {t("brief.noSite")}
            </div>
        );
    }

    const isAmber = brief?.severity === 'AMBER';
    const paragraphs = (brief?.summary || '').split('\n\n').filter((paragraph) => paragraph.trim());

    return (
        <section className="gg-card gg-card--featured gg-brief" data-tour="executive-brief">
            <div className="gg-card__head">
                <div className="gg-brief__title">
                    <span className={`gg-dot${isAmber ? ' gg-dot--amber' : ''}`} />
                    <h3 className="gg-card__title">{t("brief.title")}</h3>
                </div>
                <div className="gg-brief__meta">
                    {brief && (
                        <>
                            <MetricTooltip metric="signal"><span className={`gg-chip ${isAmber ? 'gg-chip--amber' : 'gg-chip--green'}`}>{signalLabel(t, brief.signal_type)}</span></MetricTooltip>
                            <span className="gg-provider">{formatAiProvider(brief.provider_used, t("provider"))}</span>
                        </>
                    )}
                    <button
                        type="button"
                        className="gg-brief__regen"
                        onClick={() => setAttempt((value) => value + 1)}
                        disabled={loading}
                        aria-label={t("brief.regenerateAria")}
                        title={t("brief.regenerateAria")}
                    >
                        <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M20 11a8 8 0 1 0-2.3 5.7" />
                            <path d="M20 4v7h-7" />
                        </svg>
                        <span>{t("brief.regenerate")}</span>
                    </button>
                </div>
            </div>

            {loading && (
                <div className="gg-brief__loading">
                    <OrbitalLoader size={34} label={t("brief.generating")} />
                </div>
            )}

            {error && <div className="gg-notice">{t("brief.error", { error })}</div>}

            {!loading && !error && brief && (
                <>
                    <div className={`gg-brief__text${paragraphs.length > 1 ? ' gg-brief__text--split' : ''}`}>
                        {paragraphs.map((paragraph, idx) => (
                            <p key={idx}>{paragraph}</p>
                        ))}
                    </div>

                    {brief.key_signals?.length > 0 && (
                        <div className="gg-brief__signals">
                            {brief.key_signals.map((badge, idx) => {
                                const metric = detectMetric(badge);
                                const chip = <span className="gg-chip">{badge}</span>;
                                return metric
                                    ? <MetricTooltip key={idx} metric={metric}>{chip}</MetricTooltip>
                                    : <span key={idx}>{chip}</span>;
                            })}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
