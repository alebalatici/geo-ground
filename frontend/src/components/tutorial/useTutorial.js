import { useCallback, useState } from "react";
import { TUTORIAL_STEPS } from "./tutorialSteps.js";

const storageKey = (tier) => `gg_tutorial_dismissed_${tier}`;

// No stored value yet = first visit of this tier, so the tour starts ON.
function readDismissed(tier) {
  try {
    return window.localStorage.getItem(storageKey(tier)) === "1";
  } catch {
    return false;
  }
}

function writeDismissed(tier, dismissed) {
  try {
    window.localStorage.setItem(storageKey(tier), dismissed ? "1" : "0");
  } catch {
    // Storage blocked (private mode): the choice still holds for this page view.
  }
}

/**
 * Tutorial state for one tier. Executive and Enterprise are fully independent:
 * each has its own localStorage flag and its own step counter, and switching
 * tier never carries a running tour across.
 */
export function useTutorial(tier) {
  const [state, setState] = useState(() => ({ tier, on: !readDismissed(tier), step: 0 }));

  // Tier changed: load that tier's own preference and start at its first step.
  let current = state;
  if (state.tier !== tier) {
    current = { tier, on: !readDismissed(tier), step: 0 };
    setState(current);
  }

  const steps = TUTORIAL_STEPS[tier] || [];

  const setOn = useCallback(
    (on) => {
      writeDismissed(tier, !on);
      setState({ tier, on, step: 0 });
    },
    [tier],
  );

  const toggle = useCallback(() => setOn(!current.on), [setOn, current.on]);
  const close = useCallback(() => setOn(false), [setOn]);

  const next = useCallback(() => {
    setState((previous) => {
      if (previous.step >= steps.length - 1) {
        writeDismissed(previous.tier, true);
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
