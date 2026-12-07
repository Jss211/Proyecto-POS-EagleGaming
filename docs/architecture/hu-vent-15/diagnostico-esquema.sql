-- Ejecutar como archivo completo, en una sesión nueva y un destino confirmado.
-- Inspección de catálogos. No consulta filas de usuarios, ventas ni facturación.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

SELECT 'entorno' AS section, current_database() AS database_name, current_user AS observer,
       current_setting('server_version') AS server_version, current_setting('TimeZone') AS session_zone,
       current_setting('transaction_read_only') AS read_only;

SELECT 'columnas' AS section, n.nspname, c.relname, pg_get_userbyid(c.relowner) AS owner,
       c.relrowsecurity AS rls, c.relforcerowsecurity AS force_rls,
       a.attname, format_type(a.atttypid, a.atttypmod) AS data_type, a.attnotnull,
       a.atthasdef, a.attidentity, a.attgenerated
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
WHERE c.relkind IN ('r','p','v','m','f') AND (
   n.nspname IN ('sales_private','billing_private','product_registration_private')
   OR (n.nspname = 'public' AND c.relname IN
     ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts')))
ORDER BY n.nspname, c.relname, a.attnum;

SELECT 'enums' AS section, n.nspname, t.typname,
       array_agg(e.enumlabel ORDER BY e.enumsortorder) AS labels
FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace JOIN pg_enum e ON e.enumtypid = t.oid
WHERE n.nspname = 'public'
GROUP BY n.nspname, t.typname ORDER BY t.typname;

SELECT 'restricciones' AS section, conrelid::regclass AS relation, conname, contype,
       convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid IN (
  SELECT c.oid FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname IN ('sales_private','billing_private','product_registration_private')
     OR (n.nspname = 'public' AND c.relname IN
       ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts'))
)
ORDER BY conrelid::regclass::text, conname;

SELECT 'indices' AS section, i.indrelid::regclass AS relation, i.indexrelid::regclass AS index_name,
       i.indisvalid, i.indisready, pg_get_indexdef(i.indexrelid) AS definition
FROM pg_index i JOIN pg_class c ON c.oid = i.indrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname IN ('sales_private','billing_private','product_registration_private')
   OR (n.nspname = 'public' AND c.relname IN
     ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts'))
ORDER BY i.indrelid::regclass::text, i.indexrelid::regclass::text;

SELECT 'rpc' AS section, n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS identity_args,
       pg_get_function_result(p.oid) AS result, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef AS security_definer, p.provolatile,
       ARRAY(SELECT setting FROM unnest(p.proconfig) AS setting WHERE setting LIKE 'search_path=%') AS search_path,
       md5(pg_get_functiondef(p.oid)) AS definition_fingerprint, p.proacl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind = 'f' AND (
  n.nspname IN ('sales_private','billing_private','product_registration_private')
  OR (n.nspname = 'auth' AND p.proname IN ('uid','jwt'))
  OR (n.nspname = 'public' AND p.proname ~
      '^(handle_new_user|.*product.*|.*inventor.*|confirm_sale|.*cash_shift|.*sale_request.*|.*pos_sale.*)$')
)
ORDER BY n.nspname, p.proname, identity_args;

SELECT 'triggers' AS section, t.tgrelid::regclass AS relation, t.tgname, t.tgenabled,
       t.tgfoid::regprocedure AS function_name
FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal AND (n.nspname IN ('sales_private','billing_private','product_registration_private')
   OR (n.nspname = 'auth' AND c.relname = 'users')
   OR (n.nspname = 'public' AND c.relname IN
     ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts')))
ORDER BY t.tgrelid::regclass::text, t.tgname;

SELECT 'politicas' AS section, schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE schemaname IN ('sales_private','billing_private','product_registration_private')
   OR (schemaname = 'public' AND tablename IN
     ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts'))
ORDER BY schemaname, tablename, policyname;

SELECT 'realtime' AS section, pubname, schemaname, tablename
FROM pg_publication_tables
WHERE schemaname IN ('sales_private','billing_private')
   OR (schemaname = 'public' AND tablename IN ('sales','sale_items','inventory_movements','cash_register_shifts'))
ORDER BY pubname, schemaname, tablename;

ROLLBACK;
