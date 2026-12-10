/**
 * Readable labels for the backend's alert enums (BASELINE_STABLE, GREEN, …), so raw codes
 * never reach the UI. Unknown codes fall back to a neutral label instead of the code itself.
 */
export function signalLabel(t, code) {
  const key = `signalLabels.${String(code ?? "").trim().toUpperCase()}`;
  const label = t(key);
  return label === key ? t("signalLabels.unknown") : label;
}

export function severityLabel(t, code) {
  const key = `severityLabels.${String(code ?? "").trim().toUpperCase()}`;
  const label = t(key);
  return label === key ? "" : label;
}
