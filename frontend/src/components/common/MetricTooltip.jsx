import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { requestAskAi } from "./askAi.js";
import "./metricTooltip.css";

const POPOVER_WIDTH = 288;
const POPOVER_GAP = 8;
const VIEWPORT_MARGIN = 8;
// Room needed below the trigger before the popover flips above it.
const MIN_ROOM_BELOW = 230;
const CLOSE_DELAY_MS = 140;

function placePopover(trigger) {
  const rect = trigger.getBoundingClientRect();
  const viewportWidth = window.innerWidth;
  const viewportHeight = window.innerHeight;
  const width = Math.min(POPOVER_WIDTH, viewportWidth - VIEWPORT_MARGIN * 2);
  const centeredLeft = rect.left + rect.width / 2 - width / 2;
  const left = Math.max(VIEWPORT_MARGIN, Math.min(centeredLeft, viewportWidth - width - VIEWPORT_MARGIN));
  const below = viewportHeight - rect.bottom >= MIN_ROOM_BELOW || rect.top < MIN_ROOM_BELOW;

  return below
    ? { left, width, top: rect.bottom + POPOVER_GAP }
    : { left, width, bottom: viewportHeight - rect.top + POPOVER_GAP };
}

/**
 * Plain-language explanation of a scientific metric (NDVI, SAR, LST…), shown on
 * hover or keyboard focus of a small "i" button next to the label.
 * The popover ends with an "Ask AI about …" link that opens the site assistant
 * with a starter question in the active language.
 *
 * Usage: <MetricTooltip metric="ndvi">NDVI</MetricTooltip>
 *        <MetricTooltip metric="sar" />            (icon only)
 *        <MetricTooltip metric="horizon" askAi={false} />   (no "Ask AI" link)
 * Optional `askPrompt` / `askLabel` replace the default starter question and link text.
 */
export default function MetricTooltip({ metric, children, className = "", askAi: showAskAi = true, askPrompt, askLabel }) {
  const { t } = useLanguage();
  const [position, setPosition] = useState(null);
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const closeTimer = useRef(null);
  const popoverId = useId();
  const open = position !== null;

  const name = t(`metrics.${metric}.name`);

  const cancelClose = () => window.clearTimeout(closeTimer.current);

  const show = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    if (triggerRef.current) setPosition(placePopover(triggerRef.current));
  }, []);

  const hide = useCallback(() => {
    window.clearTimeout(closeTimer.current);
    setPosition(null);
  }, []);

  const hideSoon = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setPosition(null), CLOSE_DELAY_MS);
  };

  // Keep the popover glued to its trigger while the page scrolls; Escape closes it.
  useEffect(() => {
    if (!open) return undefined;
    const reposition = () => {
      if (triggerRef.current) setPosition(placePopover(triggerRef.current));
    };
    const handleKey = (event) => {
      if (event.key === "Escape") {
        hide();
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("scroll", reposition, true);
    window.addEventListener("resize", reposition);
    document.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("scroll", reposition, true);
      window.removeEventListener("resize", reposition);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open, hide]);

  useEffect(() => () => window.clearTimeout(closeTimer.current), []);

  // Focus leaving the trigger for a link inside the popover keeps it open.
  const handleBlur = (event) => {
    const next = event.relatedTarget;
    if (next && (popoverRef.current?.contains(next) || triggerRef.current?.contains(next))) return;
    hideSoon();
  };

  const askAi = () => {
    requestAskAi(askPrompt || t("metrics.askPrompt", { metric: name }));
    hide();
  };

  return (
    <span
      className={`gg-metric ${className}`.trim()}
      onMouseEnter={show}
      onMouseLeave={hideSoon}
    >
      {children}
      <button
        ref={triggerRef}
        type="button"
        className="gg-metric__trigger"
        aria-label={t("metrics.triggerAriaLabel", { metric: name })}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onFocus={show}
        onBlur={handleBlur}
        onClick={(event) => {
          // Inside a <label> the click must not toggle the checkbox.
          event.preventDefault();
          event.stopPropagation();
          if (open) hide();
          else show();
        }}
      >
        i
      </button>
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            id={popoverId}
            role="dialog"
            aria-label={name}
            className="gg-metric-pop"
            style={position}
            onMouseEnter={cancelClose}
            onMouseLeave={hideSoon}
            onBlur={handleBlur}
          >
            <p className="gg-metric-pop__name">{name}</p>
            <p className="gg-metric-pop__label">{t("metrics.whatLabel")}</p>
            <p className="gg-metric-pop__text">{t(`metrics.${metric}.what`)}</p>
            <p className="gg-metric-pop__label">{t("metrics.readLabel")}</p>
            <p className="gg-metric-pop__text">{t(`metrics.${metric}.read`)}</p>
            {showAskAi && (
              <button type="button" className="gg-metric-pop__ask" onClick={askAi}>
                {askLabel || t("metrics.askAi", { metric: name })}
              </button>
            )}
          </div>,
          document.body,
        )}
    </span>
  );
}
