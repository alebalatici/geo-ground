import { useMemo, useRef, useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import { LOCALES } from "../../i18n/translations.js";
import {
  REQUEST_FILE_NAMES,
  REQUEST_TEMPLATES,
  buildRequestContext,
  buildRequestText,
} from "./officialRequests.js";
import "./enterpriseStudio.css";

const TEMPLATE_ICONS = { urbanism: "⌂", landBook: "▤", zoning: "◫", utilities: "⚡" };

// Official Requests & Legal Document Drafter: deterministic Romanian templates, no API calls.
export default function AuthorityChannelTab({ site, insights, landFields, initialTemplate }) {
  const { language, t } = useLanguage();
  const [templateId, setTemplateId] = useState(
    REQUEST_TEMPLATES.includes(initialTemplate) ? initialTemplate : REQUEST_TEMPLATES[0],
  );
  // User edits per template; a template without edits always shows the freshly generated text.
  const [edited, setEdited] = useState({});
  // Ticked checklist items per template ({ [templateId]: { [index]: true } }).
  const [ticked, setTicked] = useState({});
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  const context = useMemo(
    () => buildRequestContext({ site, insights, fields: landFields }),
    [site, insights, landFields],
  );
  const generated = useMemo(() => buildRequestText(templateId, context), [templateId, context]);
  const text = edited[templateId] ?? generated;
  const isEdited = edited[templateId] !== undefined;
  const lineCount = text ? text.split(/\r?\n/).length : 0;

  const docs = t(`enterprise.authorities.guide.${templateId}.docs`);
  const channels = t(`enterprise.authorities.guide.${templateId}.channels`);
  const docList = Array.isArray(docs) ? docs : [];
  const channelList = Array.isArray(channels) ? channels : [];
  const done = ticked[templateId] || {};
  const doneCount = docList.filter((_, i) => done[i]).length;
  const allDone = docList.length > 0 && doneCount === docList.length;
  const [primaryChannel, ...otherChannels] = channelList;

  function toggleDoc(i) {
    setTicked((prev) => {
      const cur = { ...(prev[templateId] || {}) };
      if (cur[i]) delete cur[i];
      else cur[i] = true;
      return { ...prev, [templateId]: cur };
    });
  }

  function flashCopied() {
    setCopied(true);
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(false), 2000);
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(text);
      flashCopied();
    } catch {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        if (document.execCommand("copy")) flashCopied();
      } finally {
        document.body.removeChild(area);
      }
    }
  }

  function handleDownload() {
    // BOM + CRLF so diacritics and line breaks open correctly in Notepad / Word.
    const blob = new Blob(["﻿" + text.replace(/\r?\n/g, "\r\n")], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = String(site?.id || "parcela").replace(/[^a-z0-9-]+/gi, "-");
    a.href = url;
    a.download = `${REQUEST_FILE_NAMES[templateId]}-${slug}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const renderChannel = (c, featured = false) => (
    <li key={c.name} className={`gg-docs__channel${featured ? " is-featured" : ""}`}>
      {featured && <span className="gg-docs__channel-tag">{t("enterprise.authorities.submitHere")}</span>}
      {c.url ? (
        <a href={c.url} target="_blank" rel="noopener noreferrer" className="gg-docs__channel-name is-link">
          {c.name} <span aria-hidden="true">↗</span>
        </a>
      ) : (
        <span className="gg-docs__channel-name">{c.name}</span>
      )}
      <span className="gg-docs__channel-note">{c.note}</span>
    </li>
  );

  return (
    <div className="gg-docs">
      <section className="gg-docs__studio gg-card--featured" aria-labelledby="gg-docs-title">
        <header>
          <h3 id="gg-docs-title" className="gg-section-title">{t("enterprise.authorities.title")}</h3>
          <p className="gg-docs__subtitle">{t("enterprise.authorities.subtitle")}</p>
        </header>

        <div role="radiogroup" aria-label={t("enterprise.authorities.chooseTemplate")} className="gg-docs__templates">
          {REQUEST_TEMPLATES.map((id) => {
            const active = id === templateId;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTemplateId(id)}
                className={`gg-docs__template${active ? " is-active" : ""}`}
              >
                <span className="gg-docs__template-icon" aria-hidden="true">{TEMPLATE_ICONS[id]}</span>
                <span className="gg-docs__template-text">
                  <span className="gg-docs__template-label">{t(`enterprise.authorities.templates.${id}.label`)}</span>
                  <span className="gg-docs__template-recipient">{t(`enterprise.authorities.templates.${id}.recipient`)}</span>
                </span>
                {active && <span className="gg-docs__template-check" aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>

        <div className="gg-docs__sheet">
          <div className="gg-docs__toolbar">
            <div className="gg-docs__toolbar-meta">
              <span className="gg-docs__toolbar-title">{t(`enterprise.authorities.templates.${templateId}.label`)}</span>
              <span className="gg-docs__toolbar-count">
                {t("enterprise.authorities.counts", { chars: text.length.toLocaleString(LOCALES[language] || "en-GB"), lines: lineCount })}
                {isEdited && <span className="gg-chip gg-chip--amber">{t("enterprise.authorities.editedBadge")}</span>}
              </span>
            </div>
            <div className="gg-docs__toolbar-actions">
              <button type="button" onClick={handleCopy} className="gg-btn gg-btn--primary gg-btn--sm">
                <span aria-hidden="true">{copied ? "✓" : "⧉"}</span>
                {copied ? t("enterprise.authorities.copied") : t("enterprise.authorities.copy")}
              </button>
              <button type="button" onClick={handleDownload} className="gg-btn gg-btn--secondary gg-btn--sm">
                <span aria-hidden="true">↓</span>
                {t("enterprise.authorities.downloadShort")}
              </button>
            </div>
          </div>
          <textarea
            value={text}
            onChange={(e) => setEdited((prev) => ({ ...prev, [templateId]: e.target.value }))}
            rows={22}
            spellCheck={false}
            lang="ro"
            aria-label={t(`enterprise.authorities.templates.${templateId}.label`)}
            className="gg-docs__paper"
          />
        </div>

        <div className="gg-docs__footer">
          <div className="gg-docs__footer-actions">
            {isEdited && (
              <button
                type="button"
                onClick={() =>
                  setEdited((prev) => {
                    const next = { ...prev };
                    delete next[templateId];
                    return next;
                  })
                }
                className="gg-btn gg-btn--ghost"
              >
                {t("enterprise.authorities.regenerate")}
              </button>
            )}
          </div>
          {language !== "ro" && <span className="gg-chip">{t("enterprise.authorities.romanianBadge")}</span>}
          <span className="sr-only" aria-live="polite">
            {copied ? t("enterprise.authorities.copied") : ""}
          </span>
        </div>
      </section>

      <aside className="gg-docs__guide gg-card--featured">
        <h3 id="gg-docs-guide" className="gg-section-title">{t("enterprise.authorities.guideTitle")}</h3>

        <div>
          <div className="gg-docs__progress-head">
            <p className="gg-docs__kicker">{t("enterprise.authorities.docsTitle")}</p>
            <span className={`gg-docs__progress-count${allDone ? " is-done" : ""}`}>
              {t("enterprise.authorities.docsReady", { done: doneCount, total: docList.length })}
            </span>
          </div>
          <div
            className="gg-docs__progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={docList.length}
            aria-valuenow={doneCount}
            aria-label={t("enterprise.authorities.docsTitle")}
          >
            <span style={{ width: `${docList.length ? (doneCount / docList.length) * 100 : 0}%` }} />
          </div>
          <ul className="gg-docs__checklist">
            {docList.map((d, i) => (
              <li key={d}>
                <label className={`gg-docs__check${done[i] ? " is-done" : ""}`}>
                  <input type="checkbox" checked={Boolean(done[i])} onChange={() => toggleDoc(i)} />
                  <span className="gg-docs__checkbox" aria-hidden="true">✓</span>
                  <span className="gg-docs__check-text">{d}</span>
                </label>
              </li>
            ))}
          </ul>
          {allDone && <p className="gg-docs__ready">{t("enterprise.authorities.allReady")}</p>}
        </div>

        <div>
          <p className="gg-docs__kicker">{t("enterprise.authorities.channelsTitle")}</p>
          <ul className="gg-docs__channels">
            {primaryChannel && renderChannel(primaryChannel, true)}
            {otherChannels.map((c) => renderChannel(c))}
          </ul>
        </div>

        <p className="gg-docs__timeline">
          <span aria-hidden="true">⏱</span>
          {t(`enterprise.authorities.guide.${templateId}.timeline`)}
        </p>
        <p className="gg-docs__disclaimer">{t("enterprise.authorities.disclaimer")}</p>
      </aside>
    </div>
  );
}
