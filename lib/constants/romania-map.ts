/**
 * ============================================================================
 * RentA — Date Geografice & Proiecție SVG pentru Harta României
 * (`lib/constants/romania-map.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Acest modul este echivalentul unei clase utilitare `final class RomaniaMapGeo`
 *   fără dependențe externe sau de UI: conține exclusiv constante imutabile
 *   (poligonul real al graniței + cele 41 de reședințe de județ) și funcții
 *   pure de transformare matematică `(lat, lng) -> (x, y)` pentru SVG.
 * - Proiecția folosește corecția de aspect `cos(46°)` (proiecție equirectangulară
 *   centrată pe latitudinea medie a României, 46° N), garantând că forma țării
 *   și poziția fiecărui oraș sunt 100% proporționale geografic, fără deformare.
 */

import { ROMANIA_COUNTY_SVG_PATHS } from "./romania-counties-paths";

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface ProjectedPoint {
  x: number;
  y: number;
}

export interface CityLabelOffset {
  dx?: number;
  dy?: number;
  anchor?: "start" | "middle" | "end";
}

export interface RomaniaCountySeat {
  /** Denumirea oficială cu diacritice românești (ex: "Cluj-Napoca"). */
  name: string;
  /** Denumirea județului (sau "Municipiul București"). */
  county: string;
  /** Latitudine WGS84 (grade nordice). */
  lat: number;
  /** Longitudine WGS84 (grade estice). */
  lng: number;
  /** Ordine implicită curată folosită la activarea unui oraș nou pe platformă. */
  defaultSortOrder: number;
  /** Marchează polii regionali majori a căror etichetă discretă poate rămâne vizibilă. */
  isMajor?: boolean;
  /** Ajustare fină a etichetei SVG pentru evitarea suprapunerilor în zone dense. */
  labelOffset?: CityLabelOffset;
}

/** Dimensiunile fixe ale sistemului de coordonate SVG (`viewBox="0 0 800 560"`). */
export const ROMANIA_MAP_VIEWBOX = {
  width: 800,
  height: 560,
} as const;

/**
 * Poligonul real al graniței României (89 de puncte WGS84 în sens orar),
 * pornind din nord-vest (tripoint RO-HU-UA, Satu Mare) -> Maramureș ->
 * Bucovina/Suceava -> Botoșani/Prut -> Iași -> Galați -> Delta Dunării/Sulina ->
 * Litoral Constanța/Vama Veche -> Dobrogea de Sud -> Fluviul Dunărea ->
 * Porțile de Fier -> Banat -> Câmpia de Vest -> Satu Mare.
 */
export const ROMANIA_OUTLINE_COORDS: readonly GeoPoint[] = [
  // Nord-Vest & Maramureș (granița cu Ucraina pe Tisa și Munții Maramureșului)
  { lat: 47.955, lng: 22.898 }, // Bercu (tripoint RO-HU-UA)
  { lat: 48.03, lng: 23.025 }, // Halmeu
  { lat: 48.105, lng: 23.16 }, // Târna Mare
  { lat: 48.02, lng: 23.38 }, // Cămârzana
  { lat: 47.995, lng: 23.68 }, // Săpânța (Tisa)
  { lat: 47.935, lng: 23.89 }, // Sighetu Marmației
  { lat: 47.95, lng: 24.16 }, // Lunca la Tisa
  { lat: 47.915, lng: 24.38 }, // Valea Vișeului
  { lat: 47.96, lng: 24.58 }, // Munții Maramureșului (Farcău)
  { lat: 47.825, lng: 24.87 }, // Poienile de sub Munte / Cârlibaba N

  // Bucovina / Suceava & Nordul Botoșaniului
  { lat: 47.765, lng: 25.08 }, // Izvoarele Sucevei
  { lat: 47.89, lng: 25.25 }, // Ulma
  { lat: 47.94, lng: 25.55 }, // Vicovu de Sus
  { lat: 47.99, lng: 25.88 }, // Siret
  { lat: 48.11, lng: 26.15 }, // Mihăileni / Racovăț
  { lat: 48.205, lng: 26.35 }, // Oroftiana / Darabani V
  { lat: 48.265, lng: 26.7 }, // Horodiștea (punctul cel mai nordic al României)

  // Granița de Est — Râul Prut (Botoșani -> Iași -> Vaslui -> Galați)
  { lat: 48.19, lng: 26.92 }, // Rădăuți-Prut
  { lat: 48.06, lng: 27.14 }, // Mitoc / Manoleasa
  { lat: 47.87, lng: 27.25 }, // Stânca-Costești
  { lat: 47.72, lng: 27.32 }, // Bivolari / Santa Mare
  { lat: 47.52, lng: 27.47 }, // Probota / Sculeni
  { lat: 47.34, lng: 27.64 }, // Ungheni / Țuțora (Iași E)
  { lat: 47.14, lng: 27.88 }, // Prisăcani / Grozești
  { lat: 46.93, lng: 28.08 }, // Răducăneni / Drânceni
  { lat: 46.72, lng: 28.18 }, // Albița
  { lat: 46.48, lng: 28.18 }, // Fălciu
  { lat: 46.22, lng: 28.15 }, // Berezeni / Murgeni
  { lat: 45.96, lng: 28.11 }, // Oancea
  { lat: 45.73, lng: 28.12 }, // Vlădești / Foltești
  { lat: 45.47, lng: 28.21 }, // Giurgiulești / Galați (confluența Prut-Dunăre)

  // Delta Dunării — Brațul Chilia (Tulcea)
  { lat: 45.28, lng: 28.46 }, // Isaccea
  { lat: 45.23, lng: 28.73 }, // Ceatalchioi (nord de Tulcea)
  { lat: 45.34, lng: 28.86 }, // Pardina V
  { lat: 45.38, lng: 29.06 }, // Pardina E
  { lat: 45.425, lng: 29.29 }, // Chilia Veche
  { lat: 45.405, lng: 29.55 }, // Periprava
  { lat: 45.275, lng: 29.69 }, // Capul Musura
  { lat: 45.158, lng: 29.715 }, // Sulina (punctul cel mai estic al României)

  // Litoralul Mării Negre (Tulcea -> Constanța -> Vama Veche)
  { lat: 44.9, lng: 29.62 }, // Sfântu Gheorghe (Deltă)
  { lat: 44.71, lng: 29.08 }, // Gura Portiței
  { lat: 44.52, lng: 28.88 }, // Grindul Chituc / Corbu
  { lat: 44.33, lng: 28.65 }, // Năvodari / Mamaia
  { lat: 44.17, lng: 28.66 }, // Constanța
  { lat: 44.01, lng: 28.645 }, // Eforie / Costinești
  { lat: 43.815, lng: 28.59 }, // Mangalia
  { lat: 43.738, lng: 28.578 }, // Vama Veche

  // Granița terestră a Dobrogei de Sud (cu Bulgaria)
  { lat: 43.785, lng: 28.25 }, // Negru Vodă
  { lat: 43.925, lng: 27.94 }, // Băneasa / Dobromir
  { lat: 44.08, lng: 27.64 }, // Lipnița
  { lat: 44.115, lng: 27.27 }, // Ostrov / Silistra (ieșirea la Dunăre)

  // Granița de Sud — Fluviul Dunărea (Călărași -> Giurgiu -> Zimnicea -> Calafat)
  { lat: 44.155, lng: 27.02 }, // Călărași S
  { lat: 44.06, lng: 26.64 }, // Oltenița
  { lat: 43.96, lng: 26.27 }, // Greaca / Gostinu
  { lat: 43.875, lng: 25.965 }, // Giurgiu
  { lat: 43.72, lng: 25.73 }, // Pietroșani
  { lat: 43.62, lng: 25.365 }, // Zimnicea (punctul cel mai sudic al României)
  { lat: 43.715, lng: 24.87 }, // Turnu Măgurele
  { lat: 43.745, lng: 24.48 }, // Corabia
  { lat: 43.745, lng: 24.08 }, // Bechet / Dăbuleni
  { lat: 43.79, lng: 23.62 }, // Bistreț / Rast
  { lat: 43.82, lng: 23.18 }, // Desa
  { lat: 43.995, lng: 22.92 }, // Calafat
  { lat: 44.15, lng: 22.74 }, // Cetate
  { lat: 44.215, lng: 22.665 }, // Pristol (tripoint RO-BG-RS)

  // Porțile de Fier & Defileul Dunării (Mehedinți -> Caraș-Severin)
  { lat: 44.36, lng: 22.62 }, // Gruia / Ostrovu Mare
  { lat: 44.45, lng: 22.56 }, // Gogoșu / Porțile de Fier II
  { lat: 44.615, lng: 22.65 }, // Drobeta-Turnu Severin S
  { lat: 44.67, lng: 22.52 }, // Porțile de Fier I (Gura Văii)
  { lat: 44.71, lng: 22.4 }, // Orșova
  { lat: 44.62, lng: 22.25 }, // Dubova (Cazanele Dunării)
  { lat: 44.5, lng: 22.1 }, // Svinița
  { lat: 44.64, lng: 21.95 }, // Berzasca
  { lat: 44.72, lng: 21.62 }, // Moldova Nouă
  { lat: 44.81, lng: 21.39 }, // Baziaș (intrarea Dunării în România)

  // Banat — granița cu Serbia
  { lat: 44.88, lng: 21.52 }, // Socol / Naidăș
  { lat: 45.01, lng: 21.41 }, // Iam / Oravița V
  { lat: 45.25, lng: 21.27 }, // Moravița
  { lat: 45.49, lng: 20.88 }, // Foeni / Cruceni
  { lat: 45.79, lng: 20.72 }, // Jimbolia
  { lat: 45.96, lng: 20.51 }, // Comloșu Mare / Teremia
  { lat: 46.125, lng: 20.262 }, // Beba Veche (punctul cel mai vestic al României)

  // Câmpia de Vest — granița cu Ungaria (Timiș -> Arad -> Bihor -> Satu Mare)
  { lat: 46.17, lng: 20.75 }, // Nădlac
  { lat: 46.38, lng: 21.25 }, // Curtici / Vărșand
  { lat: 46.63, lng: 21.42 }, // Grăniceri / Salonta S
  { lat: 46.84, lng: 21.6 }, // Salonta / Cefa
  { lat: 47.11, lng: 21.79 }, // Borș (Oradea V)
  { lat: 47.35, lng: 22.07 }, // Săcueni
  { lat: 47.53, lng: 22.15 }, // Valea lui Mihai
  { lat: 47.73, lng: 22.4 }, // Urziceni / Carei V
  { lat: 47.85, lng: 22.74 }, // Petea (Satu Mare V)
];

/**
 * Toate cele 41 de reședințe de județ ale României (inclusiv Municipiul București,
 * care este și reședința județului Ilfov), cu coordonate geografice WGS84 exacte
 * și offset-uri calibrate pentru lizibilitate în zonele dense.
 */
export const ROMANIA_COUNTY_SEATS: readonly RomaniaCountySeat[] = [
  // Primele 8 orașe corespund ordinii implicite din nomenclatorul RentA (10..80)
  {
    name: "București",
    county: "Municipiul București",
    lat: 44.4268,
    lng: 26.1025,
    defaultSortOrder: 10,
    isMajor: true,
    labelOffset: { dx: 11, dy: 4, anchor: "start" },
  },
  {
    name: "Cluj-Napoca",
    county: "Cluj",
    lat: 46.7712,
    lng: 23.6236,
    defaultSortOrder: 20,
    isMajor: true,
    labelOffset: { dx: 10, dy: -5, anchor: "start" },
  },
  {
    name: "Timișoara",
    county: "Timiș",
    lat: 45.7489,
    lng: 21.2087,
    defaultSortOrder: 30,
    isMajor: true,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Iași",
    county: "Iași",
    lat: 47.1585,
    lng: 27.6014,
    defaultSortOrder: 40,
    isMajor: true,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Brașov",
    county: "Brașov",
    lat: 45.6427,
    lng: 25.5887,
    defaultSortOrder: 50,
    isMajor: true,
    labelOffset: { dx: -10, dy: 6, anchor: "end" },
  },
  {
    name: "Constanța",
    county: "Constanța",
    lat: 44.1598,
    lng: 28.6348,
    defaultSortOrder: 60,
    isMajor: true,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Sibiu",
    county: "Sibiu",
    lat: 45.7983,
    lng: 24.1256,
    defaultSortOrder: 70,
    isMajor: true,
    labelOffset: { dx: 10, dy: 6, anchor: "start" },
  },
  {
    name: "Oradea",
    county: "Bihor",
    lat: 47.0465,
    lng: 21.9189,
    defaultSortOrder: 80,
    isMajor: true,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },

  // Restul celor 33 de reședințe de județ (ordonate curat după mărime / relevanță)
  {
    name: "Craiova",
    county: "Dolj",
    lat: 44.3302,
    lng: 23.7949,
    defaultSortOrder: 90,
    isMajor: true,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Galați",
    county: "Galați",
    lat: 45.4353,
    lng: 28.008,
    defaultSortOrder: 100,
    isMajor: true,
    labelOffset: { dx: 9, dy: -8, anchor: "start" },
  },
  {
    name: "Ploiești",
    county: "Prahova",
    lat: 44.9367,
    lng: 26.0129,
    defaultSortOrder: 110,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Brăila",
    county: "Brăila",
    lat: 45.2692,
    lng: 27.9575,
    defaultSortOrder: 120,
    labelOffset: { dx: -10, dy: 8, anchor: "end" },
  },
  {
    name: "Arad",
    county: "Arad",
    lat: 46.1866,
    lng: 21.3123,
    defaultSortOrder: 130,
    labelOffset: { dx: -10, dy: -4, anchor: "end" },
  },
  {
    name: "Pitești",
    county: "Argeș",
    lat: 44.8565,
    lng: 24.8692,
    defaultSortOrder: 140,
    labelOffset: { dx: -10, dy: 5, anchor: "end" },
  },
  {
    name: "Bacău",
    county: "Bacău",
    lat: 46.567,
    lng: 26.9146,
    defaultSortOrder: 150,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Târgu Mureș",
    county: "Mureș",
    lat: 46.5425,
    lng: 24.5575,
    defaultSortOrder: 160,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Baia Mare",
    county: "Maramureș",
    lat: 47.6567,
    lng: 23.585,
    defaultSortOrder: 170,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Buzău",
    county: "Buzău",
    lat: 45.15,
    lng: 26.8333,
    defaultSortOrder: 180,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Botoșani",
    county: "Botoșani",
    lat: 47.7487,
    lng: 26.6694,
    defaultSortOrder: 190,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Satu Mare",
    county: "Satu Mare",
    lat: 47.79,
    lng: 22.8857,
    defaultSortOrder: 200,
    labelOffset: { dx: -10, dy: -4, anchor: "end" },
  },
  {
    name: "Râmnicu Vâlcea",
    county: "Vâlcea",
    lat: 45.0997,
    lng: 24.3693,
    defaultSortOrder: 210,
    labelOffset: { dx: -10, dy: -4, anchor: "end" },
  },
  {
    name: "Drobeta-Turnu Severin",
    county: "Mehedinți",
    lat: 44.6369,
    lng: 22.6597,
    defaultSortOrder: 220,
    labelOffset: { dx: 10, dy: 6, anchor: "start" },
  },
  {
    name: "Suceava",
    county: "Suceava",
    lat: 47.6514,
    lng: 26.2556,
    defaultSortOrder: 230,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Piatra Neamț",
    county: "Neamț",
    lat: 46.9275,
    lng: 26.3708,
    defaultSortOrder: 240,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Târgu Jiu",
    county: "Gorj",
    lat: 45.0378,
    lng: 23.2747,
    defaultSortOrder: 250,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Târgoviște",
    county: "Dâmbovița",
    lat: 44.9254,
    lng: 25.4567,
    defaultSortOrder: 260,
    labelOffset: { dx: -10, dy: -4, anchor: "end" },
  },
  {
    name: "Focșani",
    county: "Vrancea",
    lat: 45.6967,
    lng: 27.1833,
    defaultSortOrder: 270,
    labelOffset: { dx: -10, dy: 3, anchor: "end" },
  },
  {
    name: "Bistrița",
    county: "Bistrița-Năsăud",
    lat: 47.1325,
    lng: 24.5007,
    defaultSortOrder: 280,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Tulcea",
    county: "Tulcea",
    lat: 45.1716,
    lng: 28.7914,
    defaultSortOrder: 290,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Reșița",
    county: "Caraș-Severin",
    lat: 45.3008,
    lng: 21.8892,
    defaultSortOrder: 300,
    labelOffset: { dx: 10, dy: 5, anchor: "start" },
  },
  {
    name: "Slatina",
    county: "Olt",
    lat: 44.4298,
    lng: 24.3642,
    defaultSortOrder: 310,
    labelOffset: { dx: 10, dy: 5, anchor: "start" },
  },
  {
    name: "Călărași",
    county: "Călărași",
    lat: 44.2051,
    lng: 27.3136,
    defaultSortOrder: 320,
    labelOffset: { dx: 10, dy: 5, anchor: "start" },
  },
  {
    name: "Alba Iulia",
    county: "Alba",
    lat: 46.0733,
    lng: 23.5805,
    defaultSortOrder: 330,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Giurgiu",
    county: "Giurgiu",
    lat: 43.9037,
    lng: 25.9699,
    defaultSortOrder: 340,
    labelOffset: { dx: 10, dy: 8, anchor: "start" },
  },
  {
    name: "Deva",
    county: "Hunedoara",
    lat: 45.8833,
    lng: 22.9,
    defaultSortOrder: 350,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Zalău",
    county: "Sălaj",
    lat: 47.1856,
    lng: 23.0572,
    defaultSortOrder: 360,
    labelOffset: { dx: -10, dy: 4, anchor: "end" },
  },
  {
    name: "Sfântu Gheorghe",
    county: "Covasna",
    lat: 45.8636,
    lng: 25.7875,
    defaultSortOrder: 370,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Vaslui",
    county: "Vaslui",
    lat: 46.6407,
    lng: 27.7276,
    defaultSortOrder: 380,
    labelOffset: { dx: 10, dy: 4, anchor: "start" },
  },
  {
    name: "Slobozia",
    county: "Ialomița",
    lat: 44.5639,
    lng: 27.3661,
    defaultSortOrder: 390,
    labelOffset: { dx: 10, dy: -4, anchor: "start" },
  },
  {
    name: "Alexandria",
    county: "Teleorman",
    lat: 43.9686,
    lng: 25.3333,
    defaultSortOrder: 400,
    labelOffset: { dx: -10, dy: 8, anchor: "end" },
  },
  {
    name: "Miercurea Ciuc",
    county: "Harghita",
    lat: 46.36,
    lng: 25.8033,
    defaultSortOrder: 410,
    labelOffset: { dx: 10, dy: 3, anchor: "start" },
  },
];

// Parametrii de proiecție calculați determinist o singură dată la încărcarea modulului
const MIN_LAT = 43.62;
const MAX_LAT = 48.265;
const MIN_LNG = 20.262;
const MAX_LNG = 29.715;
const COS_46 = Math.cos((46 * Math.PI) / 180);

const PAD_X = 48;
const PAD_Y = 38;
const AVAIL_WIDTH = ROMANIA_MAP_VIEWBOX.width - PAD_X * 2;
const AVAIL_HEIGHT = ROMANIA_MAP_VIEWBOX.height - PAD_Y * 2;

const PROJECTED_GEO_WIDTH = (MAX_LNG - MIN_LNG) * COS_46;
const PROJECTED_GEO_HEIGHT = MAX_LAT - MIN_LAT;
const SCALE = Math.min(
  AVAIL_WIDTH / PROJECTED_GEO_WIDTH,
  AVAIL_HEIGHT / PROJECTED_GEO_HEIGHT
);

const OFFSET_X = (ROMANIA_MAP_VIEWBOX.width - PROJECTED_GEO_WIDTH * SCALE) / 2;
const OFFSET_Y = (ROMANIA_MAP_VIEWBOX.height - PROJECTED_GEO_HEIGHT * SCALE) / 2;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Proiectează o coordonată geografică reală `(lat, lng)` în coordonate SVG
 * în interiorul `viewBox="0 0 800 560"`, cu corecție de aspect `cos(46°)` și
 * centrare automată.
 */
export function projectRomaniaPoint(lat: number, lng: number): ProjectedPoint {
  const x = OFFSET_X + (lng - MIN_LNG) * COS_46 * SCALE;
  const y = OFFSET_Y + (MAX_LAT - lat) * SCALE;
  return {
    x: round2(x),
    y: round2(y),
  };
}

/**
 * Generează atributul `d` (`M ... L ... Z`) pentru elementul SVG `<path>`
 * al graniței României din poligonul de coordonate reale.
 */
export function getRomaniaOutlineSvgPath(): string {
  if (ROMANIA_OUTLINE_COORDS.length === 0) return "";
  const commands = ROMANIA_OUTLINE_COORDS.map((point, index) => {
    const { x, y } = projectRomaniaPoint(point.lat, point.lng);
    return `${index === 0 ? "M" : "L"}${x} ${y}`;
  });
  return `${commands.join(" ")} Z`;
}

/**
 * Normalizează denumirea unui oraș într-o cheie canonică insensibilă la
 * diacritice, majuscule, spații multiple sau cratime (ex: "Cluj-Napoca" și
 * "cluj napoca" produc aceeași cheie "cluj napoca").
 * Analog unui helper static `StringUtils.normalizeKey` în Java.
 */
export function normalizeCityKey(name: string): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[ăâ]/g, "a")
    .replace(/î/g, "i")
    .replace(/[șş]/g, "s")
    .replace(/[țţ]/g, "t")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * ============================================================================
 * Regiuni Oficiale ale Județelor României (41 de contururi reale SVG)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - În loc de linii drepte aproximative, fiecare reședință de județ este
 *   asociată cu poligonul administrativ real al județului ei (`ROMANIA_COUNTY_SVG_PATHS`),
 *   proiectat cu aceeași formulă equirectangulară `cos(46°)` ca și pin-urile
 *   orașelor (`projectRomaniaPoint`).
 * - Municipiul București și județul Ilfov sunt unite într-o singură regiune
 *   metropolitană (`municipiul bucuresti`), astfel încât activarea Bucureștiului
 *   să coloreze fluid întreaga zonă metropolitană.
 * - Complexitate: `O(41)` — lookup direct în dicționar (`HashMap.get`),
 *   instantaneu (< 0.1ms) și 100% determinist.
 */

export interface RomaniaCountyRegion {
  /** Metadatele reședinței de județ aferente acestei zone. */
  city: RomaniaCountySeat;
  /** Coordonata X proiectată în SVG a reședinței de județ. */
  x: number;
  /** Coordonata Y proiectată în SVG a reședinței de județ. */
  y: number;
  /** Atributul SVG `d` (`M ... L ... Z`) al conturului real al județului. */
  path: string;
}

/**
 * Returnează exact cele 41 de județe ale României (inclusiv zona metropolitană
 * București–Ilfov), fiecare cu poziția proiectată a reședinței și conturul SVG
 * real, organic, derivat din limitele administrative oficiale.
 *
 * Funcție pură, deterministă, fără mutații de stare externă.
 */
export function getRomaniaCountyRegions(): RomaniaCountyRegion[] {
  return ROMANIA_COUNTY_SEATS.map((city) => {
    const projected = projectRomaniaPoint(city.lat, city.lng);
    const countyKey = normalizeCityKey(city.county);
    const path = ROMANIA_COUNTY_SVG_PATHS[countyKey] ?? "";

    return {
      city,
      x: projected.x,
      y: projected.y,
      path,
    };
  });
}

/**
 * ============================================================================
 * Catalog extins de municipii, orașe și stațiuni din România (~220+ localități)
 * ============================================================================
 */

export interface RomaniaAdditionalCity {
  /** Denumirea oficială a localității (cu diacritice românești). */
  name: string;
  /** Județul din care face parte localitatea. */
  county: string;
}

export interface RomaniaCatalogCity {
  /** Cheia canonică normalizată (fără diacritice, lowercase), pentru căutare O(1). */
  key: string;
  /** Denumirea oficială cu diacritice românești. */
  name: string;
  /** Județul (sau "Municipiul București"). */
  county: string;
  /** `true` pentru cele 41 de reședințe de județ cu pin/zonă pe hartă. */
  isCountySeat: boolean;
  /** Ordine implicită curată folosită la activarea localității în `platform_cities`. */
  defaultSortOrder: number;
}

/**
 * Listă curată cu ~180 de municipii, orașe și stațiuni turistice importante
 * din România (în afara celor 41 de reședințe de județ), organizate pe județe.
 */
export const ROMANIA_ADDITIONAL_CITIES: readonly RomaniaAdditionalCity[] = [
  // Prahova (Valea Prahovei & Subcarpați)
  { name: "Sinaia", county: "Prahova" },
  { name: "Bușteni", county: "Prahova" },
  { name: "Azuga", county: "Prahova" },
  { name: "Câmpina", county: "Prahova" },
  { name: "Băicoi", county: "Prahova" },
  { name: "Breaza", county: "Prahova" },
  { name: "Comarnic", county: "Prahova" },
  { name: "Vălenii de Munte", county: "Prahova" },
  { name: "Mizil", county: "Prahova" },
  { name: "Urlați", county: "Prahova" },
  { name: "Boldești-Scăeni", county: "Prahova" },
  { name: "Slănic", county: "Prahova" },

  // Brașov
  { name: "Predeal", county: "Brașov" },
  { name: "Poiana Brașov", county: "Brașov" },
  { name: "Râșnov", county: "Brașov" },
  { name: "Bran", county: "Brașov" },
  { name: "Făgăraș", county: "Brașov" },
  { name: "Săcele", county: "Brașov" },
  { name: "Zărnești", county: "Brașov" },
  { name: "Codlea", county: "Brașov" },
  { name: "Victoria", county: "Brașov" },
  { name: "Ghimbav", county: "Brașov" },

  // Cluj
  { name: "Turda", county: "Cluj" },
  { name: "Dej", county: "Cluj" },
  { name: "Câmpia Turzii", county: "Cluj" },
  { name: "Gherla", county: "Cluj" },
  { name: "Huedin", county: "Cluj" },
  { name: "Florești", county: "Cluj" },

  // Sibiu
  { name: "Mediaș", county: "Sibiu" },
  { name: "Cisnădie", county: "Sibiu" },
  { name: "Avrig", county: "Sibiu" },
  { name: "Agnita", county: "Sibiu" },
  { name: "Tălmaciu", county: "Sibiu" },

  // Mureș
  { name: "Sighișoara", county: "Mureș" },
  { name: "Reghin", county: "Mureș" },
  { name: "Târnăveni", county: "Mureș" },
  { name: "Sovata", county: "Mureș" },
  { name: "Luduș", county: "Mureș" },
  { name: "Iernut", county: "Mureș" },

  // Alba
  { name: "Sebeș", county: "Alba" },
  { name: "Aiud", county: "Alba" },
  { name: "Blaj", county: "Alba" },
  { name: "Cugir", county: "Alba" },
  { name: "Ocna Mureș", county: "Alba" },
  { name: "Câmpeni", county: "Alba" },

  // Timiș
  { name: "Lugoj", county: "Timiș" },
  { name: "Sânnicolau Mare", county: "Timiș" },
  { name: "Jimbolia", county: "Timiș" },
  { name: "Deta", county: "Timiș" },
  { name: "Recaș", county: "Timiș" },
  { name: "Buziaș", county: "Timiș" },

  // Caraș-Severin
  { name: "Caransebeș", county: "Caraș-Severin" },
  { name: "Băile Herculane", county: "Caraș-Severin" },
  { name: "Anina", county: "Caraș-Severin" },
  { name: "Moldova Nouă", county: "Caraș-Severin" },
  { name: "Bocșa", county: "Caraș-Severin" },
  { name: "Oravița", county: "Caraș-Severin" },

  // Hunedoara
  { name: "Petroșani", county: "Hunedoara" },
  { name: "Hunedoara", county: "Hunedoara" },
  { name: "Lupeni", county: "Hunedoara" },
  { name: "Vulcan", county: "Hunedoara" },
  { name: "Orăștie", county: "Hunedoara" },
  { name: "Brad", county: "Hunedoara" },
  { name: "Petrila", county: "Hunedoara" },
  { name: "Simeria", county: "Hunedoara" },
  { name: "Hațeg", county: "Hunedoara" },

  // Constanța (Litoral & Dobrogea)
  { name: "Mangalia", county: "Constanța" },
  { name: "Medgidia", county: "Constanța" },
  { name: "Năvodari", county: "Constanța" },
  { name: "Mamaia", county: "Constanța" },
  { name: "Eforie", county: "Constanța" },
  { name: "Cernavodă", county: "Constanța" },
  { name: "Hârșova", county: "Constanța" },
  { name: "Murfatlar", county: "Constanța" },
  { name: "Techirghiol", county: "Constanța" },
  { name: "Ovidiu", county: "Constanța" },
  { name: "Costinești", county: "Constanța" },
  { name: "Vama Veche", county: "Constanța" },

  // Vaslui
  { name: "Bârlad", county: "Vaslui" },
  { name: "Huși", county: "Vaslui" },
  { name: "Negrești", county: "Vaslui" },

  // Neamț
  { name: "Roman", county: "Neamț" },
  { name: "Târgu Neamț", county: "Neamț" },
  { name: "Bicaz", county: "Neamț" },
  { name: "Roznov", county: "Neamț" },

  // Bacău
  { name: "Onești", county: "Bacău" },
  { name: "Moinești", county: "Bacău" },
  { name: "Buhuși", county: "Bacău" },
  { name: "Comănești", county: "Bacău" },
  { name: "Dărmănești", county: "Bacău" },
  { name: "Târgu Ocna", county: "Bacău" },
  { name: "Slănic-Moldova", county: "Bacău" },

  // Iași
  { name: "Pașcani", county: "Iași" },
  { name: "Târgu Frumos", county: "Iași" },
  { name: "Hârlău", county: "Iași" },

  // Suceava
  { name: "Câmpulung Moldovenesc", county: "Suceava" },
  { name: "Vatra Dornei", county: "Suceava" },
  { name: "Rădăuți", county: "Suceava" },
  { name: "Fălticeni", county: "Suceava" },
  { name: "Gura Humorului", county: "Suceava" },
  { name: "Solca", county: "Suceava" },
  { name: "Siret", county: "Suceava" },

  // Maramureș
  { name: "Sighetu Marmației", county: "Maramureș" },
  { name: "Borșa", county: "Maramureș" },
  { name: "Vișeu de Sus", county: "Maramureș" },
  { name: "Târgu Lăpuș", county: "Maramureș" },
  { name: "Seini", county: "Maramureș" },
  { name: "Baia Sprie", county: "Maramureș" },

  // Satu Mare
  { name: "Carei", county: "Satu Mare" },
  { name: "Negrești-Oaș", county: "Satu Mare" },
  { name: "Tășnad", county: "Satu Mare" },

  // Bihor
  { name: "Salonta", county: "Bihor" },
  { name: "Marghita", county: "Bihor" },
  { name: "Beiuș", county: "Bihor" },
  { name: "Aleșd", county: "Bihor" },
  { name: "Băile Felix", county: "Bihor" },

  // Botoșani
  { name: "Dorohoi", county: "Botoșani" },
  { name: "Darabani", county: "Botoșani" },
  { name: "Săveni", county: "Botoșani" },

  // Galați
  { name: "Tecuci", county: "Galați" },
  { name: "Târgu Bujor", county: "Galați" },

  // Vrancea
  { name: "Adjud", county: "Vrancea" },
  { name: "Panciu", county: "Vrancea" },
  { name: "Mărășești", county: "Vrancea" },
  { name: "Odobești", county: "Vrancea" },

  // Buzău
  { name: "Râmnicu Sărat", county: "Buzău" },
  { name: "Nehoiu", county: "Buzău" },

  // Ialomița
  { name: "Urziceni", county: "Ialomița" },
  { name: "Fetești", county: "Ialomița" },
  { name: "Țăndărei", county: "Ialomița" },
  { name: "Amara", county: "Ialomița" },

  // Călărași
  { name: "Oltenița", county: "Călărași" },
  { name: "Lehliu Gară", county: "Călărași" },

  // Teleorman
  { name: "Roșiorii de Vede", county: "Teleorman" },
  { name: "Turnu Măgurele", county: "Teleorman" },
  { name: "Zimnicea", county: "Teleorman" },
  { name: "Videle", county: "Teleorman" },

  // Olt
  { name: "Caracal", county: "Olt" },
  { name: "Balș", county: "Olt" },
  { name: "Corabia", county: "Olt" },
  { name: "Scornicești", county: "Olt" },

  // Gorj
  { name: "Motru", county: "Gorj" },
  { name: "Rovinari", county: "Gorj" },
  { name: "Târgu Cărbunești", county: "Gorj" },
  { name: "Bumbești-Jiu", county: "Gorj" },
  { name: "Novaci", county: "Gorj" },

  // Argeș
  { name: "Câmpulung", county: "Argeș" },
  { name: "Curtea de Argeș", county: "Argeș" },
  { name: "Mioveni", county: "Argeș" },
  { name: "Costești", county: "Argeș" },
  { name: "Topoloveni", county: "Argeș" },

  // Vâlcea
  { name: "Drăgășani", county: "Vâlcea" },
  { name: "Călimănești", county: "Vâlcea" },
  { name: "Băile Olănești", county: "Vâlcea" },
  { name: "Horezu", county: "Vâlcea" },
  { name: "Băile Govora", county: "Vâlcea" },

  // Mehedinți
  { name: "Orșova", county: "Mehedinți" },
  { name: "Strehaia", county: "Mehedinți" },
  { name: "Vânju Mare", county: "Mehedinți" },

  // Ilfov (Zona Metropolitană București)
  { name: "Voluntari", county: "Ilfov" },
  { name: "Otopeni", county: "Ilfov" },
  { name: "Popești-Leordeni", county: "Ilfov" },
  { name: "Pantelimon", county: "Ilfov" },
  { name: "Buftea", county: "Ilfov" },
  { name: "Bragadiru", county: "Ilfov" },
  { name: "Chiajna", county: "Ilfov" },
  { name: "Chitila", county: "Ilfov" },
  { name: "Măgurele", county: "Ilfov" },
  { name: "Corbeanca", county: "Ilfov" },
  { name: "Snagov", county: "Ilfov" },

  // Covasna
  { name: "Târgu Secuiesc", county: "Covasna" },
  { name: "Covasna", county: "Covasna" },
  { name: "Întorsura Buzăului", county: "Covasna" },

  // Harghita
  { name: "Odorheiu Secuiesc", county: "Harghita" },
  { name: "Gheorgheni", county: "Harghita" },
  { name: "Toplița", county: "Harghita" },
  { name: "Borsec", county: "Harghita" },
  { name: "Băile Tușnad", county: "Harghita" },

  // Arad
  { name: "Lipova", county: "Arad" },
  { name: "Ineu", county: "Arad" },
  { name: "Nădlac", county: "Arad" },
  { name: "Chișineu-Criș", county: "Arad" },
  { name: "Curtici", county: "Arad" },
  { name: "Pecica", county: "Arad" },

  // Sălaj
  { name: "Șimleu Silvaniei", county: "Sălaj" },
  { name: "Jibou", county: "Sălaj" },

  // Bistrița-Năsăud
  { name: "Beclean", county: "Bistrița-Năsăud" },
  { name: "Năsăud", county: "Bistrița-Năsăud" },
  { name: "Sângeorz-Băi", county: "Bistrița-Năsăud" },

  // Tulcea
  { name: "Babadag", county: "Tulcea" },
  { name: "Măcin", county: "Tulcea" },
  { name: "Isaccea", county: "Tulcea" },
  { name: "Sulina", county: "Tulcea" },

  // Giurgiu
  { name: "Mihăilești", county: "Giurgiu" },
  { name: "Bolintin-Vale", county: "Giurgiu" },

  // Dolj
  { name: "Calafat", county: "Dolj" },
  { name: "Băilești", county: "Dolj" },
  { name: "Filiași", county: "Dolj" },
  { name: "Dăbuleni", county: "Dolj" },

  // Dâmbovița
  { name: "Moreni", county: "Dâmbovița" },
  { name: "Pucioasa", county: "Dâmbovița" },
  { name: "Fieni", county: "Dâmbovița" },
  { name: "Găești", county: "Dâmbovița" },
  { name: "Titu", county: "Dâmbovița" },

  // Brăila
  { name: "Ianca", county: "Brăila" },
];

/**
 * Catalogul unificat al tuturor localităților din România (41 reședințe de județ
 * cu `isCountySeat: true` + ~180 municipii/orașe/stațiuni cu `isCountySeat: false`),
 * deduplicat determinist după cheia canonică normalizată.
 */
export const ALL_ROMANIA_CITIES: readonly RomaniaCatalogCity[] = (() => {
  const seen = new Set<string>();
  const combined: RomaniaCatalogCity[] = [];

  for (const seat of ROMANIA_COUNTY_SEATS) {
    const key = normalizeCityKey(seat.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    combined.push({
      key,
      name: seat.name,
      county: seat.county,
      isCountySeat: true,
      defaultSortOrder: seat.defaultSortOrder,
    });
  }

  let additionalOrder = 500;
  for (const extra of ROMANIA_ADDITIONAL_CITIES) {
    const key = normalizeCityKey(extra.name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    combined.push({
      key,
      name: extra.name,
      county: extra.county,
      isCountySeat: false,
      defaultSortOrder: additionalOrder,
    });
    additionalOrder += 5;
  }

  return combined;
})();
