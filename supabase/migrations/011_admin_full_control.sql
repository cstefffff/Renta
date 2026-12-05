-- ============================================================================
-- RentA (Faza 18 / M18.1) — Migrația 011: Super-Admin Full Platform Control
-- & Governance (Setări Globale, Comisioane pe Categorii, Suspendare/Ban Conturi,
-- Anunțuri Promovate, Dispute Parțiale, Control Payout & e-Factura)
-- ============================================================================
-- Analogie pentru dezvoltatori C / Java:
--   1. Tabelul singleton `public.platform_settings` (cu `id BOOLEAN PRIMARY KEY
--      DEFAULT TRUE CHECK (id = TRUE)`) funcționează ca un obiect Singleton
--      (`@ConfigurationProperties` persistat în PostgreSQL): există garantat cel
--      mult un singur rând cu configurările live ale platformei (comision implicit,
--      mod mentenanță, banner de anunțuri, date fiscale SRL emitent).
--   2. Funcția `public.is_user_currently_banned()` acționează ca un interceptor
--      global (`HandlerInterceptor` / `OncePerRequestFilter` în Spring Security)
--      integrat direct în politicile Row Level Security (RLS), blocând atomic
--      orice scriere nouă (anunțuri, rezervări, plăți, recenzii, raportări)
--      pentru conturile suspendate — imposibil de ocolit chiar și prin apel direct
--      către API-ul Supabase.
--   3. Cele 13 funcții RPC `SECURITY DEFINER` reprezintă stratul de servicii
--      `@Transactional` + `@PreAuthorize("hasRole('ADMIN')")`: verifică rolul
--      de administrator, aplică reguli de siguranță (anti-self-ban, protecția
--      ultimului admin activ, gardă escrow la resetare payout), notifică părțile
--      afectate și lasă obligatoriu o intrare imutabilă în `public.admin_audit_logs`.
--
-- Această migrație este 100% IDEMPOTENTĂ (poate fi rulată de mai multe ori în
-- Supabase SQL Editor fără erori și fără suprascriere de funcții duplicate PGRST203).
-- ============================================================================

-- ============================================================================
-- 1. TABELUL SINGLETON `public.platform_settings`
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_settings (
  id BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id = TRUE),
  default_commission_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 10.00
    CHECK (default_commission_rate_pct >= 0 AND default_commission_rate_pct <= 50),
  max_images_per_listing INT NOT NULL DEFAULT 8
    CHECK (max_images_per_listing BETWEEN 1 AND 20),
  max_deposit_ron NUMERIC(10, 2) NOT NULL DEFAULT 50000.00
    CHECK (max_deposit_ron >= 0 AND max_deposit_ron <= 500000),
  maintenance_mode BOOLEAN NOT NULL DEFAULT FALSE,
  maintenance_message TEXT NOT NULL
    DEFAULT 'Platforma este temporar în mentenanță. Revenim în curând!',
  block_new_bookings BOOLEAN NOT NULL DEFAULT FALSE,
  allow_new_registrations BOOLEAN NOT NULL DEFAULT TRUE,
  announcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  announcement_text TEXT NOT NULL DEFAULT '',
  announcement_url TEXT NULL,
  announcement_variant TEXT NOT NULL DEFAULT 'info'
    CHECK (announcement_variant IN ('info', 'promo', 'warning')),
  issuer_name TEXT NOT NULL DEFAULT 'RENTA MARKETPLACE SRL',
  issuer_cui TEXT NOT NULL DEFAULT 'RO00000000',
  issuer_address TEXT NOT NULL DEFAULT 'București, România',
  issuer_vat_rate NUMERIC(5, 2) NOT NULL DEFAULT 19.00
    CHECK (issuer_vat_rate >= 0 AND issuer_vat_rate <= 50),
  updated_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

DROP TRIGGER IF EXISTS trg_platform_settings_updated_at ON public.platform_settings;
CREATE TRIGGER trg_platform_settings_updated_at
BEFORE UPDATE ON public.platform_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "platform_settings_select_public" ON public.platform_settings;
CREATE POLICY "platform_settings_select_public"
  ON public.platform_settings
  FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "platform_settings_insert_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_insert_admin"
  ON public.platform_settings
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_settings_update_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_update_admin"
  ON public.platform_settings
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_settings_delete_admin" ON public.platform_settings;
CREATE POLICY "platform_settings_delete_admin"
  ON public.platform_settings
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- Seed idempotent pentru rândul singleton
INSERT INTO public.platform_settings (id)
VALUES (TRUE)
ON CONFLICT (id) DO NOTHING;

-- ============================================================================
-- 2. EXTINDERI COLOANE PE TABELELE EXISTENTE (`ADD COLUMN IF NOT EXISTS`)
-- ============================================================================

-- 2.1 Comision opțional per categorie (`NULL` => folosește rata globală)
ALTER TABLE public.platform_categories
  ADD COLUMN IF NOT EXISTS commission_rate_pct NUMERIC(5, 2) NULL
    CHECK (commission_rate_pct IS NULL OR (commission_rate_pct >= 0 AND commission_rate_pct <= 50));

-- 2.2 Snapshot rata comision aplicată la crearea rezervării
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS commission_rate_pct NUMERIC(5, 2) NULL
    CHECK (commission_rate_pct IS NULL OR (commission_rate_pct >= 0 AND commission_rate_pct <= 50));

-- Actualizăm trigger-ul State Machine din Migrația 009 pentru a păstra imutabilă
-- și noua coloană `commission_rate_pct` alături de ceilalți parametri financiari.
CREATE OR REPLACE FUNCTION public.enforce_booking_state_and_immutability()
RETURNS TRIGGER AS $$
DECLARE
  v_caller UUID := auth.uid();
  v_is_authenticated BOOLEAN := (
    auth.role() = 'authenticated'
    OR current_setting('request.jwt.claim.role', true) = 'authenticated'
  );
  v_admin_override BOOLEAN := (
    COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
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
$$ LANGUAGE plpgsql;

-- 2.3 Suspendare/Ban și note interne de administrare pe `public.profile_private`
ALTER TABLE public.profile_private
  ADD COLUMN IF NOT EXISTS is_banned BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS banned_reason TEXT NULL,
  ADD COLUMN IF NOT EXISTS banned_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS banned_until TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS banned_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS admin_notes TEXT NULL
    CHECK (admin_notes IS NULL OR char_length(admin_notes) <= 4000);

CREATE INDEX IF NOT EXISTS idx_profile_private_is_banned
  ON public.profile_private (is_banned, banned_until)
  WHERE is_banned = TRUE;

-- Actualizăm trigger-ul `protect_profile_private_columns()` din Migrația 003/005:
-- păstrăm exact protecțiile vechi (`role`, `phone_verified`) și adăugăm protecția
-- pentru cele 6 coloane administrative (permis doar cu `renta.trusted_verification = 'on'`).
CREATE OR REPLACE FUNCTION public.protect_profile_private_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF (auth.role() = 'authenticated' OR current_setting('request.jwt.claim.role', true) = 'authenticated')
     AND COALESCE(current_setting('renta.trusted_verification', true), '') <> 'on' THEN
    IF NEW.role IS DISTINCT FROM OLD.role THEN
      RAISE EXCEPTION 'Operatie interzisa: Nu aveti permisiunea de a modifica rolul contului.';
    END IF;
    IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified THEN
      RAISE EXCEPTION 'Operatie interzisa: Statutul phone_verified poate fi actualizat doar de serviciul OTP.';
    END IF;
    IF NEW.is_banned IS DISTINCT FROM OLD.is_banned
       OR NEW.banned_reason IS DISTINCT FROM OLD.banned_reason
       OR NEW.banned_at IS DISTINCT FROM OLD.banned_at
       OR NEW.banned_until IS DISTINCT FROM OLD.banned_until
       OR NEW.banned_by IS DISTINCT FROM OLD.banned_by
       OR NEW.admin_notes IS DISTINCT FROM OLD.admin_notes THEN
      RAISE EXCEPTION 'Operatie interzisa: Campurile administrative ale contului (suspendare/note) pot fi modificate doar prin functiile RPC admin.';
    END IF;
  END IF;

  -- Sincronizăm flag-ul public phone_verified în public.profiles când este modificat
  IF NEW.phone_verified IS DISTINCT FROM OLD.phone_verified THEN
    UPDATE public.profiles
    SET phone_verified = NEW.phone_verified, updated_at = NOW()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

DROP TRIGGER IF EXISTS trg_protect_profile_private_cols ON public.profile_private;
CREATE TRIGGER trg_protect_profile_private_cols
BEFORE UPDATE ON public.profile_private
FOR EACH ROW EXECUTE FUNCTION public.protect_profile_private_columns();

-- 2.4 Promovare (Featured) pe `public.listings` + index parțial + trigger protecție
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS is_featured BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_listings_featured_active
  ON public.listings (is_featured, featured_until DESC, created_at DESC)
  WHERE is_featured = TRUE;

CREATE OR REPLACE FUNCTION public.protect_listing_admin_columns()
RETURNS TRIGGER AS $$
DECLARE
  v_is_authenticated BOOLEAN := (
    auth.role() = 'authenticated'
    OR current_setting('request.jwt.claim.role', true) = 'authenticated'
  );
  v_admin_override BOOLEAN := (
    COALESCE(current_setting('renta.trusted_admin_override', true), '') = 'on'
  );
BEGIN
  IF v_is_authenticated AND NOT v_admin_override AND NOT public.is_current_user_admin() THEN
    IF TG_OP = 'INSERT' THEN
      IF COALESCE(NEW.is_featured, FALSE) = TRUE OR NEW.featured_until IS NOT NULL THEN
        RAISE EXCEPTION 'Operatie interzisa: Promovarea unui anunt (is_featured) poate fi setata exclusiv de un administrator.';
      END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.is_featured IS DISTINCT FROM OLD.is_featured
         OR NEW.featured_until IS DISTINCT FROM OLD.featured_until THEN
        RAISE EXCEPTION 'Operatie interzisa: Doar un administrator poate modifica statutul de promovare (is_featured) al unui anunt.';
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_listing_admin_cols ON public.listings;
CREATE TRIGGER trg_protect_listing_admin_cols
BEFORE INSERT OR UPDATE ON public.listings
FOR EACH ROW EXECUTE FUNCTION public.protect_listing_admin_columns();

-- 2.5 Dispute parțiale & metadate rezoluție pe `public.disputes`
DO $$
DECLARE
  v_conname TEXT;
BEGIN
  -- Găsim dinamic orice constrângere CHECK pe coloana `status` (indiferent de numele auto-generat)
  FOR v_conname IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'disputes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ~* '\mstatus\M'
  LOOP
    EXECUTE format('ALTER TABLE public.disputes DROP CONSTRAINT IF EXISTS %I', v_conname);
  END LOOP;

  ALTER TABLE public.disputes
    ADD CONSTRAINT disputes_status_check
    CHECK (
      status IN (
        'open',
        'under_review',
        'resolved_renter',
        'resolved_owner',
        'resolved_partial',
        'closed'
      )
    );
END $$;

ALTER TABLE public.disputes
  ADD COLUMN IF NOT EXISTS resolved_amount_ron NUMERIC(10, 2) NULL
    CHECK (resolved_amount_ron IS NULL OR resolved_amount_ron >= 0),
  ADD COLUMN IF NOT EXISTS resolution_notes TEXT NULL,
  ADD COLUMN IF NOT EXISTS resolved_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ NULL;

-- 2.6 Evidență garanție capturată (total sau parțial) pe `public.payments`
ALTER TABLE public.payments
  ADD COLUMN IF NOT EXISTS captured_deposit_ron NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (captured_deposit_ron >= 0);

-- ============================================================================
-- 3. FUNCȚII HELPER DE SECURITATE (`is_user_currently_banned`, `is_current_user_admin`)
-- ============================================================================

-- Verifică dacă un cont este suspendat activ în acest moment (permanent sau temporar neexpirat)
CREATE OR REPLACE FUNCTION public.is_user_currently_banned(
  p_user_id UUID DEFAULT auth.uid()
)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT CASE
    WHEN p_user_id IS NULL THEN FALSE
    ELSE EXISTS (
      SELECT 1
      FROM public.profile_private pp
      WHERE pp.id = p_user_id
        AND pp.is_banned = TRUE
        AND (pp.banned_until IS NULL OR pp.banned_until > NOW())
    )
  END;
$$;

-- Hardening suplimentar: un administrator suspendat nu mai are privilegii admin
CREATE OR REPLACE FUNCTION public.is_current_user_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profile_private pp
    WHERE pp.id = auth.uid()
      AND pp.role = 'admin'
      AND NOT (
        pp.is_banned = TRUE
        AND (pp.banned_until IS NULL OR pp.banned_until > NOW())
      )
  );
$$;

REVOKE ALL ON FUNCTION public.is_user_currently_banned(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_currently_banned(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.is_current_user_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_current_user_admin() TO authenticated;

-- ============================================================================
-- 4. POLITICI RLS: ENFORCEMENT BAN PE INSERĂRI CRITICE + ACCES ADMIN EXTINS
-- ============================================================================

-- 4.1 Înlocuim exact politicile INSERT existente pentru a bloca utilizatorii banați
--     (fără a lăsa politici permisive duplicate!)

DROP POLICY IF EXISTS "listings_insert_owner" ON public.listings;
CREATE POLICY "listings_insert_owner"
  ON public.listings
  FOR INSERT
  WITH CHECK (
    auth.uid() = owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "bookings_insert_renter" ON public.bookings;
CREATE POLICY "bookings_insert_renter"
  ON public.bookings
  FOR INSERT
  WITH CHECK (
    auth.uid() = renter_id
    AND renter_id <> owner_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "payments_insert_renter" ON public.payments;
CREATE POLICY "payments_insert_renter"
  ON public.payments
  FOR INSERT
  WITH CHECK (
    auth.uid() = renter_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

DROP POLICY IF EXISTS "reviews_insert_completed_booking_participant" ON public.reviews;
CREATE POLICY "reviews_insert_completed_booking_participant"
  ON public.reviews
  FOR INSERT
  WITH CHECK (
    auth.uid() = author_id
    AND NOT public.is_user_currently_banned(auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id
        AND b.status = 'completed'
        AND (b.renter_id = auth.uid() OR b.owner_id = auth.uid())
    )
  );

DROP POLICY IF EXISTS "listing_reports_insert_own" ON public.listing_reports;
CREATE POLICY "listing_reports_insert_own"
  ON public.listing_reports
  FOR INSERT
  WITH CHECK (
    auth.uid() = reporter_id
    AND NOT public.is_user_currently_banned(auth.uid())
  );

-- 4.2 Acces Admin suplimentar pe tabelele operaționale și Storage

-- Anunțuri (`listings`: UPDATE & DELETE pentru admin)
DROP POLICY IF EXISTS "listings_update_admin" ON public.listings;
CREATE POLICY "listings_update_admin"
  ON public.listings
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "listings_delete_admin" ON public.listings;
CREATE POLICY "listings_delete_admin"
  ON public.listings
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- Imagini anunțuri (`listing_images`: INSERT, UPDATE, DELETE pentru admin)
DROP POLICY IF EXISTS "listing_images_insert_admin" ON public.listing_images;
CREATE POLICY "listing_images_insert_admin"
  ON public.listing_images
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "listing_images_update_admin" ON public.listing_images;
CREATE POLICY "listing_images_update_admin"
  ON public.listing_images
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "listing_images_delete_admin" ON public.listing_images;
CREATE POLICY "listing_images_delete_admin"
  ON public.listing_images
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- Storage bucket `listing-images` (INSERT, UPDATE, DELETE pentru admin)
DROP POLICY IF EXISTS "storage_listing_images_insert_admin" ON storage.objects;
CREATE POLICY "storage_listing_images_insert_admin"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'listing-images'
    AND public.is_current_user_admin()
  );

DROP POLICY IF EXISTS "storage_listing_images_update_admin" ON storage.objects;
CREATE POLICY "storage_listing_images_update_admin"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND public.is_current_user_admin()
  )
  WITH CHECK (
    bucket_id = 'listing-images'
    AND public.is_current_user_admin()
  );

DROP POLICY IF EXISTS "storage_listing_images_delete_admin" ON storage.objects;
CREATE POLICY "storage_listing_images_delete_admin"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND public.is_current_user_admin()
  );

-- Conturi de payout (`payout_accounts`: SELECT pentru admin)
DROP POLICY IF EXISTS "payout_accounts_select_admin" ON public.payout_accounts;
CREATE POLICY "payout_accounts_select_admin"
  ON public.payout_accounts
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- Dovezi foto predare/primire (`handover_proofs`: SELECT pentru admin la soluționare dispute)
DROP POLICY IF EXISTS "handover_proofs_select_admin" ON public.handover_proofs;
CREATE POLICY "handover_proofs_select_admin"
  ON public.handover_proofs
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

-- Storage bucket privat `handover-proofs` (SELECT pentru admin pentru Signed URLs la dispute)
DROP POLICY IF EXISTS "storage_handover_proofs_select_admin" ON storage.objects;
CREATE POLICY "storage_handover_proofs_select_admin"
  ON storage.objects
  FOR SELECT
  TO authenticated
  USING (
    bucket_id = 'handover-proofs'
    AND public.is_current_user_admin()
  );

-- ============================================================================
-- 5. FUNCȚII RPC `SECURITY DEFINER` PENTRU CONTROL COMPLET SUPER-ADMIN (13 RPC-URI)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC 1: `admin_update_platform_settings(p_settings JSONB)`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_platform_settings(JSONB);

CREATE OR REPLACE FUNCTION public.admin_update_platform_settings(
  p_settings JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_prev public.platform_settings%ROWTYPE;
  v_next public.platform_settings%ROWTYPE;
  v_clean_url TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RAISE EXCEPTION 'Parametrul p_settings trebuie să fie un obiect JSON valid.';
  END IF;

  -- Garantăm existența rândului singleton
  INSERT INTO public.platform_settings (id)
  VALUES (TRUE)
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_prev
  FROM public.platform_settings
  WHERE id = TRUE
  FOR UPDATE;

  v_next := v_prev;

  IF p_settings ? 'default_commission_rate_pct' THEN
    v_next.default_commission_rate_pct := (p_settings->>'default_commission_rate_pct')::NUMERIC(5, 2);
    IF v_next.default_commission_rate_pct IS NULL
       OR v_next.default_commission_rate_pct < 0
       OR v_next.default_commission_rate_pct > 50 THEN
      RAISE EXCEPTION 'Comisionul implicit trebuie să fie între 0%% și 50%%.';
    END IF;
  END IF;

  IF p_settings ? 'max_images_per_listing' THEN
    v_next.max_images_per_listing := (p_settings->>'max_images_per_listing')::INT;
    IF v_next.max_images_per_listing IS NULL
       OR v_next.max_images_per_listing < 1
       OR v_next.max_images_per_listing > 20 THEN
      RAISE EXCEPTION 'Numărul maxim de imagini per anunț trebuie să fie între 1 și 20.';
    END IF;
  END IF;

  IF p_settings ? 'max_deposit_ron' THEN
    v_next.max_deposit_ron := (p_settings->>'max_deposit_ron')::NUMERIC(10, 2);
    IF v_next.max_deposit_ron IS NULL
       OR v_next.max_deposit_ron < 0
       OR v_next.max_deposit_ron > 500000 THEN
      RAISE EXCEPTION 'Garanția maximă trebuie să fie între 0 și 500.000 RON.';
    END IF;
  END IF;

  IF p_settings ? 'maintenance_mode' THEN
    v_next.maintenance_mode := COALESCE((p_settings->>'maintenance_mode')::BOOLEAN, FALSE);
  END IF;

  IF p_settings ? 'maintenance_message' THEN
    v_next.maintenance_message := BTRIM(COALESCE(p_settings->>'maintenance_message', ''));
    IF char_length(v_next.maintenance_message) < 3 OR char_length(v_next.maintenance_message) > 1000 THEN
      RAISE EXCEPTION 'Mesajul de mentenanță trebuie să aibă între 3 și 1000 de caractere.';
    END IF;
  END IF;

  IF p_settings ? 'block_new_bookings' THEN
    v_next.block_new_bookings := COALESCE((p_settings->>'block_new_bookings')::BOOLEAN, FALSE);
  END IF;

  IF p_settings ? 'allow_new_registrations' THEN
    v_next.allow_new_registrations := COALESCE((p_settings->>'allow_new_registrations')::BOOLEAN, TRUE);
  END IF;

  IF p_settings ? 'announcement_enabled' THEN
    v_next.announcement_enabled := COALESCE((p_settings->>'announcement_enabled')::BOOLEAN, FALSE);
  END IF;

  IF p_settings ? 'announcement_text' THEN
    v_next.announcement_text := BTRIM(COALESCE(p_settings->>'announcement_text', ''));
    IF char_length(v_next.announcement_text) > 500 THEN
      RAISE EXCEPTION 'Textul bannerului de anunț nu poate depăși 500 de caractere.';
    END IF;
  END IF;

  IF p_settings ? 'announcement_url' THEN
    v_clean_url := NULLIF(BTRIM(COALESCE(p_settings->>'announcement_url', '')), '');
    IF v_clean_url IS NOT NULL THEN
      IF char_length(v_clean_url) > 500 THEN
        RAISE EXCEPTION 'URL-ul bannerului de anunț nu poate depăși 500 de caractere.';
      END IF;
      IF v_clean_url !~ '^(/|https?://)' THEN
        RAISE EXCEPTION 'URL-ul bannerului trebuie să înceapă cu /, http:// sau https://.';
      END IF;
    END IF;
    v_next.announcement_url := v_clean_url;
  END IF;

  IF p_settings ? 'announcement_variant' THEN
    v_next.announcement_variant := LOWER(BTRIM(COALESCE(p_settings->>'announcement_variant', 'info')));
    IF v_next.announcement_variant NOT IN ('info', 'promo', 'warning') THEN
      RAISE EXCEPTION 'Varianta bannerului invalidă: %. Permise: info, promo, warning.', v_next.announcement_variant;
    END IF;
  END IF;

  IF p_settings ? 'issuer_name' THEN
    v_next.issuer_name := BTRIM(COALESCE(p_settings->>'issuer_name', ''));
    IF char_length(v_next.issuer_name) < 2 OR char_length(v_next.issuer_name) > 160 THEN
      RAISE EXCEPTION 'Denumirea emitentului trebuie să aibă între 2 și 160 de caractere.';
    END IF;
  END IF;

  IF p_settings ? 'issuer_cui' THEN
    v_next.issuer_cui := UPPER(BTRIM(COALESCE(p_settings->>'issuer_cui', '')));
    IF char_length(v_next.issuer_cui) < 2 OR char_length(v_next.issuer_cui) > 40 THEN
      RAISE EXCEPTION 'CUI-ul emitentului trebuie să aibă între 2 și 40 de caractere.';
    END IF;
  END IF;

  IF p_settings ? 'issuer_address' THEN
    v_next.issuer_address := BTRIM(COALESCE(p_settings->>'issuer_address', ''));
    IF char_length(v_next.issuer_address) < 2 OR char_length(v_next.issuer_address) > 240 THEN
      RAISE EXCEPTION 'Adresa emitentului trebuie să aibă între 2 și 240 de caractere.';
    END IF;
  END IF;

  IF p_settings ? 'issuer_vat_rate' THEN
    v_next.issuer_vat_rate := (p_settings->>'issuer_vat_rate')::NUMERIC(5, 2);
    IF v_next.issuer_vat_rate IS NULL
       OR v_next.issuer_vat_rate < 0
       OR v_next.issuer_vat_rate > 50 THEN
      RAISE EXCEPTION 'Cota TVA trebuie să fie între 0%% și 50%%.';
    END IF;
  END IF;

  UPDATE public.platform_settings
  SET
    default_commission_rate_pct = v_next.default_commission_rate_pct,
    max_images_per_listing = v_next.max_images_per_listing,
    max_deposit_ron = v_next.max_deposit_ron,
    maintenance_mode = v_next.maintenance_mode,
    maintenance_message = v_next.maintenance_message,
    block_new_bookings = v_next.block_new_bookings,
    allow_new_registrations = v_next.allow_new_registrations,
    announcement_enabled = v_next.announcement_enabled,
    announcement_text = v_next.announcement_text,
    announcement_url = v_next.announcement_url,
    announcement_variant = v_next.announcement_variant,
    issuer_name = v_next.issuer_name,
    issuer_cui = v_next.issuer_cui,
    issuer_address = v_next.issuer_address,
    issuer_vat_rate = v_next.issuer_vat_rate,
    updated_by = v_admin_id,
    updated_at = NOW()
  WHERE id = TRUE
  RETURNING * INTO v_next;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'update_platform_settings',
    'platform_settings',
    'singleton',
    jsonb_build_object(
      'changes', p_settings,
      'previous', jsonb_build_object(
        'default_commission_rate_pct', v_prev.default_commission_rate_pct,
        'max_images_per_listing', v_prev.max_images_per_listing,
        'max_deposit_ron', v_prev.max_deposit_ron,
        'maintenance_mode', v_prev.maintenance_mode,
        'block_new_bookings', v_prev.block_new_bookings,
        'allow_new_registrations', v_prev.allow_new_registrations,
        'announcement_enabled', v_prev.announcement_enabled,
        'issuer_vat_rate', v_prev.issuer_vat_rate
      )
    )
  );

  RETURN to_jsonb(v_next);
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: `admin_upsert_category(...)` (extins cu `p_commission_rate_pct`)
-- Ștergem explicit signatura veche (7 parametri) din Migrația 010 pentru a evita PGRST203!
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN);
DROP FUNCTION IF EXISTS public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, NUMERIC);

CREATE OR REPLACE FUNCTION public.admin_upsert_category(
  p_id UUID,
  p_slug TEXT,
  p_label TEXT,
  p_description TEXT,
  p_icon_key TEXT,
  p_sort_order INT,
  p_is_active BOOLEAN,
  p_commission_rate_pct NUMERIC DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_slug TEXT := LOWER(BTRIM(COALESCE(p_slug, '')));
  v_clean_label TEXT := BTRIM(COALESCE(p_label, ''));
  v_clean_description TEXT := BTRIM(COALESCE(p_description, ''));
  v_clean_icon TEXT := COALESCE(NULLIF(BTRIM(COALESCE(p_icon_key, '')), ''), 'package');
  v_sort_order INT := COALESCE(p_sort_order, 100);
  v_is_active BOOLEAN := COALESCE(p_is_active, TRUE);
  v_commission NUMERIC(5, 2) := CASE
    WHEN p_commission_rate_pct IS NULL THEN NULL
    ELSE ROUND(p_commission_rate_pct, 2)
  END;
  v_next_number INT;
  v_generated_code TEXT;
  v_result_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF v_clean_slug !~ '^[a-z0-9-]+$' OR char_length(v_clean_slug) < 2 OR char_length(v_clean_slug) > 60 THEN
    RAISE EXCEPTION 'Slug-ul categoriei trebuie să conțină doar litere mici, cifre și cratime (2-60 caractere).';
  END IF;

  IF char_length(v_clean_label) < 2 OR char_length(v_clean_label) > 80 THEN
    RAISE EXCEPTION 'Numele categoriei trebuie să aibă între 2 și 80 de caractere.';
  END IF;

  IF v_commission IS NOT NULL AND (v_commission < 0 OR v_commission > 50) THEN
    RAISE EXCEPTION 'Comisionul categoriei trebuie să fie între 0%% și 50%% (sau NULL pentru rata implicită).';
  END IF;

  IF p_id IS NULL THEN
    SELECT COALESCE(COUNT(*), 0) + 1 INTO v_next_number FROM public.platform_categories;
    v_generated_code := '#CAT-' || LPAD(v_next_number::TEXT, 2, '0');

    INSERT INTO public.platform_categories (
      slug,
      code,
      label,
      description,
      icon_key,
      sort_order,
      is_active,
      commission_rate_pct
    )
    VALUES (
      v_clean_slug,
      v_generated_code,
      v_clean_label,
      v_clean_description,
      v_clean_icon,
      v_sort_order,
      v_is_active,
      v_commission
    )
    RETURNING id INTO v_result_id;

    INSERT INTO public.admin_audit_logs (
      admin_id,
      action,
      target_type,
      target_id,
      details
    )
    VALUES (
      v_admin_id,
      'create_category',
      'platform_category',
      v_result_id::TEXT,
      jsonb_build_object(
        'slug', v_clean_slug,
        'code', v_generated_code,
        'label', v_clean_label,
        'icon_key', v_clean_icon,
        'sort_order', v_sort_order,
        'is_active', v_is_active,
        'commission_rate_pct', v_commission
      )
    );
  ELSE
    UPDATE public.platform_categories
    SET
      slug = v_clean_slug,
      label = v_clean_label,
      description = v_clean_description,
      icon_key = v_clean_icon,
      sort_order = v_sort_order,
      is_active = v_is_active,
      commission_rate_pct = v_commission,
      updated_at = NOW()
    WHERE id = p_id
    RETURNING id INTO v_result_id;

    IF v_result_id IS NULL THEN
      RAISE EXCEPTION 'Categoria (%) nu a fost găsită.', p_id;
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
      'update_category',
      'platform_category',
      v_result_id::TEXT,
      jsonb_build_object(
        'slug', v_clean_slug,
        'label', v_clean_label,
        'icon_key', v_clean_icon,
        'sort_order', v_sort_order,
        'is_active', v_is_active,
        'commission_rate_pct', v_commission
      )
    );
  END IF;

  RETURN v_result_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: `admin_set_user_role(p_target_user_id UUID, p_new_role TEXT)`
-- (Cu protecție anti-self-demotion + protecția ultimului admin activ ne-banat)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_set_user_role(UUID, TEXT);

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

  -- Protecție: nu permitem retrogradarea ultimului administrator activ ne-banat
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

-- ----------------------------------------------------------------------------
-- RPC 4: `admin_set_user_ban(...)`
-- (Anti-self-ban, anti-ban admin, pauză opțională anunțuri active + notificare)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_set_user_ban(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, BOOLEAN);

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
  v_clean_reason TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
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

  -- Protecție anti-self-ban
  IF p_target_user_id = v_admin_id AND COALESCE(p_is_banned, FALSE) = TRUE THEN
    RAISE EXCEPTION 'Nu îți poți suspenda propriul cont de administrator.';
  END IF;

  SELECT role INTO v_target_role
  FROM public.profile_private
  WHERE id = p_target_user_id;

  -- Protecție anti-ban admin
  IF COALESCE(v_target_role, 'user') = 'admin' AND COALESCE(p_is_banned, FALSE) = TRUE THEN
    RAISE EXCEPTION 'Nu poți suspenda un cont cu rol de administrator. Retrogradează-i mai întâi rolul.';
  END IF;

  IF COALESCE(p_is_banned, FALSE) = TRUE AND p_banned_until IS NOT NULL AND p_banned_until <= NOW() THEN
    RAISE EXCEPTION 'Data de expirare a suspendării trebuie să fie în viitor.';
  END IF;

  PERFORM set_config('renta.trusted_verification', 'on', true);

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

-- ----------------------------------------------------------------------------
-- RPC 5: `admin_update_user_profile(...)`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_user_profile(
  UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT
);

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
  v_clean_name TEXT := NULLIF(BTRIM(COALESCE(p_full_name, '')), '');
  v_clean_city TEXT := NULLIF(BTRIM(COALESCE(p_city, '')), '');
  v_clean_account_type TEXT := NULLIF(LOWER(BTRIM(COALESCE(p_account_type, ''))), '');
  v_clean_phone TEXT := NULLIF(BTRIM(COALESCE(p_phone, '')), '');
  v_clean_cui TEXT := NULLIF(UPPER(BTRIM(COALESCE(p_company_cui, ''))), '');
  v_clean_company_address TEXT := NULLIF(BTRIM(COALESCE(p_company_address, '')), '');
  v_clean_bio TEXT := NULLIF(BTRIM(COALESCE(p_bio, '')), '');
  v_clean_admin_notes TEXT := NULLIF(BTRIM(COALESCE(p_admin_notes, '')), '');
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

  -- Flag local pe tranzacție pentru a trece controlat de trigger-ele de protecție
  PERFORM set_config('renta.trusted_verification', 'on', true);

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

-- ----------------------------------------------------------------------------
-- RPC 6: `admin_manage_payout_account(p_target_user_id, p_action, p_notes)`
-- (`reset` cu gardă plăți active / `restrict` / `activate` + notificare)
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_manage_payout_account(UUID, TEXT, TEXT);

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
  v_clean_action TEXT := LOWER(BTRIM(COALESCE(p_action, '')));
  v_clean_notes TEXT := NULLIF(BTRIM(COALESCE(p_notes, '')), '');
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

  IF v_clean_action = 'reset' THEN
    -- Gardă financiară: blocăm resetarea dacă există plăți în curs sau garanții blocate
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

-- ----------------------------------------------------------------------------
-- RPC 7: `admin_update_listing(...)`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_listing(
  UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, BOOLEAN, TIMESTAMPTZ
);

CREATE OR REPLACE FUNCTION public.admin_update_listing(
  p_listing_id UUID,
  p_title TEXT,
  p_description TEXT,
  p_category TEXT,
  p_city TEXT,
  p_price_per_day NUMERIC,
  p_deposit_ron NUMERIC,
  p_min_rental_days INT,
  p_status TEXT,
  p_is_featured BOOLEAN,
  p_featured_until TIMESTAMPTZ DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_title TEXT := BTRIM(COALESCE(p_title, ''));
  v_clean_description TEXT := BTRIM(COALESCE(p_description, ''));
  v_clean_category TEXT := LOWER(BTRIM(COALESCE(p_category, '')));
  v_clean_city TEXT := BTRIM(COALESCE(p_city, ''));
  v_is_featured BOOLEAN := COALESCE(p_is_featured, FALSE);
  v_featured_until TIMESTAMPTZ := CASE WHEN COALESCE(p_is_featured, FALSE) THEN p_featured_until ELSE NULL END;
  v_catalog_code TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF char_length(v_clean_title) < 3 OR char_length(v_clean_title) > 120 THEN
    RAISE EXCEPTION 'Titlul anunțului trebuie să aibă între 3 și 120 de caractere.';
  END IF;

  IF char_length(v_clean_description) < 3 THEN
    RAISE EXCEPTION 'Descrierea anunțului este obligatorie (minim 3 caractere).';
  END IF;

  IF char_length(v_clean_category) < 2 OR char_length(v_clean_category) > 60 THEN
    RAISE EXCEPTION 'Categoria anunțului este invalidă.';
  END IF;

  IF char_length(v_clean_city) < 2 OR char_length(v_clean_city) > 60 THEN
    RAISE EXCEPTION 'Orașul anunțului este invalid.';
  END IF;

  IF p_price_per_day IS NULL OR p_price_per_day <= 0 THEN
    RAISE EXCEPTION 'Prețul pe zi trebuie să fie mai mare ca 0 RON.';
  END IF;

  IF p_deposit_ron IS NULL OR p_deposit_ron < 0 THEN
    RAISE EXCEPTION 'Garanția trebuie să fie cel puțin 0 RON.';
  END IF;

  IF p_min_rental_days IS NULL OR p_min_rental_days < 1 THEN
    RAISE EXCEPTION 'Durata minimă de închiriere trebuie să fie cel puțin 1 zi.';
  END IF;

  IF p_status NOT IN ('available', 'unavailable', 'archived') THEN
    RAISE EXCEPTION 'Status anunț invalid: %', p_status;
  END IF;

  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  UPDATE public.listings
  SET
    title = v_clean_title,
    description = v_clean_description,
    category = v_clean_category,
    city = v_clean_city,
    price_per_day = ROUND(p_price_per_day, 2),
    deposit_ron = ROUND(p_deposit_ron, 2),
    min_rental_days = p_min_rental_days,
    status = p_status,
    is_featured = v_is_featured,
    featured_until = v_featured_until,
    updated_at = NOW()
  WHERE id = p_listing_id
  RETURNING catalog_code INTO v_catalog_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anunțul (%) nu a fost găsit.', p_listing_id;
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
    'update_listing',
    'listing',
    p_listing_id::TEXT,
    jsonb_build_object(
      'catalog_code', v_catalog_code,
      'title', v_clean_title,
      'category', v_clean_category,
      'city', v_clean_city,
      'price_per_day', ROUND(p_price_per_day, 2),
      'deposit_ron', ROUND(p_deposit_ron, 2),
      'min_rental_days', p_min_rental_days,
      'status', p_status,
      'is_featured', v_is_featured,
      'featured_until', v_featured_until
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 8: `admin_set_listing_featured(p_listing_id, p_is_featured, p_featured_until)`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_set_listing_featured(UUID, BOOLEAN, TIMESTAMPTZ);

CREATE OR REPLACE FUNCTION public.admin_set_listing_featured(
  p_listing_id UUID,
  p_is_featured BOOLEAN,
  p_featured_until TIMESTAMPTZ DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_is_featured BOOLEAN := COALESCE(p_is_featured, FALSE);
  v_featured_until TIMESTAMPTZ := CASE WHEN COALESCE(p_is_featured, FALSE) THEN p_featured_until ELSE NULL END;
  v_catalog_code TEXT;
  v_title TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF v_is_featured AND v_featured_until IS NOT NULL AND v_featured_until <= NOW() THEN
    RAISE EXCEPTION 'Data de expirare a promovării trebuie să fie în viitor.';
  END IF;

  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  UPDATE public.listings
  SET
    is_featured = v_is_featured,
    featured_until = v_featured_until,
    updated_at = NOW()
  WHERE id = p_listing_id
  RETURNING catalog_code, title INTO v_catalog_code, v_title;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anunțul (%) nu a fost găsit.', p_listing_id;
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
    CASE WHEN v_is_featured THEN 'feature_listing' ELSE 'unfeature_listing' END,
    'listing',
    p_listing_id::TEXT,
    jsonb_build_object(
      'catalog_code', v_catalog_code,
      'title', v_title,
      'is_featured', v_is_featured,
      'featured_until', v_featured_until
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 9: `admin_moderate_listing(...)` (extins cu `p_notify_owner BOOLEAN DEFAULT TRUE`)
-- Ștergem explicit signatura veche (4 parametri) din Migrația 008 pentru a evita PGRST203!
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_moderate_listing(UUID, TEXT, UUID, TEXT);
DROP FUNCTION IF EXISTS public.admin_moderate_listing(UUID, TEXT, UUID, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.admin_moderate_listing(
  p_listing_id UUID,
  p_new_status TEXT,
  p_report_id UUID DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_notify_owner BOOLEAN DEFAULT TRUE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_report_status TEXT;
  v_owner_id UUID;
  v_title TEXT;
  v_catalog_code TEXT;
  v_clean_notes TEXT := NULLIF(BTRIM(COALESCE(p_notes, '')), '');
  v_status_label TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_new_status NOT IN ('available', 'unavailable', 'archived') THEN
    RAISE EXCEPTION 'Status anunț invalid: %', p_new_status;
  END IF;

  UPDATE public.listings
  SET
    status = p_new_status,
    updated_at = NOW()
  WHERE id = p_listing_id
  RETURNING owner_id, title, catalog_code
  INTO v_owner_id, v_title, v_catalog_code;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anunțul (%) nu a fost găsit.', p_listing_id;
  END IF;

  IF p_report_id IS NOT NULL THEN
    v_report_status := CASE
      WHEN p_new_status = 'available' THEN 'dismissed'
      ELSE 'action_taken'
    END;

    UPDATE public.listing_reports
    SET status = v_report_status
    WHERE id = p_report_id;
  END IF;

  -- Notificăm automat proprietarul când anunțul este pus pe pauză sau arhivat
  IF COALESCE(p_notify_owner, TRUE) = TRUE
     AND v_owner_id IS NOT NULL
     AND p_new_status IN ('unavailable', 'archived') THEN
    v_status_label := CASE
      WHEN p_new_status = 'unavailable' THEN 'pus pe pauză (indisponibil)'
      ELSE 'arhivat'
    END;

    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      body,
      action_url
    )
    VALUES (
      v_owner_id,
      'system',
      'Anunț moderat de echipa RentA',
      'Anunțul tău "' || v_title || '" (' || v_catalog_code || ') a fost ' || v_status_label || ' de un administrator.'
        || CASE WHEN v_clean_notes IS NOT NULL THEN ' Notă moderare: ' || v_clean_notes ELSE '' END,
      '/dashboard/listings'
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
    'moderate_listing',
    'listing',
    p_listing_id::TEXT,
    jsonb_build_object(
      'catalog_code', v_catalog_code,
      'new_status', p_new_status,
      'report_id', p_report_id,
      'report_status', v_report_status,
      'notify_owner', COALESCE(p_notify_owner, TRUE),
      'notes', v_clean_notes
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 10: `admin_delete_listing(p_listing_id UUID, p_reason TEXT DEFAULT NULL)`
-- Returnează JSONB `{ outcome: 'deleted' | 'archived', storage_paths: [...] }`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_delete_listing(UUID, TEXT);

CREATE OR REPLACE FUNCTION public.admin_delete_listing(
  p_listing_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_reason TEXT := NULLIF(BTRIM(COALESCE(p_reason, '')), '');
  v_owner_id UUID;
  v_title TEXT;
  v_catalog_code TEXT;
  v_has_bookings BOOLEAN := FALSE;
  v_outcome TEXT;
  v_storage_paths JSONB := '[]'::jsonb;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  SELECT owner_id, title, catalog_code
  INTO v_owner_id, v_title, v_catalog_code
  FROM public.listings
  WHERE id = p_listing_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Anunțul (%) nu a fost găsit.', p_listing_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.bookings WHERE listing_id = p_listing_id
  ) INTO v_has_bookings;

  IF v_has_bookings THEN
    -- Anunțul are istoric de rezervări (ON DELETE RESTRICT): arhivăm și scoatem promovarea
    PERFORM set_config('renta.trusted_admin_override', 'on', true);

    UPDATE public.listings
    SET
      status = 'archived',
      is_featured = FALSE,
      featured_until = NULL,
      updated_at = NOW()
    WHERE id = p_listing_id;

    v_outcome := 'archived';
    v_storage_paths := '[]'::jsonb;
  ELSE
    -- Colectăm căile imaginilor din Storage pentru curățare ulterioară pe server
    SELECT COALESCE(jsonb_agg(storage_path), '[]'::jsonb)
    INTO v_storage_paths
    FROM public.listing_images
    WHERE listing_id = p_listing_id
      AND storage_path IS NOT NULL;

    DELETE FROM public.listings
    WHERE id = p_listing_id;

    v_outcome := 'deleted';
  END IF;

  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.notifications (
      user_id,
      type,
      title,
      body,
      action_url
    )
    VALUES (
      v_owner_id,
      'system',
      CASE
        WHEN v_outcome = 'deleted' THEN 'Anunț eliminat de administrator'
        ELSE 'Anunț arhivat de administrator'
      END,
      'Anunțul tău "' || v_title || '" (' || v_catalog_code || ') a fost '
        || CASE
             WHEN v_outcome = 'deleted' THEN 'șters definitiv'
             ELSE 'arhivat (păstrat doar pentru istoricul rezervărilor existente)'
           END
        || ' de echipa RentA.'
        || CASE WHEN v_clean_reason IS NOT NULL THEN ' Motiv: ' || v_clean_reason ELSE '' END,
      '/dashboard/listings'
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
    'delete_listing',
    'listing',
    p_listing_id::TEXT,
    jsonb_build_object(
      'outcome', v_outcome,
      'catalog_code', v_catalog_code,
      'title', v_title,
      'owner_id', v_owner_id,
      'reason', v_clean_reason,
      'storage_paths_count', jsonb_array_length(v_storage_paths)
    )
  );

  RETURN jsonb_build_object(
    'outcome', v_outcome,
    'storage_paths', v_storage_paths
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 11: `admin_force_booking_status(...)` (extins cu `p_refund_payment`)
-- Ștergem explicit signatura veche (3 parametri) din Migrația 009 pentru a evita PGRST203!
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_force_booking_status(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_force_booking_status(UUID, TEXT, TEXT, BOOLEAN);

CREATE OR REPLACE FUNCTION public.admin_force_booking_status(
  p_booking_id UUID,
  p_new_status TEXT,
  p_notes TEXT DEFAULT NULL,
  p_refund_payment BOOLEAN DEFAULT FALSE
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_old_status TEXT;
  v_booking_code TEXT;
  v_renter_id UUID;
  v_owner_id UUID;
  v_clean_notes TEXT := NULLIF(BTRIM(COALESCE(p_notes, '')), '');
  v_refunded_rows INT := 0;
  v_notif_body TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF p_new_status NOT IN ('pending', 'confirmed', 'completed', 'cancelled', 'rejected') THEN
    RAISE EXCEPTION 'Status rezervare invalid: %', p_new_status;
  END IF;

  SELECT status, booking_code, renter_id, owner_id
  INTO v_old_status, v_booking_code, v_renter_id, v_owner_id
  FROM public.bookings
  WHERE id = p_booking_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Rezervarea (%) nu a fost găsită.', p_booking_id;
  END IF;

  PERFORM set_config('renta.trusted_admin_override', 'on', true);

  UPDATE public.bookings
  SET
    status = p_new_status,
    updated_at = NOW()
  WHERE id = p_booking_id;

  -- Rambursare opțională a plății și eliberare garanție în `public.payments`
  IF COALESCE(p_refund_payment, FALSE) = TRUE THEN
    UPDATE public.payments
    SET
      payment_status = 'refunded',
      deposit_status = CASE WHEN deposit_status = 'held' THEN 'released' ELSE deposit_status END,
      captured_deposit_ron = 0,
      released_at = COALESCE(released_at, NOW()),
      updated_at = NOW()
    WHERE booking_id = p_booking_id
      AND payment_status IN ('authorized', 'paid', 'disputed');
    GET DIAGNOSTICS v_refunded_rows = ROW_COUNT;
  END IF;

  v_notif_body := 'Administratorul RentA a actualizat statusul rezervării ' || v_booking_code
    || ' din "' || v_old_status || '" în "' || p_new_status || '".'
    || CASE WHEN v_refunded_rows > 0 THEN ' Plata asociată a fost marcată ca rambursată.' ELSE '' END
    || CASE WHEN v_clean_notes IS NOT NULL THEN ' Notă: ' || v_clean_notes ELSE '' END;

  -- Notificăm ambii participanți (proprietar și chiriaș)
  IF v_owner_id IS NOT NULL THEN
    INSERT INTO public.notifications (user_id, type, title, body, action_url, booking_id)
    VALUES (
      v_owner_id,
      'system',
      'Status rezervare actualizat de administrator',
      v_notif_body,
      '/dashboard/bookings',
      p_booking_id
    );
  END IF;

  IF v_renter_id IS NOT NULL AND v_renter_id IS DISTINCT FROM v_owner_id THEN
    INSERT INTO public.notifications (user_id, type, title, body, action_url, booking_id)
    VALUES (
      v_renter_id,
      'system',
      'Status rezervare actualizat de administrator',
      v_notif_body,
      '/dashboard/bookings',
      p_booking_id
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
    'force_booking_status',
    'booking',
    p_booking_id::TEXT,
    jsonb_build_object(
      'booking_code', v_booking_code,
      'previous_status', v_old_status,
      'new_status', p_new_status,
      'refund_payment', COALESCE(p_refund_payment, FALSE),
      'payment_refunded_rows', v_refunded_rows,
      'notes', v_clean_notes
    )
  );
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 12: `admin_resolve_dispute(...)` (suport `resolved_partial` + `p_captured_amount_ron`)
-- Ștergem explicit signatura veche (3 parametri) din Migrația 008 pentru a evita PGRST203!
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_resolve_dispute(UUID, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.admin_resolve_dispute(UUID, TEXT, TEXT, NUMERIC);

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
  v_clean_notes TEXT := NULLIF(BTRIM(COALESCE(p_notes, '')), '');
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

  IF p_resolution = 'resolved_partial' THEN
    IF p_captured_amount_ron IS NULL OR p_captured_amount_ron <= 0 THEN
      RAISE EXCEPTION 'Pentru rezoluția parțială trebuie specificată o sumă capturată > 0 RON.';
    END IF;
    IF v_payment_exists AND p_captured_amount_ron > v_deposit_amount THEN
      RAISE EXCEPTION 'Suma capturată (% RON) nu poate depăși garanția blocată (% RON).',
        ROUND(p_captured_amount_ron, 2), v_deposit_amount;
    END IF;
    v_captured_amount := ROUND(p_captured_amount_ron, 2);
  ELSIF p_resolution = 'resolved_owner' THEN
    v_captured_amount := COALESCE(v_deposit_amount, 0);
  ELSIF p_resolution = 'resolved_renter' THEN
    v_captured_amount := 0;
  ELSE
    v_captured_amount := NULL;
  END IF;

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

  -- Notificăm ambele părți implicate în dispută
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

-- ----------------------------------------------------------------------------
-- RPC 13: `admin_update_invoice_efactura(p_invoice_id, p_efactura_status, p_external_invoice_id)`
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_update_invoice_efactura(UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION public.admin_update_invoice_efactura(
  p_invoice_id UUID,
  p_efactura_status TEXT,
  p_external_invoice_id TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_status TEXT := LOWER(BTRIM(COALESCE(p_efactura_status, '')));
  v_invoice_number TEXT;
  v_prev_status TEXT;
  v_prev_external_id TEXT;
  v_new_external_id TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF v_clean_status NOT IN ('not_applicable', 'pending_anaf', 'submitted', 'accepted', 'rejected') THEN
    RAISE EXCEPTION 'Status RO e-Factura invalid: %', v_clean_status;
  END IF;

  SELECT invoice_number, efactura_status, external_invoice_id
  INTO v_invoice_number, v_prev_status, v_prev_external_id
  FROM public.invoices
  WHERE id = p_invoice_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Factura (%) nu a fost găsită.', p_invoice_id;
  END IF;

  v_new_external_id := CASE
    WHEN p_external_invoice_id IS NULL THEN v_prev_external_id
    ELSE NULLIF(BTRIM(p_external_invoice_id), '')
  END;

  UPDATE public.invoices
  SET
    efactura_status = v_clean_status,
    external_invoice_id = v_new_external_id
  WHERE id = p_invoice_id;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'update_invoice_efactura',
    'invoice',
    p_invoice_id::TEXT,
    jsonb_build_object(
      'invoice_number', v_invoice_number,
      'previous_status', v_prev_status,
      'new_status', v_clean_status,
      'external_invoice_id', v_new_external_id
    )
  );
END;
$$;

-- ============================================================================
-- 6. PERMISIUNI DE EXECUȚIE (Principle of Least Privilege)
-- ============================================================================
REVOKE ALL ON FUNCTION public.admin_update_platform_settings(JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_platform_settings(JSONB) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN, NUMERIC) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_user_ban(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_ban(UUID, BOOLEAN, TEXT, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_user_profile(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_user_profile(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, BOOLEAN, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_manage_payout_account(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_manage_payout_account(UUID, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_listing(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, BOOLEAN, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_listing(UUID, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, BOOLEAN, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_set_listing_featured(UUID, BOOLEAN, TIMESTAMPTZ) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_listing_featured(UUID, BOOLEAN, TIMESTAMPTZ) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_moderate_listing(UUID, TEXT, UUID, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_moderate_listing(UUID, TEXT, UUID, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_listing(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_listing(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_force_booking_status(UUID, TEXT, TEXT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_force_booking_status(UUID, TEXT, TEXT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_resolve_dispute(UUID, TEXT, TEXT, NUMERIC) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_resolve_dispute(UUID, TEXT, TEXT, NUMERIC) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_update_invoice_efactura(UUID, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_invoice_efactura(UUID, TEXT, TEXT) TO authenticated;
