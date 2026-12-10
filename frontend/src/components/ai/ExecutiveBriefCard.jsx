import { useEffect, useState } from 'react';
import { fetchExecutiveSummary } from "../../api/intelligenceApi.js";
import { formatAiProvider } from "../../utils/aiProvider.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { detectMetric } from "../common/askAi.js";

export default function ExecutiveBriefCard({ siteId }) {
    const { language, t } = useLanguage();
    // result of the last finished request: which site + language it was for, plus the summary or the error
    const [result, setResult] = useState({ siteId: null, language: null, brief: null, error: null });
    // still loading while the finished result belongs to another site/language (or to none yet)
    const loading = result.siteId !== siteId || result.language !== language;
    const brief = loading ? null : result.brief;
    const error = loading ? null : result.error;

    // executes automatically when the siteId changes
    useEffect(() => {
        // if no site id is selected, return - we don't send any request to the backend
        if (!siteId) return;

        // flag for assurance: prevents updating state after unmount or after the site changed
        let isMounted = true;

        // fetch the AI summary from the backend, in the active UI language
        fetchExecutiveSummary(siteId, language)
            .then((data) => {
                if (isMounted) setResult({ siteId, language, brief: data, error: null });
            })
            .catch((err) => {
                if (isMounted) setResult({ siteId, language, brief: null, error: err.message });
            });

        // cleanup function: when the component is unmounted, set the flag to false
        return () => {
            isMounted = false;
        };
    }, [siteId, language]);

    // if no site is selected, show a message
    if (!siteId) {
        return (
            <div className="gg-card gg-card--featured gg-brief gg-muted">
                {t("brief.noSite")}
            </div>
        );
    }

    const isAmber = brief?.severity === 'AMBER';
    const paragraphs = (brief?.summary || '').split('\n\n').filter((paragraph) => paragraph.trim());

    return (
        <section className="gg-card gg-card--featured gg-brief">
            <div className="gg-card__head">
                <div className="gg-brief__title">
                    <span className={`gg-dot${isAmber ? ' gg-dot--amber' : ''}`} />
                    <h3 className="gg-card__title">{t("brief.title")}</h3>
                </div>
                {brief && (
                    <div className="gg-brief__meta">
                        <MetricTooltip metric="signal"><span className={`gg-chip ${isAmber ? 'gg-chip--amber' : 'gg-chip--green'}`}>{brief.signal_type}</span></MetricTooltip>
                        <span className="gg-provider">{formatAiProvider(brief.provider_used, t("provider"))}</span>
                    </div>
                )}
            </div>

            {loading && (
                <div className="gg-brief__loading">
                    <div className="gg-skeleton" style={{ width: '100%' }} />
                    <div className="gg-skeleton" style={{ width: '84%' }} />
                    <div className="gg-skeleton" style={{ width: '62%' }} />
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
