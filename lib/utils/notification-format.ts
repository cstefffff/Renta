/**
 * Utilitare de formatare pentru afișarea notificărilor în UI (`lib/utils/notification-format.ts`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Acestea sunt funcții pure (`string -> string`), similare metodelor `static`
 *   dintr-o clasă utilitară Java (`NotificationFormatter`).
 * - Nu modifică datele din baza de date; curăță textul doar la randare,
 *   astfel încât și notificările mai vechi (care conțin coduri interne `#REZ-XXXX`
 *   sau termeni tehnici precum `Escrow` / `payout net proprietar`) să fie afișate
 *   într-un limbaj natural și curat pentru utilizator.
 */

/**
 * Curăță titlul unei notificări pentru afișarea în UI:
 * - elimină codurile de rezervare de tip `(#REZ-1234)`, `(REZ-1234)` sau `#REZ-1234`;
 * - înlocuiește `Plată Escrow` / `Escrow` cu `Plată`, evitând dubluri (`Plată Plată`).
 */
export function formatNotificationTitle(title: string): string {
  if (!title) return "";

  return title
    // 1. Eliminăm sufixele/codurile (#REZ-XXXX), (REZ-XXXX) sau #REZ-XXXX
    .replace(/\s*\(#?REZ-\d+\)/gi, "")
    .replace(/\s*#REZ-\d+/gi, "")
    // 2. Înlocuim „Plată Escrow” / „Plată în Escrow” cu „Plată” (păstrând majuscula inițială)
    .replace(/\b(plat[ăa])\s+(?:[îi]n\s+)?escrow\b/gi, "$1")
    // 3. Înlocuim orice apariție rămasă de „Escrow” cu „Plată” / „plată”
    .replace(/\bescrow\b/gi, (match) =>
      match[0] === match[0].toUpperCase() ? "Plată" : "plată"
    )
    // 4. Evităm dubluri accidentale de tip „Plată Plată”
    .replace(/\b(plat[ăa])\s+plat[ăa]\b/gi, "$1")
    // 5. Curățăm spațiile multiple și capetele
    .replace(/\s{2,}/g, " ")
    .trim();
}

/**
 * Curăță corpul (descrierea) unei notificări pentru afișarea în UI:
 * - înlocuiește „payout net proprietar” (sau „payout net”) cu „încasare netă”;
 * - înlocuiește „Escrow” cu „protejată” (ex: „plată Escrow” -> „plată protejată”),
 *   respectând contextul natural în limba română.
 */
export function formatNotificationBody(body: string): string {
  if (!body) return "";

  return body
    // 1. Înlocuim „payout net proprietar” / „payout net” cu „încasare netă”
    .replace(/\bpayout\s+net(?:\s+proprietar)?\b/gi, (match) =>
      match[0] === match[0].toUpperCase() ? "Încasare netă" : "încasare netă"
    )
    // 2. Contexte specifice cu prepoziții / substantive masculine pentru a suna natural
    .replace(/\b[îi]n\s+escrow\b/gi, (match) =>
      match[0] === match[0].toUpperCase() ? "În siguranță" : "în siguranță"
    )
    .replace(/\b(cont(?:ul)?)\s+escrow\b/gi, "$1 protejat")
    // 3. Înlocuim orice altă apariție a lui „Escrow” cu „protejată” (ex: „plată Escrow” -> „plată protejată”)
    .replace(/\bescrow\b/gi, "protejată")
    // 4. Curățăm spațiile multiple și capetele
    .replace(/\s{2,}/g, " ")
    .trim();
}
