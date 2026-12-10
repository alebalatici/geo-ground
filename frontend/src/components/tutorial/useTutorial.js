import { useCallback, useState } from "react";
import { TUTORIAL_STEPS } from "./tutorialSteps.js";

const seenKey = (tier) => `gg_tutorial_seen_${tier}`;
// Earlier builds stored "1" here when the tour was turned off; read once, then removed.
const legacyKey = (tier) => `gg_tutorial_dismissed_${tier}`;

function migrateLegacy(tier) {
  try {
    const legacy = window.localStorage.getItem(legacyKey(tier));
    if (legacy === null) return;
    if (legacy === "1" && !window.localStorage.getItem(seenKey(tier))) {
      window.localStorage.setItem(seenKey(tier), "true");
    }
    window.localStorage.removeItem(legacyKey(tier));
  } catch {
    // Storage blocked: nothing to migrate.
  }
}

// No flag yet = the user's very first visit to this tier, so the tour starts ON.
function hasSeen(tier) {
  migrateLegacy(tier);
  try {
    return Boolean(window.localStorage.getItem(seenKey(tier)));
  } catch {
    return false;
  }
}

function markSeen(tier) {
  try {
    window.localStorage.setItem(seenKey(tier), "true");
  } catch {
    // Storage blocked (private mode): the tour simply offers itself again next visit.
  }
}

/**
 * Tutorial state for one tier. Executive and Enterprise are fully independent:
 * each auto-starts once (on its own first visit), has its own "seen" flag and
 * its own step counter, and switching tier never carries a running tour across.
 * Finishing, skipping or toggling OFF marks the tier as seen; the header pill
 * can always turn the tour back ON (from step 1).
 */
export function useTutorial(tier) {
  const [state, setState] = useState(() => ({ tier, on: !hasSeen(tier), step: 0 }));

  // Tier changed: auto-start only if this tier has never been seen.
  let current = state;
  if (state.tier !== tier) {
    current = { tier, on: !hasSeen(tier), step: 0 };
    setState(current);
  }

  const steps = TUTORIAL_STEPS[tier] || [];

  const setOn = useCallback(
    (on) => {
      if (!on) markSeen(tier);
      setState({ tier, on, step: 0 });
    },
    [tier],
  );

  const toggle = useCallback(() => setOn(!current.on), [setOn, current.on]);
  const close = useCallback(() => setOn(false), [setOn]);

  const next = useCallback(() => {
    setState((previous) => {
      if (previous.step >= steps.length - 1) {
        markSeen(previous.tier);
        return { ...previous, on: false, step: 0 };
      }
      return { ...previous, step: previous.step + 1 };
    });
  }, [steps.length]);

  const back = useCallback(() => {
    setState((previous) => ({ ...previous, step: Math.max(0, previous.step - 1) }));
  }, []);

  return { on: current.on, step: current.step, steps, toggle, close, next, back };
}
