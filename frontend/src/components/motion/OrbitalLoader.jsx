import './orbitalLoader.css';

/**
 * Orbital loader: a satellite circling a planet core on a thin orbit ring.
 * Pure SVG + CSS keyframes; colours come from the theme variables.
 *
 * Props
 *   size        pixel size of the square SVG (default 40)
 *   label       text shown next to / under the loader (also read by screen readers)
 *   layout      "inline" (row, small spots) | "block" (centered column, panels)
 *   decorative  true inside a control that already announces its state (no role/label)
 *   className   extra classes
 */
export default function OrbitalLoader({ size = 40, label, layout = 'inline', decorative = false, className = '' }) {
  const classes = ['gg-orbital', `gg-orbital--${layout}`, className].filter(Boolean).join(' ');
  const a11y = decorative ? { 'aria-hidden': true } : { role: 'status', 'aria-live': 'polite' };

  return (
    <span className={classes} {...a11y}>
      <svg className="gg-orbital__svg" width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false">
        <circle className="gg-orbital__ring" cx="24" cy="24" r="17" />
        <circle className="gg-orbital__halo" cx="24" cy="24" r="8.5" />
        <circle className="gg-orbital__core" cx="24" cy="24" r="5.5" />
        <g className="gg-orbital__arm">
          {/* Fading trail that ends at the satellite (arc of ~60° drawn behind it) */}
          <circle className="gg-orbital__trail" cx="24" cy="24" r="17" transform="rotate(-62 24 24)" />
          <circle className="gg-orbital__planet" cx="41" cy="24" r="3" />
        </g>
      </svg>
      {label ? <span className="gg-orbital__label">{label}</span> : null}
    </span>
  );
}
