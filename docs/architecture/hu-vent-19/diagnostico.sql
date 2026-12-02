BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';

SELECT 'vent19_entorno', current_setting('server_version'), current_setting('transaction_read_only');

SELECT p.oid::regprocedure AS firma, p.proowner::regrole AS propietario, p.prosecdef,
       p.provolatile, p.proisstrict, p.proconfig, p.proacl, pg_get_functiondef(p.oid)
FROM pg_proc p WHERE p.oid IN (
  to_regprocedure('product_registration_private.canonical_gtin(text)'),
  to_regprocedure('product_registration_private.session_uid()'),
  to_regprocedure('public.set_product_active(text,timestamp without time zone,boolean)'),
  to_regprocedure('public.can_set_product_active()'),
  to_regprocedure('public.record_inventory_entry(uuid,text,numeric,text,text)'),
  to_regprocedure('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)')
) ORDER BY 1;

SELECT to_regprocedure('product_registration_private.canonical_gtin(text)') AS helper,
       to_regclass('public.products_canonical_gtin_uidx') AS indice,
       to_regrole('eagle_product_status') AS rol_estado;

SELECT i.indexrelid::regclass, i.indrelid::regclass, i.indisvalid, i.indisready, i.indislive, i.indisunique,
       pg_get_indexdef(i.indexrelid), pg_get_expr(i.indpred, i.indrelid),
       EXISTS (
         SELECT FROM pg_depend d WHERE d.classid = 'pg_class'::regclass
           AND d.objid = i.indexrelid AND d.refclassid = 'pg_proc'::regclass
           AND d.refobjid = to_regprocedure('product_registration_private.canonical_gtin(text)')
       ) AS depende_del_helper
FROM pg_index i WHERE i.indexrelid = to_regclass('public.products_canonical_gtin_uidx');

SELECT member::regrole, roleid::regrole, grantor::regrole, admin_option, inherit_option, set_option
FROM pg_auth_members ORDER BY 1, 2, 3;

SELECT r.rolname, r.rolcanlogin, r.rolinherit, r.rolsuper, r.rolbypassrls,
       has_schema_privilege(r.oid,to_regnamespace('product_registration_private'),'USAGE') AS uso_esquema,
       has_schema_privilege(r.oid,to_regnamespace('product_registration_private'),'CREATE') AS crea_objetos,
       has_function_privilege(r.oid,to_regprocedure('product_registration_private.canonical_gtin(text)'),'EXECUTE') AS ejecuta_gtin,
       has_function_privilege(r.oid,to_regprocedure('product_registration_private.canonical_gtin(text)'),'EXECUTE WITH GRANT OPTION') AS delega_gtin,
       pg_has_role(r.oid,to_regrole('eagle_product_status'),'MEMBER') AS alcanza_estado,
       has_function_privilege(r.oid,to_regprocedure('public.set_product_active(text,timestamp without time zone,boolean)'),'EXECUTE') AS ejecuta_estado
FROM pg_roles r
WHERE r.rolname IN ('anon','authenticated','authenticator','service_role') OR r.rolname LIKE 'eagle_%'
   OR EXISTS (
     SELECT FROM pg_roles a WHERE a.rolname IN ('anon','authenticated','authenticator','service_role')
       AND pg_has_role(a.oid,r.oid,'MEMBER')
   )
ORDER BY r.rolname;

SELECT n.nspname, n.nspowner::regrole, n.nspacl
FROM pg_namespace n WHERE n.oid = to_regnamespace('product_registration_private');

SELECT p.oid::regprocedure, p.proowner::regrole, p.proacl,
       has_function_privilege(to_regrole('eagle_product_status'),p.oid,'EXECUTE') AS ejecuta_estado
FROM pg_proc p WHERE p.pronamespace = to_regnamespace('product_registration_private')
ORDER BY 1;

SELECT p.oid::regprocedure, p.prosecdef, p.proacl,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS ejecuta_api
FROM pg_proc p WHERE p.proowner = to_regrole('eagle_product_status')
ORDER BY 1;

SELECT c.oid::regclass, c.relrowsecurity, c.relforcerowsecurity, c.relowner::regrole, c.relacl
FROM pg_class c WHERE c.oid IN (to_regclass('public.products'),to_regclass('public.profiles'),
  to_regclass('public.inventory_movements'),to_regclass('public.sale_items'),to_regclass('public.cash_register_shifts'));

SELECT a.attrelid::regclass, a.attname, a.attacl
FROM pg_attribute a WHERE a.attrelid IN (to_regclass('public.products'),to_regclass('public.profiles'),
  to_regclass('public.inventory_movements'),to_regclass('public.sale_items'),to_regclass('public.cash_register_shifts'))
  AND a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
ORDER BY 1, 2;

SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public'
  AND tablename IN ('products','profiles','inventory_movements','sale_items','cash_register_shifts')
ORDER BY tablename, policyname;

ROLLBACK;
