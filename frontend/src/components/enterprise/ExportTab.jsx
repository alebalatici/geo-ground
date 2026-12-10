import { useState } from "react";
import { fetchExportBundle } from "../../api/enterpriseApi.js";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { LOCALES } from "../../i18n/translations.js";
import { buildExportModel, rowSourceLabel, SOURCE_LABELS } from "./exportModel.js";
import { buildReportHtml } from "./exportReport.js";
import "./exportTab.css";
import OrbitalLoader from "../motion/OrbitalLoader.jsx";

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const isNum = (v) => typeof v === "number" && Number.isFinite(v);
// Quote every cell and neutralise spreadsheet formula injection (=, +, -, @ at the start of text).
const esc = (v) => {
  if (isNum(v)) return String(v);
  let text = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
};
const csvRow = (cells) => cells.map(esc).join(",");
const fixed = (v, digits) => (isNum(v) ? Number(v.toFixed(digits)) : "");
const nn = (v, digits) => (isNum(v) ? Number(v.toFixed(digits)) : null);
// "Șagului" → "Sagului": keep the letter, drop only its diacritic.
const safe = (s) => String(s || "site").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\w-]+/g, "_");

export default function ExportTab({ site, activeYear, registry }) {
  const { language, t } = useLanguage();
  const locale = LOCALES[language] || "en-GB";
  const [busy, setBusy] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");

  async function loadModel(withBrief = false) {
    const bundle = await fetchExportBundle(site, { language, withBrief });
    return buildExportModel({ site, year: activeYear, registry, bundle, notes });
  }

  async function run(kind, task) {
    setBusy(kind);
    setError("");
    try {
      await task();
    } catch (err) {
      console.error(`Export ${kind} failed:`, err);
      setError(t("enterprise.export.failed"));
    } finally {
      setBusy("");
    }
  }

  function exportCsv() {
    return run("csv", async () => {
      const m = await loadModel(false);
      const c = (key) => t(`enterprise.export.csv.${key}`);
      const v = m.valuation?.selected;
      const tr = m.transit;
      const sel = m.telemetry.selected;
      const meta = [
        [c("generatedAt"), m.generatedAt.toISOString()],
        [c("siteId"), m.site.id],
        [c("site"), m.site.name],
        ...(m.site.notes ? [["report_notes", m.site.notes]] : []),
        [c("county"), m.geo.county || ""],
        [c("city"), m.geo.locality || ""],
        [c("focusYear"), m.year],
        [c("areaM2"), fixed(m.geo.areaM2, 1)],
        [c("areaHa"), fixed(m.geo.areaHa, 4)],
        [c("perimeterM"), fixed(m.geo.perimeterM, 1)],
        [c("centroidLat"), fixed(m.geo.centroid?.lat, 6)],
        [c("centroidLon"), fixed(m.geo.centroid?.lon, 6)],
        [c("valueEurM2"), fixed(v?.price_eur_m2, 2)],
        [c("valueRonM2"), fixed(v?.price_ron_m2, 2)],
        [c("valueEur"), fixed(v?.total_eur, 0)],
        [c("valueRon"), fixed(v?.total_ron, 0)],
        [c("eurRonRate"), m.valuation?.rate ?? ""],
        [c("transitScore"), tr ? tr.score : ""],
        [c("transitLevel"), tr ? t(`siteDetails.transit.levels.${tr.level}`) : ""],
        [c("nearestStopM"), tr && isNum(tr.nearest_stop_m) ? tr.nearest_stop_m : ""],
        [c("alertStatus"), m.alert.signal],
        [c("alertSeverity"), m.alert.severity],
        [c("alertConfidence"), isNum(m.alert.confidence) ? fixed(m.alert.confidence, 3) : ""],
        [c("status"), site.status || ""],
        [c("ownership"), registry?.ownership?.type || ""],
        [c("cadastral"), registry?.cadastral_number || ""],
        [c("permit"), registry?.permit?.status || ""],
        [c("ndviSelected"), fixed(sel.ndvi, 3)],
        [c("vvSelected"), fixed(sel.vv, 2)],
        [c("vhSelected"), fixed(sel.vh, 2)],
        [c("lstSelected"), fixed(sel.lst, 1)],
        [c("telemetrySource"), m.telemetry.source],
      ];

      const lines = [
        csvRow([c("metadataTitle")]),
        csvRow([c("field"), c("value")]),
        ...meta.map(csvRow),
        "",
        csvRow([c("verticesTitle")]),
        csvRow(["vertex", "longitude", "latitude"]),
        ...m.geo.ring.map(([lon, lat], i) => csvRow([i + 1, lon, lat])),
        "",
        csvRow([c("valuationTitle")]),
        csvRow(["year", "price_eur_m2", "price_ron_m2", "total_eur", "total_ron"]),
        ...(m.valuation?.all || []).map((row) =>
          csvRow([row.year, fixed(row.price_eur_m2, 2), fixed(row.price_ron_m2, 2), fixed(row.total_eur, 0), fixed(row.total_ron, 0)]),
        ),
        "",
        csvRow([c("annualTitle")]),
        csvRow(["year", "ndvi", "ndvi_source", "sar_vv_db", "sar_vh_db", "sar_source", "lst_c", "lst_source", "observations"]),
        ...[...m.telemetry.annual.values()].map((a) =>
          csvRow([
            a.year,
            fixed(a.ndvi, 3),
            isNum(a.ndvi) ? SOURCE_LABELS[a.ndviSource] : "",
            fixed(a.vv, 2),
            fixed(a.vh, 2),
            isNum(a.vv) || isNum(a.vh) ? SOURCE_LABELS.s1 : "",
            fixed(a.lst, 1),
            isNum(a.lst) ? SOURCE_LABELS.thermal : "",
            a.observations,
          ]),
        ),
        "",
        csvRow([c("timelineTitle")]),
        csvRow(["year", "date", "sensor", "sensor_source", "ndvi", "sar_vv_db", "sar_vh_db", "lst_c"]),
        ...m.telemetry.rows.map((p) =>
          csvRow([
            p.year,
            p.observation_date || "",
            p.sensor || "",
            rowSourceLabel(p),
            p.ndvi ?? "",
            p.sar_vv_db ?? "",
            p.sar_vh_db ?? "",
            p.lst_c ?? "",
          ]),
        ),
      ];
      // BOM so Excel opens Romanian diacritics (ș, ț) correctly.
      download(`GeoGround_${safe(site.name)}_${activeYear}.csv`, String.fromCharCode(0xfeff) + lines.join("\r\n"), "text/csv;charset=utf-8");
    });
  }

  function exportGeoJson() {
    return run("geojson", async () => {
      const m = await loadModel(false);
      const v = m.valuation?.selected;
      const tr = m.transit;
      const sel = m.telemetry.selected;
      const properties = {
        id: m.site.id,
        name: m.site.name,
        sector: m.site.sector,
        county: m.geo.county,
        city: m.geo.locality,
        location_source: m.geo.locationSource,
        area_m2: nn(m.geo.areaM2, 1),
        area_ha: nn(m.geo.areaHa, 4),
        perimeter_m: nn(m.geo.perimeterM, 1),
        centroid_lat: nn(m.geo.centroid?.lat, 6),
        centroid_lon: nn(m.geo.centroid?.lon, 6),
        vertex_count: m.geo.vertexCount,
        status: site.status || null,
        alert_status: m.alert.signal,
        alert_severity: m.alert.severity,
        alert_confidence: nn(m.alert.confidence, 3),
        alert_confirmed_by_radar: m.alert.confirmedByRadar,
        analysis_year: m.year,
        value_year: v ? v.year : null,
        value_eur_m2: nn(v?.price_eur_m2, 2),
        value_ron_m2: nn(v?.price_ron_m2, 2),
        value_total_eur: nn(v?.total_eur, 0),
        value_total_ron: nn(v?.total_ron, 0),
        eur_ron_rate: m.valuation?.rate ?? null,
        valuation_basis: m.valuation ? `${m.valuation.basis}: ${m.valuation.label}` : null,
        transit_score: tr ? tr.score : null,
        transit_level: tr ? tr.level : null,
        transit_source: tr ? tr.source : null,
        transit_radius_m: tr ? tr.radius_m : null,
        nearest_stop_m: tr && isNum(tr.nearest_stop_m) ? tr.nearest_stop_m : null,
        nearest_stop_kind: tr?.nearest_stop_kind || null,
        stops_bus: tr?.counts?.bus ?? null,
        stops_tram: tr?.counts?.tram ?? null,
        stops_metro: tr?.counts?.metro ?? null,
        stops_train: tr?.counts?.train ?? null,
        ndvi: nn(sel.ndvi, 3),
        ndvi_source: isNum(sel.ndvi) ? SOURCE_LABELS[sel.ndviSource] : null,
        sar_vv_db: nn(sel.vv, 2),
        sar_vh_db: nn(sel.vh, 2),
        sar_source: isNum(sel.vv) || isNum(sel.vh) ? SOURCE_LABELS.s1 : null,
        lst_c: nn(sel.lst, 1),
        lst_source: isNum(sel.lst) ? SOURCE_LABELS.thermal : null,
        telemetry_observations: sel.observations,
        ownership_type: registry?.ownership?.type || null,
        cadastral_number: registry?.cadastral_number || null,
        permit_status: registry?.permit?.status || null,
        permit_score: registry?.permit?.score ?? null,
        zoning_plan: registry?.zoning?.plan || null,
        ...(m.site.notes ? { report_notes: m.site.notes } : {}),
        generated_at: m.generatedAt.toISOString(),
        crs: "EPSG:4326",
        land_registry: registry || null,
      };
      const geo = {
        type: "FeatureCollection",
        name: `GeoGround_${safe(site.name)}`,
        features: [
          {
            type: "Feature",
            id: m.site.id,
            properties,
            geometry: { type: "Polygon", coordinates: [m.geo.closedRing] },
          },
        ],
      };
      download(`GeoGround_${safe(site.name)}_${activeYear}.geojson`, JSON.stringify(geo, null, 2), "application/geo+json");
    });
  }

  const pdfFilename = `GeoGround_DueDiligence_${safe(site.name)}_${activeYear}.pdf`;

  function downloadPdf() {
    return run("pdf", async () => {
      const m = await loadModel(true);
      const html = buildReportHtml(m, t, locale, language);
      const r = (key, vars) => t(`enterprise.export.report.${key}`, vars);
      // Loaded on demand so the PDF libraries stay out of the main bundle.
      const { downloadReportPdf } = await import("./exportPdf.js");
      await downloadReportPdf(html, pdfFilename, {
        title: `${r("dossierTitle")} – ${site.name} (${activeYear})`,
        footer: `GeoGround · ${r("dossierTitle")} · ${site.name} · ${activeYear}`,
      });
    });
  }

  const btn =
    "rounded-lg border border-accent-amber bg-surface-elevated px-4 py-2 text-xs font-bold text-accent-amber shadow transition hover:bg-accent-amber hover:text-slate-950 active:scale-95 disabled:opacity-50";
  const pdfBusy = busy === "pdf";

  return (
    <div className="flex flex-col gap-4">
      <div className="gg-export">
        <section className="gg-export__featured" aria-labelledby="gg-export-pdf-title" aria-busy={pdfBusy}>
          <div>
            <span className="gg-export__badge">{t("enterprise.export.featuredBadge")}</span>
            <h3 id="gg-export-pdf-title" className="gg-export__title">{t("enterprise.export.pdfTitle")}</h3>
            <p className="gg-export__desc">{t("enterprise.export.pdfDescription")}</p>
            <ul className="gg-export__list">
              {["cover", "geography", "valuation", "telemetry", "transit", "brief"].map((key) => (
                <li key={key}>{t(`enterprise.export.pdfContents.${key}`)}</li>
              ))}
            </ul>
            <button type="button" onClick={downloadPdf} disabled={Boolean(busy)} className="gg-export__cta">
              {pdfBusy && <OrbitalLoader size={20} decorative className="gg-export__orbital" />}
              {pdfBusy ? t("enterprise.export.generatingPdf") : t("enterprise.export.downloadPdf")}
            </button>
            <p className="gg-export__file">{pdfFilename}</p>
          </div>

          <label className="gg-export__notes">
            <span className="gg-export__notes-label">{t("enterprise.export.notesLabel")}</span>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={6}
              maxLength={1500}
              placeholder={t("enterprise.export.notesPlaceholder")}
            />
            <span className="gg-export__hint">{t("enterprise.export.notesHint")}</span>
            <span className="gg-export__hint">{t("enterprise.export.yearNote", { year: activeYear })}</span>
          </label>
        </section>

        {[
          { id: "csv", t: t("enterprise.export.csvTitle"), d: t("enterprise.export.csvDescription"), a: exportCsv, l: t("enterprise.export.downloadCsv") },
          { id: "geojson", t: t("enterprise.export.geojsonTitle"), d: t("enterprise.export.geojsonDescription"), a: exportGeoJson, l: t("enterprise.export.downloadGeojson") },
        ].map((x) => (
          <div key={x.id} className="gg-card--subtle flex flex-col justify-between gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-4">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{x.t}</h3>
              <p className="mt-1 text-xs text-text-muted">{x.d}</p>
            </div>
            <button type="button" onClick={x.a} disabled={Boolean(busy)} className={btn}>
              {busy === x.id ? t("enterprise.export.preparing") : x.l}
            </button>
          </div>
        ))}
      </div>

      {error && (
        <p role="alert" className="text-xs text-accent-amber">
          {error}
        </p>
      )}
    </div>
  );
}
