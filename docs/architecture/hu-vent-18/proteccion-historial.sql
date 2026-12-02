BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;
SET LOCAL row_security = off;

LOCK TABLE public.products, public.sale_items, public.inventory_movements IN ACCESS EXCLUSIVE MODE;

DO $preflight$
DECLARE
  target record;
  fk pg_constraint%ROWTYPE;
  expected_count integer;
  fk_definition text;
BEGIN
  IF NOT (SELECT relrowsecurity AND relkind = 'r' FROM pg_class WHERE oid = 'public.products'::regclass)
     OR NOT EXISTS (
       SELECT FROM pg_proc
       WHERE oid = to_regprocedure('public.delete_product(text)')
         AND proowner = 'eagle_product_editor'::regrole
         AND prosecdef AND prorettype = 'jsonb'::regtype
         AND has_function_privilege('authenticated', oid, 'EXECUTE')
     ) THEN
    RAISE EXCEPTION 'VENT-18 requiere RLS en products y la RPC existente con propietario eagle_product_editor';
  END IF;

  IF EXISTS (
    SELECT FROM pg_trigger WHERE tgrelid = 'public.products'::regclass
      AND NOT tgisinternal AND (tgtype & 8) <> 0
  ) OR EXISTS (
    SELECT FROM pg_rewrite WHERE ev_class = 'public.products'::regclass AND ev_type = '4'
  ) THEN
    RAISE EXCEPTION 'VENT-18 encontró un trigger o una regla DELETE de products que requiere revisión';
  END IF;

  SELECT count(*) INTO expected_count FROM pg_constraint
  WHERE contype = 'f' AND confrelid = 'public.products'::regclass;
  IF expected_count <> 2 THEN
    RAISE EXCEPTION 'VENT-18 encontró % FK hacia products; se esperaban Kardex y líneas de venta', expected_count;
  END IF;

  FOR target IN
    SELECT * FROM (VALUES
      ('public.inventory_movements'::regclass, 'productId', 'public.products'::regclass),
      ('public.sale_items'::regclass, 'productId', 'public.products'::regclass),
      ('public.inventory_movements'::regclass, 'saleItemId', 'public.sale_items'::regclass)
    ) AS known(child_table, child_column, parent_table)
  LOOP
    SELECT c.* INTO STRICT fk
    FROM pg_constraint c
    JOIN pg_attribute child ON child.attrelid = c.conrelid AND child.attname = target.child_column
    JOIN pg_attribute parent ON parent.attrelid = c.confrelid AND parent.attname = 'id'
    WHERE c.contype = 'f' AND c.conrelid = target.child_table AND c.confrelid = target.parent_table
      AND c.conkey = ARRAY[child.attnum] AND c.confkey = ARRAY[parent.attnum];

    IF NOT fk.convalidated OR fk.condeferrable OR fk.conparentid <> 0 OR fk.confmatchtype <> 's'
       OR fk.confdeltype NOT IN ('a','r','c')
       OR (target.parent_table = 'public.sale_items'::regclass AND fk.confdeltype NOT IN ('a','r'))
       OR (SELECT count(*) FROM pg_trigger WHERE tgconstraint = fk.oid AND tgenabled IN ('O','A')) <> 4 THEN
      RAISE EXCEPTION 'VENT-18 encontró una FK incompatible: % en %', fk.conname, target.child_table;
    END IF;

    IF target.parent_table = 'public.products'::regclass AND fk.confdeltype <> 'r' THEN
      -- Conservar nombre, columnas y acción ON UPDATE. ADD valida todas las filas existentes.
      fk_definition := regexp_replace(pg_get_constraintdef(fk.oid), ' ON DELETE CASCADE$', '');
      EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', target.child_table, fk.conname);
      EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s ON DELETE RESTRICT',
        target.child_table, fk.conname, fk_definition);
    END IF;
  END LOOP;
END;
$preflight$;

REVOKE DELETE, TRUNCATE ON public.products FROM PUBLIC, anon, authenticated, authenticator;
REVOKE DELETE ON public.inventory_movements FROM eagle_product_editor;
REVOKE SELECT ("productId") ON public.sale_items FROM eagle_product_editor;

CREATE OR REPLACE FUNCTION public.delete_product(p_product_id text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $delete$
DECLARE
  deleted_id text;
BEGIN
  IF public.can_update_product() IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'Eliminación no autorizada' USING ERRCODE = '42501';
  END IF;
  IF nullif(btrim(p_product_id), '') IS NULL THEN
    RAISE EXCEPTION 'Identificador de producto inválido' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.products WHERE id = p_product_id RETURNING id INTO deleted_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto ya no está disponible' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object('id', deleted_id);
END;
$delete$;

REVOKE EXECUTE ON FUNCTION public.delete_product(text) FROM PUBLIC, anon, authenticator, service_role;

DO $verify$
BEGIN
  IF EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles reachable
    WHERE api.rolname IN ('anon', 'authenticated', 'authenticator')
      AND pg_has_role(api.oid, reachable.oid, 'MEMBER')
      AND (has_table_privilege(reachable.oid, 'public.products', 'DELETE,TRUNCATE')
        OR has_table_privilege(reachable.oid, 'public.inventory_movements', 'DELETE,TRUNCATE')
        OR has_table_privilege(reachable.oid, 'public.sale_items', 'DELETE,TRUNCATE'))
  ) THEN
    RAISE EXCEPTION 'VENT-18 detectó permisos destructivos heredados o alcanzables desde la API';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles r
    WHERE r.rolname IN ('eagle_product_editor','eagle_product_registrar','eagle_inventory_entry',
                        'eagle_product_status','eagle_sale_writer')
      AND (r.rolcanlogin OR r.rolsuper OR r.rolbypassrls
        OR has_table_privilege(r.oid, 'public.products', 'TRUNCATE')
        OR (r.rolname <> 'eagle_product_editor' AND has_table_privilege(r.oid, 'public.products', 'DELETE'))
        OR has_table_privilege(r.oid, 'public.inventory_movements', 'DELETE,TRUNCATE')
        OR has_table_privilege(r.oid, 'public.sale_items', 'DELETE,TRUNCATE'))
  ) OR NOT has_table_privilege('eagle_product_editor', 'public.products', 'DELETE')
    OR NOT has_function_privilege('authenticated', 'public.delete_product(text)', 'EXECUTE')
    OR has_function_privilege('anon', 'public.delete_product(text)', 'EXECUTE')
    OR has_function_privilege('service_role', 'public.delete_product(text)', 'EXECUTE')
  THEN
    RAISE EXCEPTION 'VENT-18 detectó permisos incompatibles con el contrato de eliminación';
  END IF;
END;
$verify$;

COMMIT;
