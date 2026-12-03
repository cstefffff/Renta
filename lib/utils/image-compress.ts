/**
 * ============================================================================
 * RentA — Validare și Compresie Client-Side a Fotografiilor (`image-compress.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Vercel (unde rulează aplicația în producție) impune o limită strictă de
 *   4.5 MB pe întregul corp al unui request HTTP (FormData + toate fișierele).
 * - Fotografiile moderne de pe telefon au frecvent 3–5 MB fiecare; 4 fotografii
 *   necomprimate ar depăși instant limita și ar produce eroare 413 / 500.
 * - Acest modul rulează EXCLUSIV în browser (folosește HTMLCanvasElement și
 *   Image API) pentru:
 *   1. Validarea formatelor web acceptate (JPG, PNG, WEBP) și respingerea
 *      prietenoasă a formatului `.HEIC` / `.HEIF` (nativ iPhone, nesuportat
 *      în Chrome/Edge).
 *   2. Redimensionarea automată la maximum 1600px pe latura mare și compresia
 *      în JPEG (calitate 0.82) pentru orice imagine > 600 KB sau > 1600px.
 *   3. Fallback sigur: dacă browserul nu poate decoda sau comprima o imagine,
 *      se păstrează fișierul original fără a bloca utilizatorul.
 */

export const MAX_LISTING_IMAGES = 8;
export const MAX_IMAGE_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB per fișier
export const COMPRESS_THRESHOLD_BYTES = 600 * 1024; // 600 KB
export const MAX_IMAGE_DIMENSION_PX = 1600;
export const JPEG_QUALITY = 0.82;

export const ACCEPTED_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const ACCEPTED_IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
] as const;

export const HEIC_ERROR_MESSAGE =
  "Formatul .HEIC nu este suportat în browser. Te rugăm să alegi fotografii JPG, PNG sau WEBP.";

export interface ImageValidationResult {
  validFiles: File[];
  error: string | null;
}

/**
 * Formatează dimensiunea unui fișier (în octeți) într-un text lizibil (KB / MB).
 */
export function formatFileSize(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function isHeicFile(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const lowerType = file.type.toLowerCase();

  return (
    lowerName.endsWith(".heic") ||
    lowerName.endsWith(".heif") ||
    lowerType === "image/heic" ||
    lowerType === "image/heif" ||
    lowerType === "image/heic-sequence" ||
    lowerType === "image/heif-sequence"
  );
}

function isSupportedWebImage(file: File): boolean {
  const lowerName = file.name.toLowerCase();
  const lowerType = file.type.toLowerCase();

  const hasAcceptedMime = (
    ACCEPTED_IMAGE_MIME_TYPES as readonly string[]
  ).includes(lowerType);
  const hasAcceptedExt = ACCEPTED_IMAGE_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );

  // Dacă browserul a raportat un MIME type, trebuie să fie unul dintre cele acceptate.
  // Dacă MIME type-ul lipsește (unele sisteme Windows), ne bazăm pe extensia fișierului.
  if (lowerType.length > 0) {
    return hasAcceptedMime;
  }
  return hasAcceptedExt;
}

/**
 * Validează lista de fișiere selectate de utilizator înainte de a fi păstrate
 * în starea formularului sau trimise către server.
 */
export function validateImageFiles(
  files: File[],
  maxFiles: number = MAX_LISTING_IMAGES
): ImageValidationResult {
  if (files.length === 0) {
    return { validFiles: [], error: null };
  }

  const limitedFiles = files.slice(0, maxFiles);

  for (const file of limitedFiles) {
    if (isHeicFile(file)) {
      return {
        validFiles: [],
        error: HEIC_ERROR_MESSAGE,
      };
    }

    if (!isSupportedWebImage(file)) {
      return {
        validFiles: [],
        error: `Fișierul "${file.name}" nu are un format suportat. Te rugăm să alegi fotografii JPG, PNG sau WEBP.`,
      };
    }

    if (file.size > MAX_IMAGE_FILE_SIZE_BYTES) {
      return {
        validFiles: [],
        error: `Fotografia "${file.name}" (${formatFileSize(file.size)}) depășește limita maximă de 5 MB per fișier.`,
      };
    }
  }

  return { validFiles: limitedFiles, error: null };
}

/**
 * Încarcă un obiect `File` într-un `HTMLImageElement` pentru a-i citi dimensiunile
 * naturale și a-l putea desena pe un `<canvas>`.
 */
function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      // Eliberăm memoria alocată de URL-ul temporar (echivalent free() în C)
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Nu s-a putut decoda imaginea "${file.name}".`));
    };

    img.src = objectUrl;
  });
}

/**
 * Transformă conținutul unui `<canvas>` într-un obiect `Blob` JPEG.
 */
function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
  });
}

/**
 * Construiește un nume de fișier cu extensia `.jpg` păstrând numele de bază.
 */
function buildJpegFileName(originalName: string): string {
  const dotIndex = originalName.lastIndexOf(".");
  const baseName = dotIndex > 0 ? originalName.slice(0, dotIndex) : originalName;
  return `${baseName}.jpg`;
}

/**
 * Redimensionează și comprimă o singură imagine în browser folosind Canvas.
 * - Dacă imaginea are <= 600 KB ȘI ambele laturi <= 1600px, este returnată neschimbată.
 * - Altfel, este scalată proporțional la max 1600px și re-encodată ca JPEG (0.82).
 * - În caz de orice eroare, returnează fișierul original (fallback sigur).
 */
export async function compressImageFile(file: File): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  try {
    const img = await loadImageFromFile(file);
    const naturalWidth = img.naturalWidth;
    const naturalHeight = img.naturalHeight;

    if (naturalWidth <= 0 || naturalHeight <= 0) {
      return file;
    }

    const maxSide = Math.max(naturalWidth, naturalHeight);
    const needsResize = maxSide > MAX_IMAGE_DIMENSION_PX;
    const needsCompress = file.size > COMPRESS_THRESHOLD_BYTES;

    if (!needsResize && !needsCompress) {
      return file;
    }

    let targetWidth = naturalWidth;
    let targetHeight = naturalHeight;

    if (needsResize) {
      const ratio = MAX_IMAGE_DIMENSION_PX / maxSide;
      targetWidth = Math.max(1, Math.round(naturalWidth * ratio));
      targetHeight = Math.max(1, Math.round(naturalHeight * ratio));
    }

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return file;
    }

    // Fundal alb pentru a evita marginile negre la conversia PNG transparent -> JPEG
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const compressedBlob = await canvasToJpegBlob(canvas, JPEG_QUALITY);
    if (!compressedBlob || compressedBlob.size === 0) {
      return file;
    }

    // Dacă imaginea nu a fost redimensionată și varianta JPEG a ieșit mai mare,
    // păstrăm originalul pentru a nu irosi bandă.
    if (!needsResize && compressedBlob.size >= file.size) {
      return file;
    }

    return new File([compressedBlob], buildJpegFileName(file.name), {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    // Fallback sigur: nu blocăm publicarea dacă browserul nu poate procesa imaginea
    return file;
  }
}

/**
 * Comprimă secvențial un array de fotografii pentru a menține consumul de memorie
 * scăzut pe dispozitive mobile.
 */
export async function compressImageFiles(files: File[]): Promise<File[]> {
  const result: File[] = [];
  for (const file of files) {
    const compressed = await compressImageFile(file);
    result.push(compressed);
  }
  return result;
}
