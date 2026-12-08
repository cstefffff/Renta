/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Rate Limiter Sliding-Window In-Memory
 * (`lib/security/rate-limit.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - În Java (Spring Boot / Resilience4j / Bucket4j), folosești un `ConcurrentHashMap<String, Deque<Long>>`
 *   pentru a limita numărul de apeluri pe minut de la același utilizator/IP.
 * - În Node.js (care rulează pe un singur fir de execuție — Event Loop), un `Map<string, number[]>`
 *   este nativ thread-safe între operații sincrone.
 * - Acest utilitar protejează Server Actions critice (autentificare, creare anunț,
 *   trimitere cerere de rezervare, adăugare recenzie) împotriva abuzului / spam-ului.
 */

interface RateLimitEntry {
  timestamps: number[];
  windowMs: number;
}

const store = new Map<string, RateLimitEntry>();
let lastCleanupMs = Date.now();
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // Curățare memorie la fiecare 5 minute
const MAX_STORE_SIZE = 10_000; // Plafon anti-exhaustion memorie pe atacuri cu chei random

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

function purgeExpiredEntries(now: number): void {
  for (const [k, entry] of store.entries()) {
    const active = entry.timestamps.filter((t) => now - t < entry.windowMs);
    if (active.length === 0) {
      store.delete(k);
    } else {
      entry.timestamps = active;
    }
  }
}

/**
 * Verifică și înregistrează o acțiune în fereastra de timp `[now - windowMs, now]`.
 *
 * @param key Identificator unic al acțiunii și apelantului (ex: `booking:create:${userId}`)
 * @param limit Numărul maxim de apeluri permise în fereastra de timp
 * @param windowMs Durata ferestrei în milisecunde (ex: 60_000 pt. 1 minut)
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const safeWindowMs = Math.max(1_000, windowMs);

  // Curățare periodică folosind fereastra proprie fiecărei chei (`entry.windowMs`),
  // evitând ștergerea prematură a ferestrelor lungi (OTP/KYB) de către cele scurte (login).
  if (now - lastCleanupMs > CLEANUP_INTERVAL_MS || store.size >= MAX_STORE_SIZE) {
    lastCleanupMs = now;
    purgeExpiredEntries(now);

    // Dacă store-ul depășește în continuare plafonul, evacuăm cele mai vechi chei (FIFO)
    if (store.size >= MAX_STORE_SIZE) {
      const toEvict = store.size - Math.floor(MAX_STORE_SIZE * 0.8);
      let evicted = 0;
      for (const oldestKey of store.keys()) {
        if (evicted >= toEvict) break;
        store.delete(oldestKey);
        evicted += 1;
      }
    }
  }

  const existing = store.get(key);
  const windowStart = now - safeWindowMs;
  const activeTimestamps = existing
    ? existing.timestamps.filter((t) => t > windowStart)
    : [];

  if (activeTimestamps.length >= limit) {
    const oldestInWindow = activeTimestamps[0] ?? now;
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((oldestInWindow + safeWindowMs - now) / 1000)
    );
    store.set(key, { timestamps: activeTimestamps, windowMs: safeWindowMs });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  activeTimestamps.push(now);
  store.set(key, { timestamps: activeTimestamps, windowMs: safeWindowMs });

  return {
    allowed: true,
    remaining: Math.max(0, limit - activeTimestamps.length),
    retryAfterSeconds: 0,
  };
}
