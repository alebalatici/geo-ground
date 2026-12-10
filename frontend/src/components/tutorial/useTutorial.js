import { useCallback, useState } from "react";
import { TUTORIAL_STEPS } from "./tutorialSteps.js";

/**
 * Tutorial state for the current tier. Deliberately simple, with no storage:
 * - entering or switching to Executive / Enterprise always opens that tier's tour at step 1;
 * - it turns OFF only on an explicit action: finishing the last step, "Turn off tutorial"
 *   in the card, or the header Tutorial pill (which turns it back ON at step 1).
 */
export function useTutorial(tier) {
  const [state, setState] = useState(() => ({ tier, on: true, step: 0 }));

  // Tier changed (the header switch keeps this component mounted): reopen at step 1 of the
  // new tier during render, so the right tour shows in the same paint (no stale frame).
  let current = state;
  if (state.tier !== tier) {
    current = { tier, on: true, step: 0 };
    setState(current);
  }

  const steps = TUTORIAL_STEPS[tier] || [];

  const toggle = useCallback(() => {
    setState((previous) => ({ ...previous, on: !previous.on, step: 0 }));
  }, []);

  const close = useCallback(() => {
    setState((previous) => ({ ...previous, on: false, step: 0 }));
  }, []);

  const next = useCallback(() => {
    setState((previous) =>
      previous.step >= steps.length - 1
        ? { ...previous, on: false, step: 0 }
        : { ...previous, step: previous.step + 1 },
    );
  }, [steps.length]);

  const back = useCallback(() => {
    setState((previous) => ({ ...previous, step: Math.max(0, previous.step - 1) }));
  }, []);

  return { on: current.on, step: current.step, steps, toggle, close, next, back };
}
