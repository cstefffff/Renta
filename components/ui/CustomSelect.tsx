"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown } from "lucide-react";

/**
 * Opțiune individuală pentru componenta reutilizabilă `CustomSelect`.
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Echivalentul unui `record SelectOption(String value, String label, ReactNode icon)`
 *   folosit pentru a popula un meniu derulant custom, fără `<select>` nativ de browser.
 */
export interface CustomSelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
}

export interface CustomSelectProps {
  /** ID HTML atașat butonului trigger, astfel încât `<label htmlFor={id}>` să funcționeze nativ. */
  id?: string;
  /** Numele câmpului trimis în `FormData` prin `<input type="hidden" name={name} />`. */
  name: string;
  /** Valoarea controlată extern (opțional — dacă lipsește, componenta își gestionează singură starea). */
  value?: string;
  /** Valoarea inițială pentru modul necontrolat (similar cu `defaultValue` pe `<select>` nativ). */
  defaultValue?: string;
  /** Callback apelat la schimbarea selecției. */
  onChange?: (value: string) => void;
  /** Lista de opțiuni afișate în panoul dropdown. */
  options: readonly CustomSelectOption[];
  /** Text afișat când nu există nicio opțiune selectată. */
  placeholder?: string;
  /**
   * Alinierea orizontală a panoului dropdown față de butonul trigger:
   * - `"left"` (implicit): ancorat la marginea stângă;
   * - `"right"`: ancorat la marginea dreaptă (previne ieșirea din viewport pe coloana dreaptă din grid-uri 2-col pe mobil).
   */
  align?: "left" | "right";
  /**
   * Forțează deschiderea panoului în sus (util în partea de jos a paginii,
   * deasupra `MobileBottomNav`). Dacă nu este setat, componenta detectează automat
   * dacă lipsește spațiul dedesubt și deschide în sus.
   */
  openUpward?: boolean;
  /** Dezactivează interacțiunea cu dropdown-ul. */
  disabled?: boolean;
}

/**
 * Componentă dropdown custom RentA (`components/ui/CustomSelect.tsx`) — Client Component.
 *
 * Respectă 100% limbajul vizual al `HeroCategorySelect` și `HeroCitySelect`
 * (buton alb rotunjit `rounded-xl`, panou `rounded-2xl` cu `shadow-xl`,
 * selecție evidențiată în `bg-ochre-light/70 text-ochre` + iconiță `Check`).
 *
 * Explicație pentru dezvoltatori C / Java:
 * - Suportă ambele moduri de lucru din React:
 *   1. Necontrolat (`defaultValue`): starea trăiește în `internalValue` (câmp privat al componentei).
 *   2. Controlat (`value` + `onChange`): starea trăiește în părinte și este pasată prin Props.
 * - Include un `<input type="hidden">` sincronizat cu valoarea curentă, astfel încât
 *   orice `<form>` HTML clasic (și `new FormData(form)`) să primească automat valoarea
 *   selectată fără cod suplimentar în formular.
 */
export function CustomSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  options,
  placeholder = "Selectează...",
  align = "left",
  openUpward = false,
  disabled = false,
}: CustomSelectProps) {
  const isControlled = value !== undefined;
  const [internalValue, setInternalValue] = useState<string>(
    defaultValue ?? options[0]?.value ?? ""
  );
  const [isOpen, setIsOpen] = useState(false);
  const [autoUpward, setAutoUpward] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentValue = isControlled ? value : internalValue;
  const selectedOption = options.find((opt) => opt.value === currentValue);
  const shouldOpenUpward = openUpward || autoUpward;

  useEffect(() => {
    if (!isOpen) return;

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  function handleToggle() {
    if (disabled) return;

    if (!isOpen && !openUpward && containerRef.current) {
      // Măsurăm spațiul liber rămas sub buton; dacă este mai mic de ~260px
      // (inclusiv zona barei mobile de jos), deschidem panoul automat în sus.
      const rect = containerRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const spaceAbove = rect.top;
      setAutoUpward(spaceBelow < 260 && spaceAbove > spaceBelow);
    }

    setIsOpen((prev) => !prev);
  }

  function handleSelect(nextValue: string) {
    if (!isControlled) {
      setInternalValue(nextValue);
    }
    onChange?.(nextValue);
    setIsOpen(false);
  }

  return (
    <div ref={containerRef} className="relative">
      {/* Câmp ascuns inclus automat în FormData la submit-ul formularului */}
      <input type="hidden" name={name} value={currentValue} />

      <button
        id={id}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={handleToggle}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-white px-3 py-2 text-base sm:text-sm text-ink hover:border-slate-300 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${
          isOpen
            ? "border-ochre ring-2 ring-ochre/15"
            : "border-slate-200"
        }`}
      >
        <span className="flex items-center gap-2 min-w-0">
          {selectedOption?.icon && (
            <span
              className="text-ochre shrink-0 flex items-center justify-center"
              aria-hidden="true"
            >
              {selectedOption.icon}
            </span>
          )}
          <span
            className={`truncate ${
              selectedOption ? "font-medium text-ink" : "text-slate-400"
            }`}
          >
            {selectedOption ? selectedOption.label : placeholder}
          </span>
        </span>

        <ChevronDown
          className={`w-4 h-4 text-ink-muted shrink-0 transition-transform duration-200 ${
            isOpen ? "rotate-180 text-ochre" : ""
          }`}
          strokeWidth={1.8}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          role="listbox"
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } ${
            shouldOpenUpward ? "bottom-full mb-1.5" : "top-full mt-1.5"
          } min-w-full w-max max-w-[calc(100vw-2.5rem)] rounded-2xl bg-white border border-slate-200/90 shadow-xl ring-1 ring-slate-900/5 py-1.5 z-50 max-h-60 overflow-y-auto no-scrollbar`}
        >
          {options.map((option) => {
            const isSelected = option.value === currentValue;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => handleSelect(option.value)}
                className={`group w-full min-h-[40px] px-3 py-2 text-sm text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-ochre-light/70 text-ochre font-semibold"
                    : "text-ink hover:bg-slate-50 font-medium"
                }`}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {option.icon && (
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? "bg-ochre text-white shadow-2xs"
                          : "bg-slate-100 text-slate-600 group-hover:bg-ochre-light group-hover:text-ochre"
                      }`}
                      aria-hidden="true"
                    >
                      {option.icon}
                    </span>
                  )}
                  <span className="truncate">{option.label}</span>
                </span>

                {isSelected && (
                  <Check
                    className="w-4 h-4 text-ochre shrink-0"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  />
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
