"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Banknote,
  ImagePlus,
  Loader2,
  Package,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { LISTING_CATEGORIES } from "@/lib/constants/categories";
import { getCategoryIconComponent } from "@/lib/constants/category-icons";
import {
  CustomSelect,
  type CustomSelectOption,
} from "@/components/ui/CustomSelect";
import {
  RENTA_CITIES,
  type ListingWithDetails,
  type PlatformCategory,
  type PlatformCity,
} from "@/lib/types/database";
import {
  compressImageFiles,
  formatFileSize,
  MAX_LISTING_IMAGES,
  validateImageFiles,
} from "@/lib/utils/image-compress";
import {
  createListingAction,
  updateListingAction,
} from "@/app/actions/listings";

/**
 * Formularul Unificat de Creare / Editare Anunț (`ListingForm.tsx`) — Client Component.
 *
 * Explicație pentru dezvoltatori C / Java:
 * Această componentă gestionează ambele fluxuri CRUD (`mode = "create"` și `mode = "edit"`):
 * - În modul `"create"`, construiește un obiect `FormData` din elementul `<form>` și apelează
 *   Server Action-ul `createListingAction(formData)`.
 * - În modul `"edit"`, pre-populează câmpurile cu datele din `initialListing`, atașează
 *   ID-urile imaginilor marcate pentru ștergere (`remove_image_ids`) și apelează
 *   `updateListingAction(initialListing.id, formData)`.
 *
 * Stările locale (`useState`) funcționează similar câmpurilor private dintr-o clasă Java,
 * dar modificarea lor declanșează automat re-randarea interfeței React.
 */
interface ListingFormProps {
  defaultCity?: string;
  mode?: "create" | "edit";
  initialListing?: ListingWithDetails;
  /** Categorii active din DB (`getActiveTaxonomy()`), cu fallback la `LISTING_CATEGORIES`. */
  categories?: readonly (Pick<PlatformCategory, "slug" | "code" | "label"> & {
    icon_key?: string | null;
  })[];
  /** Orașe active din DB (`getActiveTaxonomy()`), cu fallback la `RENTA_CITIES`. */
  cities?: readonly (string | Pick<PlatformCity, "name">)[];
  /** Numărul maxim de fotografii per anunț din `platform_settings` (default `MAX_LISTING_IMAGES`). */
  maxImages?: number;
  /** Plafonul maxim al garanției returnabile în RON din `platform_settings` (default `50000`). */
  maxDepositRon?: number;
}

const INPUT_CLASS =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-ink placeholder:text-slate-400 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all";

const LABEL_CLASS = "block font-sans text-xs font-semibold text-ink";

const SECTION_CARD_CLASS =
  "rounded-2xl bg-white border border-slate-200/80 p-3.5 sm:p-4 shadow-2xs space-y-3";

const STATUS_OPTIONS: readonly CustomSelectOption[] = [
  { value: "available", label: "Disponibil" },
  { value: "unavailable", label: "Pe pauză" },
  { value: "archived", label: "Arhivat" },
];

const CANCELLATION_POLICY_OPTIONS: readonly CustomSelectOption[] = [
  { value: "flexible", label: "Flexibilă (24h)" },
  { value: "moderate", label: "Moderată (48h)" },
  { value: "strict", label: "Strictă (7 zile)" },
];

export function ListingForm({
  defaultCity = "București",
  mode = "create",
  initialListing,
  categories,
  cities,
  maxImages = MAX_LISTING_IMAGES,
  maxDepositRon = 50000,
}: ListingFormProps) {
  const router = useRouter();
  const isEdit = mode === "edit" && Boolean(initialListing);

  const effectiveMaxImages =
    Number.isFinite(maxImages) && maxImages >= 1
      ? Math.round(maxImages)
      : MAX_LISTING_IMAGES;
  const effectiveMaxDepositRon =
    Number.isFinite(maxDepositRon) && maxDepositRon >= 0
      ? maxDepositRon
      : 50000;

  const baseCategories =
    categories && categories.length > 0 ? categories : LISTING_CATEGORIES;
  const categoryOptions =
    initialListing?.category &&
    !baseCategories.some((c) => c.slug === initialListing.category)
      ? [
          ...baseCategories,
          {
            slug: initialListing.category,
            code: "",
            label: initialListing.category,
            icon_key: null,
          },
        ]
      : baseCategories;

  const categorySelectOptions: readonly CustomSelectOption[] = useMemo(
    () =>
      categoryOptions.map((cat) => {
        const fallbackIconKey = LISTING_CATEGORIES.find(
          (item) => item.slug === cat.slug
        )?.icon_key;
        const Icon = getCategoryIconComponent(cat.icon_key ?? fallbackIconKey);
        return {
          value: cat.slug,
          label: cat.label,
          icon: <Icon className="w-3.5 h-3.5" strokeWidth={1.8} />,
        };
      }),
    [categoryOptions]
  );

  const baseCities: readonly string[] =
    cities && cities.length > 0
      ? cities.map((c) => (typeof c === "string" ? c : c.name))
      : RENTA_CITIES;
  const selectedInitialCity = initialListing?.city ?? defaultCity;
  const cityOptions =
    selectedInitialCity && !baseCities.includes(selectedInitialCity)
      ? [...baseCities, selectedInitialCity]
      : baseCities;

  const citySelectOptions: readonly CustomSelectOption[] = useMemo(
    () => cityOptions.map((city) => ({ value: city, label: city })),
    [cityOptions]
  );

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);

  const existingImages = [...(initialListing?.images ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  );
  const remainingExistingCount = existingImages.filter(
    (img) => !removedImageIds.includes(img.id)
  ).length;
  const maxNewImages = Math.max(0, effectiveMaxImages - remainingExistingCount);

  function toggleRemoveImage(imgId: string) {
    setImageError(null);
    setRemovedImageIds((prev) =>
      prev.includes(imgId)
        ? prev.filter((id) => id !== imgId)
        : [...prev, imgId]
    );
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    setImageError(null);

    if (!files || files.length === 0) {
      setSelectedFiles([]);
      return;
    }

    if (maxNewImages === 0) {
      event.target.value = "";
      setSelectedFiles([]);
      setImageError(
        `Ai atins deja limita maximă de ${effectiveMaxImages} fotografii. Șterge o fotografie existentă pentru a adăuga altele noi.`
      );
      return;
    }

    const validation = validateImageFiles(Array.from(files), maxNewImages);

    if (validation.error) {
      // Resetăm input-ul HTML ca fișierele invalide (ex: .HEIC sau > 5 MB)
      // să nu rămână atașate și să nu ajungă niciodată la server.
      event.target.value = "";
      setSelectedFiles([]);
      setImageError(validation.error);
      return;
    }

    setSelectedFiles(validation.validFiles);
  }

  function handleRemoveSelectedFile(indexToRemove: number) {
    setSelectedFiles((prev) => {
      const next = prev.filter((_, idx) => idx !== indexToRemove);
      if (next.length === 0 && fileInputRef.current) {
        fileInputRef.current.value = "";
      }
      return next;
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    // Dacă există o eroare de validare pe fotografii (ex: .HEIC), oprim trimiterea
    if (imageError) {
      return;
    }

    // Verificăm limita totală (poze existente păstrate + poze noi selectate)
    if (remainingExistingCount + selectedFiles.length > effectiveMaxImages) {
      setImageError(
        `Poți avea cel mult ${effectiveMaxImages} fotografii per anunț. Elimină din fotografiile selectate sau șterge din cele curente.`
      );
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    const formData = new FormData(event.currentTarget);

    // Înlocuim fișierele brute din input cu varianta validată și comprimată
    // (max 1600px, JPEG 0.82) pentru a rămâne mult sub limita de 4.5 MB a Vercel.
    formData.delete("images");
    if (selectedFiles.length > 0) {
      const compressedFiles = await compressImageFiles(selectedFiles);
      for (const file of compressedFiles) {
        formData.append("images", file);
      }
    }

    // În modul editare, atașăm ID-urile imaginilor marcate pentru ștergere
    if (isEdit) {
      formData.delete("remove_image_ids");
      for (const id of removedImageIds) {
        formData.append("remove_image_ids", id);
      }
    }

    try {
      const result =
        isEdit && initialListing
          ? await updateListingAction(initialListing.id, formData)
          : await createListingAction(formData);

      if (result && !result.success) {
        setErrorMsg(result.error || "Te rugăm să verifici câmpurile completate.");
      } else {
        router.push("/listarile-mele");
        router.refresh();
      }
    } catch {
      setErrorMsg("A apărut o eroare la salvarea anunțului. Încearcă din nou.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-800"
        >
          <AlertCircle
            className="w-4 h-4 shrink-0 mt-0.5 text-red-600"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Card 1: Fotografii (prima secțiune a formularului pentru upload rapid) */}
      <section className={SECTION_CARD_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-ochre-light text-ochre flex items-center justify-center shrink-0">
              <ImagePlus
                className="w-4 h-4"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <h2 className="font-display text-sm font-bold text-ink truncate">
              Fotografii
            </h2>
          </div>
          <span className="text-[11px] text-ink-muted shrink-0">
            JPG, PNG, WEBP · max {effectiveMaxImages}
          </span>
        </div>

        {/* În modul editare: grid compact de imagini existente */}
        {isEdit && existingImages.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-ink-muted">
              Fotografii curente
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
              {existingImages.map((img, idx) => {
                const isMarked = removedImageIds.includes(img.id);
                return (
                  <div
                    key={img.id}
                    className={`relative aspect-square rounded-xl overflow-hidden border bg-slate-100 transition-all ${
                      isMarked
                        ? "border-red-300 opacity-55"
                        : "border-slate-200/80"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.url}
                      alt={`Fotografie ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />

                    {/* Etichetă Copertă pe prima imagine */}
                    {idx === 0 && !isMarked && (
                      <span className="absolute bottom-1.5 left-1.5 rounded-full bg-ink/80 backdrop-blur-xs px-2 py-0.5 text-[10px] font-semibold text-white">
                        Copertă
                      </span>
                    )}

                    {/* Indicator dacă este marcată pentru ștergere */}
                    {isMarked && (
                      <div className="absolute inset-0 bg-red-950/40 flex items-center justify-center p-1.5">
                        <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white text-center">
                          Va fi ștearsă
                        </span>
                      </div>
                    )}

                    {/* Buton rotund discret de ștergere / anulare ștergere */}
                    <button
                      type="button"
                      onClick={() => toggleRemoveImage(img.id)}
                      aria-label={
                        isMarked
                          ? `Păstrează fotografia ${idx + 1}`
                          : `Șterge fotografia ${idx + 1}`
                      }
                      title={isMarked ? "Anulează ștergerea" : "Șterge fotografia"}
                      className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center shadow-sm transition-colors cursor-pointer ${
                        isMarked
                          ? "bg-white text-ink hover:bg-slate-100"
                          : "bg-ink/75 text-white hover:bg-red-600"
                      }`}
                    >
                      {isMarked ? (
                        <RotateCcw
                          className="w-3 h-3"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      ) : (
                        <X
                          className="w-3 h-3"
                          strokeWidth={1.8}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Zonă compactă orizontală de upload */}
        <div className="space-y-2">
          <label
            htmlFor="images"
            className="flex items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-slate-200 hover:border-ochre/50 bg-slate-50/70 px-3 py-3 cursor-pointer transition-colors"
          >
            <div className="w-8 h-8 rounded-full bg-white border border-slate-200/80 text-ochre flex items-center justify-center shadow-2xs shrink-0">
              <Upload
                className="w-3.5 h-3.5"
                strokeWidth={1.8}
                aria-hidden="true"
              />
            </div>
            <div className="text-left min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-ink leading-tight">
                {isEdit
                  ? "Adaugă fotografii noi"
                  : "Încarcă fotografii din dispozitiv"}
              </p>
              <p className="text-[11px] text-ink-muted leading-tight mt-0.5">
                Până la {effectiveMaxImages} imagini, max 5 MB fiecare
              </p>
            </div>
            <input
              ref={fileInputRef}
              id="images"
              name="images"
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              multiple
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          {imageError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
            >
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 text-red-600"
                strokeWidth={1.8}
                aria-hidden="true"
              />
              <span>{imageError}</span>
            </div>
          )}

          {selectedFiles.length > 0 && (
            <div className="rounded-xl border border-ochre/25 bg-ochre-light/50 px-3 py-2 space-y-1">
              <p className="text-xs font-semibold text-ochre">
                Fișiere selectate ({selectedFiles.length})
              </p>
              <ul className="space-y-1 text-xs text-ink-muted">
                {selectedFiles.map((file, idx) => (
                  <li
                    key={`${file.name}-${file.lastModified}-${idx}`}
                    className="flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      {file.name} ({formatFileSize(file.size)})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSelectedFile(idx)}
                      aria-label={`Elimină ${file.name}`}
                      className="shrink-0 p-0.5 rounded-md text-ink-muted hover:text-red-600 hover:bg-white/70 transition-colors cursor-pointer"
                    >
                      <X
                        className="w-3.5 h-3.5"
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Link opțional compact pentru imagine externă */}
        <div className="space-y-1">
          <label htmlFor="image_url" className={LABEL_CLASS}>
            Link imagine (opțional)
          </label>
          <input
            id="image_url"
            name="image_url"
            type="url"
            placeholder="https://exemplu.ro/fotografie.jpg"
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-ink placeholder:text-xs placeholder:text-slate-400 focus:border-ochre focus:ring-2 focus:ring-ochre/15 focus:outline-none transition-all"
          />
        </div>
      </section>

      {/* Card 2: Detalii generale */}
      <section className={SECTION_CARD_CLASS}>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-ochre-light text-ochre flex items-center justify-center shrink-0">
            <Package
              className="w-4 h-4"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h2 className="font-display text-sm font-bold text-ink">
            Detalii generale
          </h2>
        </div>

        <div className="space-y-2.5">
          {/* Titlu anunț */}
          <div className="space-y-1">
            <label htmlFor="title" className={LABEL_CLASS}>
              Titlu anunț
            </label>
            <input
              id="title"
              name="title"
              type="text"
              required
              minLength={3}
              defaultValue={initialListing?.title ?? ""}
              placeholder="Ex: Ciocan rotopercutor Bosch GBH 2-26"
              className={INPUT_CLASS}
            />
          </div>

          {/* În modul editare: Status anunț & Oraș pe 2 coloane, apoi Categorie pe toată lățimea */}
          {isEdit ? (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label htmlFor="status" className={LABEL_CLASS}>
                    Status anunț
                  </label>
                  <CustomSelect
                    id="status"
                    name="status"
                    align="left"
                    defaultValue={initialListing?.status ?? "available"}
                    options={STATUS_OPTIONS}
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="city" className={LABEL_CLASS}>
                    Oraș
                  </label>
                  <CustomSelect
                    id="city"
                    name="city"
                    align="right"
                    defaultValue={selectedInitialCity}
                    options={citySelectOptions}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="category" className={LABEL_CLASS}>
                  Categorie
                </label>
                <CustomSelect
                  id="category"
                  name="category"
                  align="left"
                  defaultValue={
                    initialListing?.category ??
                    categoryOptions[0]?.slug ??
                    "scule-unelte"
                  }
                  options={categorySelectOptions}
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="category" className={LABEL_CLASS}>
                  Categorie
                </label>
                <CustomSelect
                  id="category"
                  name="category"
                  align="left"
                  defaultValue={
                    initialListing?.category ??
                    categoryOptions[0]?.slug ??
                    "scule-unelte"
                  }
                  options={categorySelectOptions}
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="city" className={LABEL_CLASS}>
                  Oraș
                </label>
                <CustomSelect
                  id="city"
                  name="city"
                  align="right"
                  defaultValue={selectedInitialCity}
                  options={citySelectOptions}
                />
              </div>
            </div>
          )}

          {/* Descriere */}
          <div className="space-y-1">
            <label htmlFor="description" className={LABEL_CLASS}>
              Descriere
            </label>
            <textarea
              id="description"
              name="description"
              rows={3}
              required
              minLength={10}
              defaultValue={initialListing?.description ?? ""}
              placeholder="Starea obiectului, accesoriile incluse și zona orientativă de predare..."
              className={INPUT_CLASS}
            />
          </div>
        </div>
      </section>

      {/* Card 3: Preț și condiții (unificat într-o grilă curată de 2 coloane) */}
      <section className={SECTION_CARD_CLASS}>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-ochre-light text-ochre flex items-center justify-center shrink-0">
            <Banknote
              className="w-4 h-4"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          </div>
          <h2 className="font-display text-sm font-bold text-ink">
            Preț și condiții
          </h2>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {/* Rând 1: Preț / zi (RON) & Garanție (RON) */}
          <div className="space-y-1">
            <label htmlFor="price_per_day" className={LABEL_CLASS}>
              Preț / zi (RON)
            </label>
            <input
              id="price_per_day"
              name="price_per_day"
              type="number"
              min={1}
              step="1"
              required
              defaultValue={initialListing?.price_per_day ?? ""}
              placeholder="Ex: 65"
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="deposit_ron" className={LABEL_CLASS}>
              Garanție (RON)
            </label>
            <input
              id="deposit_ron"
              name="deposit_ron"
              type="number"
              min={0}
              max={effectiveMaxDepositRon}
              step="10"
              defaultValue={initialListing?.deposit_ron ?? 0}
              placeholder="0 (fără)"
              className={INPUT_CLASS}
            />
          </div>

          {/* Rând 2: Durată minimă (zile) & Politică anulare */}
          <div className="space-y-1">
            <label htmlFor="min_rental_days" className={LABEL_CLASS}>
              Durată minimă (zile)
            </label>
            <input
              id="min_rental_days"
              name="min_rental_days"
              type="number"
              min={1}
              max={90}
              required
              defaultValue={initialListing?.min_rental_days ?? 1}
              className={INPUT_CLASS}
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="cancellation_policy" className={LABEL_CLASS}>
              Politică anulare
            </label>
            <CustomSelect
              id="cancellation_policy"
              name="cancellation_policy"
              align="right"
              openUpward
              defaultValue={initialListing?.cancellation_policy ?? "flexible"}
              options={CANCELLATION_POLICY_OPTIONS}
            />
          </div>
        </div>
      </section>

      {/* Bară de acțiuni */}
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pt-1">
        <Link
          href="/listarile-mele"
          className="inline-flex items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-ink font-semibold py-2.5 px-5 text-sm transition-colors"
        >
          Anulează
        </Link>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-ochre hover:bg-ochre-hover disabled:opacity-60 text-white font-semibold py-2.5 px-6 text-sm shadow-2xs transition-colors cursor-pointer"
        >
          {loading && (
            <Loader2
              className="w-4 h-4 animate-spin shrink-0"
              strokeWidth={1.8}
              aria-hidden="true"
            />
          )}
          <span>
            {loading
              ? isEdit
                ? "Se salvează..."
                : "Se publică..."
              : isEdit
              ? "Salvează modificările"
              : "Publică anunțul"}
          </span>
        </button>
      </div>
    </form>
  );
}
