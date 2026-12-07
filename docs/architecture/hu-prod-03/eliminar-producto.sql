-- ============================================================================
-- HU-PROD-03: Eliminación segura de productos por ADMIN (RPC delete_product).
-- Ejecutar en el SQL Editor de Supabase como postgres.
-- ============================================================================

BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;

-- 1. Asegurar permisos de eliminación y lectura de sale_items para eagle_product_editor
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_editor') THEN
    EXECUTE format('GRANT eagle_product_editor TO %I', current_user);
    GRANT DELETE ON public.products TO eagle_product_editor;
    GRANT DELETE ON public.inventory_movements TO eagle_product_editor;
    GRANT SELECT ("productId") ON public.sale_items TO eagle_product_editor;

    DROP POLICY IF EXISTS eagle_editor_delete ON public.products;
    CREATE POLICY eagle_editor_delete ON public.products
      FOR DELETE TO eagle_product_editor
      USING (true);
  END IF;
END;
$grants$;

-- 2. Función RPC segura para eliminar productos sin ventas asociadas
CREATE OR REPLACE FUNCTION public.delete_product(p_product_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  deleted_id text;
BEGIN
  IF NOT public.can_update_product() THEN
    RAISE EXCEPTION 'Eliminación no autorizada' USING ERRCODE = '42501';
  END IF;

  IF nullif(btrim(p_product_id), '') IS NULL THEN
    RAISE EXCEPTION 'Identificador de producto inválido' USING ERRCODE = '22023';
  END IF;

  -- Evita borrar productos que forman parte de comprobantes/ventas históricas
  IF EXISTS (
    SELECT 1 FROM public.sale_items WHERE "productId" = p_product_id
  ) THEN
    RAISE EXCEPTION 'El producto tiene ventas registradas y debe desactivarse en su lugar'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.products
  WHERE id = p_product_id
  RETURNING id INTO deleted_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto ya no está disponible' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('id', deleted_id);
END;
$$;

REVOKE ALL ON FUNCTION public.delete_product(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.delete_product(text) TO authenticated;

-- 3. Restaurar propiedad de la función a eagle_product_editor si existe
DO $owner_restore$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'eagle_product_editor') THEN
    GRANT CREATE ON SCHEMA public TO eagle_product_editor;
    ALTER FUNCTION public.delete_product(text) OWNER TO eagle_product_editor;
    REVOKE CREATE ON SCHEMA public FROM eagle_product_editor;
    EXECUTE format('REVOKE eagle_product_editor FROM %I', current_user);
  END IF;
END;
$owner_restore$;

COMMIT;
