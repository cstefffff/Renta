import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ANAF_PUBLIC_API_URL,
  lookupCompanyInAnaf,
  normalizeRomanianCui,
  validateRomanianCuiChecksum,
} from "@/lib/anaf/client";

/**
 * ============================================================================
 * RentA (M21.7) — Suite de Teste Unitare pentru Registrul Public ANAF
 * (`tests/unit/anaf-lookup.test.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Analog cu un test JUnit 5 + Mockito (`@Mock HttpClient`) care verifică
 *   algoritmul pur de normalizare/checksum și clientul HTTP `lookupCompanyInAnaf`
 *   fără a face apeluri reale de rețea către serverele ANAF.
 * - `vi.stubGlobal("fetch", mockFn)` înlocuiește temporar funcția globală `fetch`
 *   pe durata fiecărui test, iar `afterEach(() => vi.unstubAllGlobals())` o
 *   restaurează curat după fiecare caz.
 */

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Normalizare CUI românesc (`normalizeRomanianCui`)", () => {
  it("elimină prefixul RO (indiferent de majuscule), spațiile și caracterele non-numerice", () => {
    expect(normalizeRomanianCui("RO 12345678")).toBe("12345678");
    expect(normalizeRomanianCui("ro50792837")).toBe("50792837");
    expect(normalizeRomanianCui("  14399840 ")).toBe("14399840");
    expect(normalizeRomanianCui("Ro-143 998.40")).toBe("14399840");
    expect(normalizeRomanianCui("   ")).toBe("");
    expect(normalizeRomanianCui("RO")).toBe("");
  });
});

describe("Validare cifră de control ANAF (`validateRomanianCuiChecksum`)", () => {
  it("acceptă CUI-uri românești valide conform cheii oficiale 753217532", () => {
    // 14399840 (Dante International / eMAG), 50792837, 1590082 (OMV Petrom), 12345674 (checksum = 4), 19 (2 cifre)
    expect(validateRomanianCuiChecksum("14399840")).toBe(true);
    expect(validateRomanianCuiChecksum("50792837")).toBe(true);
    expect(validateRomanianCuiChecksum("1590082")).toBe(true);
    expect(validateRomanianCuiChecksum("12345674")).toBe(true);
    expect(validateRomanianCuiChecksum("19")).toBe(true);
  });

  it("respinge CUI-uri cu cifră de control incorectă sau formate doar din zerouri", () => {
    // Pentru 1234567x, cifra de control corectă este 4, deci 12345678 este invalid
    expect(validateRomanianCuiChecksum("12345678")).toBe(false);
    expect(validateRomanianCuiChecksum("14399841")).toBe(false);
    expect(validateRomanianCuiChecksum("50792830")).toBe(false);
    expect(validateRomanianCuiChecksum("00000000")).toBe(false);
    expect(validateRomanianCuiChecksum("00")).toBe(false);
  });

  it("respinge șiruri prea scurte, prea lungi sau cu caractere non-numerice", () => {
    expect(validateRomanianCuiChecksum("")).toBe(false);
    expect(validateRomanianCuiChecksum("1")).toBe(false);
    expect(validateRomanianCuiChecksum("12345678901")).toBe(false);
    expect(validateRomanianCuiChecksum("RO14399840")).toBe(false);
    expect(validateRomanianCuiChecksum("1439 9840")).toBe(false);
  });
});

describe("Interogare Registrul Public ANAF (`lookupCompanyInAnaf`)", () => {
  it("(a) returnează datele firmei curate pentru un răspuns ANAF live valid cu firmă activă", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        found: [
          {
            date_generale: {
              cui: 14399840,
              denumire: "  DANTE   INTERNATIONAL   S.A.  ",
              adresa: "  ŞOS. BUCUREŞTI NORD,   NR. 15-23, VOLUNTARI ",
              stare_inregistrare: "INREGISTRAT din data 18.01.2002",
            },
          },
        ],
        notFound: [],
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await lookupCompanyInAnaf("RO 14399840");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(calledUrl).toBe(ANAF_PUBLIC_API_URL);
    expect(calledInit.method).toBe("POST");
    const parsedBody = JSON.parse(String(calledInit.body)) as Array<{
      cui: number;
      data: string;
    }>;
    expect(parsedBody).toHaveLength(1);
    expect(parsedBody[0].cui).toBe(14399840);
    expect(parsedBody[0].data).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    expect(outcome).toEqual({
      ok: true,
      data: {
        cui: "14399840",
        denumire: "DANTE INTERNATIONAL S.A.",
        adresa: "ŞOS. BUCUREŞTI NORD, NR. 15-23, VOLUNTARI",
        stare: "INREGISTRAT din data 18.01.2002",
        active: true,
        source: "anaf_live",
      },
    });
  });

  it("(b) respinge firmele radiate, inactive, în dizolvare sau în faliment", async () => {
    const inactiveStatuses = [
      "RADIERE din data 10.05.2024",
      "INACTIV fiscal conform art. 92",
      "DIZOLVARE cu lichidare",
      "FALIMENT procedura generală",
    ];

    for (const status of inactiveStatuses) {
      const fetchMock = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          found: [
            {
              date_generale: {
                cui: 50792837,
                denumire: "EXEMPLU TEST S.R.L.",
                adresa: "BUCUREȘTI, SECTOR 1",
                stare_inregistrare: status,
              },
            },
          ],
        }),
      });
      vi.stubGlobal("fetch", fetchMock);

      const outcome = await lookupCompanyInAnaf("ro50792837");

      expect(outcome.ok).toBe(false);
      if (!outcome.ok) {
        expect(outcome.code).toBe("inactive");
        expect(outcome.error).toContain("50792837");
      }
    }
  });

  it("(c) returnează `not_found` când `found` este gol sau `denumire` lipsește", async () => {
    const emptyFoundMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        found: [],
        notFound: [50792837],
      }),
    });
    vi.stubGlobal("fetch", emptyFoundMock);

    const outcomeEmpty = await lookupCompanyInAnaf("50792837");
    expect(outcomeEmpty.ok).toBe(false);
    if (!outcomeEmpty.ok) {
      expect(outcomeEmpty.code).toBe("not_found");
    }

    const missingNameMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        found: [
          {
            date_generale: {
              cui: 50792837,
              denumire: "   ",
              adresa: "BUCUREȘTI",
              stare_inregistrare: "INREGISTRAT",
            },
          },
        ],
      }),
    });
    vi.stubGlobal("fetch", missingNameMock);

    const outcomeMissingName = await lookupCompanyInAnaf("50792837");
    expect(outcomeMissingName.ok).toBe(false);
    if (!outcomeMissingName.ok) {
      expect(outcomeMissingName.code).toBe("not_found");
    }
  });

  it("(d) returnează `service_unavailable` la eroare de rețea, timeout sau status HTTP non-2xx", async () => {
    const networkErrMock = vi
      .fn()
      .mockRejectedValue(new DOMException("Timeout", "TimeoutError"));
    vi.stubGlobal("fetch", networkErrMock);

    const timeoutOutcome = await lookupCompanyInAnaf("14399840");
    expect(timeoutOutcome.ok).toBe(false);
    if (!timeoutOutcome.ok) {
      expect(timeoutOutcome.code).toBe("service_unavailable");
    }

    const http503Mock = vi.fn().mockResolvedValue({
      ok: false,
      status: 503,
      json: async () => ({}),
    });
    vi.stubGlobal("fetch", http503Mock);

    const httpErrOutcome = await lookupCompanyInAnaf("14399840");
    expect(httpErrOutcome.ok).toBe(false);
    if (!httpErrOutcome.ok) {
      expect(httpErrOutcome.code).toBe("service_unavailable");
    }
  });

  it("(e) returnează imediat `invalid_checksum` fără să apeleze `fetch`", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const outcome = await lookupCompanyInAnaf("RO 12345678");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(outcome).toEqual({
      ok: false,
      code: "invalid_checksum",
      error: "CUI-ul introdus nu are o cifră de control validă ANAF.",
    });
  });
});
