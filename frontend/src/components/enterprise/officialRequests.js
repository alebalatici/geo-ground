// Deterministic, client-side Romanian administrative request drafter (no LLM calls).
// The request body is always Romanian: local authorities only accept submissions in Romanian.

export const REQUEST_TEMPLATES = ["urbanism", "landBook", "zoning", "utilities"];

export const REQUEST_FILE_NAMES = {
  urbanism: "cerere-certificat-urbanism",
  landBook: "cerere-extras-carte-funciara",
  zoning: "solicitare-incadrare-urbanistica",
  utilities: "cerere-aviz-amplasament-utilitati",
};

const APPLICANT =
  "Subsemnatul/a [Nume și Prenume], CNP [CNP], cu domiciliul/sediul în [Adresă solicitant], telefon [Telefon], email [Email], în calitate de [proprietar / potențial cumpărător / împuternicit],";

const footer = (who) =>
  `---\nNotă: Model orientativ generat de platforma GeoGround. Verificați cerințele specifice ale ${who} înainte de depunere.`;

const NOT_FILLED = "Necompletat – de identificat conform planului anexat";

function fmt(value, digits) {
  return Number(value).toLocaleString("ro-RO", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function signatureLine(date) {
  return `Data: ${date}                          Semnătura: ___________________`;
}

/**
 * Parcel facts injected into every template.
 * @param {object} args { site, insights, fields } — fields come from the Land & Permit tab.
 */
export function buildRequestContext({ site, insights, fields }) {
  const ring = Array.isArray(site?.polygon) ? site.polygon : [];
  let centroid = insights?.centroid || null;
  if (!centroid && ring.length >= 3) {
    const lons = ring.map((p) => Number(p[0]));
    const lats = ring.map((p) => Number(p[1]));
    centroid = {
      lat: (Math.min(...lats) + Math.max(...lats)) / 2,
      lon: (Math.min(...lons) + Math.max(...lons)) / 2,
    };
  }
  const areaM2 = typeof insights?.area_m2 === "number" ? insights.area_m2 : site?.area_m2 ?? null;
  const cad = fields?.cadastral?.trim();
  const cf = fields?.landBook?.trim();
  const ids = [cad && `Nr. cadastral ${cad}`, cf && (/^cf\b/i.test(cf) ? cf : `Nr. Carte Funciară ${cf}`)]
    .filter(Boolean)
    .join(" / ");
  const now = new Date();
  const pad = (n) => String(n).padStart(2, "0");

  const locality = insights?.location?.locality || site?.city || site?.region || "[Oraș / Localitate]";
  const county =
    insights?.location?.county || (site?.region && site.region !== locality ? site.region : "[Județ]");

  return {
    county,
    locality,
    areaM2: areaM2 !== null ? fmt(areaM2, 0) : "[Suprafață]",
    areaHa: areaM2 !== null ? fmt(areaM2 / 10000, 4) : "[Suprafață]",
    lat: centroid ? Number(centroid.lat).toFixed(6) : "[Lat]",
    lon: centroid ? Number(centroid.lon).toFixed(6) : "[Lon]",
    ids: ids || NOT_FILLED,
    cadastral: cad || NOT_FILLED,
    landBook: cf || NOT_FILLED,
    date: `${pad(now.getDate())}.${pad(now.getMonth() + 1)}.${now.getFullYear()}`,
  };
}

function parcelBlock(c, { idsLine = true } = {}) {
  return [
    `- Județul: ${c.county}`,
    `- Localitatea: ${c.locality}`,
    idsLine ? `- Număr cadastral / Nr. Carte Funciară: ${c.ids}` : null,
    `- Suprafața terenului: ${c.areaM2} mp (${c.areaHa} ha)`,
    `- Coordonate geografice (centru parcelă WGS84): Lat ${c.lat}, Lon ${c.lon}`,
  ]
    .filter(Boolean)
    .join("\n");
}

function cityHall(c, department) {
  return `CĂTRE,\nPRIMĂRIA MUNICIPIULUI / ORAȘULUI / COMUNEI ${String(c.locality).toUpperCase()}\n${department}`;
}

const BUILDERS = {
  urbanism: (c) => `${cityHall(c, "Direcția Urbanism și Amenajarea Teritoriului")}

CERERE PENTRU EMITEREA CERTIFICATULUI DE URBANISM

${APPLICANT}

În conformitate cu prevederile Legii nr. 50/1991 privind autorizarea executării lucrărilor de construcții, republicată, cu modificările și completările ulterioare, solicit emiterea CERTIFICATULUI DE URBANISM pentru imobilul (teren) situat în:
${parcelBlock(c)}

Scopul solicitării:
[X] Informare privind regimul juridic, economic și tehnic al terenului (PUG / PUZ, POT, CUT, regim de înălțime, utilități)
[ ] Construire / Dezvoltare imobiliară (conform intenției de investiție)

Anexez prezentei:
1. Copie act de identitate / Certificat de înregistrare firmă;
2. Plan de încadrare în zonă și plan de situație (cu delimitarea parcelei);
3. Extras de Carte Funciară pentru informare actualizat (dacă este disponibil);
4. Dovada achitării taxei legale de eliberare a certificatului de urbanism.

${signatureLine(c.date)}

${footer("primăriei locale")}`,

  landBook: (c) => `CĂTRE,
OFICIUL DE CADASTRU ȘI PUBLICITATE IMOBILIARĂ ${String(c.county).toUpperCase()}
Biroul de Cadastru și Publicitate Imobiliară ${c.locality}

CERERE PENTRU ELIBERAREA EXTRASULUI DE CARTE FUNCIARĂ PENTRU INFORMARE

${APPLICANT}

În conformitate cu prevederile Legii cadastrului și a publicității imobiliare nr. 7/1996, republicată, cu modificările și completările ulterioare, solicit eliberarea unui EXTRAS DE CARTE FUNCIARĂ PENTRU INFORMARE pentru imobilul (teren) identificat astfel:
- Număr cadastral: ${c.cadastral}
- Nr. Carte Funciară: ${c.landBook}
- Unitatea administrativ-teritorială: ${c.locality}, județul ${c.county}
- Suprafața terenului: ${c.areaM2} mp (${c.areaHa} ha)
- Coordonate geografice (centru parcelă WGS84): Lat ${c.lat}, Lon ${c.lon}

Scopul solicitării:
[X] Informare privind situația juridică a imobilului (proprietar, sarcini, interdicții, litigii notate)

Modalitate de eliberare:
[ ] La ghișeu          [ ] Prin poștă          [ ] Electronic (email)

Anexez prezentei:
1. Copie act de identitate / Certificat de înregistrare firmă;
2. Dovada achitării tarifului pentru serviciul solicitat;
3. Plan de încadrare în zonă cu delimitarea parcelei (necesar dacă numărul cadastral nu este cunoscut).

${signatureLine(c.date)}

${footer("instituției")}`,

  zoning: (c) => `${cityHall(c, "Direcția Urbanism și Amenajarea Teritoriului – Arhitect-Șef")}

SOLICITARE PRIVIND ÎNCADRAREA URBANISTICĂ A TERENULUI (PUG / PUZ)

${APPLICANT}

În temeiul Legii nr. 350/2001 privind amenajarea teritoriului și urbanismul și al Legii nr. 544/2001 privind liberul acces la informațiile de interes public, cu modificările și completările ulterioare, vă rog să-mi comunicați încadrarea urbanistică a imobilului (teren) situat în:
${parcelBlock(c)}

Informații solicitate:
1. Încadrarea terenului în intravilan / extravilan și unitatea teritorială de referință (UTR) conform PUG în vigoare;
2. Existența unui PUZ / PUD aprobat sau în curs de aprobare care include parcela;
3. Indicatorii urbanistici aplicabili: POT maxim, CUT maxim, regim de înălțime maxim;
4. Funcțiunile permise, admise cu condiționări și interzise;
5. Eventuale interdicții temporare sau definitive de construire, zone de protecție sau servituți.

Comunicarea răspunsului:
[ ] La sediul instituției          [ ] Prin poștă          [ ] Electronic (email)

Anexez prezentei:
1. Copie act de identitate / Certificat de înregistrare firmă;
2. Plan de încadrare în zonă cu delimitarea parcelei.

${signatureLine(c.date)}

${footer("primăriei locale")}`,

  utilities: (c) => `CĂTRE,
[Operator de rețea: distribuție energie electrică / apă-canal / gaze naturale / telecomunicații]
Compartimentul Avize și Racordări

CERERE PENTRU EMITEREA AVIZULUI DE AMPLASAMENT / INFORMAȚII PRIVIND RACORDAREA LA UTILITĂȚI

${APPLICANT}

În vederea obținerii avizelor solicitate prin certificatul de urbanism, conform Legii nr. 50/1991 privind autorizarea executării lucrărilor de construcții, republicată, cu modificările și completările ulterioare, solicit emiterea avizului de amplasament și comunicarea condițiilor de racordare pentru imobilul (teren) situat în:
${parcelBlock(c)}

Utilități vizate:
[ ] Energie electrică     [ ] Apă potabilă     [ ] Canalizare
[ ] Gaze naturale         [ ] Telecomunicații

Informații solicitate:
1. Existența rețelelor în zonă și distanța până la cel mai apropiat punct de racordare;
2. Capacitatea disponibilă și condițiile tehnice de racordare;
3. Eventuale zone de protecție / siguranță a rețelelor care afectează parcela.

Anexez prezentei:
1. Copie act de identitate / Certificat de înregistrare firmă;
2. Copie Certificat de Urbanism (dacă a fost emis);
3. Plan de încadrare în zonă și plan de situație (cu delimitarea parcelei);
4. Dovada achitării tarifului de emitere a avizului (dacă este cazul).

${signatureLine(c.date)}

${footer("operatorului de rețea")}`,
};

export function buildRequestText(templateId, context) {
  const build = BUILDERS[templateId] || BUILDERS.urbanism;
  return build(context);
}
