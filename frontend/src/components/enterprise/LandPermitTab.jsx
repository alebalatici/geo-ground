import { useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import {
  BUILDABLE_OPTIONS,
  LAND_USE_LABELS,
  LAND_USE_OPTIONS,
  PLAN_STATUS_OPTIONS,
} from "./landPermitModel.js";
import "./enterpriseStudio.css";

// Labels come from translations: enterprise.land.ownership.<key> / permitStatus.<key>.
const OWNERSHIP_STYLE = {
  private: { key: "private", cls: "gg-chip--green" },
  state: { key: "state", cls: "gg-chip--red" },
  municipal: { key: "municipal", cls: "gg-chip--amber" },
  unknown: { key: "unknown", cls: "" },
};

const PERMIT_STYLE = {
  likely: "gg-chip--green",
  conditional: "gg-chip--amber",
  unlikely: "gg-chip--red",
};

// Which official request unblocks a failing check (the "next step" action).
const NEXT_STEP_REQUEST = { private: "landBook", zoning: "urbanism" };

const INPUT_CLS = "gg-land__input";

function Row({ label, value }) {
  return (
    <div className="gg-land__row">
      <dt>{label}</dt>
      <dd className={value ? "" : "is-empty"}>{value || "—"}</dd>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label className="gg-land__field">
      <span>{label}</span>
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

function checkState(c) {
  if (c.pending) return "pending";
  return c.met ? "passed" : "action";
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

  // Data counts as unverified while a key cadastral / zoning field is still empty or unknown.
  const missing = [
    !fields.holder?.trim() && registry.ownership?.type !== "state" && registry.ownership?.type !== "municipal",
    !fields.cadastral?.trim(),
    !fields.landBook?.trim(),
    !fields.landUse,
    fields.planStatus === "unknown",
  ].filter(Boolean).length;
  const unverified = missing > 0;

  const blocker = feasibility.checks.find((c) => !c.met && !c.pending);
  const primaryRequest = NEXT_STEP_REQUEST[blocker?.id] || "urbanism";
  const requests = [
    { id: "urbanism", label: t("enterprise.land.askCityHall") },
    { id: "landBook", label: t("enterprise.land.requestExtract") },
  ].sort((a, b) => (a.id === primaryRequest ? -1 : b.id === primaryRequest ? 1 : 0));
  const passed = feasibility.checks.filter((c) => c.met).length;

  const editCls = editing || unverified ? "gg-btn gg-btn--primary" : "gg-btn gg-btn--secondary";

  return (
    <div className="gg-land">
      <div className={`gg-land__status ${unverified ? "is-warn" : "is-ok"}`}>
        <div className="gg-land__status-text">
          <span className="gg-land__status-icon" aria-hidden="true">{unverified ? "!" : "✓"}</span>
          <div>
            <p className="gg-land__status-title">
              {unverified ? t("enterprise.land.unverifiedTitle") : t("enterprise.land.verifiedTitle")}
            </p>
            <p className="gg-land__status-desc">
              {unverified
                ? t("enterprise.land.unverifiedDesc", { count: missing })
                : t("enterprise.land.verifiedDesc")}
            </p>
          </div>
        </div>
        <div className="gg-land__status-actions">
          {hasEdits && <span className="gg-chip">{t("enterprise.land.editedBadge")}</span>}
          {hasEdits && (
            <button type="button" onClick={onResetFields} className="gg-btn gg-btn--ghost">
              {t("enterprise.land.resetEdits")}
            </button>
          )}
          <button type="button" aria-expanded={editing} onClick={() => setEditing((v) => !v)} className={editCls}>
            <span aria-hidden="true">{editing ? "✓" : "✎"}</span>
            {editing ? t("enterprise.land.doneEditing") : t("enterprise.land.editToggle")}
          </button>
        </div>
      </div>

      <div className="gg-land__sheet gg-card--subtle">
        <section className="gg-land__section" aria-labelledby="gg-land-own">
          <header className="gg-land__section-head">
            <h3 id="gg-land-own" className="gg-section-title">{t("enterprise.land.ownershipTitle")}</h3>
            <span className={`gg-chip ${own.cls}`}>{t(`enterprise.land.ownership.${own.key}`)}</span>
          </header>
          {editing ? (
            <div className="gg-land__form">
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
            <dl className="gg-land__rows">
              <Row label={t("enterprise.land.holder")} value={fields.holder} />
              <Row label={t("enterprise.land.cadastral")} value={fields.cadastral} />
              <Row label={t("enterprise.land.landBook")} value={fields.landBook} />
              <Row label={t("enterprise.land.landUse")} value={landUseText} />
            </dl>
          )}
        </section>

        <section className="gg-land__section" aria-labelledby="gg-land-zoning">
          <header className="gg-land__section-head">
            <h3 id="gg-land-zoning" className="gg-section-title">{t("enterprise.land.zoningTitle")}</h3>
            <span className={`gg-chip ${fields.planStatus === "approved" ? "gg-chip--green" : fields.planStatus === "puz_required" ? "gg-chip--amber" : ""}`}>
              {planText}
            </span>
          </header>
          {editing ? (
            <div className="gg-land__form">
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
              <TextField label={t("enterprise.land.pot")} value={fields.pot} onChange={set("pot")} placeholder="ex. 35" />
              <TextField label={t("enterprise.land.cut")} value={fields.cut} onChange={set("cut")} placeholder="ex. 1.2" />
              <TextField
                label={t("enterprise.land.maxHeight")}
                value={fields.maxHeight}
                onChange={set("maxHeight")}
                placeholder="ex. P+2E"
              />
            </div>
          ) : (
            <dl className="gg-land__rows">
              <Row label={t("enterprise.land.plan")} value={planText} />
              <Row
                label={t("enterprise.land.buildable")}
                value={fields.planStatus === "unknown" ? "" : t(`common.${fields.buildable}`)}
              />
              <Row
                label={t("enterprise.land.pot")}
                value={fields.pot ? `${String(fields.pot).replace(/%$/, "")}%` : ""}
              />
              <Row label={t("enterprise.land.cut")} value={fields.cut} />
              <Row label={t("enterprise.land.maxHeight")} value={fields.maxHeight} />
            </dl>
          )}
          {registry.restrictions?.length > 0 && (
            <ul className="gg-land__restrictions">
              {registry.restrictions.map((r) => (
                <li key={r.label} className={r.blocking ? "is-blocking" : ""}>
                  <span aria-hidden="true">{r.blocking ? "✕" : "!"}</span> {r.label}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="gg-docs__studio gg-card--featured" aria-labelledby="gg-land-permit">
        <header className="gg-land__feas-head">
          <div>
            <h3 id="gg-land-permit" className="gg-section-title">{t("enterprise.land.permitTitle")}</h3>
            <p className="gg-land__feas-score">
              <strong>{feasibility.score}%</strong>
              <span>{t("enterprise.land.checksPassed", { passed, total: feasibility.checks.length })}</span>
            </p>
          </div>
          <span className={`gg-chip gg-chip--lg ${PERMIT_STYLE[feasibility.status]}`} aria-live="polite">
            {t(`enterprise.land.permitStatus.${feasibility.status}`)}
          </span>
        </header>

        <div
          className="gg-land__meter"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={feasibility.score}
          aria-label={t("enterprise.land.permitTitle")}
        >
          {feasibility.checks.map((c) => (
            <span key={c.id} className={`gg-land__seg is-${checkState(c)}`} title={t(`enterprise.land.checks.${c.id}`)} />
          ))}
        </div>

        <ul className="gg-land__checks">
          {feasibility.checks.map((c) => {
            const st = checkState(c);
            return (
              <li key={c.id} className={`gg-land__check is-${st}`}>
                <span className="gg-land__check-icon" aria-hidden="true">
                  {st === "pending" ? "…" : st === "passed" ? "✓" : "!"}
                </span>
                <span className="gg-land__check-body">
                  <span className="gg-land__check-title">{t(`enterprise.land.checks.${c.id}`)}</span>
                  <span className="gg-land__check-detail">
                    {t(`enterprise.land.checkDetail.${c.detail.key}`, c.detail.vars)}
                  </span>
                </span>
                <span className={`gg-status gg-status--${st}`}>{t(`enterprise.land.checkState.${st}`)}</span>
              </li>
            );
          })}
        </ul>

        <footer className="gg-land__next">
          <div>
            <p className="gg-land__next-label">{t("enterprise.land.nextStep")}</p>
            <p className="gg-land__next-desc">
              {blocker
                ? t(`enterprise.land.nextStepFor.${primaryRequest}`)
                : t("enterprise.land.nextStepReady")}
              {" · "}
              {t("enterprise.land.estimatedTimeline", { months: feasibility.months })}
            </p>
          </div>
          <div className="gg-land__next-actions">
            {requests.map((r, i) => (
              <button
                key={r.id}
                type="button"
                onClick={() => onDraftRequest(r.id)}
                className={i === 0 ? "gg-btn gg-btn--primary" : "gg-btn gg-btn--secondary"}
              >
                {r.label}
                {i === 0 && <span aria-hidden="true">→</span>}
              </button>
            ))}
          </div>
        </footer>
      </section>

      <p className="text-[11px] italic text-text-muted">
        {t("enterprise.land.registryNote")}
      </p>
    </div>
  );
}
