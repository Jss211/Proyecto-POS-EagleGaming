BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';

DO $vent20$
DECLARE
  helper regprocedure := to_regprocedure('product_registration_private.canonical_gtin(text)');
  editor_role regrole := to_regrole('eagle_product_editor');
  private_schema regnamespace := to_regnamespace('product_registration_private');
  expected_body constant text := $body$
DECLARE
  n integer := length(code);
  total integer := 0;
BEGIN
  IF code COLLATE "C" !~ '^[0-9]{12,13}$' THEN RETURN NULL; END IF;
  FOR i IN 1..(n - 1) LOOP
    total := total + substr(code, i, 1)::integer * CASE WHEN (n - i) % 2 = 1 THEN 3 ELSE 1 END;
  END LOOP;
  IF (10 - total % 10) % 10 <> right(code, 1)::integer THEN RETURN NULL; END IF;
  RETURN lpad(code, 14, '0');
END;
$body$;
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_proc p JOIN pg_language l ON l.oid = p.prolang
    WHERE p.oid = helper AND l.lanname = 'plpgsql'
      AND p.prokind = 'f' AND p.prorettype = 'text'::regtype AND NOT p.proretset
      AND p.proargnames = ARRAY['code'] AND p.provolatile = 'i' AND p.proisstrict
      AND NOT p.prosecdef AND NOT p.proleakproof
      AND p.proconfig = ARRAY['search_path=pg_catalog, pg_temp']
      AND btrim(replace(p.prosrc, E'\r\n', E'\n'), E'\n\r\t ') = btrim(expected_body, E'\n\r\t ')
      AND p.proowner = current_user::regrole
  ) THEN
    RAISE EXCEPTION 'VENT-20 requiere canonical_gtin de HU-PROD-02 y ejecución por su propietario';
  END IF;

  IF NOT EXISTS (
    SELECT FROM pg_index i JOIN pg_depend d ON d.objid = i.indexrelid
    JOIN pg_class c ON c.oid = i.indrelid
    WHERE i.indexrelid = to_regclass('public.products_canonical_gtin_uidx')
      AND i.indrelid = to_regclass('public.products') AND c.relrowsecurity
      AND i.indisvalid AND i.indisready AND i.indislive AND i.indisunique
      AND i.indnatts = 1 AND i.indkey[0] = 0
      AND pg_get_expr(i.indexprs, i.indrelid) = 'product_registration_private.canonical_gtin(barcode)'
      AND pg_get_expr(i.indpred, i.indrelid) = '(product_registration_private.canonical_gtin(barcode) IS NOT NULL)'
      AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_proc'::regclass
      AND d.refobjid = helper
  ) THEN
    RAISE EXCEPTION 'VENT-20 requiere el índice GTIN único, válido y dependiente de canonical_gtin';
  END IF;

  IF NOT EXISTS (
    SELECT FROM pg_roles r
    WHERE r.oid = editor_role AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb
      OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) OR EXISTS (
    SELECT FROM pg_auth_members WHERE member = editor_role
  ) OR NOT EXISTS (
    SELECT FROM pg_proc
    WHERE oid = to_regprocedure('public.update_product(text,timestamp without time zone,jsonb)')
      AND proowner = editor_role AND prosecdef
      AND proconfig = ARRAY['search_path=pg_catalog, pg_temp']
  ) OR NOT EXISTS (
    SELECT FROM pg_proc
    WHERE oid = to_regprocedure('public.can_update_product()')
      AND proowner = editor_role AND prosecdef
      AND proconfig = ARRAY['search_path=pg_catalog, pg_temp']
  ) OR NOT (
    has_schema_privilege(editor_role, private_schema, 'USAGE')
    AND NOT has_schema_privilege(editor_role, private_schema, 'CREATE,USAGE WITH GRANT OPTION')
    AND has_function_privilege(editor_role, 'product_registration_private.session_uid()', 'EXECUTE')
    AND has_function_privilege('eagle_inventory_entry', helper, 'EXECUTE')
    AND has_function_privilege('eagle_product_status', helper, 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('anon', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
    AND NOT has_column_privilege(editor_role, 'public.products', 'costPrice', 'UPDATE')
    AND NOT has_column_privilege(editor_role, 'public.products', 'barcode', 'UPDATE')
  ) OR EXISTS (
    SELECT FROM pg_proc p WHERE p.pronamespace = private_schema
      AND p.oid NOT IN (helper, 'product_registration_private.session_uid()'::regprocedure)
      AND has_function_privilege(editor_role, p.oid, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'VENT-20 requiere el rol técnico de Edición, su RPC y los permisos previos de Estado e Inventario';
  END IF;

  GRANT EXECUTE ON FUNCTION product_registration_private.canonical_gtin(text) TO eagle_product_editor;

  IF EXISTS (
    SELECT FROM pg_auth_members WHERE roleid = editor_role
      AND (member <> current_user::regrole OR inherit_option OR set_option)
  ) OR EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles reachable
    WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
      AND pg_has_role(api.oid, reachable.oid, 'MEMBER')
      AND (reachable.oid = editor_role OR has_function_privilege(reachable.oid, helper, 'EXECUTE'))
  ) OR EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = helper AND a.privilege_type = 'EXECUTE' AND a.grantee <> p.proowner
      AND (a.is_grantable OR a.grantee NOT IN (editor_role, 'eagle_inventory_entry'::regrole, 'eagle_product_status'::regrole,
           'eagle_product_registrar'::regrole, 'eagle_sale_writer'::regrole))
  ) OR NOT has_function_privilege(editor_role, helper, 'EXECUTE')
     OR has_function_privilege(editor_role, helper, 'EXECUTE WITH GRANT OPTION') THEN
    RAISE EXCEPTION 'VENT-20 detectó EXECUTE residual o membresía accesible desde la API';
  END IF;
END;
$vent20$;

COMMIT;
