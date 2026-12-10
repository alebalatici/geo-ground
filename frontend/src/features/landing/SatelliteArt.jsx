// Minimalist line-art of the three Earth Observation missions GeoGround reads.
// Thin strokes in currentColor; sensor beams use the accent tone and solar panels
// a faint plum wash (colors come from landing.css, which maps them to theme vars).

const range = (start, end, step) => Array.from({ length: Math.floor((end - start) / step) + 1 }, (_, i) => start + i * step);

function Frame({ label, children }) {
  return (
    <svg className="sat-art" viewBox="0 0 240 160" role="img" aria-label={label}
      fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

// Sentinel-1: compact bus, asymmetrical solar wings, long C-band SAR antenna underneath,
// side-looking radar wavefronts hitting an earthwork mound and a new structure.
function Sentinel1({ label }) {
  return (
    <Frame label={label}>
      {/* communications mast */}
      <path d="M120 34V27" /><circle cx="120" cy="24.5" r="2.5" />
      {/* bus */}
      <rect x="100" y="34" width="40" height="36" rx="2" />
      <path d="M100 44H140M112 34V44M128 34V44" className="sat-art__detail" />
      {/* long right wing */}
      <path d="M140 50H152" />
      <rect x="152" y="40" width="78" height="20" className="sat-art__panel" />
      <path d={range(171.5, 211, 19.5).map((x) => `M${x} 40V60`).join('') + 'M152 50H230'} className="sat-art__detail" />
      {/* short left wing */}
      <path d="M100 50H90" />
      <rect x="52" y="42" width="38" height="16" className="sat-art__panel" />
      <path d="M71 42V58M52 50H90" className="sat-art__detail" />
      {/* SAR waveguide antenna */}
      <path d="M108 70L104 82M132 70L136 82" />
      <rect x="36" y="82" width="168" height="8" rx="1" />
      <path d={range(50, 190, 14).map((x) => `M${x} 82V90`).join('')} className="sat-art__detail" />
      {/* radar wavefronts (side-looking) */}
      <g className="sat-art__beam">
        <path d="M105.6 100.8A18 18 0 0 0 134.4 100.8" />
        <path d="M96 108A30 30 0 0 0 144 108" />
        <path d="M86.4 115.2A42 42 0 0 0 153.6 115.2" className="sat-art__dash" />
        <path d="M140 92L171 119" className="sat-art__dash" />
      </g>
      {/* ground: earthwork mound + new structure */}
      <path d="M16 146H224" className="sat-art__ground" />
      <path d="M40 146Q56 131 72 146" className="sat-art__beam" />
      <path d="M46 146L52 140M56 146L62 139" className="sat-art__detail" />
      <rect x="160" y="128" width="22" height="18" />
      <path d="M156 128L171 120L186 128M167 146V137H175V146" />
    </Frame>
  );
}

// Sentinel-2: box bus with a single large lateral solar array, nadir MSI instrument,
// push-broom swath over vegetation and a freshly cleared patch.
function Sentinel2({ label }) {
  return (
    <Frame label={label}>
      {/* bus (front, top and side faces) */}
      <rect x="104" y="34" width="44" height="52" rx="1.5" />
      <path d="M104 34L116 26H160L148 34M148 34L160 26V78L148 86" />
      <path d="M112 44H140M112 50H132" className="sat-art__detail" />
      {/* single lateral solar array */}
      <path d="M104 58H90" />
      <rect x="14" y="40" width="76" height="34" className="sat-art__panel" />
      <path d="M33 40V74M52 40V74M71 40V74M14 57H90" className="sat-art__detail" />
      {/* MSI instrument */}
      <rect x="116" y="86" width="20" height="9" rx="1" />
      <ellipse cx="126" cy="97.5" rx="6" ry="2" />
      {/* push-broom swath */}
      <g className="sat-art__beam">
        <path d="M120 100L66 144M132 100L186 144" />
        <path d="M80 133H172" className="sat-art__dash" />
      </g>
      {/* ground: vegetation + cleared patch */}
      <path d="M16 146H224" className="sat-art__ground" />
      {[70, 84, 98].map((x) => (
        <g key={x}><path d={`M${x} 146V139`} /><circle cx={x} cy="134.5" r="4.5" /></g>
      ))}
      <path d="M130 146V141H172V146" />
      <path d={range(136, 166, 6).map((x) => `M${x} 146L${x + 4} 141`).join('')} className="sat-art__beam" />
    </Frame>
  );
}

// Landsat 8/9: octagonal bus, multi-panel solar wing on a boom, OLI + TIRS on the nadir deck,
// thermal isotherms on the ground and a dotted 2000–2026 archive baseline.
function Landsat({ label }) {
  return (
    <Frame label={label}>
      {/* octagonal bus */}
      <path d="M114 34H134L148 48V68L134 82H114L100 68V48Z" />
      <path d="M116 39H132L143 50V66L132 77H116L105 66V50Z" className="sat-art__detail" />
      <circle cx="124" cy="58" r="5" className="sat-art__detail" />
      {/* multi-panel solar wing */}
      <path d="M148 56L160 41" />
      <rect x="160" y="30" width="68" height="22" className="sat-art__panel" />
      <path d={range(173.6, 215, 13.6).map((x) => `M${x.toFixed(1)} 30V52`).join('')} className="sat-art__detail" />
      {/* nadir instruments: OLI (left) + TIRS with cryocooler (right) */}
      <rect x="106" y="82" width="16" height="12" rx="1" />
      <path d="M110 94V97H118V94" />
      <rect x="128" y="82" width="14" height="10" rx="1" />
      <circle cx="135" cy="95.5" r="3" />
      {/* nadir cone */}
      <g className="sat-art__beam">
        <path d="M114 100L86 140M134 100L162 140" />
      </g>
      {/* ground: thermal isotherms */}
      <path d="M16 146H80M168 146H224" className="sat-art__ground" />
      <g className="sat-art__beam">
        <ellipse cx="124" cy="146" rx="40" ry="6.5" />
        <ellipse cx="124" cy="146" rx="25" ry="4" />
        <ellipse cx="124" cy="146" rx="10" ry="1.6" />
      </g>
      {/* 2000–2026 archive baseline */}
      <path d="M40 156H208" className="sat-art__archive" />
      <path d="M40 153V159M208 153V159" className="sat-art__detail" />
    </Frame>
  );
}

const ART = { sentinel1: Sentinel1, sentinel2: Sentinel2, landsat: Landsat };

export default function SatelliteArt({ id, label }) {
  const Art = ART[id];
  return Art ? <Art label={label} /> : null;
}
