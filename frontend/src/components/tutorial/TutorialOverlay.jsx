import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { requestTutorialTab } from "./tutorialSteps.js";
import "./tutorial.css";

const EDGE = 12; // min distance between the card and the viewport edge
const GAP = 64; // room between the card and the highlighted control (the arrow lives here)
const SPOT_PAD = 8; // spotlight padding around the control
const MOVE_MS = 450; // spotlight / card glide when the step changes

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

function headerBottom() {
  const header = document.querySelector(".top-navbar");
  return header ? Math.max(0, header.getBoundingClientRect().bottom) : 0;
}

/**
 * The element tagged data-tour="<id>". When several exist (e.g. the assistant panel
 * and its mobile button) the first one actually visible in the viewport wins.
 */
function findTarget(id) {
  const vh = window.innerHeight;
  const candidates = [...document.querySelectorAll(`[data-tour="${id}"]`)].filter((element) => {
    const rect = element.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && getComputedStyle(element).visibility !== "hidden";
  });
  const onScreen = candidates.find((element) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < vh;
  });
  return onScreen || candidates[0] || null;
}

/** Scrolls the control into view; tall panels are placed low enough to leave room for the card above them. */
function scrollTargetIntoView(element, cardHeight) {
  const rect = element.getBoundingClientRect();
  const vh = window.innerHeight;
  const top = headerBottom();
  const usable = vh - top;
  const visible = rect.top >= top + SPOT_PAD && rect.bottom <= vh - SPOT_PAD;
  const tall = rect.height > usable * 0.5;
  if (visible && !tall) return;
  // position: fixed / sticky elements (header, sticky assistant) cannot be scrolled to.
  let desiredTop;
  if (tall) desiredTop = top + Math.min(cardHeight + GAP + EDGE + 48, usable * 0.6);
  else desiredTop = top + (usable - rect.height) / 2;
  const delta = rect.top - desiredTop;
  if (Math.abs(delta) < 4) return;
  window.scrollTo({ top: window.scrollY + delta, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

/** Card position next to the spotlight (below, above, right, left, else floating bottom-right). */
function placeCard(spot, vw, vh, cw, ch, minTop) {
  const cx = spot.left + spot.width / 2;
  const cy = spot.top + spot.height / 2;
  const below = spot.bottom + GAP;
  if (below + ch <= vh - EDGE) return { side: "below", left: clamp(cx - cw / 2, EDGE, vw - cw - EDGE), top: below };
  const above = spot.top - GAP - ch;
  if (above >= minTop) return { side: "above", left: clamp(cx - cw / 2, EDGE, vw - cw - EDGE), top: above };
  const right = spot.right + GAP;
  if (right + cw <= vw - EDGE) return { side: "right", left: right, top: clamp(cy - ch / 2, minTop, vh - ch - EDGE) };
  const left = spot.left - GAP - cw;
  if (left >= EDGE) return { side: "left", left, top: clamp(cy - ch / 2, minTop, vh - ch - EDGE) };
  return { side: "inside", left: clamp(vw - cw - EDGE * 2, EDGE, vw), top: clamp(vh - ch - EDGE * 2, minTop, vh) };
}

/** Curved Bezier from the card edge to the spotlight edge. */
function arrowPath(spot, card, cw, ch) {
  const cardRight = card.left + cw;
  const cardBottom = card.top + ch;
  const cx = spot.left + spot.width / 2;
  const cy = spot.top + spot.height / 2;
  let start;
  let end;
  let startDir;
  let endDir;

  if (card.side === "below" || card.side === "above") {
    const up = card.side === "below";
    let sx = clamp(cx, card.left + 28, cardRight - 28);
    // Nudge the start sideways so the arrow is a visible curve rather than a straight stick.
    if (Math.abs(sx - cx) < 36) sx = clamp(cx + (cx < card.left + cw / 2 ? 56 : -56), card.left + 28, cardRight - 28);
    start = { x: sx, y: up ? card.top - 6 : cardBottom + 6 };
    end = { x: cx, y: up ? spot.bottom + 6 : spot.top - 6 };
    startDir = { x: 0, y: up ? -1 : 1 };
    endDir = { x: 0, y: up ? 1 : -1 };
  } else if (card.side === "right" || card.side === "left") {
    const toLeft = card.side === "right";
    let sy = clamp(cy, card.top + 28, cardBottom - 28);
    if (Math.abs(sy - cy) < 36) sy = clamp(cy + (cy < card.top + ch / 2 ? 56 : -56), card.top + 28, cardBottom - 28);
    start = { x: toLeft ? card.left - 6 : cardRight + 6, y: sy };
    end = { x: toLeft ? spot.right + 6 : spot.left - 6, y: cy };
    startDir = { x: toLeft ? -1 : 1, y: 0 };
    endDir = { x: toLeft ? 1 : -1, y: 0 };
  } else {
    // Card floats over a large control: point up-left into the visible part of it.
    start = { x: card.left + 40, y: card.top - 6 };
    end = { x: clamp(cx, spot.left + 24, card.left - 24), y: clamp(cy, spot.top + 24, card.top - 70) };
    if (end.y >= start.y - 30) return null;
    startDir = { x: 0, y: -1 };
    endDir = { x: 0.6, y: 0.8 };
  }

  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  if (distance < 24) return null;
  const k = Math.max(36, distance * 0.42);
  const c1 = { x: start.x + startDir.x * k, y: start.y + startDir.y * k };
  const c2 = { x: end.x + endDir.x * k, y: end.y + endDir.y * k };
  const r = (n) => Math.round(n * 10) / 10;
  return `M ${r(start.x)} ${r(start.y)} C ${r(c1.x)} ${r(c1.y)}, ${r(c2.x)} ${r(c2.y)}, ${r(end.x)} ${r(end.y)}`;
}

const sameGeometry = (a, b) =>
  a && b &&
  a.vw === b.vw && a.vh === b.vh && a.cw === b.cw && a.ch === b.ch && a.minTop === b.minTop &&
  (a.rect === b.rect ||
    (a.rect && b.rect &&
      a.rect.top === b.rect.top && a.rect.left === b.rect.left &&
      a.rect.width === b.rect.width && a.rect.height === b.rect.height));

/**
 * Spotlight coachmarks for the tier's guided tour: a soft backdrop with a pulsing ring
 * around the current control, a floating featured card, and an animated dashed arrow
 * from the card to the control. The page stays fully usable underneath.
 */
export default function TutorialOverlay({ tier, steps, step, onNext, onBack, onClose }) {
  const { t } = useLanguage();
  const uid = useId().replace(/:/g, "");
  const cardRef = useRef(null);
  const scrolledFor = useRef(null);
  const [geometry, setGeometry] = useState(null);
  // Step whose glide has finished; until then the spotlight and card animate to their new spot.
  const [settledKey, setSettledKey] = useState(null);

  const current = steps[step];
  const stepKey = `${tier}-${step}`;
  const total = steps.length;
  const isLast = step === total - 1;
  const moving = settledKey !== stepKey;

  // Enterprise steps open their tab first, then the spotlight finds the content.
  useEffect(() => {
    requestTutorialTab(current?.tab);
  }, [current?.tab, stepKey]);

  // Glide the spotlight and card to the new control for a moment after each step change.
  useLayoutEffect(() => {
    scrolledFor.current = null;
    const timer = window.setTimeout(() => setSettledKey(stepKey), MOVE_MS + 150);
    return () => window.clearTimeout(timer);
  }, [stepKey]);

  // Track the control's viewport position every frame (covers scroll, resize, tabs loading, map layout).
  useEffect(() => {
    if (!current) return undefined;
    let frame = 0;
    const tick = () => {
      const element = findTarget(current.target);
      const card = cardRef.current;
      const cw = card ? card.offsetWidth : 340;
      const ch = card ? card.offsetHeight : 220;
      if (element && scrolledFor.current !== stepKey) {
        scrolledFor.current = stepKey;
        scrollTargetIntoView(element, ch);
      }
      let rect = null;
      if (element) {
        const box = element.getBoundingClientRect();
        rect = {
          top: Math.round(box.top),
          left: Math.round(box.left),
          width: Math.round(box.width),
          height: Math.round(box.height),
        };
      }
      const next = { rect, vw: window.innerWidth, vh: window.innerHeight, cw, ch, minTop: Math.round(headerBottom()) + EDGE };
      setGeometry((previous) => (sameGeometry(previous, next) ? previous : next));
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [current, stepKey]);

  // Keyboard: Esc turns the tour off, arrows move between steps (not while typing).
  useEffect(() => {
    const handleKey = (event) => {
      const tag = event.target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || event.target?.isContentEditable) return;
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowRight") onNext();
      else if (event.key === "ArrowLeft" && step > 0) onBack();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [onClose, onNext, onBack, step]);

  if (!current) return null;

  const vw = geometry?.vw ?? window.innerWidth;
  const vh = geometry?.vh ?? window.innerHeight;
  const cw = geometry?.cw ?? 340;
  const ch = geometry?.ch ?? 220;
  const minTop = geometry?.minTop ?? EDGE;
  const target = geometry?.rect;

  let spot = null;
  if (target) {
    // Clip to the viewport so very tall panels still get a readable ring.
    const top = Math.max(target.top - SPOT_PAD, 4);
    const left = Math.max(target.left - SPOT_PAD, 4);
    const bottom = Math.min(target.top + target.height + SPOT_PAD, vh - 4);
    const right = Math.min(target.left + target.width + SPOT_PAD, vw - 4);
    if (bottom - top > 8 && right - left > 8) {
      spot = { top, left, width: right - left, height: bottom - top, bottom, right };
    }
  }

  const card = spot
    ? placeCard(spot, vw, vh, cw, ch, minTop)
    : { side: "center", left: Math.max(EDGE, (vw - cw) / 2), top: Math.max(minTop, (vh - ch) / 2) };
  const path = spot ? arrowPath(spot, card, cw, ch) : null;
  const copy = t(current.shared ? `tutorial.shared.${current.id}` : `tutorial.${tier}.${current.id}`);
  const titleId = `gg-tour-title-${uid}`;

  return createPortal(
    <div className={`gg-tour${moving ? " gg-tour--moving" : ""}`} data-tier={tier}>
      {spot ? (
        <div
          className="gg-tour__spot"
          style={{ top: spot.top, left: spot.left, width: spot.width, height: spot.height }}
          aria-hidden="true"
        />
      ) : (
        <div className="gg-tour__veil" aria-hidden="true" />
      )}

      {path && (
        <svg className="gg-tour__arrow" width={vw} height={vh} viewBox={`0 0 ${vw} ${vh}`} aria-hidden="true">
          <defs>
            <filter id={`gg-tour-glow-${uid}`} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <marker
              id={`gg-tour-head-${uid}`}
              viewBox="0 0 12 12"
              refX="7"
              refY="6"
              markerWidth="12"
              markerHeight="12"
              markerUnits="userSpaceOnUse"
              orient="auto"
            >
              <path className="gg-tour__head" d="M1 1.5 L10.5 6 L1 10.5 L3.6 6 Z" filter={`url(#gg-tour-glow-${uid})`} />
            </marker>
            <mask id={`gg-tour-draw-${uid}`} maskUnits="userSpaceOnUse" x="0" y="0" width={vw} height={vh}>
              <path key={stepKey} className="gg-tour__draw" d={path} pathLength="1" />
            </mask>
          </defs>
          <g key={stepKey} mask={`url(#gg-tour-draw-${uid})`}>
            <path className="gg-tour__trail" d={path} />
            <path className="gg-tour__line" d={path} markerEnd={`url(#gg-tour-head-${uid})`} />
          </g>
        </svg>
      )}

      <section
        ref={cardRef}
        className={`gg-card gg-card--featured gg-tour-card gg-tour-card--${card.side}`}
        style={{ top: card.top, left: card.left }}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
      >
        <div className="gg-tour-card__meta">
          <span className="gg-tour-card__eyebrow">
            <span className="gg-tour-card__pulse" aria-hidden="true" />
            {t(`tutorial.eyebrow.${tier}`)}
          </span>
          <span className="gg-tour-card__count">{t("tutorial.progress", { current: step + 1, total })}</span>
        </div>
        <div className="gg-tour-card__progress" aria-hidden="true">
          {steps.map((item, index) => (
            <span
              key={item.id}
              className={`gg-tour-card__tick${index <= step ? " gg-tour-card__tick--done" : ""}`}
            />
          ))}
        </div>
        <div key={stepKey} className="gg-tour-card__body" aria-live="polite">
          <h3 id={titleId} className="gg-tour-card__title">{copy.title}</h3>
          <p className="gg-tour-card__text">{copy.body}</p>
          {!target && <p className="gg-tour-card__hint">{t("tutorial.targetMissing")}</p>}
        </div>
        <div className="gg-tour-card__actions">
          <button type="button" className="gg-tour-btn gg-tour-btn--ghost" onClick={onClose}>
            {t("tutorial.turnOff")}
          </button>
          <div className="gg-tour-card__nav">
            <button type="button" className="gg-tour-btn gg-tour-btn--secondary" onClick={onBack} disabled={step === 0}>
              {t("tutorial.back")}
            </button>
            <button type="button" className="gg-tour-btn gg-tour-btn--primary" onClick={onNext}>
              {t(isLast ? "tutorial.finish" : "tutorial.next")}
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}
