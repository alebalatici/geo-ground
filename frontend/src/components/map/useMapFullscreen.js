import { useCallback, useEffect, useState } from "react";
import { ASK_AI_EVENT } from "../common/askAi.js";

const BODY_CLASS = "gg-map-fullscreen-open";

/**
 * Viewport-filling map mode (position: fixed; inset: 0) instead of the browser Fullscreen API,
 * so every overlay rendered by the page (timeline, layer panel, draw tool, legends, tooltips)
 * stays in place and usable. Esc or the button closes it.
 */
export default function useMapFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const exit = useCallback(() => setIsFullscreen(false), []);
  const toggle = useCallback(() => setIsFullscreen((value) => !value), []);

  useEffect(() => {
    if (!isFullscreen) return undefined;
    document.body.classList.add(BODY_CLASS);
    const onKey = (event) => {
      // A dialog that handled Escape itself (sign-in, tooltip) keeps the map in fullscreen.
      if (event.key === "Escape" && !event.defaultPrevented && !document.querySelector(".login-overlay")) exit();
    };
    // "Ask AI" opens the assistant beside the dashboard: leave fullscreen so it is visible.
    window.addEventListener("keydown", onKey);
    window.addEventListener(ASK_AI_EVENT, exit);
    return () => {
      document.body.classList.remove(BODY_CLASS);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(ASK_AI_EVENT, exit);
    };
  }, [isFullscreen, exit]);

  return { isFullscreen, toggle, exit };
}
