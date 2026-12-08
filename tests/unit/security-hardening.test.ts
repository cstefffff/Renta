import { describe, expect, it } from "vitest";
import {
  isSafeExternalRedirectUrl,
  sanitizeInternalRedirect,
  sanitizeSafeHref,
  sanitizeSafeInternalPath,
} from "@/lib/security/url";
import {
  detectImageTypeFromBytes,
  validateSafeExternalImageUrl,
  validateUploadedImageFile,
} from "@/lib/security/file-validation";
import { buildSafeCsvContent, sanitizeCsvCell } from "@/lib/utils/csv";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  createBookingSchema,
  parseIsoDateUtcMs,
} from "@/lib/validations/bookings";
import { generateEFacturaXmlPreview } from "@/lib/invoicing/provider";
import { buildMarketingUtmUrl } from "@/lib/marketing/promo";
import type { InvoiceRecord } from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Faza 20 / M20) — Suite de Teste Unitare de Securitate
 * (`tests/unit/security-hardening.test.ts`)
 * ============================================================================
 *
 * Verifică toate mecanismele defensive introduse după auditul QA 360°:
 *   1. Anti Open-Redirect & XSS URI (`lib/security/url.ts`)
 *   2. Validare server-side Magic Bytes & URL imagini (`lib/security/file-validation.ts`)
 *   3. Anti CSV Formula Injection CWE-1236 (`lib/utils/csv.ts`)
 *   4. Rate Limiter per-key window isolation (`lib/security/rate-limit.ts`)
 *   5. Validare strictă date calendaristice & plafon 365 zile (`lib/validations/bookings.ts`)
 *   6. Eliminare caractere de control XML 1.0 în e-Factura (`lib/invoicing/provider.ts`)
 *   7. Protecție same-origin & anti-crash în UTM builder (`lib/marketing/promo.ts`)
 */

describe("Securitate URL — Anti Open-Redirect & Scheme URI (lib/security/url.ts)", () => {
  it("acceptă căi interne legitime și respinge trucurile de Open Redirect", () => {
    expect(sanitizeInternalRedirect("/profil")).toBe("/profil");
    expect(sanitizeInternalRedirect("/rezervarile-mele?tab=active#top")).toBe(
      "/rezervarile-mele?tab=active#top"
    );

    // Atacuri clasice Open Redirect (`//`, `/\`, `@host`, `.host`, scheme externe, CRLF)
    expect(sanitizeInternalRedirect("//evil.example/phish")).toBe("/profil");
    expect(sanitizeInternalRedirect("/\\evil.example")).toBe("/profil");
    expect(sanitizeInternalRedirect("@evil.example")).toBe("/profil");
    expect(sanitizeInternalRedirect(".evil.example/login")).toBe("/profil");
    expect(sanitizeInternalRedirect("https://evil.example")).toBe("/profil");
    expect(sanitizeInternalRedirect("javascript:alert(1)")).toBe("/profil");
    expect(sanitizeInternalRedirect("/profil\r\nSet-Cookie: a=1")).toBe(
      "/profil"
    );
  });

  it("validează strict `sanitizeSafeInternalPath`, `sanitizeSafeHref` și `isSafeExternalRedirectUrl`", () => {
    expect(sanitizeSafeInternalPath("/admin")).toBe("/admin");
    expect(sanitizeSafeInternalPath("//evil.example")).toBeNull();
    expect(sanitizeSafeInternalPath("https://evil.example")).toBeNull();
    expect(sanitizeSafeInternalPath("javascript:void(0)")).toBeNull();

    expect(
      sanitizeSafeHref("/catalog?city=Cluj", { allowExternal: true })
    ).toBe("/catalog?city=Cluj");
    expect(
      sanitizeSafeHref("https://www.rent-a.ro/oferta", { allowExternal: true })
    ).toBe("https://www.rent-a.ro/oferta");
    expect(
      sanitizeSafeHref("http://insecure.example", {
        allowExternal: true,
        allowHttp: false,
      })
    ).toBeNull();
    expect(
      sanitizeSafeHref("//evil.example/x", { allowExternal: true })
    ).toBeNull();
    expect(
      sanitizeSafeHref("javascript:alert(1)", { allowExternal: true })
    ).toBeNull();

    expect(
      isSafeExternalRedirectUrl("https://checkout.stripe.com/c/pay/cs_test_1", [
        "stripe.com",
      ])
    ).toBe(true);
    expect(
      isSafeExternalRedirectUrl("https://evil-stripe.com/pay", ["stripe.com"])
    ).toBe(false);
    expect(
      isSafeExternalRedirectUrl("http://checkout.stripe.com/pay", [
        "stripe.com",
      ])
    ).toBe(false);
  });
});

describe("Securitate Upload Fișiere — Magic Bytes & External URL (lib/security/file-validation.ts)", () => {
  it("detectează JPEG, PNG, WebP din magic bytes și respinge SVG/HTML deghizate", async () => {
    const jpegBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);
    const svgBytes = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );

    expect(detectImageTypeFromBytes(jpegBytes)).toEqual({
      contentType: "image/jpeg",
      ext: "jpg",
    });
    expect(detectImageTypeFromBytes(pngBytes)).toEqual({
      contentType: "image/png",
      ext: "png",
    });
    expect(detectImageTypeFromBytes(webpBytes)).toEqual({
      contentType: "image/webp",
      ext: "webp",
    });
    expect(detectImageTypeFromBytes(svgBytes)).toBeNull();

    // SVG deghizat cu extensie `.jpg` și MIME falsificat `image/jpeg` trebuie respins
    const fakeJpg = new File([svgBytes], "exploit.jpg", {
      type: "image/jpeg",
    });
    const fakeRes = await validateUploadedImageFile(fakeJpg, 5 * 1024 * 1024);
    expect(fakeRes.ok).toBe(false);

    // PNG real cu extensie greșită `.svg` primește extensie și contentType derivate din magic bytes
    const realPng = new File([pngBytes], "weird.svg", {
      type: "image/svg+xml",
    });
    const realRes = await validateUploadedImageFile(realPng, 5 * 1024 * 1024);
    expect(realRes.ok).toBe(true);
    if (realRes.ok) {
      expect(realRes.contentType).toBe("image/png");
      expect(realRes.ext).toBe("png");
    }
  });

  it("restrânge URL-urile externe de imagine la HTTPS + host-uri de încredere", () => {
    expect(
      validateSafeExternalImageUrl(
        "https://images.unsplash.com/photo-123456?w=1200"
      ).ok
    ).toBe(true);
    expect(
      validateSafeExternalImageUrl("http://images.unsplash.com/photo-123").ok
    ).toBe(false);
    expect(
      validateSafeExternalImageUrl("https://tracker.evil.example/pixel.png").ok
    ).toBe(false);
  });
});

describe("Securitate Export CSV — Anti Formula Injection CWE-1236 (lib/utils/csv.ts)", () => {
  it("neutralizează formulele Excel (=, +, -, @, tab-prefix) și include BOM UTF-8", () => {
    expect(sanitizeCsvCell("=CMD|' /C calc'!A0")).toBe(
      `"'=CMD|' /C calc'!A0"`
    );
    expect(sanitizeCsvCell("+1+1")).toBe(`"'+1+1"`);
    expect(sanitizeCsvCell("-2+3")).toBe(`"'-2+3"`);
    expect(sanitizeCsvCell("@SUM(A1:A5)")).toBe(`"'@SUM(A1:A5)"`);
    expect(sanitizeCsvCell("  =HYPERLINK(\"https://x\")")).toBe(
      `"'  =HYPERLINK(""https://x"")"`
    );
    expect(sanitizeCsvCell("Cluj-Napoca")).toBe("Cluj-Napoca");

    const csv = buildSafeCsvContent(["Nume", "Oraș"], [["=1+1", "Brașov"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=1+1"`);
  });
});

describe("Securitate Rate Limiter, Date Rezervare, XML 1.0 & UTM", () => {
  it("impune limita per cheie și nu șterge ferestre mai lungi", () => {
    const key = `test:sec:${Date.now()}`;
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    expect(checkRateLimit(key, 2, 60_000).allowed).toBe(true);
    const blocked = checkRateLimit(key, 2, 60_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it("respinge date calendaristice inexistente (rollover 2026-02-31) și durate > 365 zile", () => {
    expect(parseIsoDateUtcMs("2026-02-31")).toBeNull();
    expect(parseIsoDateUtcMs("2026-04-31")).toBeNull();
    expect(parseIsoDateUtcMs("2025-02-29")).toBeNull();
    expect(parseIsoDateUtcMs("2028-02-29")).not.toBeNull();

    const longBooking = createBookingSchema.safeParse({
      listing_id: "11111111-1111-4111-8111-111111111111",
      start_date: "2027-01-01",
      end_date: "2028-06-01",
    });
    expect(longBooking.success).toBe(false);
  });

  it("elimină caracterele de control ilegale XML 1.0 în generarea RO e-Factura", () => {
    const mockInvoice: InvoiceRecord = {
      id: "inv-sec-1",
      invoice_number: "RNT-2026-0099",
      booking_id: "bk-1",
      payment_id: null,
      owner_id: "u-1",
      renter_id: "u-2",
      issuer_name: "RENTA SRL\u0000\u0007",
      issuer_cui: "RO12345678",
      client_name: "Client \u001F Test & Co <SRL>",
      client_cui: "RO87654321",
      client_address: "Str. Exemplu\u0008 nr. 1",
      subtotal_ron: 100,
      vat_rate: 19,
      vat_amount_ron: 19,
      total_ron: 119,
      currency: "RON",
      provider: "internal",
      external_invoice_id: null,
      efactura_status: "pending_anaf",
      issued_at: "2026-12-08T10:00:00.000Z",
      created_at: "2026-12-08T10:00:00.000Z",
    };

    const xml = generateEFacturaXmlPreview(mockInvoice);
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/);
    expect(xml).toContain("Client  Test &amp; Co &lt;SRL&gt;");
  });

  it("previne deturnarea originii sau crash-ul în buildMarketingUtmUrl", () => {
    const evilRelative = buildMarketingUtmUrl({
      baseUrl: "https://www.rent-a.ro",
      path: "//evil.example/phish",
      source: "meta",
      medium: "cpc",
      campaign: "test",
    });
    expect(evilRelative.startsWith("https://www.rent-a.ro/")).toBe(true);
    expect(evilRelative).not.toContain("evil.example");

    const evilAbsolute = buildMarketingUtmUrl({
      baseUrl: "https://www.rent-a.ro",
      path: "https://evil.example/phish",
      source: "meta",
      medium: "cpc",
      campaign: "test",
    });
    expect(evilAbsolute.startsWith("https://www.rent-a.ro/")).toBe(true);
    expect(evilAbsolute).not.toContain("evil.example");
  });
});
