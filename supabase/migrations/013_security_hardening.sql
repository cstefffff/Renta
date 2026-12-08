-- ============================================================================
-- RentA (Securitate & Audit QA) — Migrația 013: Hardening DB, RLS, RPC,
-- Trigger-e Financiare & Storage (100% Idempotentă)
-- ============================================================================
-- Analogie pentru dezvoltatori C / Java:
--   - Până acum, validările de business (calcul preț, comision, reducere cupon,
--     escrow, facturare, verificări OTP/KYB) erau aplicate în Server Actions
--     (stratul `@Service` din Java), dar un atacator care apelează direct API-ul
--     REST PostgREST al Supabase cu JWT-ul propriu ar fi putut ocoli Next.js.
--   - Această migrație mută toate invariantele critice (Defense-in-Depth) direct
--     în nucleul PostgreSQL, echivalentul unor constrângeri `final`, interceptori
--     `@PrePersist` / `@PreUpdate` și metode `synchronized` (`FOR UPDATE`) care
--     NU pot fi ocolite de niciun client API extern.
--   - Menține 100% compatibilitate cu aplicația Next.js existentă (inclusiv în
--     modul local Sandbox fără `SUPABASE_SERVICE_ROLE_KEY`) și cu toate RPC-urile
--     panoului `/admin`.
--
-- Această migrație este 100% IDEMPOTENTĂ și rulează atomic într-o singură
-- tranzacție (`BEGIN; ... COMMIT;`).
-- ============================================================================

BEGIN;

-- ============================================================================
-- SECȚIUNEA 1: [CRIT-01] & [MED-07] ANTI-ESCALADARE `profiles` & `profile_private`
-- + RESET AUTOMAT BADGE-URI + FIX `recalculate_ratings()`
-- ============================================================================

-- 1.1 Eliminăm posibilitatea de ștergere directă a profilului prin PostgREST.
--     Ștergerea / anonimizarea contului se face exclusiv prin RPC-ul auditat
--     `public.anonymize_my_account_gdpr()` (Art. 17 GDPR).
--     Păstrăm `profiles_insert_own` și `profile_private_insert_own` (necesare
--     pentru `.upsert()` din `app/actions/auth.ts`), dar le blindăm complet cu
--     trigger-ele `BEFORE INSERT OR UPDATE` de mai jos.
DROP POLICY IF EXISTS "profiles_delete_own" ON public.profiles;

-- 1.2 Trigger `BEFORE INSERT OR UPDATE` pe `public.profile_private`
--     Protejează `role`, `is_banned`, `banned_*`, `admin_notes`, `phone_verified`
--     și `marketing_opt_in_updated_at`, și resetează badge-urile publice din
--     `public.profiles` dacă utilizatorul își schimbă telefonul sau CUI-ul.
CREATE OR REPLACE FUNCTION public.protect_profile_private_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_trusted_verification BOOLEAN := (
    COALESCE(current_setting('renta.trusted_verification', true), '') = 'on'
  );
BEGIN
  -- Bypass strict controlat doar pentru `service_role`, RPC-uri admin auditate
  -- (`renta.trusted_admin_override = 'on'`) sau superuser din SQL Editor.
  IF v_is_privileged_override THEN
    IF TG_OP = 'UPDATE' AND NEW.phone_verified IS DISTINCT FROM OLD.phone_verified THEN
      UPDATE public.profiles
      SET phone_verified = NEW.phone_verified, updated_at = NOW()
      WHERE id = NEW.id;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Forțăm necondiționat valori sigure la creare (anti-escaladare prin INSERT / UPSERT)
    NEW.role := 'user';
    NEW.is_banned := FALSE;
    NEW.banned_reason := NULL;
    NEW.banned_at := NULL;
    NEW.banned_until := NULL;
    NEW.banned_by := NULL;
    NEW.admin_notes := NULL;
    NEW.marketing_opt_in_updated_at := NOW();

    -- `phone_verified` poate fi TRUE la INSERT doar prin RPC-ul OTP (`trusted_verification`)
    IF NOT v_trusted_verification THEN
      NEW.phone_verified := FALSE;
    ELSE
      NEW.phone_verified := COALESCE(NEW.phone_verified, FALSE);
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE': păstrăm necondiționat toate câmpurile administrative
  NEW.role := OLD.role;
  NEW.is_banned := OLD.is_banned;
  NEW.banned_reason := OLD.banned_reason;
  NEW.banned_at := OLD.banned_at;
  NEW.banned_until := OLD.banned_until;
  NEW.banned_by := OLD.banned_by;
  NEW.admin_notes := OLD.admin_notes;

  -- Audit GDPR: `marketing_opt_in_updated_at` se actualizează exclusiv când se
  -- schimbă efectiv consimțământul `marketing_opt_in`, altfel rămâne neschimbat.
  IF NEW.marketing_opt_in IS DISTINCT FROM OLD.marketing_opt_in THEN
    NEW.marketing_opt_in_updated_at := NOW();
  ELSE
    NEW.marketing_opt_in_updated_at := OLD.marketing_opt_in_updated_at;
  END IF;

  IF NOT v_trusted_verification THEN
    -- Dacă utilizatorul își schimbă numărul de telefon, invalidăm automat badge-ul OTP
    IF NEW.phone IS DISTINCT FROM OLD.phone THEN
      NEW.phone_verified := FALSE;
      UPDATE public.profiles
      SET phone_verified = FALSE, updated_at = NOW()
      WHERE id = NEW.id;
    ELSE
      NEW.phone_verified := OLD.phone_verified;
    END IF;

    -- Dacă utilizatorul își schimbă CUI-ul firmei, invalidăm automat badge-ul KYB
    IF NEW.company_cui IS DISTINCT FROM OLD.company_cui THEN
      UPDATE public.profiles
      SET kyb_verified = FALSE, kyb_verified_at = NULL, updated_at = NOW()
      WHERE id = NEW.id;
    END IF;
  ELSE
    -- În fluxul privilegiat de verificare (OTP / GDPR), sincronizăm flag-ul public
    IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified THEN
      UPDATE public.profiles
      SET phone_verified = NEW.phone_verified, updated_at = NOW()
      WHERE id = NEW.id;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_private_cols ON public.profile_private;
CREATE TRIGGER trg_protect_profile_private_cols
BEFORE INSERT OR UPDATE ON public.profile_private
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_private_columns();

-- 1.3 Trigger `BEFORE INSERT OR UPDATE` pe `public.profiles`
--     Protejează `phone_verified`, `kyb_verified`, `kyb_verified_at`,
--     `rating_avg` și `rating_count`, și invalidează `kyb_verified` dacă
--     utilizatorul modifică denumirea sau adresa firmei după verificare.
CREATE OR REPLACE FUNCTION public.protect_public_profile_badges()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_trusted_verification BOOLEAN := (
    COALESCE(current_setting('renta.trusted_verification', true), '') = 'on'
  );
  v_trusted_rating_recalc BOOLEAN := (
    COALESCE(current_setting('renta.trusted_rating_recalc', true), '') = 'on'
  );
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.phone_verified := FALSE;
    NEW.kyb_verified := FALSE;
    NEW.kyb_verified_at := NULL;
    NEW.rating_avg := NULL;
    NEW.rating_count := 0;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE':
  -- 1. `rating_avg` și `rating_count` pot fi modificate DOAR de `recalculate_ratings()`
  IF NOT v_trusted_rating_recalc THEN
    NEW.rating_avg := OLD.rating_avg;
    NEW.rating_count := OLD.rating_count;
  END IF;

  -- 2. `phone_verified` și `kyb_verified` pot trece în TRUE doar prin verificare privilegiată;
  --    trecerea TRUE -> FALSE este permisă (inclusiv la sincronizarea automată din trigger).
  IF NOT v_trusted_verification THEN
    IF NEW.phone_verified IS TRUE AND OLD.phone_verified IS NOT TRUE THEN
      NEW.phone_verified := OLD.phone_verified;
    END IF;

    IF NEW.kyb_verified IS TRUE AND OLD.kyb_verified IS NOT TRUE THEN
      NEW.kyb_verified := OLD.kyb_verified;
    END IF;

    -- Dacă firma era verificată KYB și utilizatorul modifică numele sau adresa firmei,
    -- resetăm automat statutul KYB pentru a preveni schimbarea identității după verificare.
    IF OLD.kyb_verified IS TRUE
       AND (
         NEW.company_name IS DISTINCT FROM OLD.company_name
         OR NEW.company_address IS DISTINCT FROM OLD.company_address
       ) THEN
      NEW.kyb_verified := FALSE;
    END IF;

    -- Păstrăm integritatea timestamp-ului `kyb_verified_at`
    IF NEW.kyb_verified IS NOT TRUE THEN
      NEW.kyb_verified_at := NULL;
    ELSE
      NEW.kyb_verified_at := OLD.kyb_verified_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_public_profile_badges ON public.profiles;
CREATE TRIGGER trg_protect_public_profile_badges
BEFORE INSERT OR UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.protect_public_profile_badges();

-- 1.4 [MED-07] Fix `public.recalculate_ratings()`
--     Activează flag-ul local tranzacției `renta.trusted_rating_recalc = 'on'`
--     pentru a trece controlat de trigger-ele de protecție de pe `profiles` și
--     `listings`, și recalculează atât `NEW`, cât și `OLD` dacă diferă.
CREATE OR REPLACE FUNCTION public.recalculate_ratings()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_listing_ids UUID[] := ARRAY[]::UUID[];
  v_target_user_ids UUID[] := ARRAY[]::UUID[];
  v_lid UUID;
  v_uid UUID;
BEGIN
  PERFORM set_config('renta.trusted_rating_recalc', 'on', true);

  -- Colectăm toate `listing_id`-urile afectate (fără duplicate)
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.listing_id IS NOT NULL THEN
    v_listing_ids := array_append(v_listing_ids, NEW.listing_id);
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') AND OLD.listing_id IS NOT NULL
     AND NOT (OLD.listing_id = ANY(v_listing_ids)) THEN
    v_listing_ids := array_append(v_listing_ids, OLD.listing_id);
  END IF;

  FOREACH v_lid IN ARRAY v_listing_ids LOOP
    UPDATE public.listings
    SET
      rating_avg = sub.avg_rating,
      rating_count = sub.cnt
    FROM (
      SELECT
        ROUND(AVG(rating)::NUMERIC, 2) AS avg_rating,
        COUNT(*)::INT AS cnt
      FROM public.reviews
      WHERE listing_id = v_lid
    ) sub
    WHERE id = v_lid;
  END LOOP;

  -- Colectăm toate `target_user_id`-urile afectate (fără duplicate)
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.target_user_id IS NOT NULL THEN
    v_target_user_ids := array_append(v_target_user_ids, NEW.target_user_id);
  END IF;
  IF TG_OP IN ('DELETE', 'UPDATE') AND OLD.target_user_id IS NOT NULL
     AND NOT (OLD.target_user_id = ANY(v_target_user_ids)) THEN
    v_target_user_ids := array_append(v_target_user_ids, OLD.target_user_id);
  END IF;

  FOREACH v_uid IN ARRAY v_target_user_ids LOOP
    UPDATE public.profiles
    SET
      rating_avg = sub.avg_rating,
      rating_count = sub.cnt
    FROM (
      SELECT
        ROUND(AVG(rating)::NUMERIC, 2) AS avg_rating,
        COUNT(*)::INT AS cnt
      FROM public.reviews
      WHERE target_user_id = v_uid
    ) sub
    WHERE id = v_uid;
  END LOOP;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_recalculate_ratings ON public.reviews;
CREATE TRIGGER trg_reviews_recalculate_ratings
AFTER INSERT OR UPDATE OR DELETE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.recalculate_ratings();


-- ============================================================================
-- SECȚIUNEA 2: [MED-03] & [LOW-02] FUNCȚII DE SECURITATE & `search_path` FIX
-- ============================================================================

-- 2.1 Fix `search_path` pe `public.set_updated_at()`
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 2.2 [MED-03] Hardening `public.is_user_currently_banned(UUID)`
--     Împiedică utilizatorii obișnuiți să interogheze starea de suspendare/ban
--     a altor conturi (anti-enumeration / privacy). Doar propriul ID, adminii
--     sau `service_role` pot verifica un alt UUID.
CREATE OR REPLACE FUNCTION public.is_user_currently_banned(
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_caller UUID := auth.uid();
BEGIN
  IF p_user_id IS NULL THEN
    RETURN FALSE;
  END IF;

  IF p_user_id IS DISTINCT FROM v_caller
     AND auth.role() <> 'service_role'
     AND NOT (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
     AND NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis.';
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.profile_private pp
    WHERE pp.id = p_user_id
      AND pp.is_banned = TRUE
      AND (pp.banned_until IS NULL OR pp.banned_until > NOW())
  );
END;
$$;

REVOKE ALL ON FUNCTION public.is_user_currently_banned(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_currently_banned(UUID) TO authenticated, service_role;


-- ============================================================================
-- SECȚIUNEA 3: [CRIT-05] INTEGRITATE FINANCIARĂ & BUSINESS PE `public.bookings`
-- ============================================================================

-- 3.1 Trigger `BEFORE INSERT` pe `public.bookings`:
--     Recalculează și impune atomic pe server toate regulile de rezervare:
--     identitate chiriaș, stare ban, mod mentenanță, disponibilitate anunț,
--     interval de date, durată minimă/maximă, preț brut, comision pe categorie,
--     validare și calcul reducere cupon promoțional, total și comision final.
CREATE OR REPLACE FUNCTION public.enforce_booking_insert_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_is_admin BOOLEAN := FALSE;
  v_maintenance_mode BOOLEAN := FALSE;
  v_block_new_bookings BOOLEAN := FALSE;
  v_default_rate NUMERIC(5, 2) := 10.00;
  v_cat_rate NUMERIC(5, 2) := NULL;
  v_rate NUMERIC(5, 2) := 10.00;
  v_listing RECORD;
  v_days INT;
  v_gross NUMERIC(10, 2);
  v_clean_promo TEXT;
  v_promo public.promo_codes%ROWTYPE;
  v_discount NUMERIC(10, 2) := 0;
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  -- 1. Verificare autentificare, identitate chiriaș și stare de suspendare
  IF v_uid IS NULL OR NEW.renter_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Acces interzis: Rezervarea poate fi creată exclusiv în numele utilizatorului autentificat.';
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate crea rezervări noi.';
  END IF;

  v_is_admin := public.is_current_user_admin();

  -- 2. Verificăm setările globale ale platformei (`maintenance_mode` / `block_new_bookings`)
  SELECT
    COALESCE(ps.maintenance_mode, FALSE),
    COALESCE(ps.block_new_bookings, FALSE),
    COALESCE(ps.default_commission_rate_pct, 10.00)
  INTO
    v_maintenance_mode,
    v_block_new_bookings,
    v_default_rate
  FROM public.platform_settings ps
  WHERE ps.id = TRUE;

  v_default_rate := COALESCE(v_default_rate, 10.00);

  IF NOT v_is_admin AND (COALESCE(v_maintenance_mode, FALSE) OR COALESCE(v_block_new_bookings, FALSE)) THEN
    RAISE EXCEPTION 'Rezervările noi sunt temporar suspendate de administrator (mod mentenanță).';
  END IF;

  -- 3. Orice rezervare nouă începe obligatoriu în starea 'pending'
  NEW.status := 'pending';

  -- 4. Citim obiectul din catalog și validăm eligibilitatea lui
  SELECT
    l.id,
    l.owner_id,
    l.status,
    l.price_per_day,
    l.min_rental_days,
    l.category
  INTO v_listing
  FROM public.listings l
  WHERE l.id = NEW.listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Obiectul solicitat nu a fost găsit în catalog.';
  END IF;

  IF v_listing.status <> 'available' THEN
    RAISE EXCEPTION 'Acest obiect nu este disponibil pentru rezervări noi.';
  END IF;

  IF NEW.owner_id IS DISTINCT FROM v_listing.owner_id THEN
    RAISE EXCEPTION 'Proprietarul specificat nu corespunde obiectului selectat.';
  END IF;

  IF NEW.renter_id = v_listing.owner_id THEN
    RAISE EXCEPTION 'Nu poți crea o rezervare pentru propriul tău obiect.';
  END IF;

  -- 5. Validare calendar și calcul determinist al duratei (`total_days`)
  IF NEW.start_date IS NULL OR NEW.end_date IS NULL THEN
    RAISE EXCEPTION 'Datele de început și sfârșit ale rezervării sunt obligatorii.';
  END IF;

  IF NEW.start_date < CURRENT_DATE THEN
    RAISE EXCEPTION 'Data de început a rezervării nu poate fi în trecut.';
  END IF;

  IF NEW.end_date < NEW.start_date THEN
    RAISE EXCEPTION 'Data de sfârșit trebuie să fie cel puțin egală cu data de început.';
  END IF;

  v_days := (NEW.end_date - NEW.start_date) + 1;

  IF v_days < GREATEST(1, COALESCE(v_listing.min_rental_days, 1)) THEN
    RAISE EXCEPTION 'Durata minimă de închiriere pentru acest obiect este de % zile.',
      GREATEST(1, COALESCE(v_listing.min_rental_days, 1));
  END IF;

  IF v_days > 365 THEN
    RAISE EXCEPTION 'Durata maximă permisă pentru o rezervare este de 365 de zile.';
  END IF;

  NEW.total_days := v_days;

  -- 6. Calcul sumă brută și rată efectivă de comision (%)
  v_gross := ROUND(v_listing.price_per_day * v_days, 2);

  SELECT pc.commission_rate_pct
  INTO v_cat_rate
  FROM public.platform_categories pc
  WHERE lower(pc.slug) = lower(btrim(COALESCE(v_listing.category, '')))
  LIMIT 1;

  v_rate := LEAST(50.00, GREATEST(0.00, ROUND(COALESCE(v_cat_rate, v_default_rate, 10.00), 2)));
  NEW.commission_rate_pct := v_rate;

  -- 7. Validare și calcul exact pentru codul promoțional (dacă este furnizat)
  IF NEW.promo_code IS NOT NULL AND btrim(NEW.promo_code) <> '' THEN
    v_clean_promo := upper(btrim(NEW.promo_code));

    SELECT *
    INTO v_promo
    FROM public.promo_codes pc
    WHERE pc.code = v_clean_promo
      AND pc.is_active = TRUE
      AND (pc.expires_at IS NULL OR pc.expires_at > NOW())
      AND (pc.max_uses IS NULL OR pc.uses_count < pc.max_uses)
      AND v_gross >= COALESCE(pc.min_order_ron, 0)
      AND (
        pc.category_slug IS NULL
        OR btrim(pc.category_slug) = ''
        OR lower(btrim(pc.category_slug)) = lower(btrim(COALESCE(v_listing.category, '')))
      );

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Cod promoțional invalid, expirat sau neaplicabil.';
    END IF;

    IF v_promo.discount_type = 'percent' THEN
      v_discount := ROUND(
        v_gross * LEAST(100.00, GREATEST(0.00, v_promo.discount_value)) / 100.0,
        2
      );
    ELSE
      v_discount := ROUND(v_promo.discount_value, 2);
    END IF;

    v_discount := LEAST(v_gross, GREATEST(0.00, v_discount));
    NEW.promo_code := v_promo.code;
    NEW.discount_ron := v_discount;
  ELSE
    NEW.promo_code := NULL;
    NEW.discount_ron := 0;
  END IF;

  -- 8. Înghețare atomică a sumelor finale în rezervare
  NEW.total_price_ron := GREATEST(0.00, ROUND(v_gross - NEW.discount_ron, 2));
  NEW.platform_fee_ron := ROUND(NEW.total_price_ron * NEW.commission_rate_pct / 100.0, 2);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bookings_insert_integrity ON public.bookings;
CREATE TRIGGER trg_bookings_insert_integrity
BEFORE INSERT ON public.bookings
FOR EACH ROW EXECUTE FUNCTION public.enforce_booking_insert_integrity();

-- 3.2 Actualizăm `enforce_booking_state_and_immutability()` cu `SET search_path = public`
CREATE OR REPLACE FUNCTION public.enforce_booking_state_and_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_authenticated BOOLEAN := (
    auth.role() = 'authenticated'
    OR current_setting('request.jwt.claim.role', true) = 'authenticated'
  );
  v_admin_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
  );
BEGIN
  -- 1. Imutabilitatea datelor contractuale și financiare (valabilă mereu)
  IF NEW.listing_id IS DISTINCT FROM OLD.listing_id
     OR NEW.renter_id IS DISTINCT FROM OLD.renter_id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.start_date IS DISTINCT FROM OLD.start_date
     OR NEW.end_date IS DISTINCT FROM OLD.end_date
     OR NEW.total_days IS DISTINCT FROM OLD.total_days
     OR NEW.total_price_ron IS DISTINCT FROM OLD.total_price_ron
     OR NEW.platform_fee_ron IS DISTINCT FROM OLD.platform_fee_ron
     OR NEW.commission_rate_pct IS DISTINCT FROM OLD.commission_rate_pct
     OR NEW.promo_code IS DISTINCT FROM OLD.promo_code
     OR NEW.discount_ron IS DISTINCT FROM OLD.discount_ron
     OR NEW.booking_code IS DISTINCT FROM OLD.booking_code
  THEN
    RAISE EXCEPTION 'Operatie interzisa: Parametrii financiari si contractuali ai unei rezervari sunt imutabili.';
  END IF;

  -- 2. Dacă statusul se schimbă și NU suntem în override administrativ auditat
  IF NEW.status IS DISTINCT FROM OLD.status AND NOT v_admin_override THEN
    -- Stările terminale nu mai pot fi modificate de utilizatori
    IF OLD.status IN ('rejected', 'completed', 'cancelled') THEN
      RAISE EXCEPTION 'Tranzitie invalida: Rezervarea se afla deja intr-o stare finala (%).', OLD.status;
    END IF;

    -- Din 'pending' -> doar 'confirmed', 'rejected' sau 'cancelled'
    IF OLD.status = 'pending' AND NEW.status NOT IN ('confirmed', 'rejected', 'cancelled') THEN
      RAISE EXCEPTION 'Tranzitie invalida din starea pending in %.', NEW.status;
    END IF;

    -- Din 'confirmed' -> doar 'completed' sau 'cancelled'
    IF OLD.status = 'confirmed' AND NEW.status NOT IN ('completed', 'cancelled') THEN
      RAISE EXCEPTION 'Tranzitie invalida din starea confirmed in %.', NEW.status;
    END IF;

    -- Verificare permisiuni per rol (când apelul vine de la un utilizator autentificat)
    IF v_is_authenticated THEN
      IF NEW.status IN ('confirmed', 'rejected', 'completed') AND v_caller <> OLD.owner_id THEN
        RAISE EXCEPTION 'Acces interzis: Doar proprietarul obiectului poate confirma, respinge sau finaliza rezervarea.';
      END IF;

      IF NEW.status = 'cancelled' AND v_caller NOT IN (OLD.renter_id, OLD.owner_id) THEN
        RAISE EXCEPTION 'Acces interzis: Doar participantii pot anula rezervarea.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;


-- ============================================================================
-- SECȚIUNEA 4: [CRIT-02] INTEGRITATE `public.payments` & [HIGH-02] `public.payout_accounts`
-- ============================================================================

-- 4.1 Trigger `BEFORE INSERT OR UPDATE` pe `public.payments`:
--     Blochează manipularea sumelor financiare, a modului Stripe vs. Sandbox
--     și impune un automat finit strict al stărilor Escrow.
CREATE OR REPLACE FUNCTION public.enforce_payment_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_booking RECORD;
  v_listing RECORD;
  v_rental NUMERIC(10, 2);
  v_fee NUMERIC(10, 2);
  v_deposit NUMERIC(10, 2);
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Trebuie să fii autentificat pentru a accesa registrul de plăți.';
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate efectua operațiuni financiare.';
  END IF;

  IF TG_OP = 'INSERT' THEN
    -- Citim rezervarea și anunțul asociat direct din DB (sursă unică de adevăr)
    SELECT
      b.id,
      b.listing_id,
      b.renter_id,
      b.owner_id,
      b.total_price_ron,
      b.platform_fee_ron,
      b.status
    INTO v_booking
    FROM public.bookings b
    WHERE b.id = NEW.booking_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Rezervarea asociată plății nu a fost găsită.';
    END IF;

    IF v_booking.status <> 'confirmed' THEN
      RAISE EXCEPTION 'Plata poate fi inițiată doar pentru o rezervare aflată în starea confirmată (confirmed).';
    END IF;

    IF v_uid IS DISTINCT FROM v_booking.renter_id
       OR NEW.renter_id IS DISTINCT FROM v_booking.renter_id
       OR NEW.owner_id IS DISTINCT FROM v_booking.owner_id THEN
      RAISE EXCEPTION 'Acces interzis: Doar chiriașul rezervării poate iniția plata.';
    END IF;

    SELECT l.id, l.deposit_ron
    INTO v_listing
    FROM public.listings l
    WHERE l.id = v_booking.listing_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Obiectul asociat rezervării nu a fost găsit.';
    END IF;

    -- Forțăm toate sumele financiare direct din valorile înghețate în DB
    v_rental := GREATEST(0.00, ROUND(COALESCE(v_booking.total_price_ron, 0), 2));
    v_fee := LEAST(v_rental, GREATEST(0.00, ROUND(COALESCE(v_booking.platform_fee_ron, 0), 2)));
    v_deposit := GREATEST(0.00, ROUND(COALESCE(v_listing.deposit_ron, 0), 2));

    NEW.currency := 'RON';
    NEW.rental_amount_ron := v_rental;
    NEW.platform_fee_ron := v_fee;
    NEW.owner_payout_ron := GREATEST(0.00, ROUND(v_rental - v_fee, 2));
    NEW.deposit_amount_ron := v_deposit;
    NEW.total_charged_ron := ROUND(v_rental + v_deposit, 2);
    NEW.captured_deposit_ron := 0;
    NEW.released_at := NULL;

    IF NEW.mode = 'stripe' THEN
      -- În modul Stripe real, plata este marcată `paid` / `held` EXCLUSIV de webhook (`service_role`).
      -- Notă: constrângerea CHECK pe `deposit_status` permite ('none', 'held', 'released', 'captured').
      NEW.payment_status := 'unpaid';
      NEW.deposit_status := 'none';
      NEW.paid_at := NULL;
    ELSIF NEW.mode = 'sandbox' THEN
      IF NEW.payment_status NOT IN ('unpaid', 'paid') THEN
        RAISE EXCEPTION 'Status inițial invalid (%) pentru o plată în modul sandbox.', NEW.payment_status;
      END IF;

      IF NEW.payment_status = 'paid' THEN
        NEW.deposit_status := CASE WHEN v_deposit > 0 THEN 'held' ELSE 'none' END;
        NEW.paid_at := COALESCE(NEW.paid_at, NOW());
      ELSE
        NEW.deposit_status := 'none';
        NEW.paid_at := NULL;
      END IF;
    ELSE
      RAISE EXCEPTION 'Mod de plată invalid (%).', NEW.mode;
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE':
  -- 1. Coloanele financiare și de identitate sunt strict imutabile
  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.renter_id IS DISTINCT FROM OLD.renter_id
     OR NEW.owner_id IS DISTINCT FROM OLD.owner_id
     OR NEW.rental_amount_ron IS DISTINCT FROM OLD.rental_amount_ron
     OR NEW.platform_fee_ron IS DISTINCT FROM OLD.platform_fee_ron
     OR NEW.owner_payout_ron IS DISTINCT FROM OLD.owner_payout_ron
     OR NEW.deposit_amount_ron IS DISTINCT FROM OLD.deposit_amount_ron
     OR NEW.total_charged_ron IS DISTINCT FROM OLD.total_charged_ron
     OR NEW.mode IS DISTINCT FROM OLD.mode
     OR NEW.currency IS DISTINCT FROM OLD.currency
  THEN
    RAISE EXCEPTION 'Operație interzisă: Parametrii financiari și de identitate ai unei plăți sunt imutabili.';
  END IF;

  -- 2. Stările finale sau blocate în dispută nu mai pot fi modificate de utilizatori
  IF OLD.payment_status IN ('released', 'refunded', 'disputed') THEN
    RAISE EXCEPTION 'Operație interzisă: Plata se află într-o stare protejată/finală (%).', OLD.payment_status;
  END IF;

  -- 3. Tranziție către 'disputed' (la deschiderea unei dispute comerciale active)
  IF NEW.payment_status = 'disputed' THEN
    IF v_uid NOT IN (OLD.renter_id, OLD.owner_id) THEN
      RAISE EXCEPTION 'Acces interzis: Doar participanții la rezervare pot bloca plata printr-o dispută.';
    END IF;

    IF NOT EXISTS (
      SELECT 1
      FROM public.disputes d
      WHERE d.booking_id = NEW.booking_id
        AND d.status IN ('open', 'under_review')
    ) THEN
      RAISE EXCEPTION 'Operație interzisă: Blocarea plății ca disputată necesită o dispută activă înregistrată.';
    END IF;

    -- Înghețăm intacte datele de garanție și timestamp-urile existente
    NEW.captured_deposit_ron := OLD.captured_deposit_ron;
    NEW.deposit_status := OLD.deposit_status;
    NEW.paid_at := OLD.paid_at;
    NEW.released_at := OLD.released_at;

    RETURN NEW;
  END IF;

  -- 4. Tranziție către 'released' (eliberare Escrow de proprietar în modul sandbox)
  IF NEW.payment_status = 'released' THEN
    IF v_uid IS DISTINCT FROM OLD.owner_id THEN
      RAISE EXCEPTION 'Acces interzis: Doar proprietarul obiectului poate elibera fondurile Escrow.';
    END IF;

    IF OLD.payment_status NOT IN ('paid', 'authorized') THEN
      RAISE EXCEPTION 'Tranziție invalidă: Fondurile pot fi eliberate doar dintr-o plată achitată/autorizată.';
    END IF;

    IF OLD.mode <> 'sandbox' THEN
      RAISE EXCEPTION 'Eliberarea fondurilor în modul Stripe se efectuează exclusiv prin procesatorul de server.';
    END IF;

    SELECT b.status
    INTO v_booking
    FROM public.bookings b
    WHERE b.id = OLD.booking_id;

    IF NOT FOUND OR v_booking.status <> 'completed' THEN
      RAISE EXCEPTION 'Fondurile Escrow pot fi eliberate doar după ce rezervarea este marcată ca finalizată (completed).';
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.disputes d
      WHERE d.booking_id = OLD.booking_id
        AND d.status IN ('open', 'under_review')
    ) THEN
      RAISE EXCEPTION 'Fondurile Escrow nu pot fi eliberate cât timp există o dispută deschisă.';
    END IF;

    IF NEW.captured_deposit_ron < 0 OR NEW.captured_deposit_ron > OLD.deposit_amount_ron THEN
      RAISE EXCEPTION 'Suma garanției reținute (% RON) trebuie să fie cuprinsă între 0 și % RON.',
        NEW.captured_deposit_ron, OLD.deposit_amount_ron;
    END IF;

    IF OLD.deposit_amount_ron = 0 THEN
      NEW.deposit_status := 'none';
      NEW.captured_deposit_ron := 0;
    ELSIF NEW.deposit_status NOT IN ('released', 'captured') THEN
      RAISE EXCEPTION 'Status de garanție invalid la eliberarea Escrow (%).', NEW.deposit_status;
    ELSIF NEW.deposit_status = 'released' THEN
      NEW.captured_deposit_ron := 0;
    END IF;

    NEW.paid_at := OLD.paid_at;
    NEW.released_at := COALESCE(NEW.released_at, NOW());

    RETURN NEW;
  END IF;

  -- 5. Actualizare din 'unpaid' către 'unpaid' (re-inițiere sesiune) sau 'paid' (doar sandbox)
  IF OLD.payment_status = 'unpaid' AND NEW.payment_status IN ('unpaid', 'paid') THEN
    IF v_uid IS DISTINCT FROM OLD.renter_id THEN
      RAISE EXCEPTION 'Acces interzis: Doar chiriașul poate actualiza sesiunea de plată.';
    END IF;

    IF NEW.payment_status = 'paid' THEN
      IF OLD.mode <> 'sandbox' THEN
        RAISE EXCEPTION 'Confirmarea plății Stripe se realizează exclusiv prin webhook semnat.';
      END IF;
      NEW.deposit_status := CASE WHEN OLD.deposit_amount_ron > 0 THEN 'held' ELSE 'none' END;
      NEW.captured_deposit_ron := 0;
      NEW.paid_at := COALESCE(NEW.paid_at, NOW());
      NEW.released_at := NULL;
    ELSE
      NEW.deposit_status := 'none';
      NEW.captured_deposit_ron := 0;
      NEW.paid_at := NULL;
      NEW.released_at := NULL;
    END IF;

    RETURN NEW;
  END IF;

  -- Orice altă tranziție este blocată implicit (Fail-Closed)
  RAISE EXCEPTION 'Tranziție financiară interzisă din starea % în %.', OLD.payment_status, NEW.payment_status;
END;
$$;

DROP TRIGGER IF EXISTS trg_payments_integrity ON public.payments;
CREATE TRIGGER trg_payments_integrity
BEFORE INSERT OR UPDATE ON public.payments
FOR EACH ROW EXECUTE FUNCTION public.enforce_payment_integrity();

-- 4.2 [HIGH-02] Trigger `BEFORE INSERT OR UPDATE` pe `public.payout_accounts`:
--     Împiedică utilizatorii restricționați/banați să își reactiveze singuri
--     contul de încasări și blochează activarea falsă a conturilor Stripe Connect
--     fără webhook semnat (`service_role`).
CREATE OR REPLACE FUNCTION public.protect_payout_account_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL OR NEW.user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Acces interzis: Poți gestiona exclusiv propriul cont de încasări.';
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate modifica setările de încasări.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
      RAISE EXCEPTION 'Operație interzisă: Titularul contului de încasări nu poate fi schimbat.';
    END IF;

    IF OLD.onboarding_status = 'restricted' THEN
      RAISE EXCEPTION 'Contul de încasări este restricționat de un administrator.';
    END IF;

    IF NEW.mode = 'stripe' AND (
      (NEW.onboarding_status = 'active' AND (OLD.mode <> 'stripe' OR OLD.onboarding_status IS DISTINCT FROM 'active'))
      OR (COALESCE(NEW.payouts_enabled, FALSE) = TRUE AND (OLD.mode <> 'stripe' OR COALESCE(OLD.payouts_enabled, FALSE) IS DISTINCT FROM TRUE))
      OR (COALESCE(NEW.charges_enabled, FALSE) = TRUE AND (OLD.mode <> 'stripe' OR COALESCE(OLD.charges_enabled, FALSE) IS DISTINCT FROM TRUE))
    ) THEN
      RAISE EXCEPTION 'Statusul Stripe Connect este actualizat exclusiv prin webhook.';
    END IF;

    RETURN NEW;
  END IF;

  -- TG_OP = 'INSERT':
  -- Notă: în PostgreSQL, `.upsert()` rulează `BEFORE INSERT` înainte de `ON CONFLICT DO UPDATE`.
  -- Blocăm orice activare directă a unui cont Stripe nou, permițând doar re-trimiterea
  -- nemodificată a unui cont Stripe deja activat anterior prin webhook.
  IF NEW.mode = 'stripe' AND (
    NEW.onboarding_status = 'active'
    OR COALESCE(NEW.payouts_enabled, FALSE) = TRUE
    OR COALESCE(NEW.charges_enabled, FALSE) = TRUE
  ) THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.payout_accounts pa
      WHERE pa.user_id = NEW.user_id
        AND pa.mode = 'stripe'
        AND pa.onboarding_status = 'active'
        AND (NOT COALESCE(NEW.payouts_enabled, FALSE) OR pa.payouts_enabled = TRUE)
        AND (NOT COALESCE(NEW.charges_enabled, FALSE) OR pa.charges_enabled = TRUE)
    ) THEN
      RAISE EXCEPTION 'Statusul Stripe Connect este actualizat exclusiv prin webhook.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_payout_accounts_integrity ON public.payout_accounts;
CREATE TRIGGER trg_payout_accounts_integrity
BEFORE INSERT OR UPDATE ON public.payout_accounts
FOR EACH ROW EXECUTE FUNCTION public.protect_payout_account_integrity();


-- ============================================================================
-- SECȚIUNEA 5: [CRIT-03], [CRIT-04] & [LOW-01] HARDENING OTP, KYB & RPC-URI
-- ============================================================================

-- 5.1 Eliminăm accesul direct de citire și actualizare pe `public.phone_otp_codes`
--     (un atacator nu mai poate citi `code_hash` sau reseta `attempts` / `consumed_at`).
DROP POLICY IF EXISTS "phone_otp_codes_select_own" ON public.phone_otp_codes;
DROP POLICY IF EXISTS "phone_otp_codes_update_own" ON public.phone_otp_codes;

DROP POLICY IF EXISTS "phone_otp_codes_insert_own" ON public.phone_otp_codes;
CREATE POLICY "phone_otp_codes_insert_own"
  ON public.phone_otp_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = user_id
    AND NOT public.is_user_currently_banned(auth.uid())
    AND attempts = 0
    AND consumed_at IS NULL
  );

-- 5.2 Întărim `public.complete_phone_otp_verification(TEXT, TEXT)` cu blocare
--     atomică `FOR UPDATE` (anti-race condition / anti-brute-force concurent)
--     și verificare stare de suspendare.
CREATE OR REPLACE FUNCTION public.complete_phone_otp_verification(
  p_phone TEXT,
  p_code_hash TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_otp RECORD;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate efectua verificarea telefonică.';
  END IF;

  IF p_phone IS NULL OR btrim(p_phone) = '' OR p_code_hash IS NULL OR btrim(p_code_hash) = '' THEN
    RETURN FALSE;
  END IF;

  -- Blocăm atomic cu `FOR UPDATE` cel mai recent cod activ neconsumat al acestui
  -- utilizator pentru numărul solicitat (serializează încercările concurente).
  SELECT id, code_hash, attempts
  INTO v_otp
  FROM public.phone_otp_codes
  WHERE user_id = v_uid
    AND phone = p_phone
    AND consumed_at IS NULL
    AND expires_at > NOW()
  ORDER BY created_at DESC
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND OR v_otp.attempts >= 5 THEN
    RETURN FALSE;
  END IF;

  IF v_otp.code_hash IS DISTINCT FROM p_code_hash THEN
    UPDATE public.phone_otp_codes
    SET attempts = attempts + 1
    WHERE id = v_otp.id;
    RETURN FALSE;
  END IF;

  -- Consumăm toate codurile active ale aceluiași telefon pentru a preveni replay-ul
  UPDATE public.phone_otp_codes
  SET consumed_at = NOW()
  WHERE user_id = v_uid
    AND phone = p_phone
    AND consumed_at IS NULL;

  -- Activăm flag-ul local tranzacției curente (`is_local = true`)
  PERFORM set_config('renta.trusted_verification', 'on', true);

  INSERT INTO public.profile_private (id, phone, phone_verified, updated_at)
  VALUES (v_uid, p_phone, TRUE, NOW())
  ON CONFLICT (id) DO UPDATE SET
    phone = EXCLUDED.phone,
    phone_verified = TRUE,
    updated_at = NOW();

  UPDATE public.profiles
  SET phone_verified = TRUE, updated_at = NOW()
  WHERE id = v_uid;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_phone_otp_verification(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_phone_otp_verification(TEXT, TEXT) TO authenticated, service_role;

-- 5.3 [CRIT-04] Întărim `public.complete_company_kyb_verification(TEXT, TEXT, TEXT)`
--     cu verificare ban, validare format CUI + cifră de control oficială ANAF (753217532)
--     și `REVOKE ALL FROM PUBLIC`.
CREATE OR REPLACE FUNCTION public.complete_company_kyb_verification(
  p_cui TEXT,
  p_company_name TEXT,
  p_company_address TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_cui TEXT;
  v_clean_name TEXT;
  v_clean_address TEXT;
  v_body TEXT;
  v_control_digit INT;
  v_weights INT[] := ARRAY[7, 5, 3, 2, 1, 7, 5, 3, 2];
  v_sum INT := 0;
  v_computed INT;
  v_idx INT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN FALSE;
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate efectua verificarea firmei (KYB).';
  END IF;

  -- Curățăm prefixul opțional 'RO' și eventualele spații/cratime
  v_clean_cui := regexp_replace(
    regexp_replace(upper(btrim(COALESCE(p_cui, ''))), '^RO', ''),
    '[\s-]+',
    '',
    'g'
  );

  IF v_clean_cui !~ '^[0-9]{2,10}$' THEN
    RAISE EXCEPTION 'Format CUI invalid: trebuie să conțină între 2 și 10 cifre (opțional cu prefix RO).';
  END IF;

  -- Verificăm algoritmul oficial ANAF pentru cifra de control (cheia 753217532)
  v_control_digit := substr(v_clean_cui, length(v_clean_cui), 1)::INT;
  v_body := lpad(substr(v_clean_cui, 1, length(v_clean_cui) - 1), 9, '0');

  FOR v_idx IN 1..9 LOOP
    v_sum := v_sum + (substr(v_body, v_idx, 1)::INT * v_weights[v_idx]);
  END LOOP;

  v_computed := (v_sum * 10) % 11;
  IF v_computed = 10 THEN
    v_computed := 0;
  END IF;

  IF v_computed <> v_control_digit THEN
    RAISE EXCEPTION 'CUI invalid: cifra de control nu corespunde algoritmului oficial ANAF.';
  END IF;

  v_clean_name := NULLIF(btrim(COALESCE(p_company_name, '')), '');
  v_clean_address := NULLIF(btrim(COALESCE(p_company_address, '')), '');

  IF v_clean_name IS NOT NULL AND char_length(v_clean_name) > 200 THEN
    RAISE EXCEPTION 'Denumirea firmei nu poate depăși 200 de caractere.';
  END IF;

  IF v_clean_address IS NOT NULL AND char_length(v_clean_address) > 400 THEN
    RAISE EXCEPTION 'Adresa sediului nu poate depăși 400 de caractere.';
  END IF;

  PERFORM set_config('renta.trusted_verification', 'on', true);

  INSERT INTO public.profile_private (id, company_cui, updated_at)
  VALUES (v_uid, v_clean_cui, NOW())
  ON CONFLICT (id) DO UPDATE SET
    company_cui = EXCLUDED.company_cui,
    updated_at = NOW();

  UPDATE public.profiles
  SET
    account_type = 'company',
    kyb_verified = TRUE,
    company_name = v_clean_name,
    company_address = v_clean_address,
    kyb_verified_at = NOW(),
    updated_at = NOW()
  WHERE id = v_uid;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.complete_company_kyb_verification(TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.complete_company_kyb_verification(TEXT, TEXT, TEXT) TO authenticated, service_role;

-- 5.4 [LOW-01] `public.get_booking_partner_phone(UUID)` fără oracol de existență
--     Întoarce uniform `NULL` indiferent dacă rezervarea nu există, nu aparține
--     apelantului sau nu este confirmată/finalizată.
CREATE OR REPLACE FUNCTION public.get_booking_partner_phone(p_booking_id UUID)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_target_user_id UUID;
  v_phone TEXT;
BEGIN
  IF v_uid IS NULL OR p_booking_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT
    CASE
      WHEN b.renter_id = v_uid THEN b.owner_id
      WHEN b.owner_id = v_uid THEN b.renter_id
      ELSE NULL
    END
  INTO v_target_user_id
  FROM public.bookings b
  WHERE b.id = p_booking_id
    AND (b.renter_id = v_uid OR b.owner_id = v_uid)
    AND b.status IN ('confirmed', 'completed');

  IF v_target_user_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT pp.phone
  INTO v_phone
  FROM public.profile_private pp
  WHERE pp.id = v_target_user_id;

  RETURN v_phone;
END;
$$;

REVOKE ALL ON FUNCTION public.get_booking_partner_phone(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_booking_partner_phone(UUID) TO authenticated, service_role;

-- 5.5 [LOW-01] Principle of Least Privilege pe `get_listing_unavailable_ranges(UUID)`
REVOKE ALL ON FUNCTION public.get_listing_unavailable_ranges(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_listing_unavailable_ranges(UUID) TO anon, authenticated, service_role;


-- ============================================================================
-- SECȚIUNEA 6: [HIGH-01] HARDENING `public.create_system_notification(...)`
-- ============================================================================
-- Previne spam-ul / phishing-ul in-app către utilizatori arbitrari:
--   - Utilizatorii obișnuiți NU pot trimite notificări `type = 'system'`.
--   - Utilizatorii obișnuiți pot notifica EXCLUSIV partenerul dintr-o rezervare
--     validă (`p_booking_id`) la care participă amândoi.
--   - Validează lungimea titlului/corpului și impune `p_action_url` relativ sigur.
CREATE OR REPLACE FUNCTION public.create_system_notification(
  p_user_id UUID,
  p_type TEXT,
  p_title TEXT,
  p_body TEXT,
  p_action_url TEXT DEFAULT NULL,
  p_booking_id UUID DEFAULT NULL,
  p_email_sent BOOLEAN DEFAULT FALSE
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_service BOOLEAN := (auth.role() = 'service_role');
  v_clean_title TEXT := btrim(COALESCE(p_title, ''));
  v_clean_body TEXT := btrim(COALESCE(p_body, ''));
  v_clean_url TEXT := NULLIF(btrim(COALESCE(p_action_url, '')), '');
  v_id UUID;
BEGIN
  IF NOT v_is_service THEN
    IF v_caller IS NULL THEN
      RAISE EXCEPTION 'Neautentificat';
    END IF;

    IF public.is_user_currently_banned(v_caller) THEN
      RAISE EXCEPTION 'Contul tău este suspendat și nu poate trimite notificări.';
    END IF;

    IF NOT public.is_current_user_admin() THEN
      IF p_type = 'system' THEN
        RAISE EXCEPTION 'Acces interzis: Doar administratorii pot trimite notificări de sistem.';
      END IF;

      IF p_booking_id IS NULL THEN
        RAISE EXCEPTION 'Acces interzis: Notificarea necesită o rezervare asociată validă.';
      END IF;

      IF NOT EXISTS (
        SELECT 1
        FROM public.bookings b
        WHERE b.id = p_booking_id
          AND (
            (b.renter_id = v_caller AND b.owner_id = p_user_id)
            OR (b.owner_id = v_caller AND b.renter_id = p_user_id)
          )
      ) THEN
        RAISE EXCEPTION 'Acces interzis: Destinatarul nu este partenerul tău în această rezervare.';
      END IF;
    END IF;
  END IF;

  IF char_length(v_clean_title) < 1 OR char_length(v_clean_title) > 200 THEN
    RAISE EXCEPTION 'Titlul notificării trebuie să aibă între 1 și 200 de caractere.';
  END IF;

  IF char_length(v_clean_body) < 1 OR char_length(v_clean_body) > 1500 THEN
    RAISE EXCEPTION 'Conținutul notificării trebuie să aibă între 1 și 1500 de caractere.';
  END IF;

  IF v_clean_url IS NOT NULL AND v_clean_url !~ '^/([^/\\]|$)' THEN
    RAISE EXCEPTION 'URL-ul acțiunii trebuie să fie o cale internă relativă validă (începând cu /).';
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    action_url,
    booking_id,
    email_sent
  )
  VALUES (
    p_user_id,
    p_type,
    v_clean_title,
    v_clean_body,
    v_clean_url,
    p_booking_id,
    COALESCE(p_email_sent, FALSE)
  )
  RETURNING id INTO v_id;

  RETURN v_id;
END;
$$;

REVOKE ALL ON FUNCTION public.create_system_notification(UUID, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_system_notification(UUID, TEXT, TEXT, TEXT, TEXT, UUID, BOOLEAN) TO authenticated, service_role;


-- ============================================================================
-- SECȚIUNEA 7: [HIGH-03..06] & [MED-04] HARDENING `invoices`, `disputes`,
-- `reviews`, `listings`, `listing_images`, `handover_proofs` & STORAGE
-- ============================================================================

-- 7.1 [HIGH-03] `public.invoices` — Confidențialitate fiscală & integritate la INSERT
--     Factura de comision SRL este emisă către PROPRIETAR (conține date fiscale/CUI),
--     deci chiriașul NU trebuie să o poată citi.
DROP POLICY IF EXISTS "invoices_select_participants" ON public.invoices;
DROP POLICY IF EXISTS "invoices_select_admin" ON public.invoices;
DROP POLICY IF EXISTS "invoices_select_owner_or_admin" ON public.invoices;
CREATE POLICY "invoices_select_owner_or_admin"
  ON public.invoices
  FOR SELECT
  TO authenticated
  USING (auth.uid() = owner_id OR public.is_current_user_admin());

DROP POLICY IF EXISTS "invoices_insert_owner" ON public.invoices;
CREATE POLICY "invoices_insert_owner"
  ON public.invoices
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

CREATE OR REPLACE FUNCTION public.enforce_invoice_insert_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_is_admin BOOLEAN := FALSE;
  v_booking RECORD;
  v_payment RECORD;
  v_expected_fee NUMERIC(10, 2);
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Trebuie să fii autentificat pentru a emite o factură.';
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate emite facturi.';
  END IF;

  v_is_admin := public.is_current_user_admin();

  SELECT
    b.id,
    b.owner_id,
    b.renter_id,
    b.platform_fee_ron,
    b.status
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = NEW.booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rezervarea asociată facturii nu a fost găsită.';
  END IF;

  IF v_booking.status <> 'completed' THEN
    RAISE EXCEPTION 'Factura de comision poate fi emisă doar pentru o rezervare finalizată (completed).';
  END IF;

  IF NOT v_is_admin AND v_uid IS DISTINCT FROM v_booking.owner_id THEN
    RAISE EXCEPTION 'Acces interzis: Doar proprietarul obiectului poate emite factura aferentă rezervării.';
  END IF;

  IF NEW.owner_id IS DISTINCT FROM v_booking.owner_id
     OR NEW.renter_id IS DISTINCT FROM v_booking.renter_id THEN
    RAISE EXCEPTION 'Participanții facturii nu corespund rezervării asociate.';
  END IF;

  -- Verificăm opțional plata asociată și extragem comisionul oficial de referință
  SELECT p.id, p.platform_fee_ron
  INTO v_payment
  FROM public.payments p
  WHERE p.booking_id = v_booking.id;

  IF NEW.payment_id IS NOT NULL AND (NOT FOUND OR v_payment.id IS DISTINCT FROM NEW.payment_id) THEN
    RAISE EXCEPTION 'Identificatorul plății nu corespunde rezervării facturate.';
  END IF;

  v_expected_fee := COALESCE(v_payment.platform_fee_ron, v_booking.platform_fee_ron, 0);

  -- Constrângerea CHECK pe `invoices.efactura_status` permite
  -- ('not_applicable', 'pending_anaf', 'submitted', 'accepted', 'rejected').
  -- Blocăm setarea directă în 'accepted' / 'rejected' de către client.
  IF NOT v_is_admin AND NEW.efactura_status NOT IN ('not_applicable', 'pending_anaf', 'submitted') THEN
    RAISE EXCEPTION 'Status RO e-Factura nepermis la emiterea inițială (%).', NEW.efactura_status;
  END IF;

  -- Coerență contabilă: totalul facturat trebuie să corespundă comisionului platformei
  -- (toleranță 0.05 RON pentru rotunjiri TVA) și subtotal + TVA = total.
  IF ABS(NEW.total_ron - v_expected_fee) > 0.05 THEN
    RAISE EXCEPTION 'Valoarea totală a facturii (% RON) nu corespunde comisionului rezervării (% RON).',
      NEW.total_ron, v_expected_fee;
  END IF;

  IF ABS((NEW.subtotal_ron + NEW.vat_amount_ron) - NEW.total_ron) > 0.05 THEN
    RAISE EXCEPTION 'Defalcarea fiscală a facturii (subtotal + TVA) nu corespunde totalului.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_invoices_insert_integrity ON public.invoices;
CREATE TRIGGER trg_invoices_insert_integrity
BEFORE INSERT ON public.invoices
FOR EACH ROW EXECUTE FUNCTION public.enforce_invoice_insert_integrity();

-- 7.2 [HIGH-04] `public.disputes` — Integritate la deschiderea unei dispute
--     Previne inserarea directă a unei dispute pre-soluționate sau pe rezervări
--     neconfirmate (`pending` / `cancelled` / `rejected`).
DROP POLICY IF EXISTS "disputes_insert_participants" ON public.disputes;
CREATE POLICY "disputes_insert_participants"
  ON public.disputes
  FOR INSERT
  TO authenticated
  WITH CHECK (
    opened_by = auth.uid()
    AND NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = disputes.booking_id
        AND b.status IN ('confirmed', 'completed')
        AND (b.renter_id = auth.uid() OR b.owner_id = auth.uid())
    )
  );

CREATE OR REPLACE FUNCTION public.enforce_dispute_insert_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_booking RECORD;
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF v_uid IS NULL OR NEW.opened_by IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Acces interzis: Disputa trebuie deschisă în nume propriu.';
  END IF;

  IF public.is_user_currently_banned(v_uid) THEN
    RAISE EXCEPTION 'Contul tău este suspendat și nu poate deschide dispute noi.';
  END IF;

  SELECT b.id, b.renter_id, b.owner_id, b.status
  INTO v_booking
  FROM public.bookings b
  WHERE b.id = NEW.booking_id;

  IF NOT FOUND OR v_uid NOT IN (v_booking.renter_id, v_booking.owner_id) THEN
    RAISE EXCEPTION 'Acces interzis: Doar participanții la rezervare pot deschide o dispută.';
  END IF;

  IF v_booking.status NOT IN ('confirmed', 'completed') THEN
    RAISE EXCEPTION 'O dispută poate fi deschisă doar pentru rezervări confirmate sau finalizate.';
  END IF;

  -- Forțăm starea inițială curată (câmpurile de rezoluție sunt setate exclusiv de admin)
  NEW.status := 'open';
  NEW.resolved_amount_ron := NULL;
  NEW.resolution_notes := NULL;
  NEW.resolved_by := NULL;
  NEW.resolved_at := NULL;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_disputes_insert_integrity ON public.disputes;
CREATE TRIGGER trg_disputes_insert_integrity
BEFORE INSERT ON public.disputes
FOR EACH ROW EXECUTE FUNCTION public.enforce_dispute_insert_integrity();

-- 7.3 [HIGH-05] `public.reviews` — Asociere strictă `listing_id` + `target_user_id`,
--     verificare ban pe UPDATE/DELETE și imutabilitate chei străine.
DROP POLICY IF EXISTS "reviews_insert_completed_booking_participant" ON public.reviews;
CREATE POLICY "reviews_insert_completed_booking_participant"
  ON public.reviews
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = author_id
    AND NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = reviews.booking_id
        AND b.status = 'completed'
        AND b.listing_id = reviews.listing_id
        AND (
          (b.renter_id = auth.uid() AND b.owner_id = reviews.target_user_id)
          OR (b.owner_id = auth.uid() AND b.renter_id = reviews.target_user_id)
        )
    )
  );

DROP POLICY IF EXISTS "reviews_update_author" ON public.reviews;
CREATE POLICY "reviews_update_author"
  ON public.reviews
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = author_id
    AND NOT public.is_user_currently_banned(auth.uid())
  )
  WITH CHECK (
    auth.uid() = author_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "reviews_delete_author" ON public.reviews;
CREATE POLICY "reviews_delete_author"
  ON public.reviews
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = author_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

CREATE OR REPLACE FUNCTION public.protect_review_immutable_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.author_id IS DISTINCT FROM OLD.author_id
     OR NEW.target_user_id IS DISTINCT FROM OLD.target_user_id
     OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
  THEN
    RAISE EXCEPTION 'Operație interzisă: Legăturile unei recenzii (rezervare, autor, destinatar, anunț) sunt imutabile.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_reviews_protect_immutable ON public.reviews;
CREATE TRIGGER trg_reviews_protect_immutable
BEFORE UPDATE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.protect_review_immutable_columns();

-- 7.4 [HIGH-06] `public.listings` & `public.listing_images` — Enforcement ban +
--     extindere protecție coloane de sistem (`rating_avg`, `rating_count`,
--     `catalog_code`, anti-dezarhivare de către non-admin).
DROP POLICY IF EXISTS "listings_insert_owner" ON public.listings;
CREATE POLICY "listings_insert_owner"
  ON public.listings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "listings_update_owner" ON public.listings;
CREATE POLICY "listings_update_owner"
  ON public.listings
  FOR UPDATE
  TO authenticated
  USING (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  )
  WITH CHECK (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "listings_delete_owner" ON public.listings;
CREATE POLICY "listings_delete_owner"
  ON public.listings
  FOR DELETE
  TO authenticated
  USING (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "listing_images_insert_owner" ON public.listing_images;
CREATE POLICY "listing_images_insert_owner"
  ON public.listing_images
  FOR INSERT
  TO authenticated
  WITH CHECK (
    NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "listing_images_update_owner" ON public.listing_images;
CREATE POLICY "listing_images_update_owner"
  ON public.listing_images
  FOR UPDATE
  TO authenticated
  USING (
    NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.owner_id = auth.uid()
    )
  )
  WITH CHECK (
    NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.owner_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "listing_images_delete_owner" ON public.listing_images;
CREATE POLICY "listing_images_delete_owner"
  ON public.listing_images
  FOR DELETE
  TO authenticated
  USING (
    NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1
      FROM public.listings l
      WHERE l.id = listing_images.listing_id
        AND l.owner_id = auth.uid()
    )
  );

CREATE OR REPLACE FUNCTION public.protect_listing_admin_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_privileged_override BOOLEAN := (
    auth.role() = 'service_role'
    OR COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
    OR (auth.role() IS NULL AND session_user IN ('postgres', 'supabase_admin'))
  );
  v_trusted_rating_recalc BOOLEAN := (
    COALESCE(current_setting('renta.trusted_rating_recalc', true), '') = 'on'
  );
  v_is_admin BOOLEAN := FALSE;
BEGIN
  IF v_is_privileged_override THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NOT NULL THEN
    v_is_admin := public.is_current_user_admin();
  END IF;

  IF v_is_admin THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF COALESCE(NEW.is_featured, FALSE) = TRUE OR NEW.featured_until IS NOT NULL THEN
      RAISE EXCEPTION 'Operatie interzisa: Promovarea unui anunt (is_featured) poate fi setata exclusiv de un administrator.';
    END IF;

    -- Rating-ul unui anunț nou este întotdeauna inițializat curat
    NEW.rating_avg := NULL;
    NEW.rating_count := 0;
    RETURN NEW;
  END IF;

  -- TG_OP = 'UPDATE':
  IF NEW.is_featured IS DISTINCT FROM OLD.is_featured
     OR NEW.featured_until IS DISTINCT FROM OLD.featured_until THEN
    RAISE EXCEPTION 'Operatie interzisa: Doar un administrator poate modifica statutul de promovare (is_featured) al unui anunt.';
  END IF;

  IF NEW.catalog_code IS DISTINCT FROM OLD.catalog_code THEN
    RAISE EXCEPTION 'Operatie interzisa: Codul de catalog al anuntului este imutabil.';
  END IF;

  -- Un anunț arhivat (ex. moderat de admin sau cu istoric GDPR) nu poate fi
  -- reactivat înapoi ca 'available' de către un utilizator obișnuit.
  IF OLD.status = 'archived' AND NEW.status = 'available' THEN
    RAISE EXCEPTION 'Operatie interzisa: Un anunt arhivat nu poate fi reactivat decat de un administrator.';
  END IF;

  -- `rating_avg` și `rating_count` pot fi modificate DOAR prin `recalculate_ratings()`
  IF NOT v_trusted_rating_recalc THEN
    NEW.rating_avg := OLD.rating_avg;
    NEW.rating_count := OLD.rating_count;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_listing_admin_cols ON public.listings;
CREATE TRIGGER trg_protect_listing_admin_cols
BEFORE INSERT OR UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.protect_listing_admin_columns();

-- 7.5 [MED-04] `public.handover_proofs` & Supabase Storage Hardening
--     1) Eliminăm ștergerea probelor foto din Storage (audit trail imutabil pt. dispute).
--     2) Validăm prefixul exact al căii `storage_path`, statusul rezervării și lipsa ban-ului.
--     3) Impunem MIME types strict JPEG/PNG/WebP și limitele de mărime pe toate bucket-urile.
--     4) Adăugăm verificarea de ban pe politicile Storage (`listing-images`, `avatars`, `handover-proofs`).
DROP POLICY IF EXISTS "storage_handover_proofs_delete_own" ON storage.objects;

DROP POLICY IF EXISTS "handover_proofs_insert_participants" ON public.handover_proofs;
CREATE POLICY "handover_proofs_insert_participants"
  ON public.handover_proofs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    uploaded_by = auth.uid()
    AND NOT public.is_user_currently_banned(auth.uid())
    AND storage_path LIKE (booking_id::text || '/' || auth.uid()::text || '/%')
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id = handover_proofs.booking_id
        AND b.status IN ('confirmed', 'completed')
        AND (b.renter_id = auth.uid() OR b.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "storage_handover_proofs_insert_participants" ON storage.objects;
CREATE POLICY "storage_handover_proofs_insert_participants"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'handover-proofs'
    AND NOT public.is_user_currently_banned(auth.uid())
    AND (storage.foldername(name))[2] = auth.uid()::text
    AND EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.id::text = (storage.foldername(name))[1]
        AND b.status IN ('confirmed', 'completed')
        AND (b.renter_id = auth.uid() OR b.owner_id = auth.uid())
    )
  );

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
  file_size_limit = 5242880
WHERE id = 'listing-images';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
  file_size_limit = 2097152
WHERE id = 'avatars';

UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'],
  file_size_limit = 5242880
WHERE id = 'handover-proofs';

-- Politici Storage cu verificare ban pentru `listing-images`
DROP POLICY IF EXISTS "storage_listing_images_insert_own_folder" ON storage.objects;
CREATE POLICY "storage_listing_images_insert_own_folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "storage_listing_images_update_own_folder" ON storage.objects;
CREATE POLICY "storage_listing_images_update_own_folder"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  )
  WITH CHECK (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "storage_listing_images_delete_own_folder" ON storage.objects;
CREATE POLICY "storage_listing_images_delete_own_folder"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );

-- Politici Storage cu verificare ban pentru `avatars`
DROP POLICY IF EXISTS "storage_avatars_insert_own_folder" ON storage.objects;
CREATE POLICY "storage_avatars_insert_own_folder"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "storage_avatars_update_own_folder" ON storage.objects;
CREATE POLICY "storage_avatars_update_own_folder"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "storage_avatars_delete_own_folder" ON storage.objects;
CREATE POLICY "storage_avatars_delete_own_folder"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND NOT public.is_user_currently_banned(auth.uid())
  );


-- ============================================================================
-- SECȚIUNEA 8: [MED-02] ANTI-ENUMERARE `public.promo_codes` & RPC EXACT
-- ============================================================================

-- 8.1 Eliminăm posibilitatea ca un utilizator obișnuit să listeze toate cupoanele
--     active din baza de date; doar administratorii pot interoga direct tabela.
DROP POLICY IF EXISTS "promo_codes_select_active_or_admin" ON public.promo_codes;
DROP POLICY IF EXISTS "promo_codes_select_admin" ON public.promo_codes;
CREATE POLICY "promo_codes_select_admin"
  ON public.promo_codes
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- 8.2 RPC securizat de căutare exactă a unui singur cupon activ (`validate_promo_code_exact`)
DROP FUNCTION IF EXISTS public.validate_promo_code_exact(TEXT);

CREATE OR REPLACE FUNCTION public.validate_promo_code_exact(
  p_code TEXT
)
RETURNS TABLE (
  id UUID,
  code TEXT,
  description TEXT,
  discount_type TEXT,
  discount_value NUMERIC,
  min_order_ron NUMERIC,
  max_uses INT,
  uses_count INT,
  category_slug TEXT,
  expires_at TIMESTAMPTZ,
  is_active BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_clean_code TEXT := upper(btrim(COALESCE(p_code, '')));
BEGIN
  IF auth.role() <> 'service_role' THEN
    IF v_uid IS NULL OR public.is_user_currently_banned(v_uid) THEN
      RETURN;
    END IF;
  END IF;

  IF v_clean_code = '' OR v_clean_code !~ '^[A-Z0-9_-]{3,32}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    pc.id,
    pc.code,
    pc.description,
    pc.discount_type,
    pc.discount_value,
    pc.min_order_ron,
    pc.max_uses,
    pc.uses_count,
    pc.category_slug,
    pc.expires_at,
    pc.is_active
  FROM public.promo_codes pc
  WHERE pc.code = v_clean_code
    AND pc.is_active = TRUE
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.validate_promo_code_exact(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_promo_code_exact(TEXT) TO authenticated, service_role;

-- 8.3 Întărim `increment_promo_code_usage(TEXT)`:
--     Previne epuizarea artificială (DoS) a contorului `max_uses` de către un
--     atacator care apelează RPC-ul în buclă fără a crea o rezervare reală.
CREATE OR REPLACE FUNCTION public.increment_promo_code_usage(
  p_code TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_is_service BOOLEAN := (auth.role() = 'service_role');
  v_clean_code TEXT := upper(btrim(COALESCE(p_code, '')));
  v_updated_id UUID;
BEGIN
  IF NOT v_is_service THEN
    IF v_caller_id IS NULL THEN
      RAISE EXCEPTION 'Neautentificat';
    END IF;

    IF public.is_user_currently_banned(v_caller_id) THEN
      RAISE EXCEPTION 'Contul tău este suspendat.';
    END IF;
  END IF;

  IF v_clean_code = '' THEN
    RETURN FALSE;
  END IF;

  -- Pentru apeluri non-admin / non-service_role, cerem existența unei rezervări
  -- reale create de utilizatorul curent în ultimele 3 minute cu acest cod promoțional.
  IF NOT v_is_service AND NOT public.is_current_user_admin() THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.bookings b
      WHERE b.renter_id = v_caller_id
        AND b.promo_code = v_clean_code
        AND b.created_at >= NOW() - INTERVAL '3 minutes'
    ) THEN
      RETURN FALSE;
    END IF;
  END IF;

  UPDATE public.promo_codes
  SET
    uses_count = uses_count + 1,
    updated_at = NOW()
  WHERE code = v_clean_code
    AND is_active = TRUE
    AND (expires_at IS NULL OR expires_at > NOW())
    AND (max_uses IS NULL OR uses_count < max_uses)
  RETURNING id INTO v_updated_id;

  RETURN v_updated_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.increment_promo_code_usage(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_promo_code_usage(TEXT) TO authenticated, service_role;


-- ============================================================================
-- SECȚIUNEA 9: [MED-06] FIX POLITICI `anon` vs `authenticated` & `listing_reports`
-- ============================================================================
-- În PostgreSQL, `is_current_user_admin()` are `REVOKE ALL FROM PUBLIC` și
-- `GRANT EXECUTE TO authenticated`. Dacă o politică aplicabilă rolului `anon`
-- (fără `TO authenticated`) apelează `is_current_user_admin()`, vizitatorii
-- neautentificați primesc eroare `permission denied for function`.
-- Fixăm toate politicile din Migrațiile 008, 009 și 010.

-- 9.1 Separare curată `anon` vs `authenticated` pe `public.platform_categories`
DROP POLICY IF EXISTS "platform_categories_select_public_or_admin" ON public.platform_categories;
DROP POLICY IF EXISTS "platform_categories_select_active_or_admin" ON public.platform_categories;
DROP POLICY IF EXISTS "platform_categories_select_anon" ON public.platform_categories;
DROP POLICY IF EXISTS "platform_categories_select_authenticated" ON public.platform_categories;

CREATE POLICY "platform_categories_select_anon"
  ON public.platform_categories
  FOR SELECT
  TO anon
  USING (is_active = TRUE);

CREATE POLICY "platform_categories_select_authenticated"
  ON public.platform_categories
  FOR SELECT
  TO authenticated
  USING (is_active = TRUE OR public.is_current_user_admin());

-- 9.2 Separare curată `anon` vs `authenticated` pe `public.platform_cities`
DROP POLICY IF EXISTS "platform_cities_select_public_or_admin" ON public.platform_cities;
DROP POLICY IF EXISTS "platform_cities_select_active_or_admin" ON public.platform_cities;
DROP POLICY IF EXISTS "platform_cities_select_anon" ON public.platform_cities;
DROP POLICY IF EXISTS "platform_cities_select_authenticated" ON public.platform_cities;

CREATE POLICY "platform_cities_select_anon"
  ON public.platform_cities
  FOR SELECT
  TO anon
  USING (is_active = TRUE);

CREATE POLICY "platform_cities_select_authenticated"
  ON public.platform_cities
  FOR SELECT
  TO authenticated
  USING (is_active = TRUE OR public.is_current_user_admin());

-- 9.3 Adăugăm `TO authenticated` pe toate politicile `*_admin` din Migrațiile 008 & 009
DROP POLICY IF EXISTS "admin_audit_logs_select_admin" ON public.admin_audit_logs;
CREATE POLICY "admin_audit_logs_select_admin"
  ON public.admin_audit_logs
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "listing_reports_select_admin_or_own" ON public.listing_reports;
CREATE POLICY "listing_reports_select_admin_or_own"
  ON public.listing_reports
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin() OR auth.uid() = reporter_id);

DROP POLICY IF EXISTS "listing_reports_update_admin" ON public.listing_reports;
CREATE POLICY "listing_reports_update_admin"
  ON public.listing_reports
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "disputes_select_admin" ON public.disputes;
CREATE POLICY "disputes_select_admin"
  ON public.disputes
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "payments_select_admin" ON public.payments;
CREATE POLICY "payments_select_admin"
  ON public.payments
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "listings_select_admin" ON public.listings;
CREATE POLICY "listings_select_admin"
  ON public.listings
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "profiles_select_admin" ON public.profiles;
CREATE POLICY "profiles_select_admin"
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "bookings_select_admin" ON public.bookings;
CREATE POLICY "bookings_select_admin"
  ON public.bookings
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "profile_private_select_admin" ON public.profile_private;
CREATE POLICY "profile_private_select_admin"
  ON public.profile_private
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- 9.4 Întărim politicile de INSERT cu `TO authenticated` (`bookings`, `payments`, `listing_reports`)
DROP POLICY IF EXISTS "bookings_insert_renter" ON public.bookings;
CREATE POLICY "bookings_insert_renter"
  ON public.bookings
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = renter_id
    AND renter_id <> owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "payments_insert_renter" ON public.payments;
CREATE POLICY "payments_insert_renter"
  ON public.payments
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = renter_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "listing_reports_insert_own" ON public.listing_reports;
CREATE POLICY "listing_reports_insert_own"
  ON public.listing_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (
    auth.uid() = reporter_id
    AND status = 'open'
    AND NOT public.is_user_currently_banned(auth.uid())
  );


-- ============================================================================
-- SECȚIUNEA 10: [LOW-03..06] GDPR HARDENING, VALIDARE URL ADMIN & COMPATIBILITATE
-- RPC-URI ADMIN CU NOILE TRIGGER-E DE PROTECȚIE
-- ============================================================================

-- 10.1 Întărire `public.anonymize_my_account_gdpr()` (Art. 17 GDPR):
--      - Blochează anonimizarea dacă există rezervări active (`pending` / `confirmed`),
--        dispute deschise (`open` / `under_review`) sau garanții blocate (`held`) /
--        plăți în dispută (`disputed`).
--      - Șterge codurile OTP reziduale din `public.phone_otp_codes`.
--      - Curăță datele bancare/Stripe (`iban_last4`, `stripe_account_id`) din `payout_accounts`.
CREATE OR REPLACE FUNCTION public.anonymize_my_account_gdpr()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_active_bookings INT := 0;
  v_open_disputes INT := 0;
  v_held_payments INT := 0;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Trebuie să fii autentificat pentru a șterge și anonimiza contul.';
  END IF;

  -- 1. Blocăm dacă există rezervări active (în curs de aprobare sau confirmate)
  SELECT COUNT(*)
  INTO v_active_bookings
  FROM public.bookings
  WHERE (renter_id = v_uid OR owner_id = v_uid)
    AND status IN ('pending', 'confirmed');

  IF v_active_bookings > 0 THEN
    RAISE EXCEPTION 'Nu poți șterge contul cât timp ai rezervări active.';
  END IF;

  -- 2. Blocăm dacă există dispute deschise sau în curs de analiză
  SELECT COUNT(*)
  INTO v_open_disputes
  FROM public.disputes d
  JOIN public.bookings b ON b.id = d.booking_id
  WHERE (b.renter_id = v_uid OR b.owner_id = v_uid OR d.opened_by = v_uid)
    AND d.status IN ('open', 'under_review');

  IF v_open_disputes > 0 THEN
    RAISE EXCEPTION 'Nu poți șterge contul cât timp ai dispute comerciale deschise sau în analiză.';
  END IF;

  -- 3. Blocăm dacă există garanții blocate în Escrow sau plăți în dispută
  SELECT COUNT(*)
  INTO v_held_payments
  FROM public.payments p
  WHERE (p.renter_id = v_uid OR p.owner_id = v_uid)
    AND (
      p.deposit_status = 'held'
      OR p.payment_status = 'disputed'
    );

  IF v_held_payments > 0 THEN
    RAISE EXCEPTION 'Nu poți șterge contul cât timp ai garanții blocate în Escrow sau plăți în dispută.';
  END IF;

  -- Activăm flag-urile locale tranzacției curente pentru curățare completă atomică
  PERFORM set_config('renta.trusted_verification', 'on', true);
  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  -- 4. Arhivăm toate listările utilizatorului și dezactivăm promovările
  UPDATE public.listings
  SET
    status = 'archived',
    is_featured = FALSE,
    featured_until = NULL,
    updated_at = NOW()
  WHERE owner_id = v_uid
    AND (status <> 'archived' OR is_featured = TRUE);

  -- 5. Anonimizăm datele publice din `public.profiles`
  UPDATE public.profiles
  SET
    display_name = 'Utilizator Șters (GDPR)',
    bio = NULL,
    avatar_url = NULL,
    company_name = NULL,
    company_address = NULL,
    phone_verified = FALSE,
    kyb_verified = FALSE,
    kyb_verified_at = NULL,
    updated_at = NOW()
  WHERE id = v_uid;

  -- 6. Curățăm datele PII izolate din `public.profile_private`
  UPDATE public.profile_private
  SET
    phone = NULL,
    company_cui = NULL,
    phone_verified = FALSE,
    marketing_opt_in = FALSE,
    marketing_opt_in_updated_at = NOW(),
    updated_at = NOW()
  WHERE id = v_uid;

  -- 7. Ștergem codurile OTP reziduale din `public.phone_otp_codes`
  DELETE FROM public.phone_otp_codes
  WHERE user_id = v_uid;

  -- 8. Curățăm identificatorii bancari/Stripe din `public.payout_accounts`
  UPDATE public.payout_accounts
  SET
    iban_last4 = NULL,
    stripe_account_id = NULL,
    onboarding_status = 'not_started',
    charges_enabled = FALSE,
    payouts_enabled = FALSE,
    details_submitted = FALSE,
    updated_at = NOW()
  WHERE user_id = v_uid;

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.anonymize_my_account_gdpr() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.anonymize_my_account_gdpr() TO authenticated;

-- 10.2 Validare strictă `p_action_url` în `public.admin_send_system_notification`
CREATE OR REPLACE FUNCTION public.admin_send_system_notification(
  p_target_user_id UUID,
  p_title TEXT,
  p_body TEXT,
  p_action_url TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_title TEXT := btrim(COALESCE(p_title, ''));
  v_clean_body TEXT := btrim(COALESCE(p_body, ''));
  v_clean_url TEXT := NULLIF(btrim(COALESCE(p_action_url, '')), '');
  v_notification_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis';
  END IF;

  IF char_length(v_clean_title) < 2 OR char_length(v_clean_title) > 160 THEN
    RAISE EXCEPTION 'Titlul notificării trebuie să aibă între 2 și 160 de caractere.';
  END IF;

  IF char_length(v_clean_body) < 2 OR char_length(v_clean_body) > 2000 THEN
    RAISE EXCEPTION 'Mesajul notificării trebuie să aibă între 2 și 2000 de caractere.';
  END IF;

  IF v_clean_url IS NOT NULL AND v_clean_url !~ '^(/([^/\\]|$)|https://)' THEN
    RAISE EXCEPTION 'URL-ul acțiunii trebuie să fie o cale internă relativă (începând cu /, dar nu //) sau un link https://.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'Utilizatorul destinatar (%) nu a fost găsit.', p_target_user_id;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    action_url
  )
  VALUES (
    p_target_user_id,
    'system',
    v_clean_title,
    v_clean_body,
    v_clean_url
  )
  RETURNING id INTO v_notification_id;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'send_system_notification',
    'profile',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'notification_id', v_notification_id,
      'title', v_clean_title,
      'action_url', v_clean_url
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_send_system_notification(UUID, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_send_system_notification(UUID, TEXT, TEXT, TEXT) TO authenticated;

-- 10.3 Fix edge-case `COALESCE(v_payment_exists, FALSE)` + `renta.trusted_admin_override`
--      în `public.admin_resolve_dispute(...)` (păstrăm exact signatura de 4 parametri din 011).
CREATE OR REPLACE FUNCTION public.admin_resolve_dispute(
  p_dispute_id UUID,
  p_resolution TEXT,
  p_notes TEXT DEFAULT NULL,
  p_captured_amount_ron NUMERIC DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_booking_id UUID;
  v_booking_code TEXT;
  v_renter_id UUID;
  v_owner_id UUID;
  v_payment_exists BOOLEAN := FALSE;
  v_deposit_amount NUMERIC(10, 2) := 0;
  v_captured_amount NUMERIC(10, 2) := NULL;
  v_clean_notes TEXT := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_resolution_summary TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_resolution NOT IN ('resolved_owner', 'resolved_renter', 'resolved_partial', 'closed') THEN
    RAISE EXCEPTION 'Rezoluție dispută invalidă: %', p_resolution;
  END IF;

  SELECT d.booking_id, b.booking_code, b.renter_id, b.owner_id
  INTO v_booking_id, v_booking_code, v_renter_id, v_owner_id
  FROM public.disputes d
  JOIN public.bookings b ON b.id = d.booking_id
  WHERE d.id = p_dispute_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Disputa (%) nu a fost găsită.', p_dispute_id;
  END IF;

  SELECT TRUE, COALESCE(p.deposit_amount_ron, 0)
  INTO v_payment_exists, v_deposit_amount
  FROM public.payments p
  WHERE p.booking_id = v_booking_id;

  -- Protecție edge-case PL/pgSQL: când nu există plată asociată, `INTO` setează NULL
  v_payment_exists := COALESCE(v_payment_exists, FALSE);
  v_deposit_amount := COALESCE(v_deposit_amount, 0);

  IF p_resolution = 'resolved_partial' THEN
    IF p_captured_amount_ron IS NULL OR p_captured_amount_ron <= 0 THEN
      RAISE EXCEPTION 'Pentru rezoluția parțială trebuie specificată o sumă capturată > 0 RON.';
    END IF;
    IF COALESCE(v_payment_exists, FALSE) AND p_captured_amount_ron > v_deposit_amount THEN
      RAISE EXCEPTION 'Suma capturată (% RON) nu poate depăși garanția blocată (% RON).',
        ROUND(p_captured_amount_ron, 2), v_deposit_amount;
    END IF;
    v_captured_amount := ROUND(p_captured_amount_ron, 2);
  ELSIF p_resolution = 'resolved_owner' THEN
    v_captured_amount := v_deposit_amount;
  ELSIF p_resolution = 'resolved_renter' THEN
    v_captured_amount := 0;
  ELSE
    v_captured_amount := NULL;
  END IF;

  -- Flag local tranzacției pentru a permite actualizarea escrow-ului din `public.payments`
  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  UPDATE public.disputes
  SET
    status = p_resolution,
    resolved_amount_ron = v_captured_amount,
    resolution_notes = v_clean_notes,
    resolved_by = v_admin_id,
    resolved_at = NOW(),
    updated_at = NOW()
  WHERE id = p_dispute_id;

  IF p_resolution = 'resolved_owner' THEN
    UPDATE public.payments
    SET
      payment_status = 'released',
      deposit_status = CASE WHEN deposit_amount_ron > 0 THEN 'captured' ELSE deposit_status END,
      captured_deposit_ron = deposit_amount_ron,
      released_at = COALESCE(released_at, NOW()),
      updated_at = NOW()
    WHERE booking_id = v_booking_id;

    v_resolution_summary := 'Disputa pentru rezervarea ' || v_booking_code
      || ' a fost soluționată în favoarea proprietarului (garanție reținută: '
      || TO_CHAR(COALESCE(v_captured_amount, 0), 'FM999999990.00') || ' RON).';

  ELSIF p_resolution = 'resolved_renter' THEN
    UPDATE public.payments
    SET
      payment_status = 'refunded',
      deposit_status = CASE WHEN deposit_amount_ron > 0 THEN 'released' ELSE deposit_status END,
      captured_deposit_ron = 0,
      released_at = COALESCE(released_at, NOW()),
      updated_at = NOW()
    WHERE booking_id = v_booking_id;

    v_resolution_summary := 'Disputa pentru rezervarea ' || v_booking_code
      || ' a fost soluționată în favoarea chiriașului (plata rambursată și garanția eliberată).';

  ELSIF p_resolution = 'resolved_partial' THEN
    UPDATE public.payments
    SET
      payment_status = 'released',
      deposit_status = 'captured',
      captured_deposit_ron = v_captured_amount,
      released_at = COALESCE(released_at, NOW()),
      updated_at = NOW()
    WHERE booking_id = v_booking_id;

    v_resolution_summary := 'Disputa pentru rezervarea ' || v_booking_code
      || ' a fost soluționată cu reținere parțială din garanție: '
      || TO_CHAR(v_captured_amount, 'FM999999990.00') || ' RON acordat proprietarului, diferența returnată chiriașului.';

  ELSE
    v_resolution_summary := 'Disputa pentru rezervarea ' || v_booking_code
      || ' a fost închisă de echipa RentA.';
  END IF;

  IF v_clean_notes IS NOT NULL THEN
    v_resolution_summary := v_resolution_summary || ' Notă: ' || v_clean_notes;
  END IF;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, action_url, booking_id)
    VALUES (
      v_owner_id,
      'system',
      'Dispută soluționată de RentA',
      v_resolution_summary,
      '/dashboard/bookings',
      v_booking_id
    );
  END IF;

  IF v_renter_id IS NOT NULL AND v_renter_id IS DISTINCT FROM v_owner_id THEN
    INSERT INTO public.notifications (user_id, type, title, body, action_url, booking_id)
    VALUES (
      v_renter_id,
      'system',
      'Dispută soluționată de RentA',
      v_resolution_summary,
      '/dashboard/bookings',
      v_booking_id
    );
  END IF;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'resolve_dispute',
    'dispute',
    p_dispute_id::TEXT,
    jsonb_build_object(
      'booking_id', v_booking_id,
      'booking_code', v_booking_code,
      'resolution', p_resolution,
      'captured_amount_ron', v_captured_amount,
      'notes', v_clean_notes
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_resolve_dispute(UUID, TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_resolve_dispute(UUID, TEXT, TEXT, NUMERIC) TO authenticated;

-- 10.4 Propagare `renta.trusted_admin_override = 'on'` în RPC-urile admin din 011
--      care modifică `profile_private` (`role`, `is_banned`, `admin_notes`) sau
--      `payout_accounts`, asigurând 100% compatibilitate cu noile trigger-e.

-- 10.4.1 `admin_set_user_role`
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_target_user_id UUID,
  p_new_role TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_old_role TEXT;
  v_other_active_admins INT := 0;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_new_role NOT IN ('user', 'moderator', 'admin') THEN
    RAISE EXCEPTION 'Rol invalid: %. Rolurile permise sunt user, moderator, admin.', p_new_role;
  END IF;

  IF p_target_user_id = v_admin_id AND p_new_role <> 'admin' THEN
    RAISE EXCEPTION 'Nu îți poți revoca propriul rol de admin.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'Utilizatorul (%) nu a fost găsit.', p_target_user_id;
  END IF;

  SELECT role INTO v_old_role
  FROM public.profile_private
  WHERE id = p_target_user_id;

  IF COALESCE(v_old_role, 'user') = 'admin' AND p_new_role <> 'admin' THEN
    SELECT COUNT(*) INTO v_other_active_admins
    FROM public.profile_private pp
    WHERE pp.role = 'admin'
      AND pp.id <> p_target_user_id
      AND NOT (
        pp.is_banned = TRUE
        AND (pp.banned_until IS NULL OR pp.banned_until > NOW())
      );

    IF v_other_active_admins < 1 THEN
      RAISE EXCEPTION 'Operație blocată: trebuie să rămână cel puțin un administrator activ ne-banat pe platformă.';
    END IF;
  END IF;

  PERFORM set_config('renta.trusted_verification', 'on', true);
  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  INSERT INTO public.profile_private (id, role)
  VALUES (p_target_user_id, p_new_role)
  ON CONFLICT (id) DO UPDATE SET
    role = EXCLUDED.role,
    updated_at = NOW();

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'set_user_role',
    'profile',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'previous_role', COALESCE(v_old_role, 'user'),
      'new_role', p_new_role
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated;

-- 10.4.2 `admin_set_user_ban`
CREATE OR REPLACE FUNCTION public.admin_set_user_ban(
  p_target_user_id UUID,
  p_is_banned BOOLEAN,
  p_reason TEXT DEFAULT NULL,
  p_banned_until TIMESTAMPTZ DEFAULT NULL,
  p_pause_active_listings BOOLEAN DEFAULT TRUE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_target_role TEXT;
  v_clean_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
  v_paused_listings_count INT := 0;
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_target_user_id IS NULL THEN
    RAISE EXCEPTION 'ID-ul utilizatorului țintă lipsește.';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'Utilizatorul (%) nu a fost găsit.', p_target_user_id;
  END IF;

  IF p_target_user_id = v_admin_id AND COALESCE(p_is_banned, FALSE) = TRUE THEN
    RAISE EXCEPTION 'Nu îți poți suspenda propriul cont de administrator.';
  END IF;

  SELECT role INTO v_target_role
  FROM public.profile_private
  WHERE id = p_target_user_id;

  IF COALESCE(v_target_role, 'user') = 'admin' AND COALESCE(p_is_banned, FALSE) = TRUE THEN
    RAISE EXCEPTION 'Nu poți suspenda un cont cu rol de administrator. Retrogradează-i mai întâi rolul.';
  END IF;

  IF COALESCE(p_is_banned, FALSE) = TRUE AND p_banned_until IS NOT NULL AND p_banned_until <= NOW() THEN
    RAISE EXCEPTION 'Data de expirare a suspendării trebuie să fie în viitor.';
  END IF;

  PERFORM set_config('renta.trusted_verification', 'on', true);
  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  IF COALESCE(p_is_banned, FALSE) = TRUE THEN
    INSERT INTO public.profile_private (
      id,
      is_banned,
      banned_reason,
      banned_at,
      banned_until,
      banned_by,
      updated_at
    )
    VALUES (
      p_target_user_id,
      TRUE,
      v_clean_reason,
      NOW(),
      p_banned_until,
      v_admin_id,
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      is_banned = TRUE,
      banned_reason = EXCLUDED.banned_reason,
      banned_at = EXCLUDED.banned_at,
      banned_until = EXCLUDED.banned_until,
      banned_by = EXCLUDED.banned_by,
      updated_at = NOW();

    IF COALESCE(p_pause_active_listings, TRUE) = TRUE THEN
      UPDATE public.listings
      SET
        status = 'unavailable',
        updated_at = NOW()
      WHERE owner_id = p_target_user_id
        AND status = 'available';
      GET DIAGNOSTICS v_paused_listings_count = ROW_COUNT;
    END IF;

    v_notif_title := CASE
      WHEN p_banned_until IS NOT NULL THEN 'Cont suspendat temporar'
      ELSE 'Cont suspendat de administrator'
    END;

    v_notif_body := 'Accesul de scriere al contului tău RentA a fost restricționat'
      || CASE
           WHEN p_banned_until IS NOT NULL
             THEN ' până la ' || TO_CHAR(p_banned_until AT TIME ZONE 'Europe/Bucharest', 'DD.MM.YYYY HH24:MI')
           ELSE ''
         END
      || CASE
           WHEN v_clean_reason IS NOT NULL
             THEN '. Motiv: ' || v_clean_reason
           ELSE '.'
         END
      || CASE
           WHEN v_paused_listings_count > 0
             THEN ' ' || v_paused_listings_count::TEXT || ' anunț(uri) activ(e) au fost puse pe pauză.'
           ELSE ''
         END;
  ELSE
    INSERT INTO public.profile_private (
      id,
      is_banned,
      banned_reason,
      banned_at,
      banned_until,
      banned_by,
      updated_at
    )
    VALUES (
      p_target_user_id,
      FALSE,
      NULL,
      NULL,
      NULL,
      NULL,
      NOW()
    )
    ON CONFLICT (id) DO UPDATE SET
      is_banned = FALSE,
      banned_reason = NULL,
      banned_at = NULL,
      banned_until = NULL,
      banned_by = NULL,
      updated_at = NOW();

    v_notif_title := 'Cont RentA reactivat';
    v_notif_body := 'Suspendarea contului tău a fost ridicată de echipa de administrare. Poți folosi din nou toate funcțiile platformei.'
      || CASE
           WHEN v_clean_reason IS NOT NULL THEN ' Notă: ' || v_clean_reason
           ELSE ''
         END;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    action_url
  )
  VALUES (
    p_target_user_id,
    'system',
    v_notif_title,
    v_notif_body,
    '/dashboard/profile'
  );

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    CASE WHEN COALESCE(p_is_banned, FALSE) THEN 'ban_user' ELSE 'unban_user' END,
    'profile',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'is_banned', COALESCE(p_is_banned, FALSE),
      'reason', v_clean_reason,
      'banned_until', p_banned_until,
      'pause_active_listings', COALESCE(p_pause_active_listings, TRUE),
      'paused_listings_count', v_paused_listings_count
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'is_banned', COALESCE(p_is_banned, FALSE),
    'banned_until', p_banned_until,
    'paused_listings_count', v_paused_listings_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_ban(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_ban(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, BOOLEAN) TO authenticated;

-- 10.4.3 `admin_update_user_profile`
CREATE OR REPLACE FUNCTION public.admin_update_user_profile(
  p_target_user_id UUID,
  p_full_name TEXT,
  p_city TEXT,
  p_account_type TEXT,
  p_phone TEXT,
  p_company_cui TEXT,
  p_company_address TEXT,
  p_bio TEXT,
  p_phone_verified BOOLEAN,
  p_kyb_verified BOOLEAN,
  p_admin_notes TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_name TEXT := NULLIF(btrim(COALESCE(p_full_name, '')), '');
  v_clean_city TEXT := NULLIF(btrim(COALESCE(p_city, '')), '');
  v_clean_account_type TEXT := NULLIF(lower(btrim(COALESCE(p_account_type, ''))), '');
  v_clean_phone TEXT := NULLIF(btrim(COALESCE(p_phone, '')), '');
  v_clean_cui TEXT := NULLIF(upper(btrim(COALESCE(p_company_cui, ''))), '');
  v_clean_company_address TEXT := NULLIF(btrim(COALESCE(p_company_address, '')), '');
  v_clean_bio TEXT := NULLIF(btrim(COALESCE(p_bio, '')), '');
  v_clean_admin_notes TEXT := NULLIF(btrim(COALESCE(p_admin_notes, '')), '');
  v_existing_profile public.profiles%ROWTYPE;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  SELECT * INTO v_existing_profile
  FROM public.profiles
  WHERE id = p_target_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Utilizatorul (%) nu a fost găsit.', p_target_user_id;
  END IF;

  IF v_clean_name IS NOT NULL AND (char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 120) THEN
    RAISE EXCEPTION 'Numele afișat trebuie să aibă între 2 și 120 de caractere.';
  END IF;

  IF v_clean_city IS NOT NULL AND (char_length(v_clean_city) < 2 OR char_length(v_clean_city) > 60) THEN
    RAISE EXCEPTION 'Orașul trebuie să aibă între 2 și 60 de caractere.';
  END IF;

  IF v_clean_account_type IS NOT NULL AND v_clean_account_type NOT IN ('individual', 'company') THEN
    RAISE EXCEPTION 'Tip cont invalid: %. Permise: individual, company.', v_clean_account_type;
  END IF;

  IF v_clean_bio IS NOT NULL AND char_length(v_clean_bio) > 500 THEN
    RAISE EXCEPTION 'Descrierea (bio) nu poate depăși 500 de caractere.';
  END IF;

  IF v_clean_admin_notes IS NOT NULL AND char_length(v_clean_admin_notes) > 4000 THEN
    RAISE EXCEPTION 'Notele interne admin nu pot depăși 4000 de caractere.';
  END IF;

  PERFORM set_config('renta.trusted_verification', 'on', true);
  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  UPDATE public.profiles
  SET
    display_name = COALESCE(v_clean_name, display_name),
    city = COALESCE(v_clean_city, city),
    account_type = COALESCE(v_clean_account_type, account_type),
    company_address = v_clean_company_address,
    bio = v_clean_bio,
    phone_verified = COALESCE(p_phone_verified, phone_verified),
    kyb_verified = COALESCE(p_kyb_verified, kyb_verified),
    kyb_verified_at = CASE
      WHEN p_kyb_verified IS TRUE THEN COALESCE(kyb_verified_at, NOW())
      WHEN p_kyb_verified IS FALSE THEN NULL
      ELSE kyb_verified_at
    END,
    updated_at = NOW()
  WHERE id = p_target_user_id;

  INSERT INTO public.profile_private (
    id,
    phone,
    company_cui,
    phone_verified,
    admin_notes,
    updated_at
  )
  VALUES (
    p_target_user_id,
    v_clean_phone,
    v_clean_cui,
    COALESCE(p_phone_verified, v_existing_profile.phone_verified),
    v_clean_admin_notes,
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    phone = EXCLUDED.phone,
    company_cui = EXCLUDED.company_cui,
    phone_verified = COALESCE(p_phone_verified, public.profile_private.phone_verified),
    admin_notes = EXCLUDED.admin_notes,
    updated_at = NOW();

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'update_user_profile',
    'profile',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'display_name', COALESCE(v_clean_name, v_existing_profile.display_name),
      'city', COALESCE(v_clean_city, v_existing_profile.city),
      'account_type', COALESCE(v_clean_account_type, v_existing_profile.account_type),
      'phone_verified', COALESCE(p_phone_verified, v_existing_profile.phone_verified),
      'kyb_verified', COALESCE(p_kyb_verified, v_existing_profile.kyb_verified),
      'has_admin_notes', v_clean_admin_notes IS NOT NULL
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_user_profile(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_profile(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT) TO authenticated;

-- 10.4.4 `admin_manage_payout_account`
CREATE OR REPLACE FUNCTION public.admin_manage_payout_account(
  p_target_user_id UUID,
  p_action TEXT,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_action TEXT := lower(btrim(COALESCE(p_action, '')));
  v_clean_notes TEXT := NULLIF(btrim(COALESCE(p_notes, '')), '');
  v_prev_status TEXT;
  v_new_status TEXT;
  v_active_payments INT := 0;
  v_notif_title TEXT;
  v_notif_body TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF v_clean_action NOT IN ('reset', 'restrict', 'activate') THEN
    RAISE EXCEPTION 'Acțiune payout invalidă: %. Permise: reset, restrict, activate.', v_clean_action;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
    RAISE EXCEPTION 'Utilizatorul (%) nu a fost găsit.', p_target_user_id;
  END IF;

  SELECT onboarding_status INTO v_prev_status
  FROM public.payout_accounts
  WHERE user_id = p_target_user_id;

  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  IF v_clean_action = 'reset' THEN
    SELECT COUNT(*) INTO v_active_payments
    FROM public.payments
    WHERE owner_id = p_target_user_id
      AND (
        payment_status IN ('authorized', 'paid', 'disputed')
        OR deposit_status = 'held'
      );

    IF v_active_payments > 0 THEN
      RAISE EXCEPTION 'Nu poți reseta contul de payout cât timp proprietarul are % plată/plăți active sau garanții blocate în escrow.', v_active_payments;
    END IF;

    v_new_status := 'not_started';

    IF v_prev_status IS NOT NULL THEN
      UPDATE public.payout_accounts
      SET
        stripe_account_id = NULL,
        onboarding_status = 'not_started',
        charges_enabled = FALSE,
        payouts_enabled = FALSE,
        details_submitted = FALSE,
        iban_last4 = NULL,
        updated_at = NOW()
      WHERE user_id = p_target_user_id;
    END IF;

    v_notif_title := 'Cont de încasare (Payout) resetat';
    v_notif_body := 'Administratorul RentA a resetat configurarea contului tău de încasări. Te rugăm să refaci procesul de onboarding pentru a primi plăți.'
      || CASE WHEN v_clean_notes IS NOT NULL THEN ' Motiv: ' || v_clean_notes ELSE '' END;

  ELSIF v_clean_action = 'restrict' THEN
    v_new_status := 'restricted';

    INSERT INTO public.payout_accounts (
      user_id,
      onboarding_status,
      charges_enabled,
      payouts_enabled,
      updated_at
    )
    VALUES (
      p_target_user_id,
      'restricted',
      FALSE,
      FALSE,
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      onboarding_status = 'restricted',
      charges_enabled = FALSE,
      payouts_enabled = FALSE,
      updated_at = NOW();

    v_notif_title := 'Cont de încasare (Payout) restricționat';
    v_notif_body := 'Încasările pentru contul tău RentA au fost restricționate temporar de echipa de administrare.'
      || CASE WHEN v_clean_notes IS NOT NULL THEN ' Detalii: ' || v_clean_notes ELSE '' END;

  ELSE -- 'activate'
    v_new_status := 'active';

    INSERT INTO public.payout_accounts (
      user_id,
      mode,
      onboarding_status,
      charges_enabled,
      payouts_enabled,
      details_submitted,
      updated_at
    )
    VALUES (
      p_target_user_id,
      'sandbox',
      'active',
      TRUE,
      TRUE,
      TRUE,
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      onboarding_status = 'active',
      charges_enabled = TRUE,
      payouts_enabled = TRUE,
      details_submitted = TRUE,
      updated_at = NOW();

    v_notif_title := 'Cont de încasare (Payout) activat';
    v_notif_body := 'Contul tău de încasări RentA a fost activat de administrator și poate primi plăți.'
      || CASE WHEN v_clean_notes IS NOT NULL THEN ' Notă: ' || v_clean_notes ELSE '' END;
  END IF;

  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    action_url
  )
  VALUES (
    p_target_user_id,
    'system',
    v_notif_title,
    v_notif_body,
    '/dashboard/payouts'
  );

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'manage_payout_account',
    'payout_account',
    p_target_user_id::TEXT,
    jsonb_build_object(
      'action', v_clean_action,
      'previous_status', COALESCE(v_prev_status, 'none'),
      'new_status', v_new_status,
      'notes', v_clean_notes
    )
  );

  RETURN jsonb_build_object(
    'user_id', p_target_user_id,
    'action', v_clean_action,
    'onboarding_status', v_new_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_manage_payout_account(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_payout_account(UUID, TEXT, TEXT) TO authenticated;

COMMIT;
