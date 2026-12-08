import { describe, expect, it } from "vitest";
import {
  ALL_ROMANIA_CITIES,
  getRomaniaCountyRegions,
  getRomaniaOutlineSvgPath,
  normalizeCityKey,
  projectRomaniaPoint,
  ROMANIA_COUNTY_SEATS,
  ROMANIA_MAP_VIEWBOX,
  ROMANIA_OUTLINE_COORDS,
} from "@/lib/constants/romania-map";

/**
 * ============================================================================
 * RentA (Faza 19 / M19.5) — Suite de Teste Unitare: Harta Interactivă a
 * României, Contururile Reale ale Județelor & Catalogul Complet
 * de Localități (`tests/unit/romania-map.test.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Testăm exclusiv modulul pur `lib/constants/romania-map.ts` (echivalentul
 *   unei clase `final class RomaniaMapGeo` fără efecte secundare, rețea sau DB).
 * - Verificăm invarianții geometrici și de date:
 *   1. Exact 41 de reședințe de județ unice (inclusiv Municipiul București).
 *   2. Conturul SVG al României (`M ... L ... Z`) cu coordonate finite în viewBox.
 *   3. Exact 41 de județe reale delimitate (`M ... Z`) în interiorul `0..800` × `0..560`.
 *   4. Catalogul unificat `ALL_ROMANIA_CITIES` cu >= 200 localități unice și
 *      acoperirea stațiunilor/orașelor non-reședință (Sinaia, Turda, Mediaș, Mamaia).
 *   5. Normalizarea canonică `normalizeCityKey` insensibilă la diacritice și cratime.
 */

const SVG_PATH_COMMAND_REGEX = /[ML](-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g;

/**
 * Extrage toate perechile `(x, y)` dintr-un string SVG `d` (`M x y L x y ... Z`)
 * pentru a verifica finitudinea și încadrarea în `viewBox`.
 */
function parseSvgPathCoordinates(path: string): Array<{ x: number; y: number }> {
  const coords: Array<{ x: number; y: number }> = [];
  for (const match of path.matchAll(SVG_PATH_COMMAND_REGEX)) {
    coords.push({
      x: Number(match[1]),
      y: Number(match[2]),
    });
  }
  return coords;
}

describe("Reședințe de județ — ROMANIA_COUNTY_SEATS (lib/constants/romania-map.ts)", () => {
  it("conține exact 41 de reședințe de județ unice și include marile orașe ale României", () => {
    expect(ROMANIA_COUNTY_SEATS).toHaveLength(41);

    const uniqueKeys = new Set(
      ROMANIA_COUNTY_SEATS.map((seat) => normalizeCityKey(seat.name))
    );
    expect(uniqueKeys.size).toBe(41);

    const names = new Set(ROMANIA_COUNTY_SEATS.map((seat) => seat.name));
    for (const requiredCity of [
      "București",
      "Cluj-Napoca",
      "Brașov",
      "Timișoara",
      "Iași",
      "Constanța",
    ]) {
      expect(names.has(requiredCity)).toBe(true);
    }

    // Fiecare reședință trebuie să aibă coordonate WGS84 valide pentru România
    for (const seat of ROMANIA_COUNTY_SEATS) {
      expect(seat.lat).toBeGreaterThanOrEqual(43.5);
      expect(seat.lat).toBeLessThanOrEqual(48.5);
      expect(seat.lng).toBeGreaterThanOrEqual(20.0);
      expect(seat.lng).toBeLessThanOrEqual(30.0);
      expect(seat.county.trim().length).toBeGreaterThan(0);
    }
  });
});

describe("Contur SVG & Proiecție — getRomaniaOutlineSvgPath & projectRomaniaPoint", () => {
  it("generează un path SVG valid (începe cu M, se termină cu Z) cu coordonate finite în viewBox", () => {
    const outlinePath = getRomaniaOutlineSvgPath();

    expect(outlinePath.startsWith("M")).toBe(true);
    expect(outlinePath.endsWith("Z")).toBe(true);
    expect(outlinePath).not.toContain("NaN");
    expect(outlinePath).not.toContain("Infinity");

    const vertices = parseSvgPathCoordinates(outlinePath);
    expect(vertices.length).toBe(ROMANIA_OUTLINE_COORDS.length);
    expect(vertices.length).toBeGreaterThanOrEqual(80);

    for (const { x, y } of vertices) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.width);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.height);
    }
  });

  it("proiectează determinist și geografic corect (ex: Nord < Sud pe Y, Vest < Est pe X)", () => {
    const timisoara = projectRomaniaPoint(45.7489, 21.2087);
    const constanta = projectRomaniaPoint(44.1598, 28.6348);
    const suceava = projectRomaniaPoint(47.6514, 26.2556);
    const giurgiu = projectRomaniaPoint(43.9037, 25.9699);

    expect(timisoara.x).toBeLessThan(constanta.x);
    expect(suceava.y).toBeLessThan(giurgiu.y);
  });
});

describe("Contururi Reale Județe — getRomaniaCountyRegions", () => {
  it("returnează exact 41 de județe reale cu path valid (M ... Z) și coordonate în interiorul viewBox (0..800, 0..560)", () => {
    const regions = getRomaniaCountyRegions();

    expect(regions).toHaveLength(41);

    const seenSeats = new Set<string>();
    for (const region of regions) {
      const seatKey = normalizeCityKey(region.city.name);
      expect(seenSeats.has(seatKey)).toBe(false);
      seenSeats.add(seatKey);

      // Coordonatele centrului (reședinței) în interiorul viewBox 800x560
      expect(Number.isFinite(region.x)).toBe(true);
      expect(Number.isFinite(region.y)).toBe(true);
      expect(region.x).toBeGreaterThanOrEqual(0);
      expect(region.x).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.width);
      expect(region.y).toBeGreaterThanOrEqual(0);
      expect(region.y).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.height);

      // Conturul real al județului trebuie să fie valid, închis și să aibă cel puțin 10 vârfuri organice
      expect(region.path.startsWith("M")).toBe(true);
      expect(region.path.endsWith("Z")).toBe(true);
      expect(region.path).not.toContain("NaN");
      expect(region.path).not.toContain("Infinity");

      const vertices = parseSvgPathCoordinates(region.path);
      expect(vertices.length).toBeGreaterThanOrEqual(10);

      for (const vertex of vertices) {
        expect(vertex.x).toBeGreaterThanOrEqual(0);
        expect(vertex.x).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.width);
        expect(vertex.y).toBeGreaterThanOrEqual(0);
        expect(vertex.y).toBeLessThanOrEqual(ROMANIA_MAP_VIEWBOX.height);
      }
    }
  });
});

describe("Catalog Complet Localități — ALL_ROMANIA_CITIES", () => {
  it("conține >= 200 localități unice (fără duplicate după normalizeCityKey) și include orașe adiționale cheie", () => {
    expect(ALL_ROMANIA_CITIES.length).toBeGreaterThanOrEqual(200);

    const seenKeys = new Set<string>();
    let countySeatsCount = 0;

    for (const entry of ALL_ROMANIA_CITIES) {
      const normalized = normalizeCityKey(entry.name);
      expect(normalized.length).toBeGreaterThan(0);
      expect(entry.key).toBe(normalized);
      expect(seenKeys.has(normalized)).toBe(false);
      seenKeys.add(normalized);

      if (entry.isCountySeat) {
        countySeatsCount += 1;
      }
    }

    // Exact cele 41 de reședințe marcate `isCountySeat: true`
    expect(countySeatsCount).toBe(41);

    // Orașe și stațiuni non-reședință esențiale în bara de căutare
    for (const extraCity of ["Sinaia", "Turda", "Mediaș", "Mamaia"]) {
      const key = normalizeCityKey(extraCity);
      const found = ALL_ROMANIA_CITIES.find((item) => item.key === key);
      expect(found).toBeDefined();
      expect(found?.isCountySeat).toBe(false);
    }
  });
});

describe("Normalizare Chei Orașe — normalizeCityKey", () => {
  it("normalizează corect diacriticele românești, majusculele, cratimele și spațiile multiple", () => {
    expect(normalizeCityKey("Târgu Mureș")).toBe("targu mures");
    expect(normalizeCityKey("București")).toBe("bucuresti");
    expect(normalizeCityKey("Cluj-Napoca")).toBe("cluj napoca");
    expect(normalizeCityKey("  CLUJ-NAPOCA  ")).toBe(
      normalizeCityKey("cluj napoca")
    );
    expect(normalizeCityKey("Sighișoara")).toBe("sighisoara");
    expect(normalizeCityKey("Băile   Olănești")).toBe("baile olanesti");
    // Suportă atât virgulă dedesubt (ș/ț) cât și sedilă veche (ş/ţ)
    expect(normalizeCityKey("Braşov")).toBe("brasov");
    expect(normalizeCityKey("Constanţa")).toBe("constanta");
    expect(normalizeCityKey("")).toBe("");
  });
});
