import { useState } from "react";
import { createSite } from "../../api/endpoints";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { latLngsToRing } from "../../utils/geo";

const DEFAULT_SITE_COLOR = "#10b981";

/** Curated one-click polygon colours (labels in translations: newSite.colors.<id>). */
const SITE_COLOR_SWATCHES = [
  { id: "emerald", hex: "#10b981" },
  { id: "ocean", hex: "#3b82f6" },
  { id: "amber", hex: "#f59e0b" },
  { id: "coral", hex: "#ef4444" },
  { id: "magenta", hex: "#ec4899" },
  { id: "purple", hex: "#8b5cf6" },
  { id: "teal", hex: "#06b6d4" },
];

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * Form shown after a site is drawn: name and polygon colour (city / county are resolved by the
 * backend from the polygon), then saves it and loads its satellite data.
 */
export default function NewSiteForm({ points, onSaved, onCancel }) {
  const { language, t } = useLanguage();
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_SITE_COLOR);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const canSave = name.trim().length >= 2 && HEX_COLOR.test(color) && !saving;
  const isCustom = !SITE_COLOR_SWATCHES.some((swatch) => swatch.hex === color.toLowerCase());

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError("");
    try {
      const site = await createSite({
        name: name.trim(),
        color: color.toLowerCase(),
        ring: latLngsToRing(points),
      });
      onSaved(site);
    } catch (err) {
      // The backend's own explanation is English, so it is only added in the English UI.
      const message = t(`newSite.errors.${err.code || "failed"}`);
      setError(language === "en" && err.detail ? `${message} (${err.detail})` : message);
      setSaving(false);
    }
  };

  return (
    <form className="map-site-form" onSubmit={handleSubmit}>
      <p className="map-legend-title">{t("newSite.title")}</p>

      <label className="map-site-form-field">
        {t("newSite.name")}
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={160}
          placeholder={t("newSite.namePlaceholder")}
          disabled={saving}
          autoFocus
        />
      </label>

      <fieldset className="map-site-form-field map-site-colors" disabled={saving}>
        <legend>{t("newSite.color")}</legend>
        <div className="map-site-swatches" role="radiogroup" aria-label={t("newSite.color")}>
          {SITE_COLOR_SWATCHES.map((swatch) => {
            const label = t(`newSite.colors.${swatch.id}`);
            const selected = color.toLowerCase() === swatch.hex;
            return (
              <button
                key={swatch.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={label}
                title={label}
                className={`map-site-swatch${selected ? " is-selected" : ""}`}
                style={{ "--swatch": swatch.hex }}
                onClick={() => setColor(swatch.hex)}
              />
            );
          })}
          <label
            className={`map-site-swatch map-site-swatch--custom${isCustom ? " is-selected" : ""}`}
            style={isCustom ? { "--swatch": color } : undefined}
            title={t("newSite.colors.custom")}
          >
            <input
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              aria-label={t("newSite.colors.custom")}
            />
            <span aria-hidden="true">+</span>
          </label>
        </div>
        <span className="map-site-color-preview">
          <span className="map-site-color-dot" style={{ background: color }} aria-hidden="true" />
          {isCustom
            ? t("newSite.colors.custom")
            : t(`newSite.colors.${SITE_COLOR_SWATCHES.find((s) => s.hex === color.toLowerCase()).id}`)}
          <code>{color.toUpperCase()}</code>
        </span>
      </fieldset>

      {saving && (
        <p className="map-legend-note">{t("newSite.saving")}</p>
      )}
      {error && <p className="map-site-form-error">{error}</p>}

      <div className="map-site-form-buttons">
        <button type="button" className="map-tool-button" onClick={onCancel} disabled={saving}>
          {t("newSite.cancel")}
        </button>
        <button type="submit" className="map-tool-button map-tool-button-primary" disabled={!canSave}>
          {saving ? t("newSite.analyzing") : t("newSite.save")}
        </button>
      </div>
    </form>
  );
}
