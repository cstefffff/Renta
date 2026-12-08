/**
 * ============================================================================
 * RentA — Export CSV Sigur (Anti CSV Formula Injection — CWE-1236)
 * (`lib/utils/csv.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Când un administrator descarcă un raport CSV (utilizatori, anunțuri,
 *   audiență marketing, facturi) și îl deschide în Microsoft Excel / LibreOffice,
 *   celulele care încep cu `=`, `+`, `-`, `@`, `\t` sau `\r` sunt interpretate
 *   ca formule executabile (CSV Formula Injection).
 * - `sanitizeCsvCell` neutralizează orice astfel de valoare prefixând-o cu
 *   un apostrof (`'`), apoi o încadrează conform RFC 4180 (`"..."`, dublând
 *   ghilimelele interne).
 */

const FORMULA_TRIGGER_REGEX = /^[ \t\r\n]*[=+\-@]|^[\t\r]/;

/**
 * Formatează și neutralizează o celulă pentru export CSV sigur în Excel.
 */
export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let str = String(value);

  // Neutralizăm declanșatorii de formule (inclusiv precedați de spații/tab-uri)
  if (FORMULA_TRIGGER_REGEX.test(str)) {
    str = `'${str}`;
  }

  const escaped = str.replace(/"/g, '""');
  return /[",\n\r;']/.test(str) ? `"${escaped}"` : escaped;
}

/**
 * Generează conținutul CSV (cu BOM UTF-8 pentru diacritice românești în Excel).
 */
export function buildSafeCsvContent(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): string {
  const headerLine = headers.map(sanitizeCsvCell).join(",");
  const dataLines = rows.map((row) => row.map(sanitizeCsvCell).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}`;
}

/**
 * Descarcă în browser un fișier `.csv` protejat anti CSV Formula Injection.
 */
export function exportRowsToCsv(
  filename: string,
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>
): void {
  const csvContent = buildSafeCsvContent(headers, rows);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
