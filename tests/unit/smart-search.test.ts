import { describe, expect, it } from "vitest";
import {
  levenshteinDistance,
  normalizeRoText,
  scoreListingSearchMatch,
  stemRoToken,
  type SearchableListingCandidate,
} from "@/lib/utils/smart-search";

describe("lib/utils/smart-search — Căutare Inteligentă în Limba Română", () => {
  describe("normalizeRoText", () => {
    it("elimină diacriticele românești (virgulă și sedilă), punctuația și colapsează spațiile", () => {
      expect(normalizeRoText("Chitară Acustică — Brașov!")).toBe(
        "chitara acustica brasov"
      );
      expect(normalizeRoText("Maşină de găurit & înşurubat")).toBe(
        "masina de gaurit insurubat"
      );
      expect(normalizeRoText("   RNT-0042  ")).toBe("rnt 0042");
      expect(normalizeRoText("")).toBe("");
    });
  });

  describe("levenshteinDistance", () => {
    it("calculează corect distanța de editare și respectă pragul de oprire rapidă", () => {
      expect(levenshteinDistance("chitara", "chitara")).toBe(0);
      expect(levenshteinDistance("bormasna", "bormasina")).toBe(1);
      expect(levenshteinDistance("telescp", "telescop")).toBe(1);
      expect(levenshteinDistance("chitra", "chitara")).toBe(1);
      expect(levenshteinDistance("abc", "abcdef", 1)).toBeGreaterThan(1);
      expect(levenshteinDistance("tractor", "chitara", 2)).toBeGreaterThan(2);
    });
  });

  describe("stemRoToken", () => {
    it("reduce corect pluralele și formele articulate românești la aceeași rădăcină", () => {
      expect(stemRoToken("biciclete")).toBe(stemRoToken("bicicleta"));
      expect(stemRoToken("bormasini")).toBe(stemRoToken("bormasina"));
      expect(stemRoToken("corturi")).toBe(stemRoToken("cort"));
      expect(stemRoToken("chitare")).toBe(stemRoToken("chitara"));
      expect(stemRoToken("scule")).toBe(stemRoToken("scula"));
      // Cuvintele scurte (< 5 caractere) nu sunt trunchiate
      expect(stemRoToken("cort")).toBe("cort");
      expect(stemRoToken("boxe")).toBe("boxe");
    });
  });

  describe("scoreListingSearchMatch", () => {
    const listings: Record<string, SearchableListingCandidate> = {
      guitar: {
        title: "Chitară Acustică Yamaha F310",
        description: "Instrument muzical cu husă inclusă, acordat recent.",
        city: "Cluj-Napoca",
        category: "altele",
        categoryLabel: "Alte Echipamente",
        catalog_code: "RNT-0011",
      },
      drill: {
        title: "Mașină de găurit și înșurubat Bosch",
        description: "Bormașină profesională cu 2 acumulatori Li-Ion 18V.",
        city: "Brașov",
        category: "scule-unelte",
        categoryLabel: "Scule & Unelte Bricolaj",
        catalog_code: "RNT-0022",
      },
      bike: {
        title: "Bicicletă MTB Cube Aim Pro",
        description: "Bicicletă de munte cu frâne hidraulice pe disc.",
        city: "București",
        category: "sport-timp-liber",
        categoryLabel: "Sport & Timp Liber",
        catalog_code: "RNT-0033",
      },
      tent: {
        title: "Cort 4 persoane Quechua Arpenaz",
        description: "Ideal pentru drumeții montane și festivaluri.",
        city: "Sibiu",
        category: "camping-outdoor",
        categoryLabel: "Camping & Outdoor",
        catalog_code: "RNT-0044",
      },
      telescope: {
        title: "Telescop Astronomic Celestron 130EQ",
        description: "Trepied metalic inclus, excelent pentru observații lunare.",
        city: "Timișoara",
        category: "electronice",
        categoryLabel: "Electronice & Gaming",
        catalog_code: "RNT-0055",
      },
      camera: {
        title: "Cameră Foto Mirrorless Sony Alpha A7 IV",
        description: "Include obiectiv 28-70mm și card SD rapid UHS-II.",
        city: "Iași",
        category: "foto-video",
        categoryLabel: "Foto, Video & Audio",
        catalog_code: "RNT-0066",
      },
    };

    it("potrivește căutări fără diacritice (titlu și oraș)", () => {
      expect(scoreListingSearchMatch(listings.guitar, "chitara")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.drill, "masina")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.drill, "brasov")).toBeGreaterThan(0);
    });

    it("potrivește plurale și forme singulare prin stemming românesc", () => {
      expect(scoreListingSearchMatch(listings.bike, "biciclete")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.tent, "corturi")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.guitar, "chitare")).toBeGreaterThan(0);
    });

    it("tolerează greșeli de tastare (fuzzy matching Levenshtein)", () => {
      expect(scoreListingSearchMatch(listings.drill, "bormasna")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.telescope, "telescp")).toBeGreaterThan(0);
      expect(scoreListingSearchMatch(listings.guitar, "chitra")).toBeGreaterThan(0);
    });

    it("suportă căutări multi-cuvânt și ignoră stop-words la interogări de 3+ cuvinte", () => {
      expect(scoreListingSearchMatch(listings.camera, "camera sony")).toBeGreaterThan(0);
      expect(
        scoreListingSearchMatch(
          { title: "Mașină găurit Bosch", description: "Compactă" },
          "masina de gaurit"
        )
      ).toBeGreaterThan(0);
    });

    it("returnează 0 pentru interogări irelevante sau goale", () => {
      expect(scoreListingSearchMatch(listings.camera, "tractor spatial")).toBe(0);
      expect(scoreListingSearchMatch(listings.guitar, "tractor spatial")).toBe(0);
      expect(scoreListingSearchMatch(listings.guitar, "vapor")).toBe(0);
      expect(scoreListingSearchMatch(listings.guitar, "   ")).toBe(0);
    });

    it("acordă scor mai mare potrivirilor exacte din titlu față de descriere sau fuzzy", () => {
      const exactTitleScore = scoreListingSearchMatch(listings.guitar, "chitara");
      const fuzzyTitleScore = scoreListingSearchMatch(listings.guitar, "chitra");
      const descriptionOnlyScore = scoreListingSearchMatch(
        {
          title: "Set complet studio",
          description: "Include chitară acustică de rezervă.",
        },
        "chitara"
      );

      expect(exactTitleScore).toBeGreaterThan(fuzzyTitleScore);
      expect(exactTitleScore).toBeGreaterThan(descriptionOnlyScore);
    });
  });
});
