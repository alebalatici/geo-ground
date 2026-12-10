/**
 * Turns the backend's `provider_used` value into a short, readable label.
 * The model version is shown only when the backend sends it, never guessed.
 *   "gemini:gemini-2.5-flash"         → "Gemini 2.5 Flash"
 *   "groq:llama-3.3-70b-versatile"    → "Llama 3.3 · Groq"
 *   "groq"                            → "Groq"
 */
const DEFAULT_LABELS = { demo: "Demo data", offline: "Rule-based · Offline", guardrail: "Verified from satellite data" };

/**
 * @param provider raw `provider_used` value from the backend
 * @param labels optional translated words for the non-model providers ({ demo, offline, guardrail })
 */
export function formatAiProvider(provider, labels = DEFAULT_LABELS) {
  const raw = String(provider ?? "").trim();
  if (!raw) return "";
  const { demo, offline, guardrail } = { ...DEFAULT_LABELS, ...labels };

  // "guardrail (ungrounded_number)" and similar: an internal safety reason, never shown raw.
  if (/greeting/i.test(raw)) return "";
  if (/guardrail/i.test(raw)) return guardrail;

  if (/mock|demo/i.test(raw)) return demo;
  if (/offline|rule|deterministic|template|heuristic/i.test(raw)) return offline;

  // "gemini:gemini-…" — read the model part, after the provider prefix
  const gemini = raw.replace(/^gemini[:/]\s*(?=gemini)/i, "").match(/gemini(?:[-_ ]?(\d+(?:\.\d+)?))?(?:[-_ ]?(flash[-_ ]?lite|flash|pro))?/i);
  if (gemini) {
    const tier = gemini[2]
      ?.toLowerCase()
      .replace(/[-_ ]/g, "")
      .replace("flashlite", "flash Lite")
      .replace(/^./, (c) => c.toUpperCase());
    return ["Gemini", gemini[1], tier].filter(Boolean).join(" ");
  }

  const llama = raw.match(/llama[-_ ]?(\d+(?:\.\d+)?)?/i);
  const isGroq = /groq/i.test(raw);
  if (llama) return `Llama${llama[1] ? ` ${llama[1]}` : ""}${isGroq || /versatile|instant/i.test(raw) ? " · Groq" : ""}`;
  if (isGroq) return "Groq";

  if (/fallback/i.test(raw)) return offline;
  return raw;
}
