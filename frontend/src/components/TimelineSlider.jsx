import { useLanguage } from "../context/LanguageContext.jsx";

export default function TimelineSlider({ activeYear, onChangeYear }) {
  const { t } = useLanguage();
  return (
    <div className="gg-card gg-card--subtle gg-timeline" data-tour="timeline-slider">
      <div className="gg-timeline__head">
        <span className="gg-label">{t("timeline.label")}</span>
        <span className="gg-chip">{activeYear}</span>
      </div>
      <div className="gg-timeline__track">
        <span className="gg-timeline__year">2000</span>
        <input
          type="range"
          min={2000}
          max={2026}
          value={activeYear}
          onChange={(e) => onChangeYear(Number(e.target.value))}
          aria-label={t("timeline.ariaLabel")}
        />
        <span className="gg-timeline__year">2026</span>
      </div>
    </div>
  );
}
