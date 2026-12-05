-- ============================================================================
-- RentA (Faza 19 / M19.1) — Migrația 012: Marketing & Growth Hub
-- (Preferință GDPR marketing_opt_in, Cupoane Promoționale, Campanii Broadcast
-- In-App & Email, Incrementare Atomică Utilizare Cupon, Audit Admin)
-- ============================================================================
-- Analogie pentru dezvoltatori C / Java:
--   1. Coloana `marketing_opt_in` din `public.profile_private` este un flag
--      GDPR editabil direct de utilizator (drept legal de opoziție / dezabonare),
--      exact ca un câmp cu setter public într-o clasă Java, în timp ce câmpurile
--      administrative (`role`, `is_banned`, `admin_notes`) rămân strict protejate
--      (`private final` / modificabile doar prin RPC admin).
--   2. Tabelul `public.promo_codes` + funcția atomică `increment_promo_code_usage()`
--      funcționează ca un `AtomicInteger.updateAndGet(...)` combinat cu un filtru
--      SQL (`WHERE is_active = TRUE AND uses_count < max_uses`), eliminând complet
--      race condition-urile când doi chiriași folosesc simultan același cupon.
--   3. Tabelul `public.marketing_campaigns` și RPC-urile `SECURITY DEFINER`
--      (`admin_upsert_promo_code`, `admin_delete_promo_code`,
--      `admin_log_marketing_campaign`, `admin_broadcast_in_app_notifications`)
--      reprezintă stratul `@Service` + `@PreAuthorize("hasRole('ADMIN')")` cu
--      jurnalizare automată în `public.admin_audit_logs`.
--
-- Această migrație este 100% IDEMPOTENTĂ (poate fi rulată de mai multe ori în
-- Supabase SQL Editor fără erori și fără suprascriere de signaturi PGRST203).
-- ============================================================================

-- ============================================================================
-- 1. EXTINDERI COLOANE PE TABELELE EXISTENTE (`ADD COLUMN IF NOT EXISTS`)
-- ============================================================================

-- 1.1 Consimțământ GDPR pentru comunicări comerciale pe `public.profile_private`
--     (`TRUE` implicit, cu posibilitate de dezabonare instant din `/profil`)
ALTER TABLE public.profile_private
  ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN IF NOT EXISTS marketing_opt_in_updated_at TIMESTAMPTZ NULL;

CREATE INDEX IF NOT EXISTS idx_profile_private_marketing_opt_in
  ON public.profile_private (marketing_opt_in);

-- Verificăm și actualizăm trigger-ul `protect_profile_private_columns()` din
-- Migrația 011:
-- - Păstrăm NESHIMBATĂ protecția strictă pe `role`, `phone_verified`, `is_banned`,
--   `banned_reason`, `banned_at`, `banned_until`, `banned_by`, `admin_notes`.
-- - Utilizatorul propriu POATE modifica liber `marketing_opt_in` (drept GDPR!).
-- - Înregistrăm automat timestamp-ul `marketing_opt_in_updated_at` la fiecare schimbare.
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

  -- Audit GDPR automat: când utilizatorul (sau un proces intern) modifică
  -- preferința `marketing_opt_in`, salvăm exact momentul actualizării.
  IF NEW.marketing_opt_in IS DISTINCT FROM OLD.marketing_opt_in THEN
    NEW.marketing_opt_in_updated_at := NOW();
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

-- 1.2 Coloane pentru cod promoțional și reducere aplicată pe `public.bookings`
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS promo_code TEXT NULL,
  ADD COLUMN IF NOT EXISTS discount_ron NUMERIC(10, 2) NOT NULL DEFAULT 0
    CHECK (discount_ron >= 0);

CREATE INDEX IF NOT EXISTS idx_bookings_promo_code
  ON public.bookings (promo_code)
  WHERE promo_code IS NOT NULL;

-- Actualizăm trigger-ul de imutabilitate a rezervărilor (Migrația 011) ca să
-- protejeze și noile coloane financiare `promo_code` și `discount_ron` împotriva
-- modificării ulterioare după crearea rezervării.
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
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 2. TABELUL `public.promo_codes` (Cupoane & Coduri Promoționale)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.promo_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL CHECK (code ~ '^[A-Z0-9_-]{3,32}$'),
  description TEXT NOT NULL DEFAULT '',
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percent', 'fixed')),
  discount_value NUMERIC(10, 2) NOT NULL CHECK (discount_value > 0),
  min_order_ron NUMERIC(10, 2) NOT NULL DEFAULT 0 CHECK (min_order_ron >= 0),
  max_uses INT NULL CHECK (max_uses IS NULL OR max_uses > 0),
  uses_count INT NOT NULL DEFAULT 0 CHECK (uses_count >= 0),
  category_slug TEXT NULL,
  expires_at TIMESTAMPTZ NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT promo_codes_percent_range_check
    CHECK (discount_type <> 'percent' OR discount_value <= 100)
);

CREATE INDEX IF NOT EXISTS idx_promo_codes_active_expires
  ON public.promo_codes (is_active, expires_at);

DROP TRIGGER IF EXISTS trg_promo_codes_updated_at ON public.promo_codes;
CREATE TRIGGER trg_promo_codes_updated_at
BEFORE UPDATE ON public.promo_codes
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;

-- Utilizatorii autentificați pot valida coduri active; adminii văd toate codurile
DROP POLICY IF EXISTS "promo_codes_select_active_or_admin" ON public.promo_codes;
CREATE POLICY "promo_codes_select_active_or_admin"
  ON public.promo_codes
  FOR SELECT
  TO authenticated
  USING (is_active = TRUE OR public.is_current_user_admin());

-- Scrierea (INSERT / UPDATE / DELETE) este permisă exclusiv administratorilor
DROP POLICY IF EXISTS "promo_codes_insert_admin" ON public.promo_codes;
CREATE POLICY "promo_codes_insert_admin"
  ON public.promo_codes
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "promo_codes_update_admin" ON public.promo_codes;
CREATE POLICY "promo_codes_update_admin"
  ON public.promo_codes
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "promo_codes_delete_admin" ON public.promo_codes;
CREATE POLICY "promo_codes_delete_admin"
  ON public.promo_codes
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- ============================================================================
-- 3. TABELUL `public.marketing_campaigns` (Istoric Campanii Broadcast & Growth)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL CHECK (char_length(title) BETWEEN 2 AND 140),
  subject TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL,
  cta_label TEXT NULL,
  cta_url TEXT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('in_app', 'email', 'both')),
  audience_segment TEXT NOT NULL CHECK (
    audience_segment IN ('all', 'individual', 'company', 'active_owners', 'city')
  ),
  audience_city TEXT NULL,
  respect_opt_in BOOLEAN NOT NULL DEFAULT TRUE,
  recipients_count INT NOT NULL DEFAULT 0 CHECK (recipients_count >= 0),
  in_app_sent_count INT NOT NULL DEFAULT 0 CHECK (in_app_sent_count >= 0),
  email_sent_count INT NOT NULL DEFAULT 0 CHECK (email_sent_count >= 0),
  delivery_mode TEXT NOT NULL DEFAULT 'sandbox' CHECK (
    delivery_mode IN ('resend', 'sandbox', 'in_app_only')
  ),
  created_by UUID NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_created_at
  ON public.marketing_campaigns (created_at DESC);

ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "marketing_campaigns_select_admin" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_select_admin"
  ON public.marketing_campaigns
  FOR SELECT
  TO authenticated
  USING (public.is_current_user_admin());

DROP POLICY IF EXISTS "marketing_campaigns_insert_admin" ON public.marketing_campaigns;
CREATE POLICY "marketing_campaigns_insert_admin"
  ON public.marketing_campaigns
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

-- ============================================================================
-- 4. FUNCȚII RPC `SECURITY DEFINER` PENTRU MARKETING & GROWTH HUB (5 RPC-URI)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- RPC 1: `admin_upsert_promo_code(...)`
-- Creează (când `p_id IS NULL`) sau actualizează un cod promoțional + scrie în
-- `public.admin_audit_logs`.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_upsert_promo_code(
  UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, TIMESTAMPTZ, BOOLEAN
);

CREATE OR REPLACE FUNCTION public.admin_upsert_promo_code(
  p_id UUID,
  p_code TEXT,
  p_description TEXT,
  p_discount_type TEXT,
  p_discount_value NUMERIC,
  p_min_order_ron NUMERIC,
  p_max_uses INT,
  p_category_slug TEXT,
  p_expires_at TIMESTAMPTZ,
  p_is_active BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_code TEXT := UPPER(BTRIM(COALESCE(p_code, '')));
  v_clean_description TEXT := BTRIM(COALESCE(p_description, ''));
  v_clean_type TEXT := LOWER(BTRIM(COALESCE(p_discount_type, '')));
  v_discount_value NUMERIC(10, 2) := ROUND(COALESCE(p_discount_value, 0), 2);
  v_min_order_ron NUMERIC(10, 2) := ROUND(COALESCE(p_min_order_ron, 0), 2);
  v_category_slug TEXT := NULLIF(LOWER(BTRIM(COALESCE(p_category_slug, ''))), '');
  v_is_active BOOLEAN := COALESCE(p_is_active, TRUE);
  v_result_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF v_clean_code !~ '^[A-Z0-9_-]{3,32}$' THEN
    RAISE EXCEPTION 'Codul promoțional trebuie să aibă între 3 și 32 de caractere (doar A-Z, 0-9, _, -).';
  END IF;

  IF char_length(v_clean_description) > 500 THEN
    RAISE EXCEPTION 'Descrierea cuponului nu poate depăși 500 de caractere.';
  END IF;

  IF v_clean_type NOT IN ('percent', 'fixed') THEN
    RAISE EXCEPTION 'Tip reducere invalid: %. Permise: percent, fixed.', v_clean_type;
  END IF;

  IF v_discount_value <= 0 THEN
    RAISE EXCEPTION 'Valoarea reducerii trebuie să fie strict pozitivă.';
  END IF;

  IF v_clean_type = 'percent' AND v_discount_value > 100 THEN
    RAISE EXCEPTION 'Reducerea procentuală nu poate depăși 100%%.';
  END IF;

  IF v_clean_type = 'fixed' AND v_discount_value > 100000 THEN
    RAISE EXCEPTION 'Reducerea fixă nu poate depăși 100.000 RON.';
  END IF;

  IF v_min_order_ron < 0 THEN
    RAISE EXCEPTION 'Comanda minimă nu poate fi negativă.';
  END IF;

  IF p_max_uses IS NOT NULL AND p_max_uses <= 0 THEN
    RAISE EXCEPTION 'Numărul maxim de utilizări trebuie să fie strict pozitiv (sau NULL pentru nelimitat).';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.promo_codes (
      code,
      description,
      discount_type,
      discount_value,
      min_order_ron,
      max_uses,
      category_slug,
      expires_at,
      is_active,
      created_by
    )
    VALUES (
      v_clean_code,
      v_clean_description,
      v_clean_type,
      v_discount_value,
      v_min_order_ron,
      p_max_uses,
      v_category_slug,
      p_expires_at,
      v_is_active,
      v_admin_id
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
      'create_promo_code',
      'promo_code',
      v_result_id::TEXT,
      jsonb_build_object(
        'code', v_clean_code,
        'discount_type', v_clean_type,
        'discount_value', v_discount_value,
        'min_order_ron', v_min_order_ron,
        'max_uses', p_max_uses,
        'category_slug', v_category_slug,
        'expires_at', p_expires_at,
        'is_active', v_is_active
      )
    );
  ELSE
    UPDATE public.promo_codes
    SET
      code = v_clean_code,
      description = v_clean_description,
      discount_type = v_clean_type,
      discount_value = v_discount_value,
      min_order_ron = v_min_order_ron,
      max_uses = p_max_uses,
      category_slug = v_category_slug,
      expires_at = p_expires_at,
      is_active = v_is_active,
      updated_at = NOW()
    WHERE id = p_id
    RETURNING id INTO v_result_id;

    IF v_result_id IS NULL THEN
      RAISE EXCEPTION 'Codul promoțional (%) nu a fost găsit.', p_id;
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
      'update_promo_code',
      'promo_code',
      v_result_id::TEXT,
      jsonb_build_object(
        'code', v_clean_code,
        'discount_type', v_clean_type,
        'discount_value', v_discount_value,
        'min_order_ron', v_min_order_ron,
        'max_uses', p_max_uses,
        'category_slug', v_category_slug,
        'expires_at', p_expires_at,
        'is_active', v_is_active
      )
    );
  END IF;

  RETURN v_result_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 2: `admin_delete_promo_code(p_id UUID) RETURNS TEXT`
-- Hard-delete dacă nu a fost utilizat încă (`uses_count = 0`); altfel
-- soft-disable (`is_active = FALSE`) pentru a păstra istoricul contabil + audit.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_delete_promo_code(UUID);

CREATE OR REPLACE FUNCTION public.admin_delete_promo_code(
  p_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_promo public.promo_codes%ROWTYPE;
  v_outcome TEXT;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  SELECT * INTO v_promo
  FROM public.promo_codes
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Codul promoțional (%) nu a fost găsit.', p_id;
  END IF;

  IF v_promo.uses_count = 0 THEN
    DELETE FROM public.promo_codes
    WHERE id = p_id;
    v_outcome := 'deleted';
  ELSE
    UPDATE public.promo_codes
    SET
      is_active = FALSE,
      updated_at = NOW()
    WHERE id = p_id;
    v_outcome := 'disabled';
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
    'delete_promo_code',
    'promo_code',
    p_id::TEXT,
    jsonb_build_object(
      'code', v_promo.code,
      'uses_count', v_promo.uses_count,
      'outcome', v_outcome
    )
  );

  RETURN v_outcome;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 3: `increment_promo_code_usage(p_code TEXT) RETURNS BOOLEAN`
-- Incrementează ATOMIC `uses_count` la crearea unei rezervări, prevenind race
-- condition-urile când limita `max_uses` este aproape atinsă.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.increment_promo_code_usage(TEXT);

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
  v_clean_code TEXT := UPPER(BTRIM(COALESCE(p_code, '')));
  v_updated_id UUID;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Neautentificat';
  END IF;

  IF v_clean_code = '' THEN
    RETURN FALSE;
  END IF;

  -- Un singur UPDATE condiționat garantează atomicitate la nivel de rând
  -- (row-level lock automat în PostgreSQL -> fără race condition!).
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

-- ----------------------------------------------------------------------------
-- RPC 4: `admin_log_marketing_campaign(...) RETURNS UUID`
-- Înregistrează campania de marketing în `public.marketing_campaigns` și scrie
-- dovada imutabilă în `public.admin_audit_logs`.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_log_marketing_campaign(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INT, INT, INT, TEXT
);

CREATE OR REPLACE FUNCTION public.admin_log_marketing_campaign(
  p_title TEXT,
  p_subject TEXT,
  p_body TEXT,
  p_cta_label TEXT DEFAULT NULL,
  p_cta_url TEXT DEFAULT NULL,
  p_channel TEXT DEFAULT 'in_app',
  p_audience_segment TEXT DEFAULT 'all',
  p_audience_city TEXT DEFAULT NULL,
  p_respect_opt_in BOOLEAN DEFAULT TRUE,
  p_recipients_count INT DEFAULT 0,
  p_in_app_sent_count INT DEFAULT 0,
  p_email_sent_count INT DEFAULT 0,
  p_delivery_mode TEXT DEFAULT 'sandbox'
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_title TEXT := BTRIM(COALESCE(p_title, ''));
  v_clean_subject TEXT := BTRIM(COALESCE(p_subject, ''));
  v_clean_body TEXT := BTRIM(COALESCE(p_body, ''));
  v_clean_cta_label TEXT := NULLIF(BTRIM(COALESCE(p_cta_label, '')), '');
  v_clean_cta_url TEXT := NULLIF(BTRIM(COALESCE(p_cta_url, '')), '');
  v_clean_channel TEXT := LOWER(BTRIM(COALESCE(p_channel, 'in_app')));
  v_clean_segment TEXT := LOWER(BTRIM(COALESCE(p_audience_segment, 'all')));
  v_clean_city TEXT := NULLIF(BTRIM(COALESCE(p_audience_city, '')), '');
  v_clean_delivery TEXT := LOWER(BTRIM(COALESCE(p_delivery_mode, 'sandbox')));
  v_recipients INT := GREATEST(0, COALESCE(p_recipients_count, 0));
  v_in_app_sent INT := GREATEST(0, COALESCE(p_in_app_sent_count, 0));
  v_email_sent INT := GREATEST(0, COALESCE(p_email_sent_count, 0));
  v_campaign_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF char_length(v_clean_title) < 2 OR char_length(v_clean_title) > 140 THEN
    RAISE EXCEPTION 'Titlul campaniei trebuie să aibă între 2 și 140 de caractere.';
  END IF;

  IF char_length(v_clean_body) < 2 THEN
    RAISE EXCEPTION 'Conținutul campaniei nu poate fi gol.';
  END IF;

  IF v_clean_cta_url IS NOT NULL AND v_clean_cta_url !~ '^(/|https?://)' THEN
    RAISE EXCEPTION 'URL-ul CTA trebuie să înceapă cu /, http:// sau https://.';
  END IF;

  IF v_clean_channel NOT IN ('in_app', 'email', 'both') THEN
    RAISE EXCEPTION 'Canal invalid: %. Permise: in_app, email, both.', v_clean_channel;
  END IF;

  IF v_clean_segment NOT IN ('all', 'individual', 'company', 'active_owners', 'city') THEN
    RAISE EXCEPTION 'Segment audiență invalid: %.', v_clean_segment;
  END IF;

  IF v_clean_delivery NOT IN ('resend', 'sandbox', 'in_app_only') THEN
    RAISE EXCEPTION 'Mod livrare invalid: %.', v_clean_delivery;
  END IF;

  INSERT INTO public.marketing_campaigns (
    title,
    subject,
    body,
    cta_label,
    cta_url,
    channel,
    audience_segment,
    audience_city,
    respect_opt_in,
    recipients_count,
    in_app_sent_count,
    email_sent_count,
    delivery_mode,
    created_by
  )
  VALUES (
    v_clean_title,
    v_clean_subject,
    v_clean_body,
    v_clean_cta_label,
    v_clean_cta_url,
    v_clean_channel,
    v_clean_segment,
    v_clean_city,
    COALESCE(p_respect_opt_in, TRUE),
    v_recipients,
    v_in_app_sent,
    v_email_sent,
    v_clean_delivery,
    v_admin_id
  )
  RETURNING id INTO v_campaign_id;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'send_marketing_campaign',
    'marketing_campaign',
    v_campaign_id::TEXT,
    jsonb_build_object(
      'title', v_clean_title,
      'channel', v_clean_channel,
      'audience_segment', v_clean_segment,
      'audience_city', v_clean_city,
      'respect_opt_in', COALESCE(p_respect_opt_in, TRUE),
      'recipients_count', v_recipients,
      'in_app_sent_count', v_in_app_sent,
      'email_sent_count', v_email_sent,
      'delivery_mode', v_clean_delivery
    )
  );

  RETURN v_campaign_id;
END;
$$;

-- ----------------------------------------------------------------------------
-- RPC 5: `admin_broadcast_in_app_notifications(...) RETURNS INT`
-- Inserează eficient în batch (un singur SQL set-based, fără buclă N+1)
-- notificări `type = 'system'` în `public.notifications` pentru lista de
-- destinatari valizi + scrie în `public.admin_audit_logs`.
-- ----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.admin_broadcast_in_app_notifications(
  UUID[], TEXT, TEXT, TEXT
);

CREATE OR REPLACE FUNCTION public.admin_broadcast_in_app_notifications(
  p_user_ids UUID[],
  p_title TEXT,
  p_body TEXT,
  p_action_url TEXT DEFAULT NULL
)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_title TEXT := BTRIM(COALESCE(p_title, ''));
  v_clean_body TEXT := BTRIM(COALESCE(p_body, ''));
  v_clean_url TEXT := NULLIF(BTRIM(COALESCE(p_action_url, '')), '');
  v_inserted_count INT := 0;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis: necesită rol admin';
  END IF;

  IF char_length(v_clean_title) < 2 OR char_length(v_clean_title) > 160 THEN
    RAISE EXCEPTION 'Titlul notificării trebuie să aibă între 2 și 160 de caractere.';
  END IF;

  IF char_length(v_clean_body) < 2 OR char_length(v_clean_body) > 2000 THEN
    RAISE EXCEPTION 'Mesajul notificării trebuie să aibă între 2 și 2000 de caractere.';
  END IF;

  IF v_clean_url IS NOT NULL AND v_clean_url !~ '^(/|https?://)' THEN
    RAISE EXCEPTION 'URL-ul acțiunii trebuie să înceapă cu /, http:// sau https://.';
  END IF;

  IF p_user_ids IS NULL OR COALESCE(array_length(p_user_ids, 1), 0) = 0 THEN
    RETURN 0;
  END IF;

  -- Batch INSERT set-based: deduplică UUID-urile și verifică existența în `profiles`
  INSERT INTO public.notifications (
    user_id,
    type,
    title,
    body,
    action_url,
    booking_id,
    email_sent
  )
  SELECT DISTINCT
    p.id,
    'system',
    v_clean_title,
    v_clean_body,
    v_clean_url,
    NULL,
    FALSE
  FROM unnest(p_user_ids) AS target_id
  INNER JOIN public.profiles p ON p.id = target_id;

  GET DIAGNOSTICS v_inserted_count = ROW_COUNT;

  INSERT INTO public.admin_audit_logs (
    admin_id,
    action,
    target_type,
    target_id,
    details
  )
  VALUES (
    v_admin_id,
    'broadcast_in_app_notifications',
    'notification_batch',
    v_admin_id::TEXT,
    jsonb_build_object(
      'title', v_clean_title,
      'requested_count', COALESCE(array_length(p_user_ids, 1), 0),
      'inserted_count', v_inserted_count,
      'action_url', v_clean_url
    )
  );

  RETURN v_inserted_count;
END;
$$;

-- ============================================================================
-- 5. PERMISIUNI DE EXECUȚIE (Principle of Least Privilege)
-- ============================================================================
REVOKE ALL ON FUNCTION public.admin_upsert_promo_code(UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_promo_code(UUID, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, INT, TEXT, TIMESTAMPTZ, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_promo_code(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_promo_code(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.increment_promo_code_usage(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.increment_promo_code_usage(TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_log_marketing_campaign(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INT, INT, INT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_log_marketing_campaign(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, INT, INT, INT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_broadcast_in_app_notifications(UUID[], TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_broadcast_in_app_notifications(UUID[], TEXT, TEXT, TEXT) TO authenticated;
