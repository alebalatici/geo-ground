// Turns the Due Diligence dossier HTML into a downloadable A4 PDF, without window.open / print.
// The report is laid out in an off-screen iframe (its CSS never touches the app), rasterised with
// html2canvas and paginated with jsPDF. Page cuts avoid splitting cards, rows, charts and headings.

const PAGE_W_MM = 210;
const PAGE_H_MM = 297;
const MARGIN_X_MM = 12;
const MARGIN_TOP_MM = 12;
const MARGIN_BOTTOM_MM = 14;
const CONTENT_W_MM = PAGE_W_MM - 2 * MARGIN_X_MM;
const CONTENT_H_MM = PAGE_H_MM - MARGIN_TOP_MM - MARGIN_BOTTOM_MM;
const LAYOUT_WIDTH_PX = 760; // CSS width the report is laid out at (≈ 186 mm at 96 dpi)
const RENDER_SCALE = 2;

// Elements that must not be cut by a page break.
const ATOMIC = ".card, .kpi, .status, .notes-callout, tr, svg, .transit, .disclaimer, .notice, dl.kv, footer p, .masthead, .brief p, ul";
// Headings stay with the content that follows them.
const HEADINGS = "h1, h2, h3, .kicker";

function waitForLoad(iframe) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Report layout timed out")), 15000);
    iframe.onload = () => {
      clearTimeout(timer);
      resolve();
    };
  });
}

/** Page cut positions (CSS px from the top of the report) that respect break-inside: avoid. */
function computeCuts(root, pageHeightPx) {
  const top0 = root.getBoundingClientRect().top;
  const rect = (el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top - top0, bottom: r.bottom - top0 };
  };
  const atomic = [...root.querySelectorAll(ATOMIC)].map(rect).filter((r) => r.bottom > r.top);
  const headings = [...root.querySelectorAll(HEADINGS)].map(rect);
  const forced = [...root.querySelectorAll(".newpage")].map((el) => rect(el).top);
  const total = root.scrollHeight;

  const cuts = [];
  let start = 0;
  while (total - start > 1) {
    let cut = Math.min(start + pageHeightPx, total);
    if (cut < total) {
      // Forced page break (e.g. telemetry section starts on a new page).
      const brk = forced.find((y) => y > start + 40 && y < cut);
      if (brk !== undefined) cut = brk;
      // Pull the cut above any unbreakable block it would split (repeat: blocks can overlap).
      for (let pass = 0; pass < 4; pass += 1) {
        for (const r of atomic) {
          if (r.top < cut && r.bottom > cut && r.top > start + 20) cut = Math.min(cut, r.top);
        }
      }
      // Do not leave a heading alone at the bottom of a page.
      for (const h of headings) {
        if (h.top > start + 20 && h.top < cut && cut - h.top < 90) cut = Math.min(cut, h.top);
      }
      if (cut <= start + 40) cut = Math.min(start + pageHeightPx, total); // block taller than a page
    }
    cuts.push([start, cut]);
    start = cut;
  }
  return cuts;
}

/**
 * @param {string} html     complete report document (buildReportHtml with mode "pdf")
 * @param {string} filename e.g. GeoGround_DueDiligence_Site_2024.pdf
 * @param {object} meta     { title, footer } – PDF metadata and the small page footer text
 */
export async function downloadReportPdf(html, filename, { title = "", footer = "" } = {}) {
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);

  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.tabIndex = -1;
  Object.assign(iframe.style, {
    position: "fixed",
    left: "-10000px",
    top: "0",
    width: `${LAYOUT_WIDTH_PX}px`,
    height: "2000px",
    border: "0",
    visibility: "visible",
    pointerEvents: "none",
  });
  document.body.appendChild(iframe);

  try {
    const loaded = waitForLoad(iframe);
    iframe.srcdoc = html;
    await loaded;
    const doc = iframe.contentDocument;
    if (doc.fonts?.ready) await doc.fonts.ready;
    const root = doc.querySelector(".page") || doc.body;
    iframe.style.height = `${root.scrollHeight + 40}px`;

    const pxPerMm = LAYOUT_WIDTH_PX / CONTENT_W_MM;
    const pageHeightPx = CONTENT_H_MM * pxPerMm;
    const cuts = computeCuts(root, pageHeightPx);

    const canvas = await html2canvas(root, {
      scale: RENDER_SCALE,
      backgroundColor: "#ffffff",
      useCORS: true,
      logging: false,
      windowWidth: LAYOUT_WIDTH_PX,
    });
    const ratio = canvas.width / root.scrollWidth;

    const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait", compress: true });
    pdf.setProperties({ title, creator: "GeoGround", subject: title });
    cuts.forEach(([from, to], index) => {
      const sy = Math.round(from * ratio);
      const sh = Math.max(1, Math.min(canvas.height - sy, Math.round((to - from) * ratio)));
      const slice = document.createElement("canvas");
      slice.width = canvas.width;
      slice.height = sh;
      const ctx = slice.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, slice.width, slice.height);
      ctx.drawImage(canvas, 0, sy, canvas.width, sh, 0, 0, canvas.width, sh);

      if (index > 0) pdf.addPage();
      const heightMm = (sh / canvas.width) * CONTENT_W_MM;
      pdf.addImage(slice.toDataURL("image/jpeg", 0.92), "JPEG", MARGIN_X_MM, MARGIN_TOP_MM, CONTENT_W_MM, heightMm);

      pdf.setFontSize(7.5);
      pdf.setTextColor(100, 116, 139);
      // jsPDF core fonts are Latin-1: strip diacritics from the footer line only.
      const plainFooter = footer
        .normalize("NFKD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^\x20-\x7e\xa0-\xff]/g, "-");
      pdf.text(plainFooter, MARGIN_X_MM, PAGE_H_MM - 7);
      pdf.text(`${index + 1} / ${cuts.length}`, PAGE_W_MM - MARGIN_X_MM, PAGE_H_MM - 7, { align: "right" });
    });
    pdf.save(filename);
  } finally {
    iframe.remove();
  }
}
