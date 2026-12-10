import { useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import {
  BUILDABLE_OPTIONS,
  LAND_USE_LABELS,
  LAND_USE_OPTIONS,
  PLAN_STATUS_OPTIONS,
} from "./landPermitModel.js";

// Labels come from translations: enterprise.land.ownership.<key> / permitStatus.<key>.
const OWNERSHIP_STYLE = {
  private: { key: "private", cls: "" },
  state: { key: "state", cls: "gg-chip--red" },
  municipal: { key: "municipal", cls: "gg-chip--amber" },
  unknown: { key: "unknown", cls: "" },
};

const PERMIT_STYLE = {
  likely: "gg-chip--green",
  conditional: "gg-chip--amber",
  unlikely: "gg-chip--red",
};

const INPUT_CLS =
  "mt-1 w-full rounded border border-border-subtle bg-surface-base px-2 py-1.5 text-xs text-text-primary placeholder:text-text-muted focus:border-accent-amber focus:outline-none";

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border-subtle/50 pb-1.5">
      <span className="text-text-muted">{label}</span>
      <span className="text-right font-mono text-text-primary">{value || "—"}</span>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="block text-[11px] text-text-muted">
      {label}
      {children}
    </label>
  );
}

function TextField({ label, value, onChange, placeholder }) {
  return (
    <Field label={label}>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={INPUT_CLS}
      />
    </Field>
  );
}

function SelectField({ label, value, onChange, options }) {
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT_CLS}>
        {options.map(([v, text]) => (
          <option key={v} value={v}>
            {text}
          </option>
        ))}
      </select>
    </Field>
  );
}

export default function LandPermitTab({
  registry,
  loading,
  fields,
  feasibility,
  hasEdits,
  onChangeFields,
  onResetFields,
  onDraftRequest,
}) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);

  if (loading) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.land.loading")}</p>;
  }
  if (!registry || !fields || !feasibility) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.land.empty")}</p>;
  }

  const own = OWNERSHIP_STYLE[registry.ownership?.type] || OWNERSHIP_STYLE.unknown;
  const set = (key) => (value) => onChangeFields({ [key]: value });
  const landUseText = fields.landUse ? LAND_USE_LABELS[fields.landUse] : "";
  const planText = t(`enterprise.land.planStatus.${fields.planStatus || "unknown"}`);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={editing}
          onClick={() => setEditing((v) => !v)}
          className={`rounded-lg border px-3 py-1.5 text-xs font-bold transition ${
            editing
              ? "border-accent-amber bg-accent-amber text-slate-950"
              : "border-accent-amber bg-surface-elevated text-accent-amber hover:bg-accent-amber hover:text-slate-950"
          }`}
        >
          {editing ? t("enterprise.land.doneEditing") : t("enterprise.land.editToggle")}
        </button>
        <div className="flex items-center gap-2">
          {hasEdits && <span className="gg-chip">{t("enterprise.land.editedBadge")}</span>}
          {hasEdits && (
            <button
              type="button"
              onClick={onResetFields}
              className="rounded-lg border border-border-subtle bg-surface-base px-3 py-1.5 text-xs font-medium text-text-secondary transition hover:text-text-primary"
            >
              {t("enterprise.land.resetEdits")}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {t("enterprise.land.ownershipTitle")}
            </h3>
            <span className={`gg-chip ${own.cls}`}>{t(`enterprise.land.ownership.${own.key}`)}</span>
          </div>
          {editing ? (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <TextField
                label={t("enterprise.land.holder")}
                value={fields.holder}
                onChange={set("holder")}
                placeholder={t("enterprise.land.holderPlaceholder")}
              />
              <TextField
                label={t("enterprise.land.cadastral")}
                value={fields.cadastral}
                onChange={set("cadastral")}
                placeholder="ex. 318420"
              />
              <TextField
                label={t("enterprise.land.landBook")}
                value={fields.landBook}
                onChange={set("landBook")}
                placeholder="ex. 318420"
              />
              <SelectField
                label={t("enterprise.land.landUse")}
                value={fields.landUse}
                onChange={set("landUse")}
                options={[["", "—"], ...LAND_USE_OPTIONS.map((v) => [v, LAND_USE_LABELS[v]])]}
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              <Row label={t("enterprise.land.holder")} value={fields.holder} />
              <Row label={t("enterprise.land.cadastral")} value={fields.cadastral} />
              <Row label={t("enterprise.land.landBook")} value={fields.landBook} />
              <Row label={t("enterprise.land.landUse")} value={landUseText} />
            </div>
          )}
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t("enterprise.land.zoningTitle")}
          </h3>
          {editing ? (
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <SelectField
                label={t("enterprise.land.plan")}
                value={fields.planStatus}
                onChange={set("planStatus")}
                options={PLAN_STATUS_OPTIONS.map((v) => [v, t(`enterprise.land.planStatus.${v}`)])}
              />
              <SelectField
                label={t("enterprise.land.buildable")}
                value={fields.buildable}
                onChange={set("buildable")}
                options={BUILDABLE_OPTIONS.map((v) => [v, t(`common.${v}`)])}
              />
              <TextField
                label={t("enterprise.land.pot")}
                value={fields.pot}
                onChange={set("pot")}
                placeholder="ex. 35"
              />
              <TextField
                label={t("enterprise.land.cut")}
                value={fields.cut}
                onChange={set("cut")}
                placeholder="ex. 1.2"
              />
              <TextField
                label={t("enterprise.land.maxHeight")}
                value={fields.maxHeight}
                onChange={set("maxHeight")}
                placeholder="ex. P+2E"
              />
            </div>
          ) : (
            <div className="mt-3 space-y-2 text-xs">
              <Row label={t("enterprise.land.plan")} value={planText} />
              <Row label={t("enterprise.land.buildable")} value={t(`common.${fields.buildable}`)} />
              <Row
                label={t("enterprise.land.pot")}
                value={fields.pot ? `${String(fields.pot).replace(/%$/, "")}%` : ""}
              />
              <Row label={t("enterprise.land.cut")} value={fields.cut} />
              <Row label={t("enterprise.land.maxHeight")} value={fields.maxHeight} />
            </div>
          )}
          {registry.restrictions?.length > 0 && (
            <ul className="mt-3 space-y-1 text-[11px]">
              {registry.restrictions.map((r) => (
                <li key={r.label} className={r.blocking ? "text-status-red" : "text-status-amber"}>
                  {r.blocking ? "✕" : "!"} {r.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t("enterprise.land.permitTitle")}
          </h3>
          <span className={`gg-chip ${PERMIT_STYLE[feasibility.status]}`} aria-live="polite">
            {t(`enterprise.land.permitStatus.${feasibility.status}`)} • {feasibility.score}%
          </span>
        </div>
        <div
          className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-base"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={feasibility.score}
          aria-label={t("enterprise.land.permitTitle")}
        >
          <div
            className={`h-full rounded-full transition-all duration-300 ${
              feasibility.status === "likely"
                ? "bg-status-green"
                : feasibility.status === "conditional"
                  ? "bg-status-amber"
                  : "bg-status-red"
            }`}
            style={{ width: `${feasibility.score}%` }}
          />
        </div>
        <ul className="mt-3 space-y-2 text-xs">
          {feasibility.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-2">
              <span
                className={
                  c.pending ? "text-text-muted" : c.met ? "text-status-green" : "text-status-red"
                }
              >
                {c.pending ? "…" : c.met ? "✓" : "✕"}
              </span>
              <span>
                <span className="text-text-secondary">{t(`enterprise.land.checks.${c.id}`)}</span>
                <span className="block text-[11px] text-text-muted">
                  {t(`enterprise.land.checkDetail.${c.detail.key}`, c.detail.vars)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-[11px] text-text-muted">
          {t("enterprise.land.estimatedTimeline", { months: feasibility.months })}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onDraftRequest("urbanism")}
            className="rounded-lg border border-accent-amber bg-surface-elevated px-3 py-1.5 text-xs font-bold text-accent-amber transition hover:bg-accent-amber hover:text-slate-950"
          >
            {t("enterprise.land.askCityHall")}
          </button>
          <button
            type="button"
            onClick={() => onDraftRequest("landBook")}
            className="rounded-lg border border-border-subtle bg-surface-base px-3 py-1.5 text-xs font-medium text-text-secondary transition hover:text-text-primary"
          >
            {t("enterprise.land.requestExtract")}
          </button>
        </div>
      </div>

      <p className="text-[11px] italic text-text-muted">
        {registry.disclaimer} {t("enterprise.land.source", { provider: registry.provider_used })}
      </p>
    </div>
  );
}
