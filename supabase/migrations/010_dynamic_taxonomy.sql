-- ============================================================================
-- RentA (v1.5.0) — Migrația 010: Taxonomie Dinamică (Categorii & Orașe Admin)
-- ============================================================================
-- Analogie pentru dezvoltatori C / Java:
--   1. Tabelele `public.platform_categories` și `public.platform_cities` sunt
--      echivalentul unor tabele de nomenclator (lookup tables / `@Entity`
--      gestionate din back-office), înlocuind constantele hardcodate din cod
--      cu date persistate în PostgreSQL ce pot fi modificate la cald din `/admin`.
--   2. Politicile RLS permit citirea publică (inclusiv `anon`) doar pentru
--      elementele active (`is_active = TRUE`), în timp ce administratorii pot
--      vedea și elementele dezactivate și pot efectua mutații.
--   3. Cele 4 funcții RPC `SECURITY DEFINER` rulează ca metode `@Transactional`
--      protejate prin `@PreAuthorize("hasRole('ADMIN')")`: validează rolul,
--      execută upsert / soft-disable sau delete și scriu automat o intrare
--      imutabilă în `public.admin_audit_logs`.
--
-- Această migrație este 100% IDEMPOTENTĂ (poate fi rulată de mai multe ori în
-- Supabase SQL Editor fără erori).
-- ============================================================================

-- ============================================================================
-- 1. TABELUL `public.platform_categories`
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL CHECK (slug ~ '^[a-z0-9-]+$' AND char_length(slug) BETWEEN 2 AND 60),
  code TEXT NOT NULL DEFAULT '#CAT-00',
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 2 AND 80),
  description TEXT NOT NULL DEFAULT '',
  icon_key TEXT NOT NULL DEFAULT 'package',
  sort_order INT NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_categories_active_order
  ON public.platform_categories (is_active, sort_order, label);

DROP TRIGGER IF EXISTS trg_platform_categories_updated_at ON public.platform_categories;
CREATE TRIGGER trg_platform_categories_updated_at
BEFORE UPDATE ON public.platform_categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 2. TABELUL `public.platform_cities`
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_cities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT UNIQUE NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  county TEXT NULL,
  sort_order INT NOT NULL DEFAULT 100,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_cities_active_order
  ON public.platform_cities (is_active, sort_order, name);

DROP TRIGGER IF EXISTS trg_platform_cities_updated_at ON public.platform_cities;
CREATE TRIGGER trg_platform_cities_updated_at
BEFORE UPDATE ON public.platform_cities
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============================================================================
-- 3. POLITICI ROW LEVEL SECURITY (RLS)
-- ============================================================================
ALTER TABLE public.platform_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_cities ENABLE ROW LEVEL SECURITY;

-- 3.1 RLS pentru `public.platform_categories`
DROP POLICY IF EXISTS "platform_categories_select_public_or_admin" ON public.platform_categories;
CREATE POLICY "platform_categories_select_public_or_admin"
  ON public.platform_categories
  FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE OR public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_categories_insert_admin" ON public.platform_categories;
CREATE POLICY "platform_categories_insert_admin"
  ON public.platform_categories
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_categories_update_admin" ON public.platform_categories;
CREATE POLICY "platform_categories_update_admin"
  ON public.platform_categories
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_categories_delete_admin" ON public.platform_categories;
CREATE POLICY "platform_categories_delete_admin"
  ON public.platform_categories
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- 3.2 RLS pentru `public.platform_cities`
DROP POLICY IF EXISTS "platform_cities_select_public_or_admin" ON public.platform_cities;
CREATE POLICY "platform_cities_select_public_or_admin"
  ON public.platform_cities
  FOR SELECT
  TO anon, authenticated
  USING (is_active = TRUE OR public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_cities_insert_admin" ON public.platform_cities;
CREATE POLICY "platform_cities_insert_admin"
  ON public.platform_cities
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_cities_update_admin" ON public.platform_cities;
CREATE POLICY "platform_cities_update_admin"
  ON public.platform_cities
  FOR UPDATE
  TO authenticated
  USING (public.is_current_user_admin())
  WITH CHECK (public.is_current_user_admin());

DROP POLICY IF EXISTS "platform_cities_delete_admin" ON public.platform_cities;
CREATE POLICY "platform_cities_delete_admin"
  ON public.platform_cities
  FOR DELETE
  TO authenticated
  USING (public.is_current_user_admin());

-- ============================================================================
-- 4. SEED IDEMPOTENT (`ON CONFLICT DO NOTHING`)
-- ============================================================================
INSERT INTO public.platform_categories (slug, code, label, description, icon_key, sort_order, is_active)
VALUES
  (
    'scule-unelte',
    '#CAT-01',
    'Scule & Unelte Bricolaj',
    'Bormașini, rotopercutoare, polizoare, scări, compresoare, aparate de sudură',
    'wrench',
    10,
    TRUE
  ),
  (
    'foto-video',
    '#CAT-02',
    'Foto, Video & Audio',
    'Aparate mirrorless/DSLR, obiective, lumini studio, microfoane, drone',
    'camera',
    20,
    TRUE
  ),
  (
    'camping-outdoor',
    '#CAT-03',
    'Camping & Outdoor',
    'Corturi, saci de dormit, lăzi frigorifice, suporturi auto/bicicletă',
    'tent',
    30,
    TRUE
  ),
  (
    'evenimente-party',
    '#CAT-04',
    'Evenimente & Party',
    'Boxe active, proiectoare, mașini de fum, pavilioane, mese pliante',
    'party-popper',
    40,
    TRUE
  ),
  (
    'electronice',
    '#CAT-05',
    'Electronice & Gaming',
    'Console PS5/Xbox, ochelari VR, proiectoare 4K, stații de energie portabile',
    'gamepad-2',
    50,
    TRUE
  ),
  (
    'vestimentar',
    '#CAT-06',
    'Vestimentar & Ocazii',
    'Costume de gală, smochinguri, rochii de eveniment, echipamente tematice',
    'shirt',
    60,
    TRUE
  ),
  (
    'sport-timp-liber',
    '#CAT-07',
    'Sport & Timp Liber',
    'Biciclete, plăci SUP/caiac, echipament schi/snowboard, role',
    'bike',
    70,
    TRUE
  ),
  (
    'altele',
    '#CAT-08',
    'Alte Echipamente',
    'Aparate de curățat cu abur/presiune, dezumidificatoare, instrumente muzicale',
    'package',
    80,
    TRUE
  )
ON CONFLICT (slug) DO NOTHING;

INSERT INTO public.platform_cities (name, county, sort_order, is_active)
VALUES
  ('București', 'Municipiul București', 10, TRUE),
  ('Cluj-Napoca', 'Cluj', 20, TRUE),
  ('Timișoara', 'Timiș', 30, TRUE),
  ('Iași', 'Iași', 40, TRUE),
  ('Brașov', 'Brașov', 50, TRUE),
  ('Constanța', 'Constanța', 60, TRUE),
  ('Sibiu', 'Sibiu', 70, TRUE),
  ('Oradea', 'Bihor', 80, TRUE)
ON CONFLICT (name) DO NOTHING;

-- ============================================================================
-- 5. FUNCȚII RPC `SECURITY DEFINER` PENTRU ADMINISTRARE TAXONOMIE (CU AUDIT LOG)
-- ============================================================================

-- 5.1 Creare / actualizare categorie (`admin_upsert_category`)
CREATE OR REPLACE FUNCTION public.admin_upsert_category(
  p_id UUID,
  p_slug TEXT,
  p_label TEXT,
  p_description TEXT,
  p_icon_key TEXT,
  p_sort_order INT,
  p_is_active BOOLEAN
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
  v_next_number INT;
  v_generated_code TEXT;
  v_result_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis';
  END IF;

  IF v_clean_slug !~ '^[a-z0-9-]+$' OR char_length(v_clean_slug) < 2 OR char_length(v_clean_slug) > 60 THEN
    RAISE EXCEPTION 'Slug-ul categoriei trebuie să conțină doar litere mici, cifre și cratime (2-60 caractere).';
  END IF;

  IF char_length(v_clean_label) < 2 OR char_length(v_clean_label) > 80 THEN
    RAISE EXCEPTION 'Numele categoriei trebuie să aibă între 2 și 80 de caractere.';
  END IF;

  IF p_id IS NULL THEN
    -- Generăm un cod de catalog lizibil (#CAT-09, #CAT-10, etc.)
    SELECT COALESCE(COUNT(*), 0) + 1 INTO v_next_number FROM public.platform_categories;
    v_generated_code := '#CAT-' || LPAD(v_next_number::TEXT, 2, '0');

    INSERT INTO public.platform_categories (
      slug,
      code,
      label,
      description,
      icon_key,
      sort_order,
      is_active
    )
    VALUES (
      v_clean_slug,
      v_generated_code,
      v_clean_label,
      v_clean_description,
      v_clean_icon,
      v_sort_order,
      v_is_active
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
        'is_active', v_is_active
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
        'is_active', v_is_active
      )
    );
  END IF;

  RETURN v_result_id;
END;
$$;

-- 5.2 Ștergere sau soft-disable categorie (`admin_delete_category`)
CREATE OR REPLACE FUNCTION public.admin_delete_category(
  p_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_slug TEXT;
  v_label TEXT;
  v_has_listings BOOLEAN;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis';
  END IF;

  SELECT slug, label
  INTO v_slug, v_label
  FROM public.platform_categories
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Categoria (%) nu a fost găsită.', p_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.listings WHERE category = v_slug
  ) INTO v_has_listings;

  IF v_has_listings THEN
    UPDATE public.platform_categories
    SET
      is_active = FALSE,
      updated_at = NOW()
    WHERE id = p_id;

    INSERT INTO public.admin_audit_logs (
      admin_id,
      action,
      target_type,
      target_id,
      details
    )
    VALUES (
      v_admin_id,
      'disable_category',
      'platform_category',
      p_id::TEXT,
      jsonb_build_object(
        'slug', v_slug,
        'label', v_label,
        'mode', 'soft_disabled_has_listings'
      )
    );

    RETURN 'disabled';
  ELSE
    DELETE FROM public.platform_categories
    WHERE id = p_id;

    INSERT INTO public.admin_audit_logs (
      admin_id,
      action,
      target_type,
      target_id,
      details
    )
    VALUES (
      v_admin_id,
      'delete_category',
      'platform_category',
      p_id::TEXT,
      jsonb_build_object(
        'slug', v_slug,
        'label', v_label,
        'mode', 'hard_deleted'
      )
    );

    RETURN 'deleted';
  END IF;
END;
$$;

-- 5.3 Creare / actualizare oraș (`admin_upsert_city`)
CREATE OR REPLACE FUNCTION public.admin_upsert_city(
  p_id UUID,
  p_name TEXT,
  p_county TEXT,
  p_sort_order INT,
  p_is_active BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_clean_name TEXT := BTRIM(COALESCE(p_name, ''));
  v_clean_county TEXT := NULLIF(BTRIM(COALESCE(p_county, '')), '');
  v_sort_order INT := COALESCE(p_sort_order, 100);
  v_is_active BOOLEAN := COALESCE(p_is_active, TRUE);
  v_result_id UUID;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis';
  END IF;

  IF char_length(v_clean_name) < 2 OR char_length(v_clean_name) > 60 THEN
    RAISE EXCEPTION 'Numele orașului trebuie să aibă între 2 și 60 de caractere.';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.platform_cities (
      name,
      county,
      sort_order,
      is_active
    )
    VALUES (
      v_clean_name,
      v_clean_county,
      v_sort_order,
      v_is_active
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
      'create_city',
      'platform_city',
      v_result_id::TEXT,
      jsonb_build_object(
        'name', v_clean_name,
        'county', v_clean_county,
        'sort_order', v_sort_order,
        'is_active', v_is_active
      )
    );
  ELSE
    UPDATE public.platform_cities
    SET
      name = v_clean_name,
      county = v_clean_county,
      sort_order = v_sort_order,
      is_active = v_is_active,
      updated_at = NOW()
    WHERE id = p_id
    RETURNING id INTO v_result_id;

    IF v_result_id IS NULL THEN
      RAISE EXCEPTION 'Orașul (%) nu a fost găsit.', p_id;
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
      'update_city',
      'platform_city',
      v_result_id::TEXT,
      jsonb_build_object(
        'name', v_clean_name,
        'county', v_clean_county,
        'sort_order', v_sort_order,
        'is_active', v_is_active
      )
    );
  END IF;

  RETURN v_result_id;
END;
$$;

-- 5.4 Ștergere sau soft-disable oraș (`admin_delete_city`)
CREATE OR REPLACE FUNCTION public.admin_delete_city(
  p_id UUID
)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id UUID := auth.uid();
  v_name TEXT;
  v_has_listings BOOLEAN;
BEGIN
  IF v_admin_id IS NULL OR NOT public.is_current_user_admin() THEN
    RAISE EXCEPTION 'Acces interzis';
  END IF;

  SELECT name
  INTO v_name
  FROM public.platform_cities
  WHERE id = p_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Orașul (%) nu a fost găsit.', p_id;
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM public.listings WHERE city = v_name
  ) INTO v_has_listings;

  IF v_has_listings THEN
    UPDATE public.platform_cities
    SET
      is_active = FALSE,
      updated_at = NOW()
    WHERE id = p_id;

    INSERT INTO public.admin_audit_logs (
      admin_id,
      action,
      target_type,
      target_id,
      details
    )
    VALUES (
      v_admin_id,
      'disable_city',
      'platform_city',
      p_id::TEXT,
      jsonb_build_object(
        'name', v_name,
        'mode', 'soft_disabled_has_listings'
      )
    );

    RETURN 'disabled';
  ELSE
    DELETE FROM public.platform_cities
    WHERE id = p_id;

    INSERT INTO public.admin_audit_logs (
      admin_id,
      action,
      target_type,
      target_id,
      details
    )
    VALUES (
      v_admin_id,
      'delete_city',
      'platform_city',
      p_id::TEXT,
      jsonb_build_object(
        'name', v_name,
        'mode', 'hard_deleted'
      )
    );

    RETURN 'deleted';
  END IF;
END;
$$;

-- ============================================================================
-- 6. PERMISIUNI DE EXECUȚIE (Principle of Least Privilege)
-- ============================================================================
REVOKE ALL ON FUNCTION public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_category(UUID, TEXT, TEXT, TEXT, TEXT, INT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_category(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_category(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_upsert_city(UUID, TEXT, TEXT, INT, BOOLEAN) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_city(UUID, TEXT, TEXT, INT, BOOLEAN) TO authenticated;

REVOKE ALL ON FUNCTION public.admin_delete_city(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_city(UUID) TO authenticated;
