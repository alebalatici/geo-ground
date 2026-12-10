import { useEffect, useRef, useState } from "react";
import { sendSiteChatMessage } from "../../api/intelligenceApi.js";
import { formatAiProvider } from "../../utils/aiProvider.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { ASK_AI_EVENT } from "../common/askAi.js";
import OrbitalLoader from "../motion/OrbitalLoader.jsx";

/** Telemetry pills that can appear under an assistant reply. */
const METRIC_KEYS = ["ndvi_delta", "sar_vv_delta_db", "confidence_score"];

/** True only for real telemetry (not a guardrail reason, the demo `[]` or an empty object). */
function hasMetricPills(metrics) {
  if (!metrics || typeof metrics !== "object" || Array.isArray(metrics)) return false;
  return METRIC_KEYS.some((key) => metrics[key] != null && Number.isFinite(Number(metrics[key])));
}

/** Same pills as the reply before, so there is nothing new to show. */
function sameMetrics(a, b) {
  return METRIC_KEYS.every((key) => (a?.[key] ?? null) === (b?.[key] ?? null));
}

const signed = (value, digits) => `${value >= 0 ? "+" : ""}${value.toFixed(digits)}`;

export default function SiteAssistantSidebar({ activeSite, activeYear = null }) {
  const { language, t } = useLanguage();
  const quickPrompts = t("assistant.quickPrompts");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  // Phones only: the assistant is a bottom sheet opened from a floating button.
  // On larger screens the CSS ignores this state and the panel is always shown.
  const [sheetOpen, setSheetOpen] = useState(false);
  const bodyRef = useRef(null);
  const asideRef = useRef(null);
  const inputRef = useRef(null);
  // Latest send function for the "Ask AI about …" listener, which is registered once.
  const sendRef = useRef(null);

  useEffect(() => {
    if (!sheetOpen) return undefined;
    const handleKey = (event) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    document.documentElement.classList.add("gg-sheet-open");
    return () => {
      document.removeEventListener("keydown", handleKey);
      document.documentElement.classList.remove("gg-sheet-open");
    };
  }, [sheetOpen]);

  useEffect(() => {
    if (!activeSite) {
      setMessages([]);
      return;
    }
    setMessages([
      {
        role: "assistant",
        kind: "welcome",
        content: "",
        metrics: null,
      },
    ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when the site changes, not on every new object
  }, [activeSite?.id]);

  useEffect(() => {
    // scroll only the message list, never the page
    const body = bodyRef.current;
    body?.scrollTo({ top: body.scrollHeight, behavior: "smooth" });
  }, [messages, isSending]);

  async function handleSend(textToSend) {
    const trimmed = textToSend.trim();
    if (!trimmed || !activeSite || isSending) return;

    const userMessage = { role: "user", content: trimmed };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput("");
    setIsSending(true);

    // Only real conversation turns go back to the model: no welcome card, no
    // error bubbles, no empty text, and never the telemetry pills.
    const apiHistory = updatedMessages
      .slice(0, -1)
      .filter((msg) => msg.kind !== "welcome" && !msg.isError && String(msg.content ?? "").trim())
      .map(({ role, content }) => ({ role, content: String(content).trim() }));

    try {
      const response = await sendSiteChatMessage(activeSite.id, {
        message: trimmed,
        activeYear,
        history: apiHistory,
        language,
      });

      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: String(response.reply ?? "").trim(),
          metrics: hasMetricPills(response.referenced_metrics) ? response.referenced_metrics : null,
          provider: response.provider_used,
        },
      ]);
    } catch (error) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: t("assistant.error", { error: error.message }),
          isError: true,
        },
      ]);
    } finally {
      setIsSending(false);
    }
  }

  useEffect(() => {
    sendRef.current = { handleSend, canSend: Boolean(activeSite) && !isSending };
  });

  // "Ask AI about NDVI" links in metric tooltips: open the panel and send the starter question.
  useEffect(() => {
    const handleAskAi = (event) => {
      const prompt = event.detail?.prompt;
      if (!prompt) return;
      setSheetOpen(true);
      asideRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      const { handleSend: send, canSend } = sendRef.current || {};
      if (canSend) {
        send(prompt);
      } else {
        // No parcel selected yet (or a reply is on its way): leave the question ready to send.
        setInput(prompt);
        window.requestAnimationFrame(() => inputRef.current?.focus());
      }
    };
    window.addEventListener(ASK_AI_EVENT, handleAskAi);
    return () => window.removeEventListener(ASK_AI_EVENT, handleAskAi);
  }, []);

  function handleSubmit(e) {
    e.preventDefault();
    handleSend(input);
  }

  return (
    <>
    <button
      type="button"
      className="gg-assistant-fab"
      data-tour="site-analyst"
      aria-controls="gg-site-assistant"
      aria-expanded={sheetOpen}
      onClick={() => setSheetOpen(true)}
    >
      <span className="gg-dot" aria-hidden="true" />
      {t("assistant.fab")}
    </button>
    {sheetOpen && <div className="gg-assistant-backdrop" onClick={() => setSheetOpen(false)} aria-hidden="true" />}
    <aside
      ref={asideRef}
      id="gg-site-assistant"
      data-tour="site-analyst"
      className={`gg-card gg-card--subtle gg-assistant${sheetOpen ? " gg-assistant--open" : ""}`}
      aria-label={t("assistant.ariaLabel")}
    >
      <div className="gg-assistant__head">
        <div className="gg-card__head gg-assistant__title">
          <h2 className="gg-card__title">{t("assistant.title")}</h2>
          {activeYear && <span className="gg-chip">{t("assistant.focus", { year: activeYear })}</span>}
          <button
            type="button"
            className="gg-assistant__close"
            onClick={() => setSheetOpen(false)}
            aria-label={t("assistant.closeAriaLabel")}
          >
            ×
          </button>
        </div>
        <p className="gg-muted gg-truncate">
          {activeSite ? activeSite.name : t("assistant.noParcel")}
        </p>
      </div>

      <div className="gg-assistant__body" ref={bodyRef}>
        {!activeSite ? (
          <p className="gg-muted gg-center">
            {t("assistant.selectHint")}
          </p>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === "user";
            // Pills belong to assistant replies only, and only when the values differ
            // from the last reply that showed them, so they never repeat bubble after bubble.
            const previousMetrics = messages
              .slice(0, idx)
              .reverse()
              .find((m) => m.role === "assistant" && m.metrics)?.metrics;
            const showMetrics =
              !isUser && hasMetricPills(msg.metrics) && !(previousMetrics && sameMetrics(previousMetrics, msg.metrics));
            return (
              <div key={idx} className={`gg-msg ${isUser ? "gg-msg--user" : ""}`}>
                <div
                  className={`gg-bubble ${isUser ? "gg-bubble--user" : msg.isError ? "gg-bubble--error" : ""}`}
                >
                  <p className="gg-pre">
                    {msg.kind === "welcome"
                      ? t("assistant.connected", {
                          name: activeSite.name,
                          location: activeSite.city || activeSite.region || t("assistant.defaultLocation"),
                        })
                      : msg.content}
                  </p>

                  {showMetrics && (
                    <div className="gg-msg__metrics">
                      {msg.metrics.ndvi_delta != null && (
                        <span className="gg-chip">NDVI {signed(Number(msg.metrics.ndvi_delta), 2)}</span>
                      )}
                      {msg.metrics.sar_vv_delta_db != null && (
                        <span className="gg-chip">VV {signed(Number(msg.metrics.sar_vv_delta_db), 2)} dB</span>
                      )}
                      {msg.metrics.confidence_score != null && (
                        <span className="gg-chip">
                          {t("assistant.confidenceShort")} {(Number(msg.metrics.confidence_score) * 100).toFixed(0)}%
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {!isUser && formatAiProvider(msg.provider, t("provider")) && (
                  <span className="gg-provider gg-msg__provider">{formatAiProvider(msg.provider, t("provider"))}</span>
                )}
              </div>
            );
          })
        )}

        {isSending && (
          <div className="gg-typing">
            <OrbitalLoader size={22} label={t("assistant.analysing")} />
          </div>
        )}
      </div>

      <div className="gg-assistant__foot">
        {activeSite && messages.length <= 2 && (
          <div className="gg-suggestions">
            <p className="gg-label">{t("assistant.suggested")}</p>
            {quickPrompts.map((prompt, idx) => (
              <button key={idx} type="button" disabled={isSending} onClick={() => handleSend(prompt)} className="gg-suggest">
                {prompt}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="gg-ask">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={!activeSite || isSending}
            placeholder={t(activeSite ? "assistant.placeholder" : "assistant.placeholderNoSite")}
          />
          <button type="submit" className="gg-btn gg-btn--primary" disabled={!activeSite || !input.trim() || isSending}>
            {t("assistant.ask")}
          </button>
        </form>
      </div>
    </aside>
    </>
  );
}
