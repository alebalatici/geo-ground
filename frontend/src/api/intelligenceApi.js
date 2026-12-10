import {apiRequest} from "./client.js";
import { buildMockExecutiveSummary, buildMockChatReply } from "./mockData.js";

const SUPPORTED_LANGUAGES = ["en", "ro"];

/** Only "en" / "ro" are sent; anything else falls back to English. */
function normalizeLanguage(language) {
  return SUPPORTED_LANGUAGES.includes(language) ? language : "en";
}

/**
 * Site Intelligence API: Fetch executive summary for a specific site
 * @param siteId {string} site ID
 * @param language {"en"|"ro"} language of the brief (active UI language)
 * @returns {Promise<any>} - Promise that resolves to the executive summary data
 */
export function fetchExecutiveSummary(siteId, language = "en", { fresh = false } = {}) {
    const lang = normalizeLanguage(language);
    // `fresh` ("Generate again") adds a cache-buster so no browser/proxy cache can return the previous brief.
    const bust = fresh ? `&_=${Date.now()}` : "";
    return apiRequest(`/sites/${siteId}/executive-summary?language=${lang}${bust}`, {
    method: "GET",
    cache: fresh ? "no-store" : "default",
    }).catch((err) => {
      console.warn("Using mock executive summary:", err.message);
      return buildMockExecutiveSummary(siteId, lang);
    });
}

/**
 * Site Intelligence API: Fetch enterprise analytics data for a specific site
 * @param siteId {string} site ID
 * @param message {string} chat message
 * @param activeYear {number} active year
 * @param history {Array<any>} chat history
 * @param language {"en"|"ro"} active UI language; the backend answers in it unless
 *   the message itself is clearly written in the other language
 * @returns {Promise<any>} - Promise that resolves to the enterprise analytics data
 */
export function sendSiteChatMessage(siteId, { message, activeYear = null, history = [], language = "en" }) {
    const lang = normalizeLanguage(language);
    return apiRequest(`/sites/${siteId}/chat`, {
    method: 'POST',
    body: JSON.stringify({
      message,
      active_year: activeYear,
      history: history.slice(-10),
      language: lang,
    }),
  }).catch((err) => {
    console.warn("Using mock chat reply:", err.message);
    return buildMockChatReply(siteId, message, lang);
  });
}

