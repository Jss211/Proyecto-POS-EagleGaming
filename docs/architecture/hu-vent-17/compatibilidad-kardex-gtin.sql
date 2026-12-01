-- Aplicar solo mediante un despliegue autorizado con HU-PROD-02 e Inventario instalados.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';

DO $verify$
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_roles
    WHERE rolname = 'eagle_inventory_entry' AND NOT
      (rolcanlogin OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)
  ) OR NOT EXISTS (
    SELECT FROM pg_depend d JOIN pg_index i ON i.indexrelid = d.objid
    JOIN pg_proc p ON p.oid = d.refobjid
    WHERE d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_proc'::regclass
      AND i.indexrelid = to_regclass('public.products_canonical_gtin_uidx')
      AND i.indrelid = to_regclass('public.products') AND i.indisvalid AND i.indisready
      AND p.oid = to_regprocedure('product_registration_private.canonical_gtin(text)')
      AND p.provolatile = 'i' AND NOT p.prosecdef
  ) OR EXISTS (
    SELECT FROM pg_roles a JOIN pg_roles target ON target.rolname = 'eagle_inventory_entry'
    WHERE a.rolname IN ('anon', 'authenticated', 'authenticator')
      AND pg_has_role(a.oid, target.oid, 'MEMBER')
  ) THEN
    RAISE EXCEPTION 'Revisar el rol de Inventario y la dependencia del índice GTIN antes de conceder EXECUTE';
  END IF;
END
$verify$;

GRANT EXECUTE ON FUNCTION product_registration_private.canonical_gtin(text) TO eagle_inventory_entry;
COMMIT;
