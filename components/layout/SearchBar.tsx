"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

/**
 * Bara Centrală de Căutare (`components/layout/SearchBar.tsx` — Client Component).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Gândește-te la `usePathname()` ca la apelul `request.getRequestURI()` dintr-un
 *   servlet Java / Spring MVC: ne returnează ruta curentă din browser (ex: `"/"`,
 *   `"/catalog"`, `"/obiect/123"`).
 * - De ce se ascunde automat pe Pagina Principală (`"/"`)?
 *   Pagina Principală are deja în secțiunea Hero bara completă de căutare (cu text,
 *   categorii cu iconițe și orașe). Dacă am afișa și bara din Header pe `"/"`,
 *   utilizatorul ar vedea două bare de căutare una sub alta (dublare vizuală).
 *   Prin guard-ul `if (isHomePage) return null;` (echivalentul unui early-return
 *   care nu emite niciun nod DOM), garantăm că **fiecare pagină a aplicației are
 *   exact o singură bară de căutare**: pe `"/"` rămâne doar cea din Hero, iar pe
 *   restul paginilor (`/catalog`, `/obiect/[id]`, `/favorite`, `/profil`, etc.)
 *   rămâne activă această bară din Header.
 * - `useRef<HTMLInputElement>(null)` funcționează ca un pointer direct către
 *   elementul DOM `<input>` din browser.
 * - Prin `useEffect`, atașăm un `EventListener` silențios pe `window` pentru
 *   scurtătura de tastatură `Ctrl + K` (Windows/Linux) sau `⌘ + K` (macOS),
 *   strict atunci când bara este vizibilă (`!isHomePage`).
 * - Atenție la regula React (Rules of Hooks): toate hook-urile (`usePathname`,
 *   `useRef`, `useEffect`) trebuie apelate necondiționat înainte de `if (isHomePage) return null;`.
 */
export function SearchBar() {
  const pathname = usePathname();
  const isHomePage = pathname === "/";
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Pe Pagina Principală (`/`), bara din Header nu este randată,
    // deci nu atașăm listener-ul global de tastatură `Ctrl + K` / `⌘ + K`.
    if (isHomePage) {
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        if (!inputRef.current) {
          return;
        }
        e.preventDefault();
        inputRef.current.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isHomePage]);

  // Early-return: pe Pagina Principală (`/`) nu randăm bara de căutare în Header,
  // deoarece Hero-ul are deja propria bară completă de căutare.
  if (isHomePage) {
    return null;
  }

  return (
    <form
      action="/catalog"
      method="GET"
      className="hidden md:flex items-center w-full max-w-md bg-slate-100/90 hover:bg-slate-100 focus-within:bg-white focus-within:ring-2 focus-within:ring-ochre/20 border border-transparent focus-within:border-ochre rounded-full px-4 py-2 transition-all"
    >
      <svg
        className="w-4 h-4 text-ink-muted shrink-0 mr-2.5"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
      <input
        ref={inputRef}
        type="search"
        name="q"
        placeholder="Caută echipamente, unelte, camere, corturi..."
        aria-label="Caută produse în catalog"
        className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
      />
    </form>
  );
}
