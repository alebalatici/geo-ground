// Land & Permit workspace: user-edited cadastral / zoning data (persisted per site in
// localStorage) merged over the land registry, plus the live building permit feasibility engine.

const STORAGE_PREFIX = "geoground-land-edits-";

export const LAND_USE_OPTIONS = ["intravilan", "extravilan", "arabil", "curti"];
export const LAND_USE_LABELS = {
  intravilan: "Intravilan",
  extravilan: "Extravilan",
  arabil: "Arabil",
  curti: "Curți-Construcții",
};
export const PLAN_STATUS_OPTIONS = ["approved", "puz_required", "unknown"];
export const BUILDABLE_OPTIONS = ["yes", "no"];

/** Transit / road accessibility score (0–100) from which the infrastructure check passes. */
export const TRANSIT_PASS_SCORE = 50;

export function loadLandEdits(siteId) {
  if (!siteId) return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + siteId);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveLandEdits(siteId, edits) {
  if (!siteId) return;
  try {
    if (!edits || Object.keys(edits).length === 0) {
      window.localStorage.removeItem(STORAGE_PREFIX + siteId);
    } else {
      window.localStorage.setItem(STORAGE_PREFIX + siteId, JSON.stringify(edits));
    }
  } catch {
    // Storage blocked (private mode): edits still work for this session.
  }
}

function landUseFromRegistry(text) {
  const s = String(text || "").toLowerCase();
  if (!s || s === "unknown") return "";
  if (s.includes("curți") || s.includes("curti")) return "curti";
  if (s.startsWith("intravilan")) return "intravilan";
  if (s.startsWith("extravilan")) return "extravilan";
  if (s.includes("arable") || s.includes("arabil")) return "arabil";
  return "";
}

function planStatusFromRegistry(text) {
  const s = String(text || "").toLowerCase();
  if (!s || s === "unknown") return "unknown";
  if (s.includes("required") || s.includes("necesar")) return "puz_required";
  if (s.includes("no construction")) return "unknown";
  if (s.includes("approved") || s.startsWith("pug") || s.includes("aprobat")) return "approved";
  return "unknown";
}

const str = (v) => (v === null || v === undefined ? "" : String(v));

/** Registry values in the form's shape (all strings), before any user edit. */
export function registryLandFields(registry) {
  const z = registry?.zoning || {};
  return {
    holder: registry?.ownership?.type === "unknown" ? "" : str(registry?.ownership?.holder),
    cadastral: str(registry?.cadastral_number),
    landBook: str(registry?.land_book),
    landUse: landUseFromRegistry(registry?.land_use),
    planStatus: planStatusFromRegistry(z.plan),
    buildable: z.buildable ? "yes" : "no",
    pot: str(z.pot),
    cut: str(z.cut),
    maxHeight: str(z.max_height),
  };
}

export function mergeLandFields(registry, edits) {
  return { ...registryLandFields(registry), ...(edits || {}) };
}

const PUBLIC_OWNERSHIP = new Set(["state", "municipal"]);

/**
 * Live building permit feasibility.
 * @param {object} args { fields, registry, site, transit, insightsLoading }
 * Each check: { id, met, detail } where detail is a translation key + vars for the UI.
 */
export function evaluateFeasibility({ fields, registry, site, transit, insightsLoading = false }) {
  const ownershipType = registry?.ownership?.type || "unknown";
  const hasIds = Boolean(fields.holder.trim() || fields.cadastral.trim() || fields.landBook.trim());
  const isPublic = PUBLIC_OWNERSHIP.has(ownershipType);
  const privateOk = !isPublic && (ownershipType === "private" || hasIds);

  const urbanLand = fields.landUse === "intravilan" || fields.landUse === "curti";
  const zoningOk = urbanLand && fields.buildable === "yes" && fields.planStatus === "approved";

  const blockingRestriction = (registry?.restrictions || []).find((r) => r.blocking);
  const severity = String(site?.latest_alert?.severity || site?.status || "").toUpperCase();
  const blockingAnomaly = severity === "RED";
  const envOk = !blockingRestriction && !blockingAnomaly;

  const score = typeof transit?.score === "number" ? transit.score : null;
  const infraOk = score !== null ? score >= TRANSIT_PASS_SCORE : Boolean(registry?.utilities);

  const checks = [
    {
      id: "private",
      met: privateOk,
      detail: isPublic
        ? { key: "public" }
        : privateOk
          ? { key: hasIds ? "idsProvided" : "privateRegistry" }
          : { key: "missingIds" },
    },
    {
      id: "zoning",
      met: zoningOk,
      detail: zoningOk
        ? { key: "zoningOk" }
        : !urbanLand
          ? { key: "notUrban" }
          : fields.planStatus !== "approved"
            ? { key: "planMissing" }
            : { key: "notBuildable" },
    },
    {
      id: "environment",
      met: envOk,
      detail: blockingRestriction
        ? { key: "restriction", vars: { label: blockingRestriction.label } }
        : blockingAnomaly
          ? { key: "anomaly" }
          : { key: "envOk" },
    },
    {
      id: "infrastructure",
      met: infraOk,
      pending: score === null && insightsLoading,
      detail:
        score !== null
          ? { key: infraOk ? "transitOk" : "transitLow", vars: { score, min: TRANSIT_PASS_SCORE } }
          : { key: insightsLoading ? "transitLoading" : infraOk ? "utilitiesOk" : "transitUnknown" },
    },
  ];

  const metCount = checks.filter((c) => c.met).length;
  const pct = Math.round((metCount / checks.length) * 100);
  const status = pct >= 75 ? "likely" : pct >= 50 ? "conditional" : "unlikely";
  const months = ["18–36", "12–24", "9–18", "6–12", "3–6"][metCount];
  return { checks, score: pct, status, months };
}
