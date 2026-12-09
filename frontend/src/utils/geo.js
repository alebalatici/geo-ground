// Convertește un punct [lon, lat] (GeoJSON) în [lat, lon] (Leaflet)
export function lonLatToLatLng(coord) {
  if (!Array.isArray(coord) || coord.length < 2) return null;
  const [lon, lat] = coord;
  if (typeof lon !== "number" || typeof lat !== "number") return null;
  return [lat, lon];
}

// Convertește un inel de poligon GeoJSON [[lon, lat], ...] în perechi [[lat, lon], ...]
export function ringToLatLngs(ring = []) {
  if (!Array.isArray(ring)) return [];
  return ring.map(lonLatToLatLng).filter(Boolean);
}

// Transformă colțurile desenate [[lat, lon], ...] (Leaflet) într-un inel GeoJSON închis [[lon, lat], ...]
export function latLngsToRing(points = []) {
  const ring = points.map(([lat, lon]) => [Number(lon.toFixed(6)), Number(lat.toFixed(6))]);
  return ring.length > 0 ? [...ring, ring[0]] : [];
}

// Formatează o suprafață în metri pătrați (ex. 142000 -> "142,000 m²")
export function formatAreaM2(area) {
  if (typeof area !== "number" || Number.isNaN(area)) return "—";
  return `${Math.round(area).toLocaleString("en-US")} m²`;
}

// Verifică dacă o lună (1-12) este în sezonul de iarnă (decembrie, ianuarie, februarie)
export function isWinterMonth(month) {
  return month === 12 || month === 1 || month === 2;
}

const EARTH_RADIUS_M = 6378137;

// Geodesic area of a GeoJSON ring [[lon, lat], ...] in m² (spherical excess, same method as the backend).
export function ringAreaM2(ring = []) {
  if (!Array.isArray(ring)) return 0;
  const closed = ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1];
  const points = closed ? ring.slice(0, -1) : ring;
  const n = points.length;
  if (n < 3) return 0;
  const rad = (deg) => (deg * Math.PI) / 180;
  let total = 0;
  for (let i = 0; i < n; i += 1) {
    const prev = points[(i - 1 + n) % n];
    const mid = points[i];
    const next = points[(i + 1) % n];
    total += rad(next[0] - prev[0]) * Math.sin(rad(mid[1]));
  }
  return Math.abs((total * EARTH_RADIUS_M * EARTH_RADIUS_M) / 2);
}

// Area for display: m² always, plus hectares from 10,000 m² (1 ha) upwards.
export function formatParcelArea(areaM2, locale = "en-GB") {
  if (typeof areaM2 !== "number" || !Number.isFinite(areaM2) || areaM2 <= 0) return { m2: "—", ha: null };
  const m2 = `${Math.round(areaM2).toLocaleString(locale)} m²`;
  const ha = areaM2 >= 10000
    ? `${(areaM2 / 10000).toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ha`
    : null;
  return { m2, ha };
}
