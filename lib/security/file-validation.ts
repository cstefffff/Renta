/**
 * ============================================================================
 * RentA — Validare Server-Side Fișiere Imagine prin Magic Bytes & URL-uri Sigure
 * (`lib/security/file-validation.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Validarea client-side (extensie / `file.type`) poate fi ocolită trivial de un
 *   atacator care apelează direct endpoint-ul Server Action cu un fișier `.svg`
 *   (ce conține `<script>`), `.html` sau `.js` deghizat în `image/jpeg`.
 * - Acest modul inspectează efectiv primii octeți binari ai fișierului (**magic bytes**,
 *   exact cum face utilitarul UNIX `file` sau `Files.probeContentType` binar):
 *     * JPEG: `FF D8 FF`
 *     * PNG:  `89 50 4E 47 0D 0A 1A 0A`
 *     * WebP: `52 49 46 46` ("RIFF") la offset 0..3 + `57 45 42 50` ("WEBP") la offset 8..11
 * - Atât `contentType`, cât și extensia finală (`.jpg`, `.png`, `.webp`) sunt
 *   derivate EXCLUSIV din magic bytes, ignorând complet `file.type` și `file.name`.
 */

export interface ValidatedImageResult {
  ok: true;
  buffer: Buffer;
  contentType: "image/jpeg" | "image/png" | "image/webp";
  ext: "jpg" | "png" | "webp";
}

export interface InvalidImageResult {
  ok: false;
  error: string;
}

export type ImageValidationOutcome = ValidatedImageResult | InvalidImageResult;

/**
 * Detectează tipul real de imagine din primii octeți binari (magic bytes).
 * Respinge categoric SVG, HTML, XML, GIF, HEIC, PDF sau fișiere binare arbitrare.
 */
export function detectImageTypeFromBytes(
  bytes: Uint8Array
): { contentType: "image/jpeg" | "image/png" | "image/webp"; ext: "jpg" | "png" | "webp" } | null {
  if (bytes.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: "image/jpeg", ext: "jpg" };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: "image/png", ext: "png" };
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: "image/webp", ext: "webp" };
  }

  return null;
}

/**
 * Validează complet pe server un `File` încărcat printr-un formular `FormData`:
 * verifică dimensiunea maximă și conținutul binar real (magic bytes).
 */
export async function validateUploadedImageFile(
  file: File,
  maxBytes: number
): Promise<ImageValidationOutcome> {
  if (!file || typeof file.size !== "number" || file.size <= 0) {
    return { ok: false, error: "Fișierul selectat este gol sau invalid." };
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    return {
      ok: false,
      error: `Imaginea depășește limita maximă permisă de ${maxMb} MB.`,
    };
  }

  const arrayBuffer = await file.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const detected = detectImageTypeFromBytes(bytes);

  if (!detected) {
    return {
      ok: false,
      error:
        "Format de imagine neacceptat sau invalid. Sunt permise exclusiv fotografii reale JPG, PNG sau WebP.",
    };
  }

  return {
    ok: true,
    buffer: Buffer.from(arrayBuffer),
    contentType: detected.contentType,
    ext: detected.ext,
  };
}

/**
 * Validează un URL extern de imagine (`image_url`) — permite exclusiv HTTPS
 * de pe host-uri de încredere (proiectul Supabase propriu RentA sau Unsplash),
 * prevenind tracking beacons, mixed content HTTP și abuz `/_next/image`.
 */
export function validateSafeExternalImageUrl(
  rawUrl: string
): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "URL-ul imaginii este gol." };
  }
  if (trimmed.length > 500 || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return { ok: false, error: "URL-ul imaginii este prea lung sau invalid." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: "URL-ul imaginii nu are un format valid." };
  }

  if (parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "URL-ul imaginii trebuie să folosească protocolul securizat HTTPS.",
    };
  }

  const allowedHosts = new Set<string>([
    "images.unsplash.com",
    "plus.unsplash.com",
  ]);
  const supabaseEnvUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (supabaseEnvUrl) {
    try {
      allowedHosts.add(new URL(supabaseEnvUrl).hostname.toLowerCase());
    } catch {
      // ignorăm env malformat
    }
  }

  if (!allowedHosts.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      error:
        "Sunt permise doar fotografii încărcate direct sau găzduite pe domenii verificate.",
    };
  }

  return { ok: true, url: parsed.toString() };
}
