import { useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { DEFAULT_FILTERS, countActiveFilters } from "../../utils/siteFilters";

function CheckboxRow({ id, label, checked, onChange }) {
  return (
    <label htmlFor={id} className="gg-check">
      <input id={id} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

// On phones the filters start folded, so the map is visible without scrolling.
function startsOpen() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  return !window.matchMedia("(max-width: 768px)").matches;
}

export default function SiteFilterPanel({ filters, onChange, shownCount, totalCount }) {
  const [open, setOpen] = useState(startsOpen);
  const { t } = useLanguage();
  const update = (patch) => onChange({ ...filters, ...patch });
  const activeCount = countActiveFilters(filters);

  return (
    <div className="gg-card gg-card--subtle gg-filters">
      <div className="gg-card__head gg-filters__head">
        <h3 className="gg-card__title">
          {t("filters.title")}
          {activeCount > 0 && <span className="gg-chip gg-chip--amber gg-filters__count">{t("filters.activeCount", { count: activeCount })}</span>}
        </h3>
        <div className="gg-filters__actions">
          <span className="gg-muted" data-testid="filter-count">
            {t("filters.shown", { shown: shownCount, total: totalCount })}
          </span>
          <button type="button" className="gg-btn" onClick={() => onChange(DEFAULT_FILTERS)} disabled={activeCount === 0}>
            {t("filters.reset")}
          </button>
          <button type="button" className="gg-btn" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
            {t(open ? "filters.hide" : "filters.show")}
          </button>
        </div>
      </div>

      {open && (
        <>
          <div className="gg-filters__grid">
            <div className="gg-field">
              <label htmlFor="filter-area" className="gg-label">
                {t("filters.minArea")} · <span className="gg-filters__value">{filters.minAreaHa} ha</span>
              </label>
              <input
                id="filter-area"
                type="range"
                min={0}
                max={30}
                step={1}
                value={filters.minAreaHa}
                onChange={(event) => update({ minAreaHa: Number(event.target.value) })}
              />
            </div>

            <div className="gg-field">
              <label htmlFor="filter-land-status" className="gg-label">{t("filters.landStatus")}</label>
              <select id="filter-land-status" value={filters.landStatus} onChange={(event) => update({ landStatus: event.target.value })}>
                <option value="all">{t("filters.all")}</option>
                <option value="intravilan">{t("filters.intravilan")}</option>
                <option value="extravilan">{t("filters.extravilan")}</option>
              </select>
            </div>

            <div className="gg-filters__checks">
              <CheckboxRow id="filter-flood" label={t("filters.excludeFlood")} checked={filters.excludeFloodZone} onChange={(value) => update({ excludeFloodZone: value })} />
              <CheckboxRow id="filter-protected" label={t("filters.excludeProtected")} checked={filters.excludeProtectedArea} onChange={(value) => update({ excludeProtectedArea: value })} />
              <CheckboxRow id="filter-utilities" label={t("filters.utilities")} checked={filters.requireUtilities} onChange={(value) => update({ requireUtilities: value })} />
              <CheckboxRow id="filter-road" label={t("filters.roadAccess")} checked={filters.requireRoadAccess} onChange={(value) => update({ requireRoadAccess: value })} />
            </div>
          </div>

          <p className="gg-muted gg-filters__note">{t("filters.disclaimer")}</p>
        </>
      )}
    </div>
  );
}
