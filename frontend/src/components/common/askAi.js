/**
 * Small bridge between the metric tooltips and the site assistant sidebar.
 * A tooltip calls requestAskAi(prompt); SiteAssistantSidebar listens for the
 * event, opens itself and sends the prompt. No prop drilling through the app.
 */
export const ASK_AI_EVENT = "geoground:ask-ai";

/** Metric ids that MetricTooltip knows how to explain (keys of `metrics` in translations.js). */
export const METRIC_IDS = ["historical", "ndvi", "sar", "sarVv", "sarVh", "lst", "signal", "connectivity", "valuation"];

export function requestAskAi(prompt) {
  if (!prompt) return;
  window.dispatchEvent(new CustomEvent(ASK_AI_EVENT, { detail: { prompt } }));
}

/**
 * Guesses which metric a free-text label talks about ("NDVI -0.21", "SAR VV +3 dB"…).
 * @returns {string|null} a metric id from METRIC_IDS, or null when none is mentioned
 */
export function detectMetric(text) {
  if (typeof text !== "string") return null;
  if (/\bNDVI\b/i.test(text)) return "ndvi";
  if (/\bVH\b/.test(text)) return "sarVh";
  if (/\bVV\b/.test(text)) return "sarVv";
  if (/\bSAR\b|radar/i.test(text)) return "sar";
  if (/\bLST\b|temperat/i.test(text)) return "lst";
  return null;
}
