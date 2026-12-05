import { describe, expect, it } from "vitest";
import {
  buildMarketingUtmUrl,
  evaluatePromoCode,
  MARKETING_TEMPLATES,
  normalizePromoCode,
} from "@/lib/marketing/promo";
import type { PromoCodeRecord } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 19 / M19.4) — Suite de Teste Unitare: Coduri Promoționale,
 * Evaluare Reduceri, Generator Link-uri UTM & Șabloane Campanii Marketing
 * (`tests/unit/marketing-promo-and-utm.test.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Testăm exclusiv funcțiile pure din `lib/marketing/promo.ts` (echivalentul
 *   testelor JUnit 5 pentru o clasă utilitară `PromoUtils`, fără conexiune la
 *   PostgreSQL sau rețea).
 * - Injectăm data de referință `now` deterministă în `evaluatePromoCode(...)`
 *   astfel încât testele să fie 100% reproductibile indiferent de data curentă
 *   sau fusul orar al mașinii CI.
 */

const FIXED_NOW = new Date("2026-12-05T12:00:00.000Z");

/**
 * Helper factory pentru construirea unui `PromoCodeRecord` valid de bază,
 * suprascris selectiv în fiecare test (analog Pattern Builder în Java).
 */
function createPromo(
  overrides: Partial<PromoCodeRecord> = {}
): PromoCodeRecord {
  return {
    id: "promo-test-001",
    code: "RENTA15",
    description: "Reducere de test",
    discount_type: "percent",
    discount_value: 15,
    min_order_ron: 0,
    max_uses: null,
    uses_count: 0,
    category_slug: null,
    expires_at: null,
    is_active: true,
    created_by: "admin-001",
    created_at: "2026-12-01T10:00:00.000Z",
    updated_at: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("Normalizare coduri promoționale — normalizePromoCode (lib/marketing/promo.ts)", () => {
  it("aplică trim, majuscule și elimină caracterele nepermise păstrând doar [A-Z0-9_-]", () => {
    expect(normalizePromoCode("  renta15  ")).toBe("RENTA15");
    expect(normalizePromoCode("  primavara_2026-ro!@#  ")).toBe(
      "PRIMAVARA_2026-RO"
    );
    expect(normalizePromoCode("cod cu spații & diacritice ăîșț")).toBe(
      "CODCUSPAIIDIACRITICE"
    );
  });

  it("păstrează lungimea exactă a caracterelor valide și tratează sigur string-uri goale sau invalide", () => {
    const valid32 = "A".repeat(32);
    expect(normalizePromoCode(valid32)).toBe(valid32);
    expect(normalizePromoCode(valid32).length).toBe(32);

    expect(normalizePromoCode("   ")).toBe("");
    expect(normalizePromoCode("!!!@@@###")).toBe("");
    // Protecție runtime pentru intrări ne-string (simulare payload extern)
    expect(normalizePromoCode(null as unknown as string)).toBe("");
    expect(normalizePromoCode(undefined as unknown as string)).toBe("");
  });
});

describe("Evaluare coduri promoționale — evaluatePromoCode (lib/marketing/promo.ts)", () => {
  it("calculează corect o reducere procentuală validă (15% din 200 RON -> 30 RON reducere, 170 RON final)", () => {
    const promo = createPromo({
      discount_type: "percent",
      discount_value: 15,
    });

    const result = evaluatePromoCode(promo, 200, "foto-video", FIXED_NOW);

    expect(result.valid).toBe(true);
    expect(result.reason).toBeUndefined();
    expect(result.discountRon).toBe(30);
    expect(result.finalAmountRon).toBe(170);
  });

  it("calculează corect o reducere fixă validă (50 RON din 200 RON -> 50 RON reducere, 150 RON final)", () => {
    const promo = createPromo({
      code: "FIX50",
      discount_type: "fixed",
      discount_value: 50,
    });

    const result = evaluatePromoCode(promo, 200, null, FIXED_NOW);

    expect(result.valid).toBe(true);
    expect(result.discountRon).toBe(50);
    expect(result.finalAmountRon).toBe(150);
  });

  it("aplică clamp pe reducerea fixă astfel încât suma finală să nu coboare niciodată sub 0 RON", () => {
    const promo = createPromo({
      code: "MEGA300",
      discount_type: "fixed",
      discount_value: 300,
    });

    const result = evaluatePromoCode(promo, 200, null, FIXED_NOW);

    expect(result.valid).toBe(true);
    expect(result.discountRon).toBe(200);
    expect(result.finalAmountRon).toBe(0);
    expect(result.finalAmountRon).toBeGreaterThanOrEqual(0);
  });

  it("respinge un cod promoțional inactiv (is_active: false)", () => {
    const promo = createPromo({ is_active: false });

    const result = evaluatePromoCode(promo, 200, null, FIXED_NOW);

    expect(result.valid).toBe(false);
    expect(result.reason).toContain("nu mai este activ");
    expect(result.discountRon).toBe(0);
    expect(result.finalAmountRon).toBe(200);
  });

  it("respinge un cod promoțional expirat (expires_at în trecut sau egal cu now) și acceptă unul viitor", () => {
    const expiredPast = createPromo({
      expires_at: "2026-12-01T23:59:59.000Z",
    });
    const resPast = evaluatePromoCode(expiredPast, 200, null, FIXED_NOW);
    expect(resPast.valid).toBe(false);
    expect(resPast.reason).toContain("expirat");
    expect(resPast.discountRon).toBe(0);
    expect(resPast.finalAmountRon).toBe(200);

    const expiredExact = createPromo({
      expires_at: FIXED_NOW.toISOString(),
    });
    const resExact = evaluatePromoCode(expiredExact, 200, null, FIXED_NOW);
    expect(resExact.valid).toBe(false);

    const validFuture = createPromo({
      expires_at: "2026-12-31T23:59:59.000Z",
    });
    const resFuture = evaluatePromoCode(validFuture, 200, null, FIXED_NOW);
    expect(resFuture.valid).toBe(true);
    expect(resFuture.discountRon).toBe(30);
    expect(resFuture.finalAmountRon).toBe(170);
  });

  it("respinge codul când limita maximă de utilizări este atinsă (uses_count >= max_uses)", () => {
    const exhausted = createPromo({
      max_uses: 10,
      uses_count: 10,
    });
    const resExhausted = evaluatePromoCode(exhausted, 200, null, FIXED_NOW);
    expect(resExhausted.valid).toBe(false);
    expect(resExhausted.reason).toContain("limita maximă");
    expect(resExhausted.discountRon).toBe(0);
    expect(resExhausted.finalAmountRon).toBe(200);

    const overLimit = createPromo({
      max_uses: 5,
      uses_count: 7,
    });
    expect(evaluatePromoCode(overLimit, 200, null, FIXED_NOW).valid).toBe(
      false
    );

    const stillAvailable = createPromo({
      max_uses: 10,
      uses_count: 9,
    });
    expect(evaluatePromoCode(stillAvailable, 200, null, FIXED_NOW).valid).toBe(
      true
    );
  });

  it("respinge comanda sub pragul min_order_ron și o acceptă la sau peste prag", () => {
    const promo = createPromo({
      min_order_ron: 250,
      discount_type: "fixed",
      discount_value: 40,
    });

    const belowMin = evaluatePromoCode(promo, 249.99, null, FIXED_NOW);
    expect(belowMin.valid).toBe(false);
    expect(belowMin.reason).toContain("250.00 RON");
    expect(belowMin.discountRon).toBe(0);
    expect(belowMin.finalAmountRon).toBe(249.99);

    const exactMin = evaluatePromoCode(promo, 250, null, FIXED_NOW);
    expect(exactMin.valid).toBe(true);
    expect(exactMin.discountRon).toBe(40);
    expect(exactMin.finalAmountRon).toBe(210);
  });

  it("validează eligibilitatea pe categorie (categorie incompatibilă vs potrivită, case-insensitive)", () => {
    const promo = createPromo({
      category_slug: "foto-video",
      discount_type: "percent",
      discount_value: 20,
    });

    const wrongCategory = evaluatePromoCode(
      promo,
      200,
      "scule-unelte",
      FIXED_NOW
    );
    expect(wrongCategory.valid).toBe(false);
    expect(wrongCategory.reason).toContain("foto-video");
    expect(wrongCategory.discountRon).toBe(0);

    const missingCategory = evaluatePromoCode(promo, 200, null, FIXED_NOW);
    expect(missingCategory.valid).toBe(false);

    const matchingCategory = evaluatePromoCode(
      promo,
      200,
      " FOTO-VIDEO ",
      FIXED_NOW
    );
    expect(matchingCategory.valid).toBe(true);
    expect(matchingCategory.discountRon).toBe(40);
    expect(matchingCategory.finalAmountRon).toBe(160);
  });

  it("respinge sumele de închiriere <= 0 / NaN și valorile de reducere <= 0", () => {
    const promo = createPromo();
    expect(evaluatePromoCode(promo, 0, null, FIXED_NOW).valid).toBe(false);
    expect(evaluatePromoCode(promo, -100, null, FIXED_NOW).valid).toBe(false);
    expect(evaluatePromoCode(promo, Number.NaN, null, FIXED_NOW).valid).toBe(
      false
    );

    const zeroDiscountPromo = createPromo({ discount_value: 0 });
    expect(evaluatePromoCode(zeroDiscountPromo, 200, null, FIXED_NOW).valid).toBe(
      false
    );
  });
});

describe("Generator link-uri UTM — buildMarketingUtmUrl (lib/marketing/promo.ts)", () => {
  it("folosește baza implicită https://www.rent-a.ro și păstrează parametrii query existenți", () => {
    const built = buildMarketingUtmUrl({
      path: "/catalog?category=foto-video",
      source: "Instagram",
      medium: "Social Paid",
      campaign: "Primavara 2026",
    });

    const parsed = new URL(built);
    expect(parsed.origin).toBe("https://www.rent-a.ro");
    expect(parsed.pathname).toBe("/catalog");
    expect(parsed.searchParams.get("category")).toBe("foto-video");
    expect(parsed.searchParams.get("utm_source")).toBe("instagram");
    expect(parsed.searchParams.get("utm_medium")).toBe("social_paid");
    expect(parsed.searchParams.get("utm_campaign")).toBe("primavara_2026");
    expect(parsed.searchParams.has("utm_content")).toBe(false);
  });

  it("suportă baseUrl personalizat (ex. https://www.rent-a.ro) și parametrul opțional utm_content", () => {
    const built = buildMarketingUtmUrl({
      baseUrl: "https://www.rent-a.ro",
      path: "/catalog?category=foto-video&city=Bucuresti",
      source: "newsletter",
      medium: "email",
      campaign: "lansare_weekend",
      content: "Banner Hero 1",
    });

    const parsed = new URL(built);
    expect(parsed.origin).toBe("https://www.rent-a.ro");
    expect(parsed.pathname).toBe("/catalog");
    expect(parsed.searchParams.get("category")).toBe("foto-video");
    expect(parsed.searchParams.get("city")).toBe("Bucuresti");
    expect(parsed.searchParams.get("utm_source")).toBe("newsletter");
    expect(parsed.searchParams.get("utm_medium")).toBe("email");
    expect(parsed.searchParams.get("utm_campaign")).toBe("lansare_weekend");
    expect(parsed.searchParams.get("utm_content")).toBe("banner_hero_1");
  });

  it("normalizează căile fără slash inițial și revine sigur la baza implicită pentru baseUrl invalid", () => {
    const built = buildMarketingUtmUrl({
      baseUrl: "http://[invalid-host",
      path: "inregistrare",
      source: "facebook",
      medium: "cpc",
      campaign: "oferta_vara",
      content: "   ",
    });

    const parsed = new URL(built);
    expect(parsed.origin).toBe("https://www.rent-a.ro");
    expect(parsed.pathname).toBe("/inregistrare");
    expect(parsed.searchParams.get("utm_source")).toBe("facebook");
    expect(parsed.searchParams.get("utm_medium")).toBe("cpc");
    expect(parsed.searchParams.get("utm_campaign")).toBe("oferta_vara");
    expect(parsed.searchParams.has("utm_content")).toBe(false);
  });
});

describe("Șabloane campanii — MARKETING_TEMPLATES (lib/marketing/promo.ts)", () => {
  it("conține exact 4 șabloane valide cu titlu, subiect, mesaj și CTA nevide și 0 emoji-uri", () => {
    const emojiRegex = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;

    expect(MARKETING_TEMPLATES).toHaveLength(4);

    const uniqueIds = new Set<string>();
    for (const tpl of MARKETING_TEMPLATES) {
      expect(tpl.id.trim().length).toBeGreaterThan(0);
      expect(uniqueIds.has(tpl.id)).toBe(false);
      uniqueIds.add(tpl.id);

      expect(tpl.name.trim().length).toBeGreaterThan(0);
      expect(tpl.badge.trim().length).toBeGreaterThan(0);
      expect(tpl.title.trim().length).toBeGreaterThan(0);
      expect(tpl.subject.trim().length).toBeGreaterThan(0);
      expect(tpl.body.trim().length).toBeGreaterThan(0);
      expect(tpl.ctaLabel.trim().length).toBeGreaterThan(0);
      expect(tpl.ctaUrl.startsWith("/")).toBe(true);
      expect(["in_app", "email", "both"]).toContain(tpl.recommendedChannel);
      expect(["all", "individual", "company", "active_owners", "city"]).toContain(
        tpl.recommendedSegment
      );

      // Verificăm strict 0 emoji-uri în toate câmpurile text ale șablonului
      const combinedText = [
        tpl.name,
        tpl.badge,
        tpl.title,
        tpl.subject,
        tpl.body,
        tpl.ctaLabel,
      ].join(" ");
      expect(combinedText.match(emojiRegex)).toBeNull();
    }
  });
});
