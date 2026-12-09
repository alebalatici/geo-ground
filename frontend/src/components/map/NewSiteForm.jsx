import { useState } from "react";
import { createSite } from "../../api/endpoints";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { latLngsToRing } from "../../utils/geo";

const SECTORS = ["Logistics", "Industrial", "Retail Park", "Office Hub", "Residential"];

/**
 * Form shown after a site is drawn: name, city and type, then saves it and loads its satellite data.
 */
export default function NewSiteForm({ points, onSaved, onCancel }) {
  const { t } = useLanguage();
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [sector, setSector] = useState(SECTORS[0]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const canSave = name.trim().length >= 2 && city.trim().length >= 2 && !saving;

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!canSave) return;

    setSaving(true);
    setError("");
    try {
      const site = await createSite({
        name: name.trim(),
        city: city.trim(),
        sectorType: sector,
        ring: latLngsToRing(points),
      });
      onSaved(site);
    } catch (err) {
      setError(err.message);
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

      <label className="map-site-form-field">
        {t("newSite.city")}
        <input
          value={city}
          onChange={(event) => setCity(event.target.value)}
          maxLength={80}
          placeholder={t("newSite.cityPlaceholder")}
          disabled={saving}
        />
      </label>

      <label className="map-site-form-field">
        {t("newSite.type")}
        <select value={sector} onChange={(event) => setSector(event.target.value)} disabled={saving}>
          {SECTORS.map((item) => (
            <option key={item} value={item}>
              {t(`newSite.sectors.${item}`)}
            </option>
          ))}
        </select>
      </label>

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
