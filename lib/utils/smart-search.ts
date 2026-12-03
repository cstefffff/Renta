/**
 * ============================================================================
 * RentA — Motor de Căutare Inteligentă în Limba Română (`lib/utils/smart-search.ts`)
 * ============================================================================
 *
 * Modul pur TypeScript (fără dependențe externe sau acces la DB), proiectat
 * pentru căutarea rapidă în catalogul RentA cu:
 *  1. Normalizare diacritice românești (`ă/â -> a`, `î -> i`, `ș/ş -> s`, `ț/ţ -> t`)
 *  2. Stemming ușor pentru plurale și forme articulate în română
 *     (`biciclete` ↔ `bicicleta`, `corturi` ↔ `cort`, `bormasini` ↔ `bormasina`)
 *  3. Toleranță la greșeli de tastare (algoritmul Levenshtein cu oprire rapidă)
 *     (`bormasna` ↔ `bormasina`, `telescp` ↔ `telescop`, `chitra` ↔ `chitara`)
 *  4. Căutare multi-cuvânt inteligentă cu ignorarea stop-words la interogări lungi
 *     (`camera sony`, `masina de gaurit`)
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Gândește-te la acest fișier ca la o clasă utilitară `final class SmartSearch`
 *   cu metode `static` pure (fără efecte secundare). Poate fi apelată identic
 *   din Server Actions, din componente UI sau din teste unitare Vitest.
 */

export interface SearchableListingCandidate {
  title: string;
  description?: string | null;
  city?: string | null;
  category?: string | null;
  categoryLabel?: string | null;
  catalog_code?: string | null;
}

/**
 * Cuvinte de legătură (stop-words) frecvente în limba română (deja normalizate).
 * Când utilizatorul scrie o interogare de 3+ cuvinte (ex: "masina de gaurit"),
 * aceste prepoziții/conjuncții sunt ignorate pentru a nu penaliza anunțurile
 * care nu le conțin identic (ex: "Mașină găurit Bosch").
 */
const RO_STOP_WORDS = new Set<string>([
  "de",
  "cu",
  "la",
  "pe",
  "pentru",
  "in",
  "si",
  "din",
  "sau",
  "un",
  "o",
  "al",
  "ale",
  "ai",
]);

/**
 * Terminații morfologice frecvente în limba română (ordonate descrescător
 * după lungime, ca să verificăm întâi sufixele lungi precum `ului` înainte de `i`).
 */
const RO_SUFFIXES: readonly string[] = [
  "ului",
  "ilor",
  "uri",
  "ele",
  "ile",
  "ul",
  "le",
  "a",
  "e",
  "i",
];

/**
 * 1. NORMALIZARE TEXT ROMÂNESC (`normalizeRoText`)
 *
 * Transformă orice string într-o formă canonică ASCII lowercase, fără diacritice
 * și fără semne de punctuație, cu spații unice între cuvinte.
 *
 * Analogie C / Java:
 * - Similar cu `Normalizer.normalize(input, Normalizer.Form.NFD)` din Java
 *   urmat de `.replaceAll("\\p{M}", "")` și `.toLowerCase(Locale.ROOT)`.
 * - Mapăm explicit atât varianta corectă Unicode cu virgulă (`ș`, `ț`), cât și
 *   varianta veche cu sedilă (`ş`, `ţ`) întâlnită des pe tastaturi Windows vechi.
 */
export function normalizeRoText(input: string): string {
  if (!input) {
    return "";
  }

  return input
    .toLowerCase()
    .replace(/[șş]/g, "s")
    .replace(/[țţ]/g, "t")
    .replace(/[ăâ]/g, "a")
    .replace(/î/g, "i")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * 2. DISTANȚA LEVENSHTEIN CU OPRIRE RAPIDĂ (`levenshteinDistance`)
 *
 * Calculează numărul minim de operații elementare (inserare, ștergere,
 * înlocuire de caracter) necesare pentru a transforma șirul `a` în șirul `b`.
 *
 * Optimizări de performanță (Programare Dinamică O(min(m, n)) memorie):
 * - În loc de o matrice 2D `int[m+1][n+1]` (ca în manualele de C/Java),
 *   folosim doar doi vectori 1D (`prev` și `curr`), reducând alocările.
 * - Dacă `maxThreshold` este furnizat:
 *   1. Dacă `|a.length - b.length| > maxThreshold`, ne oprim instant (O(1))
 *      și returnăm `maxThreshold + 1`.
 *   2. Dacă minimul unui rând depășește `maxThreshold`, întrerupem calculul
 *      imediat (early-exit).
 */
export function levenshteinDistance(
  a: string,
  b: string,
  maxThreshold?: number
): number {
  if (a === b) {
    return 0;
  }

  const lenA = a.length;
  const lenB = b.length;

  if (lenA === 0) {
    return lenB;
  }
  if (lenB === 0) {
    return lenA;
  }

  if (
    maxThreshold !== undefined &&
    Math.abs(lenA - lenB) > maxThreshold
  ) {
    return maxThreshold + 1;
  }

  // Ne asigurăm că `shortStr` este cel mai scurt șir pentru memorie minimă
  const shortStr = lenA <= lenB ? a : b;
  const longStr = lenA <= lenB ? b : a;
  const cols = shortStr.length;
  const rows = longStr.length;

  let prev = new Array<number>(cols + 1);
  let curr = new Array<number>(cols + 1);

  for (let j = 0; j <= cols; j++) {
    prev[j] = j;
  }

  for (let i = 1; i <= rows; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const longChar = longStr.charCodeAt(i - 1);

    for (let j = 1; j <= cols; j++) {
      const cost = longChar === shortStr.charCodeAt(j - 1) ? 0 : 1;
      const deletion = prev[j] + 1;
      const insertion = curr[j - 1] + 1;
      const substitution = prev[j - 1] + cost;

      const cell =
        deletion < insertion
          ? deletion < substitution
            ? deletion
            : substitution
          : insertion < substitution
            ? insertion
            : substitution;

      curr[j] = cell;
      if (cell < rowMin) {
        rowMin = cell;
      }
    }

    if (maxThreshold !== undefined && rowMin > maxThreshold) {
      return maxThreshold + 1;
    }

    // Schimbăm referințele celor doi vectori (swap O(1), fără realocare)
    const temp = prev;
    prev = curr;
    curr = temp;
  }

  return prev[cols];
}

/**
 * 3. STEMMING UȘOR PENTRU LIMBA ROMÂNĂ (`stemRoToken`)
 *
 * Elimină o singură terminație frecventă de plural sau articulare de la finalul
 * unui cuvânt deja normalizat, păstrând o rădăcină de cel puțin 4 caractere.
 *
 * Exemple:
 * - `biciclete` -> `biciclet`, `bicicleta` -> `biciclet` (potrivire exactă!)
 * - `bormasini` -> `bormasin`, `bormasina` -> `bormasin` (potrivire exactă!)
 * - `corturi`   -> `cort`,     `cort`      -> `cort`     (potrivire exactă!)
 * - `chitare`   -> `chitar`,   `chitara`   -> `chitar`   (potrivire exactă!)
 * - `scule`     -> `scul`,     `scula`     -> `scul`     (potrivire exactă!)
 */
export function stemRoToken(token: string): string {
  const clean = normalizeRoText(token);
  if (clean.length < 5) {
    return clean;
  }

  const MIN_ROOT_LENGTH = 4;

  for (const suffix of RO_SUFFIXES) {
    if (
      clean.endsWith(suffix) &&
      clean.length - suffix.length >= MIN_ROOT_LENGTH
    ) {
      return clean.slice(0, clean.length - suffix.length);
    }
  }

  return clean;
}

interface PreparedField {
  normalized: string;
  words: string[];
  stems: string[];
  weight: number;
}

function prepareField(
  rawValue: string | null | undefined,
  weight: number
): PreparedField | null {
  if (!rawValue) {
    return null;
  }
  const normalized = normalizeRoText(rawValue);
  if (!normalized) {
    return null;
  }
  const words = normalized.split(" ");
  const stems = words.map(stemRoToken);
  return { normalized, words, stems, weight };
}

/**
 * Calculează scorul de potrivire al unui singur token din interogare împotriva
 * unui singur câmp pregătit al anunțului (ex: `title`, `city`, `description`).
 *
 * Ierarhia nivelurilor de potrivire (multiplicator × pondere câmp):
 * - Nivel 1a: Potrivire exactă pe cuvânt întreg       -> 10 × weight
 * - Nivel 1b: Potrivire substring fără diacritice      ->  8 × weight
 * - Nivel 2:  Potrivire pe prefix / stem românesc      ->  6 × weight
 * - Nivel 3a: Potrivire fuzzy (Levenshtein = 1)        ->  4 × weight
 * - Nivel 3b: Potrivire fuzzy (Levenshtein = 2, len>=7)-> 2.5 × weight
 */
function scoreTokenInField(
  token: string,
  tokenStem: string,
  field: PreparedField
): number {
  // Nivel 1a: Cuvânt identic în câmp (ex: "chitara" în "chitara acustica")
  if (field.words.includes(token)) {
    return 10 * field.weight;
  }

  // Nivel 1b: Substring fără diacritice (ex: "masin" în "masina", "0042" în "rnt 0042")
  if (field.normalized.includes(token)) {
    return 8 * field.weight;
  }

  // Nivel 2: Potrivire pe stem sau prefix de stem (ex: "biciclete" ↔ "bicicleta", "corturi" ↔ "cort")
  for (let i = 0; i < field.words.length; i++) {
    const word = field.words[i];
    const wordStem = field.stems[i];

    if (wordStem === tokenStem) {
      return 6 * field.weight;
    }

    if (
      tokenStem.length >= 4 &&
      wordStem.length >= 4 &&
      (wordStem.startsWith(tokenStem) ||
        tokenStem.startsWith(wordStem) ||
        token.startsWith(word))
    ) {
      // Evităm potriviri prea largi când unul din cuvinte e mult mai lung
      if (Math.abs(wordStem.length - tokenStem.length) <= 3) {
        return 6 * field.weight;
      }
    }
  }

  // Nivel 3: Potrivire fuzzy (Levenshtein) pentru toleranță la greșeli de tastare
  const maxDist = token.length >= 7 ? 2 : token.length >= 4 ? 1 : 0;
  if (maxDist > 0) {
    let bestDist = maxDist + 1;

    for (let i = 0; i < field.words.length; i++) {
      const word = field.words[i];
      if (word.length < 3) {
        continue;
      }
      const dist = levenshteinDistance(token, word, maxDist);
      if (dist < bestDist) {
        bestDist = dist;
        if (bestDist === 1) {
          break;
        }
      }
    }

    if (bestDist <= maxDist) {
      if (bestDist === 1) {
        return 4 * field.weight;
      }
      if (bestDist === 2) {
        return 2.5 * field.weight;
      }
    }
  }

  return 0;
}

/**
 * 4. CALCUL SCOR DE RELEVANȚĂ ANUNȚ (`scoreListingSearchMatch`)
 *
 * Evaluează cât de bine corespunde un anunț (`candidate`) cu textul căutat de
 * utilizator (`rawQuery`).
 *
 * Returnează:
 * - `0`   -> anunțul NU corespunde interogării (va fi exclus din rezultate).
 * - `> 0` -> anunțul corespunde; cu cât scorul este mai mare, cu atât anunțul
 *            este mai relevant și va apărea mai sus în rezultate.
 */
export function scoreListingSearchMatch(
  candidate: SearchableListingCandidate,
  rawQuery: string
): number {
  const normalizedQuery = normalizeRoText(rawQuery);
  if (!normalizedQuery) {
    return 0;
  }

  const rawTokens = normalizedQuery.split(" ");
  const multiCharTokens = rawTokens.filter((t) => t.length >= 2);
  let queryTokens = multiCharTokens.length > 0 ? multiCharTokens : rawTokens;

  // Pentru interogări cu >= 3 cuvinte, ignorăm stop-words românești ("de", "cu", "la", etc.)
  // atât timp cât rămâne cel puțin un cuvânt semnificativ.
  if (queryTokens.length >= 3) {
    const meaningfulTokens = queryTokens.filter((t) => !RO_STOP_WORDS.has(t));
    if (meaningfulTokens.length > 0) {
      queryTokens = meaningfulTokens;
    }
  }

  // Pregătim câmpurile ponderate ale anunțului
  const fields: PreparedField[] = [];
  const titleField = prepareField(candidate.title, 10);
  const catalogCodeField = prepareField(candidate.catalog_code, 8);
  const categoryLabelField = prepareField(candidate.categoryLabel, 6);
  const categorySlugField = prepareField(candidate.category, 5);
  const cityField = prepareField(candidate.city, 6);
  const descriptionField = prepareField(candidate.description, 3);

  if (titleField) fields.push(titleField);
  if (catalogCodeField) fields.push(catalogCodeField);
  if (categoryLabelField) fields.push(categoryLabelField);
  if (categorySlugField) fields.push(categorySlugField);
  if (cityField) fields.push(cityField);
  if (descriptionField) fields.push(descriptionField);

  if (fields.length === 0) {
    return 0;
  }

  let totalScore = 0;

  for (const token of queryTokens) {
    const tokenStem = stemRoToken(token);
    let tokenScore = 0;

    for (const field of fields) {
      const fieldScore = scoreTokenInField(token, tokenStem, field);
      if (fieldScore > 0) {
        tokenScore += fieldScore;
      }
    }

    // Toate cuvintele relevante din interogare trebuie să aibă cel puțin o potrivire
    if (tokenScore === 0) {
      return 0;
    }

    totalScore += tokenScore;
  }

  // Bonus de relevanță dacă fraza completă (multi-cuvânt) apare exact în titlu
  if (
    queryTokens.length >= 2 &&
    titleField &&
    titleField.normalized.includes(normalizedQuery)
  ) {
    totalScore += 25;
  }

  return totalScore;
}
