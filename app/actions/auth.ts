"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/config";
import { checkRateLimit } from "@/lib/security/rate-limit";
import { sanitizeInternalRedirect } from "@/lib/security/url";
import { validateUploadedImageFile } from "@/lib/security/file-validation";
import {
  assertAccountActiveForWrite,
  getPlatformSettings,
} from "@/lib/platform/settings";
import {
  formatZodIssues,
  signUpSchema,
  splitDisplayName,
  updateProfileSchema,
} from "@/lib/validations/profile";
import type {
  AccountType,
  ActionResponse,
  Profile,
  ProfilePrivate,
} from "@/lib/types/database";

/**
 * ============================================================================
 * RentA (Valul 1 Comercial) — Server Actions pentru Autentificare și Profil
 * (`app/actions/auth.ts`)
 * ============================================================================
 *
 * Explicație pentru dezvoltatori C / Java (Faza 10 — Separare PII):
 * - Datele publice ale utilizatorului (`display_name`, `account_type`, `city`,
 *   `bio`, `avatar_url`, `phone_verified`, `kyb_verified`, `rating_avg`, `rating_count`)
 *   locuiesc în `public.profiles`.
 * - Datele cu caracter personal / fiscal (`phone`, `company_cui`, `role`)
 *   locuiesc în `public.profile_private`, protejate de RLS strict (`auth.uid() = id`).
 */

const MAX_AVATAR_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

function errorResponse<T = unknown>(
  message: string,
  fieldErrors?: Record<string, string[]>
): ActionResponse<T> {
  return {
    success: false,
    ok: false,
    error: message,
    message,
    fieldErrors,
  };
}

function successResponse<T = unknown>(
  message: string,
  data?: T
): ActionResponse<T> {
  return {
    success: true,
    ok: true,
    message,
    data,
  };
}

function isNetworkErrorMessage(rawMessage: string): boolean {
  const msg = rawMessage.toLowerCase();
  return (
    msg.includes("fetch failed") ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("etimedout") ||
    msg.includes("econnrefused") ||
    msg.includes("econnreset") ||
    msg.includes("socket hang up") ||
    msg.includes("load failed")
  );
}

const OFFLINE_ERROR_MESSAGE =
  "Nu există conexiune la internet sau serverul nu a putut fi contactat. Verifică conexiunea la rețea și încearcă din nou.";

function translateAuthError(rawMessage: string): string {
  const msg = rawMessage.toLowerCase();

  if (isNetworkErrorMessage(msg)) {
    return OFFLINE_ERROR_MESSAGE;
  }
  if (msg.includes("invalid login credentials")) {
    return "Emailul sau parola introduse sunt incorecte.";
  }
  if (msg.includes("email not confirmed")) {
    return "Adresa de email nu a fost încă confirmată. Verifică inbox-ul (sau dezactivează 'Confirm email' în Supabase Auth -> Providers -> Email pentru testare rapidă).";
  }
  if (msg.includes("user already registered")) {
    return "Există deja un cont înregistrat cu această adresă de email.";
  }
  if (msg.includes("password should be at least")) {
    return "Parola trebuie să conțină cel puțin 6 caractere.";
  }
  if (msg.includes("rate limit") || msg.includes("too many requests")) {
    return "Prea multe încercări într-un timp scurt. Te rugăm să aștepți un minut.";
  }

  return "Nu am putut finaliza autentificarea. Te rugăm să încerci din nou.";
}

/**
 * 1. ÎNREGISTRARE CONT NOU (`signUpAction`)
 */
export async function signUpAction(
  formData: FormData
): Promise<
  ActionResponse<{ requiresEmailConfirmation?: boolean; userId?: string }>
> {
  const { siteUrl, isConfigured } = getSupabaseEnv();

  if (!isConfigured) {
    return errorResponse(
      "Conexiunea Supabase nu este configurată. Completează NEXT_PUBLIC_SUPABASE_URL și NEXT_PUBLIC_SUPABASE_ANON_KEY în fișierul .env.local."
    );
  }

  // Verificăm setările globale ale platformei (Faza 18): dacă administratorul a oprit
  // înregistrările noi (`allow_new_registrations = false`), blocăm crearea contului pe server.
  const platformSettings = await getPlatformSettings();
  if (!platformSettings.allow_new_registrations) {
    return errorResponse(
      "Înregistrările noi sunt temporar oprite pe platformă. Te rugăm să revii mai târziu."
    );
  }

  const rawEmail = String(formData.get("email") ?? "").trim().toLowerCase();
  const rawPassword = String(formData.get("password") ?? "");
  const rawFirstName = String(formData.get("first_name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const rawLastName = String(formData.get("last_name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const rawAccountType =
    String(formData.get("account_type") ?? "individual").trim() === "company"
      ? "company"
      : "individual";
  const rawDisplayName =
    rawAccountType === "company"
      ? String(formData.get("display_name") ?? "").trim().replace(/\s+/g, " ")
      : `${rawFirstName} ${rawLastName}`.trim();
  const rawCity =
    String(formData.get("city") ?? "București").trim() || "București";
  const rawCompanyCui = String(formData.get("company_cui") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "").trim();

  // Protecție Rate Limiting pe înregistrare (max 5 încercări / minut per email)
  const rl = checkRateLimit(`auth:signup:${rawEmail || "anon"}`, 5, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Prea multe încercări de înregistrare. Te rugăm să aștepți ${rl.retryAfterSeconds} secunde.`
    );
  }

  // Validare cu schema Zod
  const parsed = signUpSchema.safeParse({
    email: rawEmail,
    password: rawPassword,
    first_name: rawFirstName,
    last_name: rawLastName,
    display_name: rawDisplayName,
    account_type: rawAccountType,
    city: rawCity,
    company_cui: rawCompanyCui || null,
    phone: rawPhone || null,
  });

  if (!parsed.success) {
    const { firstMessage, fieldErrors } = formatZodIssues(parsed.error.issues);
    return errorResponse(firstMessage, fieldErrors);
  }

  const {
    email,
    password,
    first_name: firstName,
    last_name: lastName,
    display_name: displayName,
    account_type: accountType,
    city,
    company_cui: companyCui,
    phone,
  } = parsed.data;

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu a putut fi inițializat pe server.");
  }

  let data: Awaited<ReturnType<typeof supabase.auth.signUp>>["data"];
  let error: Awaited<ReturnType<typeof supabase.auth.signUp>>["error"];

  try {
    const res = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: `${siteUrl}/auth/callback`,
        data: {
          first_name: firstName,
          last_name: lastName,
          display_name: displayName,
          account_type: accountType,
          city,
          company_cui: accountType === "company" && companyCui ? companyCui : null,
          phone: phone || null,
        },
      },
    });
    data = res.data;
    error = res.error;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return errorResponse(translateAuthError(msg || "fetch failed"));
  }

  if (error) {
    return errorResponse(translateAuthError(error.message));
  }

  // Dacă utilizatorul este autentificat imediat (Confirm email = OFF),
  // sincronizăm atât `public.profiles` (date publice), cât și `public.profile_private` (PII).
  if (data.user && data.session) {
    await supabase.from("profiles").upsert(
      {
        id: data.user.id,
        display_name: displayName,
        account_type: accountType as AccountType,
        city,
      },
      { onConflict: "id" }
    );

    await supabase.from("profile_private").upsert(
      {
        id: data.user.id,
        phone: phone || null,
        company_cui:
          accountType === "company" && companyCui ? companyCui : null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

    revalidatePath("/", "layout");

    return successResponse(
      "Contul a fost creat și ești acum autentificat în catalogul RentA!",
      {
        requiresEmailConfirmation: false,
        userId: data.user.id,
      }
    );
  }

  revalidatePath("/", "layout");

  return successResponse(
    "Contul a fost creat! Verifică adresa de email pentru linkul de activare (sau autentifică-te direct dacă ai dezactivat confirmarea de email în Supabase).",
    {
      requiresEmailConfirmation: true,
      userId: data.user?.id,
    }
  );
}

/**
 * 2. AUTENTIFICARE CONT EXISTENT (`signInAction`)
 */
export async function signInAction(
  formData: FormData
): Promise<ActionResponse<{ redirectTo: string }>> {
  const { isConfigured } = getSupabaseEnv();

  if (!isConfigured) {
    return errorResponse(
      "Conexiunea Supabase nu este configurată în .env.local. Vezi ghidul SUPABASE_SETUP_DE_LA_ZERO.md."
    );
  }

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const redirectTo = sanitizeInternalRedirect(
    String(formData.get("redirectTo") ?? "/profil"),
    "/profil"
  );

  if (!email || !password) {
    return errorResponse(
      "Te rugăm să completezi atât adresa de email, cât și parola."
    );
  }

  const rl = checkRateLimit(`auth:signin:${email}`, 10, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Prea multe încercări de autentificare. Încearcă din nou peste ${rl.retryAfterSeconds} secunde.`
    );
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu a putut fi inițializat.");
  }

  try {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      return errorResponse(translateAuthError(error.message));
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    return errorResponse(translateAuthError(msg || "fetch failed"));
  }

  revalidatePath("/", "layout");

  return successResponse(
    "Autentificare reușită! Redirecționare către profil...",
    {
      redirectTo,
    }
  );
}

/**
 * 3. DELOGARE (`signOutAction`)
 */
export async function signOutAction(): Promise<void> {
  const supabase = await createClient();

  if (supabase) {
    await supabase.auth.signOut();
  }

  revalidatePath("/", "layout");
  redirect("/login");
}

/**
 * 4. ACTUALIZARE PROFIL (`updateProfileAction`)
 *
 * Validează datele cu `updateProfileSchema`, încarcă opțional noul avatar în
 * bucket-ul `avatars`, actualizează coloanele publice în `public.profiles` și
 * actualizează separat datele sensibile (`phone`, `company_cui`) în `public.profile_private`.
 */
export async function updateProfileAction(
  formData: FormData
): Promise<ActionResponse<Profile>> {
  const { isConfigured } = getSupabaseEnv();

  if (!isConfigured) {
    return errorResponse(
      "Conexiunea Supabase nu este configurată în .env.local."
    );
  }

  const supabase = await createClient();
  if (!supabase) {
    return errorResponse("Clientul Supabase nu este disponibil.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return errorResponse(
      "Sesiunea ta a expirat sau nu ești autentificat. Te rugăm să te reconectezi."
    );
  }

  const writeGuard = await assertAccountActiveForWrite(user.id);
  if (!writeGuard.allowed) {
    return errorResponse(
      writeGuard.error ??
        "Contul tău este suspendat și nu poate actualiza profilul."
    );
  }

  const rl = checkRateLimit(`profile:update:${user.id}`, 10, 60_000);
  if (!rl.allowed) {
    return errorResponse(
      `Prea multe actualizări consecutive. Așteaptă ${rl.retryAfterSeconds} secunde.`
    );
  }

  const rawFirstName = String(formData.get("first_name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const rawLastName = String(formData.get("last_name") ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const rawAccountType =
    String(formData.get("account_type") ?? "individual").trim() === "company"
      ? "company"
      : "individual";
  const rawDisplayName =
    rawAccountType === "company"
      ? String(formData.get("display_name") ?? "")
          .trim()
          .replace(/\s+/g, " ")
      : `${rawFirstName} ${rawLastName}`.trim();
  const rawCity =
    String(formData.get("city") ?? "București").trim() || "București";
  const rawBio = String(formData.get("bio") ?? "").trim();
  const rawCompanyCui = String(formData.get("company_cui") ?? "").trim();
  const rawPhone = String(formData.get("phone") ?? "").trim();

  const parsed = updateProfileSchema.safeParse({
    first_name: rawFirstName,
    last_name: rawLastName,
    display_name: rawDisplayName,
    account_type: rawAccountType,
    city: rawCity,
    bio: rawBio || null,
    company_cui: rawCompanyCui || null,
    phone: rawPhone || null,
  });

  if (!parsed.success) {
    const { firstMessage, fieldErrors } = formatZodIssues(parsed.error.issues);
    return errorResponse(firstMessage, fieldErrors);
  }

  const {
    first_name: firstName,
    last_name: lastName,
    display_name: displayName,
    account_type: accountType,
    city,
    bio,
    company_cui: companyCui,
    phone,
  } = parsed.data;

  // Upload opțional avatar dacă există un fișier `avatar` în FormData
  let uploadedAvatarUrl: string | undefined;
  const avatarEntry = formData.get("avatar");

  if (avatarEntry instanceof File && avatarEntry.size > 0) {
    const validatedAvatar = await validateUploadedImageFile(
      avatarEntry,
      MAX_AVATAR_SIZE_BYTES
    );
    if (!validatedAvatar.ok) {
      return errorResponse(validatedAvatar.error);
    }

    const avatarPath = `${user.id}/avatar-${randomUUID()}.${validatedAvatar.ext}`;

    const { error: uploadErr } = await supabase.storage
      .from("avatars")
      .upload(avatarPath, validatedAvatar.buffer, {
        cacheControl: "3600",
        upsert: true,
        contentType: validatedAvatar.contentType,
      });

    if (uploadErr) {
      return errorResponse(
        "Nu am putut încărca fotografia de profil. Te rugăm să încerci din nou."
      );
    }

    const { data: pubData } = supabase.storage
      .from("avatars")
      .getPublicUrl(avatarPath);
    if (pubData?.publicUrl) {
      uploadedAvatarUrl = pubData.publicUrl;
    }
  }

  // 1. Actualizăm tabelul public `public.profiles` (DOAR coloane publice!)
  const publicUpdatePayload: Record<string, unknown> = {
    id: user.id,
    display_name: displayName,
    account_type: accountType as AccountType,
    city,
    bio: bio || null,
    updated_at: new Date().toISOString(),
  };

  if (uploadedAvatarUrl) {
    publicUpdatePayload.avatar_url = uploadedAvatarUrl;
  }

  const { data: updatedPublicProfile, error: updatePublicError } =
    await supabase
      .from("profiles")
      .upsert(publicUpdatePayload, { onConflict: "id" })
      .select(
        "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count, created_at, updated_at"
      )
      .single();

  if (updatePublicError || !updatedPublicProfile) {
    return errorResponse(
      "Nu am putut salva modificările profilului. Te rugăm să încerci din nou."
    );
  }

  // 2. Actualizăm separat tabelul izolat `public.profile_private` (`phone`, `company_cui`)
  const resolvedCui =
    accountType === "company" && companyCui ? companyCui : null;
  const resolvedPhone = phone || null;

  const { error: updatePrivateError } = await supabase
    .from("profile_private")
    .upsert(
      {
        id: user.id,
        phone: resolvedPhone,
        company_cui: resolvedCui,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "id" }
    );

  if (updatePrivateError) {
    return errorResponse(
      "Profilul public a fost salvat, dar nu am putut actualiza datele de contact/fiscale. Încearcă din nou."
    );
  }

  // 3. Sincronizăm `first_name`, `last_name` și `display_name` în Supabase Auth `user_metadata`
  // (non-blocking: datele din PostgreSQL sunt deja salvate; o eroare minoră de Auth se loghează curat).
  try {
    const { error: authMetaError } = await supabase.auth.updateUser({
      data: {
        first_name: firstName,
        last_name: lastName,
        display_name: displayName,
      },
    });
    if (authMetaError) {
      console.warn(
        "[RentA][updateProfileAction] Sincronizarea user_metadata a eșuat:",
        authMetaError.message
      );
    }
  } catch (metaErr) {
    console.warn(
      "[RentA][updateProfileAction] Excepție la sincronizarea user_metadata:",
      metaErr instanceof Error ? metaErr.message : String(metaErr)
    );
  }

  revalidatePath("/profil");
  revalidatePath("/", "layout");

  const mergedProfile: Profile = {
    ...(updatedPublicProfile as Profile),
    rating_avg:
      updatedPublicProfile.rating_avg !== null &&
      updatedPublicProfile.rating_avg !== undefined
        ? Number(updatedPublicProfile.rating_avg)
        : null,
    rating_count: Number(updatedPublicProfile.rating_count ?? 0),
    phone: resolvedPhone,
    company_cui: resolvedCui,
  };

  return successResponse(
    "Fișa de profil și datele private au fost actualizate cu succes în registrul RentA.",
    mergedProfile
  );
}

/**
 * 5. CITIRE PROFIL COMPLET PENTRU UTILIZATORUL AUTENTIFICAT (`getMyFullProfile`)
 *
 * Interoghează în paralel `public.profiles` (date publice) și `public.profile_private`
 * (date PII izolate GDPR: `phone`, `company_cui`, `role`) pentru contul propriu.
 */
export async function getMyFullProfile(): Promise<{
  profile: Profile;
  privateData: ProfilePrivate | null;
  email: string;
  firstName: string;
  lastName: string;
} | null> {
  const supabase = await createClient();
  if (!supabase) {
    return null;
  }

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return null;
  }

  const [publicResInitial, privateRes] = await Promise.all([
    supabase
      .from("profiles")
      .select(
        "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count, created_at, updated_at, company_name, company_address, kyb_verified_at"
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("profile_private")
      .select("id, phone, company_cui, phone_verified, role, updated_at")
      .eq("id", user.id)
      .maybeSingle(),
  ]);

  // Fallback defensiv dacă mediul DB nu are încă coloanele KYB din Migrația 005
  let rawPublic: {
    id?: string;
    display_name?: string | null;
    account_type?: string | null;
    city?: string | null;
    bio?: string | null;
    avatar_url?: string | null;
    phone_verified?: boolean | null;
    kyb_verified?: boolean | null;
    rating_avg?: number | string | null;
    rating_count?: number | string | null;
    created_at?: string | null;
    updated_at?: string | null;
    company_name?: string | null;
    company_address?: string | null;
    kyb_verified_at?: string | null;
  } | null = publicResInitial.data;

  if (publicResInitial.error) {
    const fallbackPublic = await supabase
      .from("profiles")
      .select(
        "id, display_name, account_type, city, bio, avatar_url, phone_verified, kyb_verified, rating_avg, rating_count, created_at, updated_at"
      )
      .eq("id", user.id)
      .maybeSingle();
    rawPublic = fallbackPublic.data;
  }

  const meta: Record<string, unknown> =
    user.user_metadata && typeof user.user_metadata === "object"
      ? (user.user_metadata as Record<string, unknown>)
      : {};

  const readMetaString = (key: string): string => {
    const value = meta[key];
    return typeof value === "string" ? value.trim() : "";
  };

  const dbCompanyName =
    typeof rawPublic?.company_name === "string" && rawPublic.company_name.trim()
      ? rawPublic.company_name.trim()
      : null;
  const dbCompanyAddress =
    typeof rawPublic?.company_address === "string" &&
    rawPublic.company_address.trim()
      ? rawPublic.company_address.trim()
      : null;
  const dbKybVerifiedAt =
    typeof rawPublic?.kyb_verified_at === "string"
      ? rawPublic.kyb_verified_at
      : null;

  const privateData: ProfilePrivate | null = privateRes.data
    ? {
        ...(privateRes.data as ProfilePrivate),
        company_legal_name: dbCompanyName,
        company_address: dbCompanyAddress,
      }
    : null;

  const metaDisplayName = readMetaString("display_name");
  const metaCity = readMetaString("city");
  const metaPhone = readMetaString("phone");
  const metaCompanyCui = readMetaString("company_cui");

  const profile: Profile = {
    id: user.id,
    display_name:
      rawPublic?.display_name ||
      metaDisplayName ||
      user.email?.split("@")[0] ||
      "Utilizator RentA",
    account_type:
      (rawPublic?.account_type as AccountType) ??
      (meta.account_type === "company" ? "company" : "individual"),
    city: rawPublic?.city || metaCity || "București",
    bio: rawPublic?.bio ?? null,
    avatar_url: rawPublic?.avatar_url ?? null,
    phone_verified: Boolean(
      rawPublic?.phone_verified ?? privateData?.phone_verified ?? false
    ),
    kyb_verified: Boolean(rawPublic?.kyb_verified ?? false),
    rating_avg:
      rawPublic?.rating_avg !== null && rawPublic?.rating_avg !== undefined
        ? Number(rawPublic.rating_avg)
        : null,
    rating_count: Number(rawPublic?.rating_count ?? 0),
    created_at: rawPublic?.created_at ?? new Date().toISOString(),
    updated_at: rawPublic?.updated_at ?? new Date().toISOString(),
    phone: privateData?.phone ?? (metaPhone || null),
    company_cui: privateData?.company_cui ?? (metaCompanyCui || null),
    company_name: dbCompanyName,
    company_address: dbCompanyAddress,
    kyb_verified_at: dbKybVerifiedAt,
  };

  const rawMetaFirstName = readMetaString("first_name");
  const rawMetaLastName = readMetaString("last_name");

  let firstName = rawMetaFirstName;
  let lastName = rawMetaLastName;

  // Pentru conturile personale (`individual`), dacă `first_name`/`last_name` lipsesc din
  // `user_metadata`, derivăm automat din `display_name`. Pentru firme (`company`), lăsăm
  // `firstName`/`lastName` goale dacă nu există în metadata, pentru a nu altera denumirea firmei.
  if ((!firstName || !lastName) && profile.account_type === "individual") {
    const fallback = splitDisplayName(profile.display_name);
    if (!firstName) {
      firstName = fallback.firstName;
    }
    if (!lastName) {
      lastName = fallback.lastName;
    }
  }

  return {
    profile,
    privateData,
    email: user.email ?? "",
    firstName,
    lastName,
  };
}

/**
 * 6. CITIRE PROFIL CURENT (`getCurrentProfile`)
 */
export async function getCurrentProfile(): Promise<Profile | null> {
  const full = await getMyFullProfile();
  return full ? full.profile : null;
}
