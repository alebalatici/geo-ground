import { useState } from "react";
import ExecutiveBriefCard from "../ai/ExecutiveBriefCard";
import { sendSiteChatMessage } from "../../api/intelligenceApi.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import MetricTooltip from "../common/MetricTooltip.jsx";
import { detectMetric } from "../common/askAi.js";

// Titles and prompts come from translations (enterprise.ai.analyses.<id>), so the
// prompt itself is written in the active language and the AI answers in it.
const ANALYSIS_IDS = ["drivers", "risk", "baseline", "dd"];

function landContext(registry) {
  if (!registry) return "";
  return ` Context: ownership=${registry.ownership?.type}, zoning=${registry.zoning?.plan}, buildable=${registry.zoning?.buildable}, permit feasibility=${registry.permit?.status} (${registry.permit?.score}%).`;
}

export default function AIIntelligenceTab({ site, activeYear, registry }) {
  const { language, t } = useLanguage();
  const analyses = ANALYSIS_IDS.map((id) => ({ id, ...t(`enterprise.ai.analyses.${id}`) }));
  const [results, setResults] = useState({});
  const [running, setRunning] = useState("");

  async function run(a) {
    if (running) return;
    setRunning(a.id);
    try {
      const res = await sendSiteChatMessage(site.id, {
        message: a.prompt + landContext(registry),
        activeYear,
        history: [],
        language,
      });
      setResults((prev) => ({ ...prev, [`${site.id}:${a.id}`]: res }));
    } catch (err) {
      setResults((prev) => ({
        ...prev,
        [`${site.id}:${a.id}`]: { reply: t("enterprise.ai.failed", { error: err.message }), isError: true },
      }));
    } finally {
      setRunning("");
    }
  }

  return (
    <div className="space-y-4">
      <ExecutiveBriefCard siteId={site.id} />

      <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {t("enterprise.ai.heading", { name: site.name, year: activeYear })}
        </h3>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {analyses.map((a) => {
            const res = results[`${site.id}:${a.id}`];
            return (
              <div key={a.id} className="flex flex-col gap-2 rounded-lg border border-border-subtle bg-surface-base p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-semibold text-text-primary">
                    {detectMetric(a.title) ? <MetricTooltip metric={detectMetric(a.title)}>{a.title}</MetricTooltip> : a.title}
                  </p>
                  <button
                    type="button"
                    onClick={() => run(a)}
                    disabled={Boolean(running)}
                    className="rounded border border-accent-amber px-2.5 py-1 font-bold text-accent-amber transition hover:bg-accent-amber hover:text-slate-950 disabled:opacity-50"
                  >
                    {t(running === a.id ? "enterprise.ai.running" : res ? "enterprise.ai.rerun" : "enterprise.ai.run")}
                  </button>
                </div>
                {res && (
                  <>
                    <p className={`whitespace-pre-line leading-relaxed ${res.isError ? "text-red-300" : "text-text-secondary"}`}>
                      {res.reply}
                    </p>
                    {res.provider_used && (
                      <span className="font-mono text-[10px] text-text-muted">{res.provider_used}</span>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-[11px] text-text-muted">
          {t("enterprise.ai.note")}
        </p>
      </div>
    </div>
  );
}
