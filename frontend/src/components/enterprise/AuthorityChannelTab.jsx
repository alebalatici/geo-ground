import { useMemo, useRef, useState } from "react";
import { useLanguage } from "../../context/LanguageContext.jsx";
import {
  REQUEST_FILE_NAMES,
  REQUEST_TEMPLATES,
  buildRequestContext,
  buildRequestText,
} from "./officialRequests.js";

// Official Requests & Legal Document Drafter: deterministic Romanian templates, no API calls.
export default function AuthorityChannelTab({ site, insights, landFields, initialTemplate }) {
  const { language, t } = useLanguage();
  const [templateId, setTemplateId] = useState(
    REQUEST_TEMPLATES.includes(initialTemplate) ? initialTemplate : REQUEST_TEMPLATES[0],
  );
  // User edits per template; a template without edits always shows the freshly generated text.
  const [edited, setEdited] = useState({});
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);

  const context = useMemo(
    () => buildRequestContext({ site, insights, fields: landFields }),
    [site, insights, landFields],
  );
  const generated = useMemo(() => buildRequestText(templateId, context), [templateId, context]);
  const text = edited[templateId] ?? generated;
  const isEdited = edited[templateId] !== undefined;

  const docs = t(`enterprise.authorities.guide.${templateId}.docs`);
  const channels = t(`enterprise.authorities.guide.${templateId}.channels`);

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

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="space-y-3 rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
            {t("enterprise.authorities.title")}
          </h3>
          <p className="mt-1 text-[11px] text-text-muted">{t("enterprise.authorities.subtitle")}</p>
        </div>

        <div role="radiogroup" aria-label={t("enterprise.authorities.chooseTemplate")} className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {REQUEST_TEMPLATES.map((id) => {
            const active = id === templateId;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setTemplateId(id)}
                className={`rounded-lg border px-3 py-2 text-left transition ${
                  active
                    ? "border-accent-amber bg-surface-base"
                    : "border-border-subtle bg-surface-base hover:border-accent-amber"
                }`}
              >
                <span className={`block text-xs font-semibold ${active ? "text-accent-amber" : "text-text-primary"}`}>
                  {t(`enterprise.authorities.templates.${id}.label`)}
                </span>
                <span className="mt-0.5 block text-[11px] text-text-muted">
                  {t(`enterprise.authorities.templates.${id}.recipient`)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {language !== "ro" ? (
            <span className="gg-chip">{t("enterprise.authorities.romanianBadge")}</span>
          ) : (
            <span />
          )}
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
              className="text-[11px] font-medium text-text-muted underline-offset-2 transition hover:text-text-primary hover:underline"
            >
              {t("enterprise.authorities.regenerate")}
            </button>
          )}
        </div>

        <textarea
          value={text}
          onChange={(e) => setEdited((prev) => ({ ...prev, [templateId]: e.target.value }))}
          rows={22}
          spellCheck={false}
          lang="ro"
          aria-label={t(`enterprise.authorities.templates.${templateId}.label`)}
          className="w-full resize-y rounded border border-border-subtle bg-surface-base px-3 py-3 font-mono text-[11px] leading-relaxed text-text-primary focus:border-accent-amber focus:outline-none"
        />

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            className="rounded-lg border border-accent-amber bg-surface-elevated px-4 py-2 text-xs font-bold text-accent-amber transition hover:bg-accent-amber hover:text-slate-950"
          >
            {copied ? t("enterprise.authorities.copied") : t("enterprise.authorities.copy")}
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="rounded-lg border border-border-subtle bg-surface-base px-4 py-2 text-xs font-medium text-text-secondary transition hover:text-text-primary"
          >
            {t("enterprise.authorities.download")}
          </button>
          <span className="sr-only" aria-live="polite">
            {copied ? t("enterprise.authorities.copied") : ""}
          </span>
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-border-subtle bg-surface-elevated p-4">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
          {t("enterprise.authorities.guideTitle")}
        </h3>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            {t("enterprise.authorities.docsTitle")}
          </p>
          <ul className="mt-2 space-y-1.5 text-xs">
            {Array.isArray(docs) &&
              docs.map((d) => (
                <li key={d} className="flex items-start gap-2">
                  <span className="text-accent-amber">□</span>
                  <span className="text-text-secondary">{d}</span>
                </li>
              ))}
          </ul>
        </div>

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
            {t("enterprise.authorities.channelsTitle")}
          </p>
          <ul className="mt-2 space-y-2 text-xs">
            {Array.isArray(channels) &&
              channels.map((c) => (
                <li key={c.name} className="rounded border border-border-subtle bg-surface-base p-2">
                  {c.url ? (
                    <a
                      href={c.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-accent-amber hover:underline"
                    >
                      {c.name} ↗
                    </a>
                  ) : (
                    <span className="font-semibold text-text-primary">{c.name}</span>
                  )}
                  <span className="mt-0.5 block text-[11px] text-text-muted">{c.note}</span>
                </li>
              ))}
          </ul>
        </div>

        <p className="text-[11px] text-text-muted">
          {t(`enterprise.authorities.guide.${templateId}.timeline`)}
        </p>
        <p className="border-t border-border-subtle pt-3 text-[11px] italic text-text-muted">
          {t("enterprise.authorities.disclaimer")}
        </p>
      </div>
    </div>
  );
}
