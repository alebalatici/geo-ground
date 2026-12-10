/**
 * Guided tours, one per tier. Each step points at an element tagged with
 * `data-tour="<target>"`; text comes from translations (tutorial.<tier>.<id>).
 * Steps marked `shared` use the same copy in both tours (tutorial.shared.<id>).
 * Enterprise steps may name the tab that must be open (`tab`), which the
 * Enterprise panel switches to when it receives TUTORIAL_TAB_EVENT.
 */
export const TUTORIAL_TAB_EVENT = "gg:tutorial-tab";

export const TUTORIAL_STEPS = {
  executive: [
    { id: "siteSelector", target: "site-selector" },
    { id: "drawSite", target: "draw-site" },
    { id: "timeline", target: "timeline-slider" },
    { id: "layers", target: "satellite-layers" },
    { id: "brief", target: "executive-brief" },
    { id: "analyst", target: "site-analyst" },
    { id: "replay", target: "tutorial-toggle", shared: true },
  ],
  enterprise: [
    { id: "tabs", target: "enterprise-tabs" },
    { id: "overview", target: "enterprise-overview", tab: "overview" },
    { id: "map", target: "enterprise-map", tab: "map" },
    { id: "charts", target: "enterprise-charts", tab: "charts" },
    { id: "permit", target: "enterprise-permit", tab: "land" },
    { id: "export", target: "enterprise-export", tab: "export" },
    { id: "replay", target: "tutorial-toggle", shared: true },
  ],
};

export function requestTutorialTab(tab) {
  if (!tab) return;
  window.dispatchEvent(new CustomEvent(TUTORIAL_TAB_EVENT, { detail: { tab } }));
}
