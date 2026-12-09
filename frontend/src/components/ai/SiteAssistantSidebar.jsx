import { useEffect, useRef, useState } from "react";
import { sendSiteChatMessage } from "../../api/intelligenceApi.js";
import { formatAiProvider } from "../../utils/aiProvider.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { ASK_AI_EVENT } from "../common/askAi.js";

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

    const apiHistory = updatedMessages
      .slice(1, -1)
      .map(({ role, content }) => ({ role, content }));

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
          content: response.reply,
          metrics: response.referenced_metrics,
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
      className={`gg-card gg-assistant${sheetOpen ? " gg-assistant--open" : ""}`}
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
          messages.map((msg, idx) => (
            <div key={idx} className={`gg-msg ${msg.role === "user" ? "gg-msg--user" : ""}`}>
              <div
                className={`gg-bubble ${
                  msg.role === "user" ? "gg-bubble--user" : msg.isError ? "gg-bubble--error" : ""
                }`}
              >
                <p className="gg-pre">
                  {msg.kind === "welcome"
                    ? t("assistant.connected", {
                        name: activeSite.name,
                        location: activeSite.city || activeSite.region || t("assistant.defaultLocation"),
                      })
                    : msg.content}
                </p>

                {msg.metrics && (
                  <div className="gg-msg__metrics">
                    {msg.metrics.ndvi_delta != null && (
                      <span className="gg-chip">
                        NDVI {Number(msg.metrics.ndvi_delta) >= 0 ? "+" : ""}
                        {Number(msg.metrics.ndvi_delta).toFixed(2)}
                      </span>
                    )}
                    {msg.metrics.sar_vv_delta_db != null && (
                      <span className="gg-chip">
                        VV {Number(msg.metrics.sar_vv_delta_db) >= 0 ? "+" : ""}
                        {Number(msg.metrics.sar_vv_delta_db).toFixed(2)} dB
                      </span>
                    )}
                    {msg.metrics.confidence_score != null && (
                      <span className="gg-chip">
                        {t("assistant.confidenceShort")} {(Number(msg.metrics.confidence_score) * 100).toFixed(0)}%
                      </span>
                    )}
                  </div>
                )}
              </div>
              {msg.provider && (
                <span className="gg-provider gg-msg__provider">{formatAiProvider(msg.provider, t("provider"))}</span>
              )}
            </div>
          ))
        )}

        {isSending && (
          <p className="gg-muted gg-typing">
            <span className="gg-dot gg-dot--amber gg-typing__dot" />
            {t("assistant.analysing")}
          </p>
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
