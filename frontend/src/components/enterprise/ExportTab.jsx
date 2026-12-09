import { useState } from "react";
import { fetchSiteTimeline } from "../../api/endpoints.js";
import { useLanguage } from "../../context/LanguageContext.jsx";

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

const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const safe = (s) => s.replace(/[^\w-]+/g, "_");

export default function ExportTab({ site, activeYear, registry }) {
  const { language, t } = useLanguage();
  const [busy, setBusy] = useState("");

  async function exportCsv() {
    setBusy("csv");
    try {
      const { data } = await fetchSiteTimeline(site.id);
      const lines = [
        `${esc(t("enterprise.export.csv.site"))},${esc(site.name)}`,
        `${esc(t("enterprise.export.csv.region"))},${esc(site.region)}`,
        `${esc(t("enterprise.export.csv.focusYear"))},${activeYear}`,
        `${esc(t("enterprise.export.csv.status"))},${esc(site.status)}`,
        `${esc(t("enterprise.export.csv.ownership"))},${esc(registry?.ownership?.type)}`,
        `${esc(t("enterprise.export.csv.cadastral"))},${esc(registry?.cadastral_number)}`,
        `${esc(t("enterprise.export.csv.permit"))},${esc(registry?.permit?.status)}`,
        "",
        t("enterprise.export.csv.vertexHeader"),
        ...(site.polygon || []).map(([lon, lat], i) => `${i + 1},${lon},${lat}`),
        "",
        t("enterprise.export.csv.timelineHeader"),
        ...data.map((p) => `${p.year},${p.observation_date},${p.sensor},${p.ndvi},${p.sar_db},${p.lst_c}`),
      ];
      download(`GeoGround_${safe(site.name)}_${activeYear}.csv`, lines.join("\n"), "text/csv;charset=utf-8");
    } finally {
      setBusy("");
    }
  }

  function exportGeoJson() {
    const geo = {
      type: "Feature",
      properties: { id: site.id, name: site.name, status: site.status, land_registry: registry || null },
      geometry: { type: "Polygon", coordinates: [site.polygon || []] },
    };
    download(`GeoGround_${safe(site.name)}.geojson`, JSON.stringify(geo, null, 2), "application/geo+json");
  }

  function printReport() {
    const w = window.open("", "_blank");
    if (!w) return;
    const rows = (registry?.permit?.requirements || [])
      .map((r) => `<li>${r.met ? "✓" : "✕"} ${r.label}</li>`)
      .join("");
    const r = (key, vars) => t(`enterprise.export.report.${key}`, vars);
    const ownershipType = registry?.ownership?.type;
    const permitStatus = registry?.permit?.status;
    w.document.write(`<!doctype html><html lang="${language}"><title>${r("documentTitle")}</title>
      <body style="font-family:system-ui;max-width:720px;margin:2rem auto;color:#0f172a">
      <h1>GeoGround – ${site.name}</h1>
      <p>${r("summaryLine", { region: site.region || "—", year: activeYear, status: site.status })}</p>
      <h2>${r("landTitle")}</h2>
      <p>${r("ownership")}: ${ownershipType ? t(`enterprise.ownershipShort.${ownershipType}`) : t("common.unknown")} (${registry?.ownership?.holder || "—"})<br>
      ${r("cadastral")}: ${registry?.cadastral_number || "—"}<br>${r("zoning")}: ${registry?.zoning?.plan || "—"}</p>
      <h2>${r("permitTitle")}: ${permitStatus ? t(`enterprise.permitShort.${permitStatus}`) : t("common.notAvailable")} (${registry?.permit?.score ?? "—"}%)</h2>
      <ul>${rows}</ul>
      <p style="font-size:12px;color:#64748b">${registry?.disclaimer || ""}</p>
      <script>window.onload=()=>window.print()</script></body>`);
    w.document.close();
  }

  const btn =
    "rounded-lg border border-accent-amber bg-surface-elevated px-4 py-2 text-xs font-bold text-accent-amber shadow transition hover:bg-accent-amber hover:text-slate-950 active:scale-95 disabled:opacity-50";

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {[
        { id: "csv", t: t("enterprise.export.csvTitle"), d: t("enterprise.export.csvDescription"), a: exportCsv, l: t(busy === "csv" ? "enterprise.export.preparing" : "enterprise.export.downloadCsv") },
        { id: "geojson", t: t("enterprise.export.geojsonTitle"), d: t("enterprise.export.geojsonDescription"), a: exportGeoJson, l: t("enterprise.export.downloadGeojson") },
        { id: "pdf", t: t("enterprise.export.pdfTitle"), d: t("enterprise.export.pdfDescription"), a: printReport, l: t("enterprise.export.openReport") },
      ].map((x) => (
        <div key={x.id} className="flex flex-col justify-between gap-3 rounded-lg border border-border-subtle bg-surface-elevated p-4">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{x.t}</h3>
            <p className="mt-1 text-xs text-text-muted">{x.d}</p>
          </div>
          <button type="button" onClick={x.a} disabled={Boolean(busy)} className={btn}>
            {x.l}
          </button>
        </div>
      ))}
    </div>
  );
}
