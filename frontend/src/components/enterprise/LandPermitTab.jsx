import { useLanguage } from "../../context/LanguageContext.jsx";

// Labels come from translations: enterprise.land.ownership.<key> / permitStatus.<key>.
const OWNERSHIP_STYLE = {
  private: { key: "private", cls: "" },
  state: { key: "state", cls: "gg-chip--red" },
  municipal: { key: "municipal", cls: "gg-chip--amber" },
  unknown: { key: "unknown", cls: "" },
};

const PERMIT_STYLE = {
  likely: { key: "likely", cls: "gg-chip--green" },
  conditional: { key: "conditional", cls: "gg-chip--amber" },
  unlikely: { key: "unlikely", cls: "gg-chip--red" },
};

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border-subtle/50 pb-1.5">
      <span className="text-text-muted">{label}</span>
      <span className="text-right font-mono text-text-primary">{value ?? "—"}</span>
    </div>
  );
}

export default function LandPermitTab({ registry, loading, onContactAuthority }) {
  const { t } = useLanguage();
  if (loading) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.land.loading")}</p>;
  }
  if (!registry) {
    return <p className="p-2 text-xs text-text-muted">{t("enterprise.land.empty")}</p>;
  }

  const own = OWNERSHIP_STYLE[registry.ownership?.type] || OWNERSHIP_STYLE.unknown;
  const permit = registry.permit;
  const permitStyle = PERMIT_STYLE[permit?.status] || PERMIT_STYLE.unlikely;
  const z = registry.zoning || {};

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {t("enterprise.land.ownershipTitle")}
            </h3>
            <span className={`gg-chip ${own.cls}`}>
              {t(`enterprise.land.ownership.${own.key}`)}
            </span>
          </div>
          <div className="mt-3 space-y-2 text-xs">
            <Row label={t("enterprise.land.holder")} value={registry.ownership?.holder} />
            <Row label={t("enterprise.land.cadastral")} value={registry.cadastral_number} />
            <Row label={t("enterprise.land.landBook")} value={registry.land_book} />
            <Row label={t("enterprise.land.landUse")} value={registry.land_use} />
          </div>
        </div>

        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t("enterprise.land.zoningTitle")}
          </h3>
          <div className="mt-3 space-y-2 text-xs">
            <Row label={t("enterprise.land.plan")} value={z.plan} />
            <Row label={t("enterprise.land.buildable")} value={t(z.buildable ? "common.yes" : "common.no")} />
            <Row label={t("enterprise.land.pot")} value={z.pot != null ? `${z.pot}%` : null} />
            <Row label={t("enterprise.land.cut")} value={z.cut} />
            <Row label={t("enterprise.land.maxHeight")} value={z.max_height} />
          </div>
          {registry.restrictions?.length > 0 && (
            <ul className="mt-3 space-y-1 text-[11px]">
              {registry.restrictions.map((r) => (
                <li
                  key={r.label}
                  className={r.blocking ? "text-status-red" : "text-status-amber"}
                >
                  {r.blocking ? "✕" : "!"} {r.label}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {permit && (
        <div className="rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
              {t("enterprise.land.permitTitle")}
            </h3>
            <span className={`gg-chip ${permitStyle.cls}`}>
              {t(`enterprise.land.permitStatus.${permitStyle.key}`)} • {permit.score}%
            </span>
          </div>
          <ul className="mt-3 space-y-1.5 text-xs">
            {permit.requirements.map((r) => (
              <li key={r.label} className="flex items-start gap-2">
                <span className={r.met ? "text-status-green" : "text-status-red"}>
                  {r.met ? "✓" : "✕"}
                </span>
                <span className="text-text-secondary">{r.label}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[11px] text-text-muted">
            {t("enterprise.land.estimatedTimeline", { months: permit.estimated_months })}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onContactAuthority("primaria")}
              className="rounded-lg border border-accent-amber bg-surface-elevated px-3 py-1.5 text-xs font-bold text-accent-amber transition hover:bg-accent-amber hover:text-slate-950"
            >
              {t("enterprise.land.askCityHall")}
            </button>
            <button
              type="button"
              onClick={() => onContactAuthority("ocpi")}
              className="rounded-lg border border-border-subtle bg-surface-base px-3 py-1.5 text-xs font-medium text-text-secondary transition hover:text-text-primary"
            >
              {t("enterprise.land.requestExtract")}
            </button>
          </div>
        </div>
      )}

      <p className="text-[11px] italic text-text-muted">
        {registry.disclaimer} {t("enterprise.land.source", { provider: registry.provider_used })}
      </p>
    </div>
  );
}
