import { useEffect, useRef, useState } from 'react';
import { buildTopographicContours } from '../../utils/heroArtGeometry.js';

const VIEWBOX_WIDTH = 1200;
const VIEWBOX_HEIGHT = 560;
const FOLLOW_EASING = 0.12; // 0 = never moves, 1 = jumps instantly
const SETTLE_DISTANCE_PX = 0.4;
const IDLE_POSITION = { x: 0.72, y: 0.42 }; // spotlight rest position (fraction of the hero)

const ORBIT_CENTER = { x: 790, y: 290 };
const ORBIT_TILT = -16;

/*
 * Each orbit is an ellipse around ORBIT_CENTER. `drift` picks one of the slow
 * CSS rotations (rings sway a few degrees back and forth); `satellites` are nodes
 * that travel along the ring (SVG animateMotion) with a soft fading trail.
 */
const FAR_ORBITS = [
  { rx: 700, ry: 210, dashed: false, drift: 'a' },
  { rx: 540, ry: 150, dashed: true, drift: 'b', satellites: [{ duration: 74, offset: 0.35 }] },
];

const NEAR_ORBITS = [
  { rx: 620, ry: 178, dashed: true, drift: 'c' },
  { rx: 420, ry: 116, dashed: false, drift: 'a', satellites: [{ duration: 46, offset: 0.1 }] },
  {
    rx: 280,
    ry: 74,
    dashed: true,
    drift: 'b',
    satellites: [
      { duration: 30, offset: 0.62 },
      { duration: 30, offset: 0.12, small: true },
    ],
  },
];

// Trail = a few copies of the node a little behind it, smaller and fainter.
const TRAIL_STEPS = [
  { lag: 0.012, radius: 2.6, opacity: 0.45 },
  { lag: 0.024, radius: 2.1, opacity: 0.28 },
  { lag: 0.038, radius: 1.6, opacity: 0.16 },
  { lag: 0.054, radius: 1.2, opacity: 0.08 },
];

const CONTOUR_PATHS = buildTopographicContours({
  centerX: 740,
  centerY: 290,
  ringCount: 13,
  startRadius: 46,
  radiusStep: 32,
});

function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum);
}

/** A closed elliptical path (two arcs) that animateMotion can follow. */
function ellipsePath({ rx, ry }) {
  const { x, y } = ORBIT_CENTER;
  return `M ${x + rx} ${y} A ${rx} ${ry} 0 1 1 ${x - rx} ${y} A ${rx} ${ry} 0 1 1 ${x + rx} ${y} Z`;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

function BackdropSvg({ children }) {
  return (
    <svg
      className="hero-backdrop__svg"
      viewBox={`0 0 ${VIEWBOX_WIDTH} ${VIEWBOX_HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function TopographicLayer({ variantClassName }) {
  return (
    <div className={`hero-backdrop__topo ${variantClassName}`}>
      <div className="hero-backdrop__layer hero-backdrop__layer--topo">
        <BackdropSvg>
          {CONTOUR_PATHS.map((pathData) => (
            <path key={pathData} d={pathData} className="hero-backdrop__contour" />
          ))}
        </BackdropSvg>
      </div>
    </div>
  );
}

/** One satellite node travelling along `pathId`, with its trail. */
function Satellite({ pathId, duration, offset, small }) {
  // Negative begin times start every node part-way round its ring (offsets stay above
  // the longest trail lag, so no copy ever waits at the SVG origin).
  const startAt = (fraction) => `${(-duration * fraction).toFixed(2)}s`;

  return (
    <g className={`hero-backdrop__satellite${small ? ' hero-backdrop__satellite--small' : ''}`}>
      {TRAIL_STEPS.map((step) => (
        <circle key={step.lag} r={step.radius} className="hero-backdrop__trail" opacity={step.opacity}>
          <animateMotion dur={`${duration}s`} begin={startAt(offset - step.lag)} repeatCount="indefinite">
            <mpath href={`#${pathId}`} />
          </animateMotion>
        </circle>
      ))}
      <circle r={small ? 2.6 : 3.6} className="hero-backdrop__dot">
        <animateMotion dur={`${duration}s`} begin={startAt(offset)} repeatCount="indefinite">
          <mpath href={`#${pathId}`} />
        </animateMotion>
      </circle>
    </g>
  );
}

function OrbitLayer({ orbits, layerClassName, idPrefix, reducedMotion }) {
  return (
    <div className={`hero-backdrop__layer ${layerClassName}`}>
      <BackdropSvg>
        {orbits.map((orbit, index) => {
          const pathId = `${idPrefix}-orbit-${index}`;
          return (
            <g key={pathId} transform={`rotate(${ORBIT_TILT} ${ORBIT_CENTER.x} ${ORBIT_CENTER.y})`}>
              <g className={`hero-backdrop__ring hero-backdrop__ring--drift-${orbit.drift}`}>
                <path
                  id={pathId}
                  d={ellipsePath(orbit)}
                  className={`hero-backdrop__orbit${orbit.dashed ? ' hero-backdrop__orbit--dashed' : ''}`}
                />
                {(orbit.satellites || []).map((satellite) =>
                  reducedMotion ? (
                    <circle
                      key={satellite.offset}
                      cx={ORBIT_CENTER.x + orbit.rx * Math.cos(satellite.offset * Math.PI * 2)}
                      cy={ORBIT_CENTER.y + orbit.ry * Math.sin(satellite.offset * Math.PI * 2)}
                      r={satellite.small ? 2.6 : 3.6}
                      className="hero-backdrop__dot"
                    />
                  ) : (
                    <Satellite key={satellite.offset} pathId={pathId} {...satellite} />
                  ),
                )}
              </g>
            </g>
          );
        })}
      </BackdropSvg>
    </div>
  );
}

/** The ground point the orbits circle: a core dot with expanding pulse rings. */
function GroundBeacon() {
  return (
    <div className="hero-backdrop__layer hero-backdrop__layer--orbits-near">
      <BackdropSvg>
        <g className="hero-backdrop__beacon">
          <circle cx={ORBIT_CENTER.x} cy={ORBIT_CENTER.y} r="22" className="hero-backdrop__pulse" />
          <circle
            cx={ORBIT_CENTER.x}
            cy={ORBIT_CENTER.y}
            r="22"
            className="hero-backdrop__pulse hero-backdrop__pulse--late"
          />
          <circle cx={ORBIT_CENTER.x} cy={ORBIT_CENTER.y} r="4.5" className="hero-backdrop__core" />
        </g>
      </BackdropSvg>
    </div>
  );
}

export default function AmbientHeroBackdrop() {
  const rootRef = useRef(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const rootElement = rootRef.current;
    const hostElement = rootElement?.parentElement;
    if (!rootElement || !hostElement) return undefined;
    if (reducedMotion) return undefined;

    let hostRect = hostElement.getBoundingClientRect();
    const target = {
      x: hostRect.width * IDLE_POSITION.x,
      y: hostRect.height * IDLE_POSITION.y,
    };
    const current = { ...target };
    let frameId = 0;

    function writeVariables() {
      rootElement.style.setProperty('--mouse-x', `${current.x.toFixed(1)}px`);
      rootElement.style.setProperty('--mouse-y', `${current.y.toFixed(1)}px`);
      // Parallax values go from -1 (left/top edge) to 1 (right/bottom edge).
      rootElement.style.setProperty(
        '--parallax-x',
        ((current.x / hostRect.width - 0.5) * 2).toFixed(4),
      );
      rootElement.style.setProperty(
        '--parallax-y',
        ((current.y / hostRect.height - 0.5) * 2).toFixed(4),
      );
    }

    function tick() {
      const deltaX = target.x - current.x;
      const deltaY = target.y - current.y;
      current.x += deltaX * FOLLOW_EASING;
      current.y += deltaY * FOLLOW_EASING;
      writeVariables();

      const isSettled =
        Math.abs(deltaX) < SETTLE_DISTANCE_PX && Math.abs(deltaY) < SETTLE_DISTANCE_PX;
      frameId = isSettled ? 0 : requestAnimationFrame(tick);
    }

    function scheduleFrame() {
      if (!frameId) frameId = requestAnimationFrame(tick);
    }

    function handlePointerMove(event) {
      hostRect = hostElement.getBoundingClientRect();
      target.x = clamp(event.clientX - hostRect.left, 0, hostRect.width);
      target.y = clamp(event.clientY - hostRect.top, 0, hostRect.height);
      scheduleFrame();
    }

    function handlePointerLeave() {
      hostRect = hostElement.getBoundingClientRect();
      target.x = hostRect.width * IDLE_POSITION.x;
      target.y = hostRect.height * IDLE_POSITION.y;
      scheduleFrame();
    }

    writeVariables();
    hostElement.addEventListener('pointermove', handlePointerMove, { passive: true });
    hostElement.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      hostElement.removeEventListener('pointermove', handlePointerMove);
      hostElement.removeEventListener('pointerleave', handlePointerLeave);
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, [reducedMotion]);

  return (
    <div ref={rootRef} className="hero-backdrop" aria-hidden="true">
      <div className="hero-backdrop__spotlight" />
      <div className="hero-backdrop__aura" />
      <TopographicLayer variantClassName="hero-backdrop__topo--base" />
      <TopographicLayer variantClassName="hero-backdrop__topo--highlight" />
      <OrbitLayer
        orbits={FAR_ORBITS}
        layerClassName="hero-backdrop__layer--orbits-far"
        idPrefix="hero-far"
        reducedMotion={reducedMotion}
      />
      <OrbitLayer
        orbits={NEAR_ORBITS}
        layerClassName="hero-backdrop__layer--orbits-near"
        idPrefix="hero-near"
        reducedMotion={reducedMotion}
      />
      <GroundBeacon />
    </div>
  );
}
