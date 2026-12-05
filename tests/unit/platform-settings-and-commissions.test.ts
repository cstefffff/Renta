import { afterEach, describe, expect, it } from "vitest";
import {
  computeBookingFinancials,
  DEFAULT_PLATFORM_SETTINGS,
  formatBanMessage,
  isBanCurrentlyActive,
  resolveEffectiveCommissionRate,
} from "@/lib/platform/settings";
import {
  generateEFacturaXmlPreview,
  getIssuerConfig,
} from "@/lib/invoicing/provider";
import type { InvoiceRecord, UserBanStatus } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 18 / M18.6) — Suite de Teste Unitare: Setări Globale Platformă,
 * Comisioane pe Categorii, Suspendare Conturi & Date Fiscale Dinamice e-Factura
 * (`tests/unit/platform-settings-and-commissions.test.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Testăm exclusiv funcții pure (fără DB sau rețea), echivalentul testelor
 *   JUnit 5 pe clase utilitare statice (`PlatformFinanceUtils`, `IssuerConfig`).
 * - Acoperim toate regulile critice introduse în Faza 18 (Super-Admin Full Control):
 *   prioritatea comisioanelor pe categorie, rotunjirea contabilă la 2 zecimale,
 *   expirarea ban-urilor temporare, formatarea mesajelor de suspendare și
 *   injectarea dinamică + XML escaping a adresei emitentului SRL în e-Factura.
 */

describe("Comisioane dinamice — resolveEffectiveCommissionRate (lib/platform/settings.ts)", () => {
  it("aplică rata personalizată a categoriei (inclusiv 0% și valori cu zecimale)", () => {
    expect(resolveEffectiveCommissionRate(12, 10)).toBe(12);
    expect(resolveEffectiveCommissionRate(0, 10)).toBe(0);
    expect(resolveEffectiveCommissionRate(15.5, 10)).toBe(15.5);
    expect(resolveEffectiveCommissionRate(12.346, 10)).toBe(12.35);
  });

  it("face fallback la rata globală implicită când categoria are comision null sau undefined", () => {
    expect(resolveEffectiveCommissionRate(null, 14)).toBe(14);
    expect(resolveEffectiveCommissionRate(undefined, 8.5)).toBe(8.5);
    expect(resolveEffectiveCommissionRate(null)).toBe(
      DEFAULT_PLATFORM_SETTINGS.default_commission_rate_pct
    );
  });

  it("aplică clamp strict în intervalul [0, 50] și gestionează sigur valori invalide (NaN, Infinity)", () => {
    expect(resolveEffectiveCommissionRate(-5, 10)).toBe(0);
    expect(resolveEffectiveCommissionRate(75, 10)).toBe(50);
    expect(resolveEffectiveCommissionRate(50, 10)).toBe(50);

    // Valoare ne-finită pe categorie -> fallback la rata implicită validă
    expect(resolveEffectiveCommissionRate(Number.NaN, 12)).toBe(12);
    expect(resolveEffectiveCommissionRate(Number.POSITIVE_INFINITY, 15)).toBe(
      15
    );

    // Clamp și pe rata implicită globală
    expect(resolveEffectiveCommissionRate(null, -10)).toBe(0);
    expect(resolveEffectiveCommissionRate(null, 99)).toBe(50);

    // Dacă ambele valori sunt invalide -> fallback final sigur 10%
    expect(resolveEffectiveCommissionRate(Number.NaN, Number.NaN)).toBe(10);
  });
});

describe("Calcule financiare rezervare — computeBookingFinancials (lib/platform/settings.ts)", () => {
  it("calculează exact 250 RON la 12% (30 RON fee + 220 RON payout)", () => {
    const result = computeBookingFinancials(250, 12);

    expect(result.commissionRatePct).toBe(12);
    expect(result.platformFeeRon).toBe(30);
    expect(result.ownerPayoutRon).toBe(220);
    expect(result.platformFeeRon + result.ownerPayoutRon).toBe(250);
  });

  it("calculează exact 100 RON la 0% (0 RON fee + 100 RON payout)", () => {
    const result = computeBookingFinancials(100, 0);

    expect(result.commissionRatePct).toBe(0);
    expect(result.platformFeeRon).toBe(0);
    expect(result.ownerPayoutRon).toBe(100);
  });

  it("rotunjește determinist 99.99 RON la 15% și păstrează identitatea contabilă", () => {
    const result = computeBookingFinancials(99.99, 15);

    expect(result.commissionRatePct).toBe(15);
    expect(result.platformFeeRon).toBe(15);
    expect(result.ownerPayoutRon).toBe(84.99);
    expect(
      Number((result.platformFeeRon + result.ownerPayoutRon).toFixed(2))
    ).toBe(99.99);
  });

  it("menține identitatea contabilă fee + payout === rental pentru sume variate și clamp-ează rate extreme", () => {
    const testCases: Array<[number, number]> = [
      [33.33, 10],
      [149.95, 7.5],
      [333.33, 13.33],
      [1250.75, 19.5],
    ];

    for (const [rental, rate] of testCases) {
      const res = computeBookingFinancials(rental, rate);
      expect(
        Number((res.platformFeeRon + res.ownerPayoutRon).toFixed(2))
      ).toBe(rental);
      expect(res.platformFeeRon).toBeGreaterThanOrEqual(0);
      expect(res.ownerPayoutRon).toBeGreaterThanOrEqual(0);
    }

    // Valori invalide / negative ale chiriei => 0 RON
    const invalidRental = computeBookingFinancials(-150, 12);
    expect(invalidRental.platformFeeRon).toBe(0);
    expect(invalidRental.ownerPayoutRon).toBe(0);

    const nanRental = computeBookingFinancials(Number.NaN, 12);
    expect(nanRental.platformFeeRon).toBe(0);
    expect(nanRental.ownerPayoutRon).toBe(0);

    // Comision peste 50% este limitat la 50%
    const clampedRate = computeBookingFinancials(200, 80);
    expect(clampedRate.commissionRatePct).toBe(50);
    expect(clampedRate.platformFeeRon).toBe(100);
    expect(clampedRate.ownerPayoutRon).toBe(100);
  });
});

describe("Evaluare suspendare cont — isBanCurrentlyActive & formatBanMessage", () => {
  const fixedNow = new Date("2026-12-05T12:00:00.000Z");

  it("returnează false pentru conturile nesuspendate", () => {
    expect(isBanCurrentlyActive(false, null, fixedNow)).toBe(false);
    expect(isBanCurrentlyActive(false, "2027-01-01T00:00:00.000Z", fixedNow)).toBe(
      false
    );
    expect(isBanCurrentlyActive(null, null, fixedNow)).toBe(false);
    expect(isBanCurrentlyActive(undefined, undefined, fixedNow)).toBe(false);
  });

  it("returnează true pentru ban permanent (isBanned: true, bannedUntil lipsă)", () => {
    expect(isBanCurrentlyActive(true, null, fixedNow)).toBe(true);
    expect(isBanCurrentlyActive(true, undefined, fixedNow)).toBe(true);
    expect(isBanCurrentlyActive(true, "", fixedNow)).toBe(true);
  });

  it("evaluează corect ban-ul temporar activ (viitor) vs. expirat (trecut/prezent)", () => {
    // Dată în viitor -> activ
    expect(
      isBanCurrentlyActive(true, "2026-12-12T12:00:00.000Z", fixedNow)
    ).toBe(true);
    expect(
      isBanCurrentlyActive(true, new Date("2026-12-05T12:00:01.000Z"), fixedNow)
    ).toBe(true);

    // Dată în trecut sau egală cu now -> expirat
    expect(
      isBanCurrentlyActive(true, "2026-12-01T10:00:00.000Z", fixedNow)
    ).toBe(false);
    expect(
      isBanCurrentlyActive(true, "2026-12-05T12:00:00.000Z", fixedNow)
    ).toBe(false);
  });

  it("tratează fail-closed un string de dată invalid când isBanned este true", () => {
    expect(isBanCurrentlyActive(true, "data-invalida-xyz", fixedNow)).toBe(true);
  });

  it("formatează corect mesajul în limba română pentru ban permanent și ban temporar", () => {
    const permanentWithReason: UserBanStatus = {
      isBanned: true,
      reason: "Nepredare echipament foto",
      bannedAt: "2026-12-05T10:00:00.000Z",
      bannedUntil: null,
      bannedBy: "admin-1",
    };

    const msgPermanent = formatBanMessage(permanentWithReason);
    expect(msgPermanent).toContain("Contul tău este suspendat de administrator.");
    expect(msgPermanent).toContain("Motiv: Nepredare echipament foto.");
    expect(msgPermanent).toContain("Contactează echipa RentA");

    const permanentNoReason: UserBanStatus = {
      isBanned: true,
      reason: null,
      bannedAt: "2026-12-05T10:00:00.000Z",
      bannedUntil: null,
      bannedBy: "admin-1",
    };
    const msgNoReason = formatBanMessage(permanentNoReason);
    expect(msgNoReason).toContain("Contul tău este suspendat de administrator.");
    expect(msgNoReason).not.toContain("Motiv:");

    const tempBan: UserBanStatus = {
      isBanned: true,
      reason: "Întârziere repetată la retur",
      bannedAt: "2026-12-05T10:00:00.000Z",
      bannedUntil: "2026-12-20T18:30:00.000Z",
      bannedBy: "admin-1",
    };
    const msgTemp = formatBanMessage(tempBan);
    expect(msgTemp).toContain("Contul tău este suspendat temporar până la");
    expect(msgTemp).toContain("2026");
    expect(msgTemp).toContain("Motiv: Întârziere repetată la retur.");
    expect(msgTemp).toContain("Nu poți efectua această acțiune");

    // Dată invalidă => fallback la mesajul standard permanent
    const invalidDateBan: UserBanStatus = {
      ...tempBan,
      bannedUntil: "invalid-date",
    };
    expect(formatBanMessage(invalidDateBan)).toContain(
      "Contul tău este suspendat de administrator."
    );
  });
});

describe("Date fiscale dinamice SRL & RO e-Factura — getIssuerConfig & generateEFacturaXmlPreview", () => {
  const originalIssuerName = process.env.RENTA_ISSUER_NAME;
  const originalIssuerCui = process.env.RENTA_ISSUER_CUI;
  const originalIssuerAddress = process.env.RENTA_ISSUER_ADDRESS;
  const originalIssuerVat = process.env.RENTA_ISSUER_VAT_RATE;

  afterEach(() => {
    if (originalIssuerName === undefined) delete process.env.RENTA_ISSUER_NAME;
    else process.env.RENTA_ISSUER_NAME = originalIssuerName;

    if (originalIssuerCui === undefined) delete process.env.RENTA_ISSUER_CUI;
    else process.env.RENTA_ISSUER_CUI = originalIssuerCui;

    if (originalIssuerAddress === undefined)
      delete process.env.RENTA_ISSUER_ADDRESS;
    else process.env.RENTA_ISSUER_ADDRESS = originalIssuerAddress;

    if (originalIssuerVat === undefined)
      delete process.env.RENTA_ISSUER_VAT_RATE;
    else process.env.RENTA_ISSUER_VAT_RATE = originalIssuerVat;
  });

  const sampleInvoice: InvoiceRecord = {
    id: "inv-f18-001",
    invoice_number: "RNT-2026-0118",
    booking_id: "660e8400-e29b-41d4-a716-446655440018",
    payment_id: "pay-f18-001",
    owner_id: "owner-f18-001",
    renter_id: "renter-f18-001",
    issuer_name: "RENTA MARKETPLACE SRL",
    issuer_cui: "RO12345678",
    client_name: "SC Foto Studio SRL",
    client_cui: "RO99887766",
    client_address: "Bd. Unirii nr. 15, Cluj-Napoca",
    subtotal_ron: 100,
    vat_rate: 19,
    vat_amount_ron: 19,
    total_ron: 119,
    currency: "RON",
    provider: "internal",
    external_invoice_id: null,
    efactura_status: "pending_anaf",
    issued_at: "2026-12-05T09:30:00.000Z",
    created_at: "2026-12-05T09:30:00.000Z",
  };

  it("suprascrie datele fiscale din platform_settings peste .env.local în getIssuerConfig(overrides)", () => {
    process.env.RENTA_ISSUER_NAME = "ENV FALLBACK SRL";
    process.env.RENTA_ISSUER_CUI = "RO11111111";
    process.env.RENTA_ISSUER_ADDRESS = "Str. Env nr. 1, București";
    process.env.RENTA_ISSUER_VAT_RATE = "19";

    const overridden = getIssuerConfig({
      issuerName: "RENTA PLATFORM S.R.L.",
      issuerCui: "RO48123456",
      issuerAddress: "Calea Victoriei nr. 100, Sector 1, București",
      vatRate: 0,
    });

    expect(overridden.name).toBe("RENTA PLATFORM S.R.L.");
    expect(overridden.cui).toBe("RO48123456");
    expect(overridden.address).toBe(
      "Calea Victoriei nr. 100, Sector 1, București"
    );
    expect(overridden.vatRate).toBe(0);

    // Override gol / invalid => revine la valorile din env
    const fallback = getIssuerConfig({
      issuerName: "   ",
      issuerCui: null,
      issuerAddress: "",
      vatRate: 150,
    });
    expect(fallback.name).toBe("ENV FALLBACK SRL");
    expect(fallback.cui).toBe("RO11111111");
    expect(fallback.address).toBe("Str. Env nr. 1, București");
    expect(fallback.vatRate).toBe(19);
  });

  it("injectează adresa dinamică din platform_settings în XML-ul e-Factura și aplică XML escaping strict", () => {
    const dynamicAddress = 'Str. Lipscani <5> & "Curtea Veche", Sector \'3\', București';
    const xml = generateEFacturaXmlPreview(sampleInvoice, {
      issuerName: 'RENTA & PARTNERS <SRL>',
      issuerCui: "RO48123456",
      issuerAddress: dynamicAddress,
    });

    // Adresa dinamică este escapată corect în AccountingSupplierParty
    expect(xml).toContain(
      "<cbc:StreetName>Str. Lipscani &lt;5&gt; &amp; &quot;Curtea Veche&quot;, Sector &apos;3&apos;, București</cbc:StreetName>"
    );
    expect(xml).toContain(
      "<cbc:RegistrationName>RENTA &amp; PARTNERS &lt;SRL&gt;</cbc:RegistrationName>"
    );
    expect(xml).toContain("<cbc:CompanyID>RO48123456</cbc:CompanyID>");

    // Confirmăm absența vechiului placeholder hardcodat
    expect(xml).not.toContain("Sediu Social Operator Marketplace");
    expect(xml).not.toContain("<5>");
    expect(xml).not.toContain("<SRL>");
  });

  it("folosește adresa simplă furnizată prin issuerAddress fără placeholder-ul vechi", () => {
    const xml = generateEFacturaXmlPreview(sampleInvoice, {
      issuerAddress: "Bd. Aviatorilor nr. 42, Sector 1, București",
      vatRate: 0,
    });

    expect(xml).toContain(
      "<cbc:StreetName>Bd. Aviatorilor nr. 42, Sector 1, București</cbc:StreetName>"
    );
    expect(xml).not.toContain("Sediu Social Operator Marketplace");
    expect(xml).toContain("<cbc:ID>Z</cbc:ID>");
    expect(xml).toContain("<cbc:Percent>0.00</cbc:Percent>");
  });
});
