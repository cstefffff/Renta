import {
  Bike,
  Briefcase,
  Camera,
  Car,
  Dumbbell,
  Gamepad2,
  Hammer,
  Home,
  Laptop,
  Music,
  Package,
  PartyPopper,
  Shirt,
  Sparkles,
  Tent,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import type { CategoryIconKey } from "@/lib/constants/categories";

/**
 * ============================================================================
 * RentA (v1.5.0) — Maparea Iconițelor Vectoriale pentru Categorii
 * (`lib/constants/category-icons.ts`)
 * ============================================================================
 *
 * Analogie pentru dezvoltatori C / Java:
 * - Echivalentul unui `Map<CategoryIconKey, LucideIcon>` imutabil (sau al unui
 *   `switch` exhaustiv pe un `enum`) care transformă cheia textuală stocată în
 *   baza de date (`public.platform_categories.icon_key`, ex: `"wrench"`) în
 *   componenta SVG vectorială corespunzătoare din `lucide-react`.
 * - Separăm acest fișier de `lib/constants/categories.ts` pentru a menține
 *   constantele pure (text/slug) decuplate de componentele React `lucide-react`,
 *   astfel încât Server Actions și validările să nu importe biblioteci de UI.
 */
export const CATEGORY_ICON_COMPONENTS: Record<CategoryIconKey, LucideIcon> = {
  wrench: Wrench,
  camera: Camera,
  tent: Tent,
  "party-popper": PartyPopper,
  "gamepad-2": Gamepad2,
  shirt: Shirt,
  bike: Bike,
  package: Package,
  car: Car,
  home: Home,
  music: Music,
  laptop: Laptop,
  hammer: Hammer,
  sparkles: Sparkles,
  dumbbell: Dumbbell,
  briefcase: Briefcase,
};

/**
 * Returnează componenta `LucideIcon` corespunzătoare cheii `iconKey` din DB.
 * Dacă cheia este lipsă sau necunoscută, returnează sigur iconița `Package`
 * (fallback defensiv, fără erori la runtime).
 */
export function getCategoryIconComponent(
  iconKey?: string | null
): LucideIcon {
  if (!iconKey) return Package;
  const normalized = iconKey.trim().toLowerCase() as CategoryIconKey;
  return CATEGORY_ICON_COMPONENTS[normalized] ?? Package;
}
