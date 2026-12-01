-- ============================================================================
-- HU-PROD-03: Imagen del producto, marca, especificaciones, stock inicial y
--             activación en el registro de productos + Storage bucket.
-- Ejecutar en el SQL Editor de Supabase como postgres.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;

-- 1. Agregar nuevas columnas a public.products (idempotente)
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS "imageUrl" text,
  ADD COLUMN IF NOT EXISTS brand text,
  ADD COLUMN IF NOT EXISTS specs text;

-- 2. Permitir lectura de las nuevas columnas al rol authenticated
GRANT SELECT ("imageUrl", brand, specs) ON public.products TO authenticated;

-- 3. Asegurar permisos y membresía temporal de los roles técnicos
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_registrar') THEN
    EXECUTE format('GRANT eagle_product_registrar TO %I', current_user);
    GRANT INSERT ("imageUrl", brand, specs, "minStock") ON public.products TO eagle_product_registrar;
    DROP POLICY IF EXISTS eagle_registrar_insert ON public.products;
    CREATE POLICY eagle_registrar_insert ON public.products
      FOR INSERT TO eagle_product_registrar
      WITH CHECK (stock >= 0);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_editor') THEN
    EXECUTE format('GRANT eagle_product_editor TO %I', current_user);
    GRANT UPDATE ("imageUrl", brand, specs, "minStock") ON public.products TO eagle_product_editor;
  END IF;
END;
$grants$;

-- 4. Actualizar public.register_product(jsonb) para soportar imageUrl, brand,
--    specs, stock, minStock e isActive
CREATE OR REPLACE FUNCTION public.register_product(p_product jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp SET timezone = 'UTC' AS $$
DECLARE
  product_id public.products.id%TYPE;
  ts timestamptz := statement_timestamp();
  barcode_value text;
  sku_value text;
  kind text;
  gtin text;
  initial_stock integer := 0;
  min_stock_value integer := 5;
  active_value boolean := true;
  image_url_value text;
  brand_value text;
  specs_value text;
BEGIN
  IF NOT public.can_register_product() THEN
    RAISE EXCEPTION 'Registro no autorizado' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(p_product) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Solicitud inválida' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_product) AS k(key)
    WHERE k.key NOT IN (
      'name', 'barcode', 'barcodeKind', 'sku', 'category',
      'price', 'costPrice', 'description',
      'imageUrl', 'brand', 'specs', 'stock', 'minStock', 'isActive'
    )
  ) OR EXISTS (
    SELECT 1 FROM unnest(ARRAY['name','barcode','barcodeKind','category','price','costPrice']) AS k(key)
    WHERE jsonb_typeof(p_product -> k.key) IS DISTINCT FROM 'string'
  ) OR EXISTS (
    SELECT 1 FROM unnest(ARRAY['sku','description','imageUrl','brand','specs']) AS k(key)
    WHERE p_product ? k.key AND jsonb_typeof(p_product -> k.key) NOT IN ('null','string')
  ) THEN
    RAISE EXCEPTION 'Campos de registro inválidos' USING ERRCODE = '22023';
  END IF;

  barcode_value := p_product ->> 'barcode';
  sku_value := nullif(btrim(p_product ->> 'sku'), '');
  kind := p_product ->> 'barcodeKind';
  gtin := product_registration_private.canonical_gtin(barcode_value);

  image_url_value := nullif(btrim(p_product ->> 'imageUrl'), '');
  brand_value := nullif(btrim(p_product ->> 'brand'), '');
  specs_value := nullif(btrim(p_product ->> 'specs'), '');

  IF p_product ? 'stock' AND jsonb_typeof(p_product -> 'stock') <> 'null' THEN
    IF jsonb_typeof(p_product -> 'stock') = 'number' THEN
      initial_stock := (p_product ->> 'stock')::integer;
    ELSIF jsonb_typeof(p_product -> 'stock') = 'string' AND (p_product ->> 'stock') ~ '^[0-9]+$' THEN
      initial_stock := (p_product ->> 'stock')::integer;
    ELSE
      RAISE EXCEPTION 'Stock inicial inválido' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_product ? 'minStock' AND jsonb_typeof(p_product -> 'minStock') <> 'null' THEN
    IF jsonb_typeof(p_product -> 'minStock') = 'number' THEN
      min_stock_value := (p_product ->> 'minStock')::integer;
    ELSIF jsonb_typeof(p_product -> 'minStock') = 'string' AND (p_product ->> 'minStock') ~ '^[0-9]+$' THEN
      min_stock_value := (p_product ->> 'minStock')::integer;
    ELSE
      RAISE EXCEPTION 'Stock mínimo inválido' USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_product ? 'isActive' AND jsonb_typeof(p_product -> 'isActive') = 'boolean' THEN
    active_value := (p_product ->> 'isActive')::boolean;
  END IF;

  IF (p_product ->> 'name') !~ '[^[:space:]]'
     OR (p_product ->> 'category') !~ '[^[:space:]]'
     OR barcode_value !~ '^[^[:space:]]{1,128}$'
     OR (sku_value IS NOT NULL AND sku_value !~ '^[^[:space:]]{1,128}$')
     OR kind NOT IN ('gtin','internal')
     OR (kind = 'gtin' AND gtin IS NULL)
     OR (kind = 'internal' AND gtin IS NOT NULL)
     OR (p_product ->> 'price') COLLATE "C" !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$'
     OR (p_product ->> 'costPrice') COLLATE "C" !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$'
     OR initial_stock < 0
     OR min_stock_value < 0 THEN
    RAISE EXCEPTION 'Datos de producto inválidos' USING ERRCODE = '22023';
  END IF;

  product_id := gen_random_uuid()::text;
  INSERT INTO public.products (
    id, barcode, sku, name, brand, description, specs, "imageUrl",
    price, "costPrice", stock, "minStock", category, "isActive", "createdAt", "updatedAt"
  )
  VALUES (
    product_id,
    barcode_value,
    sku_value,
    btrim(p_product ->> 'name'),
    brand_value,
    nullif(btrim(p_product ->> 'description'), ''),
    specs_value,
    image_url_value,
    (p_product ->> 'price')::numeric,
    (p_product ->> 'costPrice')::numeric,
    initial_stock,
    min_stock_value,
    btrim(p_product ->> 'category'),
    active_value,
    ts,
    ts
  )
  RETURNING id INTO product_id;

  RETURN jsonb_build_object('id', product_id::text);
END;
$$;

-- 5. Actualizar public.update_product para poder editar imageUrl, brand, specs y minStock
CREATE OR REPLACE FUNCTION public.update_product(
  p_product_id text, p_expected_updated_at timestamp without time zone, p_changes jsonb
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  saved_id text;
  next_name text;
  next_category text;
  next_sku text;
  next_price text;
  next_min_stock integer;
BEGIN
  IF NOT public.can_update_product() THEN
    RAISE EXCEPTION 'Edición no autorizada' USING ERRCODE = '42501';
  END IF;

  IF nullif(btrim(p_product_id), '') IS NULL OR p_expected_updated_at IS NULL
     OR NOT isfinite(p_expected_updated_at)
     OR jsonb_typeof(p_changes) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Solicitud de edición inválida' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_object_keys(p_changes) AS k(key)
    WHERE k.key NOT IN ('name', 'sku', 'category', 'description', 'price', 'imageUrl', 'brand', 'specs', 'minStock')
  ) OR EXISTS (
    SELECT 1 FROM unnest(ARRAY['name', 'category', 'price']) AS k(key)
    WHERE jsonb_typeof(p_changes -> k.key) IS DISTINCT FROM 'string'
  ) OR EXISTS (
    SELECT 1 FROM unnest(ARRAY['sku', 'description', 'imageUrl', 'brand', 'specs']) AS k(key)
    WHERE (p_changes ? k.key)
       AND jsonb_typeof(p_changes -> k.key) NOT IN ('null', 'string')
  ) THEN
    RAISE EXCEPTION 'Campos de edición inválidos' USING ERRCODE = '22023';
  END IF;

  next_name := btrim(p_changes ->> 'name');
  next_category := btrim(p_changes ->> 'category');
  next_sku := nullif(btrim(p_changes ->> 'sku'), '');
  next_price := p_changes ->> 'price';

  IF next_name !~ '[^[:space:]]' OR next_category !~ '[^[:space:]]'
     OR (next_sku IS NOT NULL AND next_sku !~ '^[^[:space:]]{1,128}$')
     OR next_price COLLATE "C" !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' THEN
    RAISE EXCEPTION 'Datos comerciales inválidos' USING ERRCODE = '22023';
  END IF;

  IF p_changes ? 'minStock' AND jsonb_typeof(p_changes -> 'minStock') <> 'null' THEN
    IF jsonb_typeof(p_changes -> 'minStock') = 'number' OR (p_changes ->> 'minStock') ~ '^[0-9]+$' THEN
      next_min_stock := (p_changes ->> 'minStock')::integer;
      IF next_min_stock < 0 THEN
        RAISE EXCEPTION 'Stock mínimo inválido' USING ERRCODE = '22023';
      END IF;
    ELSE
      RAISE EXCEPTION 'Stock mínimo inválido' USING ERRCODE = '22023';
    END IF;
  END IF;

  UPDATE public.products p
  SET name = next_name,
      sku = next_sku,
      category = next_category,
      description = nullif(btrim(p_changes ->> 'description'), ''),
      price = next_price::numeric,
      "imageUrl" = CASE WHEN p_changes ? 'imageUrl' THEN nullif(btrim(p_changes ->> 'imageUrl'), '') ELSE p."imageUrl" END,
      brand = CASE WHEN p_changes ? 'brand' THEN nullif(btrim(p_changes ->> 'brand'), '') ELSE p.brand END,
      specs = CASE WHEN p_changes ? 'specs' THEN nullif(btrim(p_changes ->> 'specs'), '') ELSE p.specs END,
      "minStock" = COALESCE(next_min_stock, p."minStock"),
      "updatedAt" = greatest(p."updatedAt" + interval '1 millisecond',
                            date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC'))
  WHERE p.id = p_product_id AND p."updatedAt" = p_expected_updated_at
  RETURNING p.id INTO saved_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto cambió o ya no está disponible' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('id', saved_id);
END;
$$;

-- 6. Restaurar propiedad y revocar membresía temporal
DO $owner_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_registrar') THEN
    GRANT CREATE ON SCHEMA public TO eagle_product_registrar;
    ALTER FUNCTION public.register_product(jsonb) OWNER TO eagle_product_registrar;
    REVOKE CREATE ON SCHEMA public FROM eagle_product_registrar;
    EXECUTE format('REVOKE eagle_product_registrar FROM %I', current_user);
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_editor') THEN
    GRANT CREATE ON SCHEMA public TO eagle_product_editor;
    ALTER FUNCTION public.update_product(text, timestamp without time zone, jsonb) OWNER TO eagle_product_editor;
    REVOKE CREATE ON SCHEMA public FROM eagle_product_editor;
    EXECUTE format('REVOKE eagle_product_editor FROM %I', current_user);
  END IF;
END;
$owner_restore$;

COMMIT;

-- 7. Bucket de almacenamiento público para imágenes de productos (product-images)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880, -- 5 MB máx.
  ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

DO $storage_policies$
BEGIN
  DROP POLICY IF EXISTS "Lectura publica de imagenes de productos" ON storage.objects;
  CREATE POLICY "Lectura publica de imagenes de productos"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

  DROP POLICY IF EXISTS "Subida de imagenes por usuarios autenticados" ON storage.objects;
  CREATE POLICY "Subida de imagenes por usuarios autenticados"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'product-images');

  DROP POLICY IF EXISTS "Actualizacion de imagenes por usuarios autenticados" ON storage.objects;
  CREATE POLICY "Actualizacion de imagenes por usuarios autenticados"
  ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'product-images');

  DROP POLICY IF EXISTS "Eliminacion de imagenes por usuarios autenticados" ON storage.objects;
  CREATE POLICY "Eliminacion de imagenes por usuarios autenticados"
  ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'product-images');
EXCEPTION
  WHEN insufficient_privilege THEN
    RAISE NOTICE 'El bucket product-images fue creado, pero las políticas de storage.objects deben crearse desde Storage -> Policies en el panel de Supabase.';
END;
$storage_policies$;
