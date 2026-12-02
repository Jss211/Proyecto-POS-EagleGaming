BEGIN READ ONLY;
SET LOCAL lock_timeout = '2s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog, public;

SELECT 'vent18_entorno', current_setting('server_version'), current_setting('transaction_read_only');

SELECT c.conrelid::regclass AS tabla, c.confrelid::regclass AS referenciada, c.conname,
       pg_get_constraintdef(c.oid) AS definicion, c.convalidated,
       (SELECT string_agg(t.tgenabled::text, ',' ORDER BY t.oid)
        FROM pg_trigger t WHERE t.tgconstraint = c.oid) AS estado_triggers
FROM pg_constraint c
WHERE c.contype = 'f'
  AND (c.conrelid IN (to_regclass('public.inventory_movements'), to_regclass('public.sale_items'))
    OR c.confrelid IN (to_regclass('public.products'), to_regclass('public.inventory_movements'),
                       to_regclass('public.sale_items')))
ORDER BY 1, 2, 3;

SELECT tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies WHERE schemaname = 'public'
  AND tablename IN ('products','inventory_movements','sale_items')
ORDER BY tablename, policyname;

WITH targets AS (
  SELECT c.* FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relname IN ('products','inventory_movements','sale_items')
)
SELECT r.rolname, r.rolcanlogin, r.rolsuper, r.rolbypassrls, c.relname,
       c.relowner::regrole AS propietario, c.relrowsecurity, c.relforcerowsecurity, c.relacl,
       has_table_privilege(r.oid,c.oid,'DELETE') AS borrar,
       has_table_privilege(r.oid,c.oid,'TRUNCATE') AS truncar,
       has_any_column_privilege(r.oid,c.oid,'SELECT') AS leer,
       has_any_column_privilege(r.oid,c.oid,'INSERT') AS insertar,
       has_any_column_privilege(r.oid,c.oid,'UPDATE') AS actualizar
FROM pg_roles r CROSS JOIN targets c
WHERE r.rolname IN ('anon','authenticated','authenticator','service_role')
   OR r.rolname LIKE 'eagle_%'
   OR EXISTS (SELECT FROM pg_roles api WHERE api.rolname IN ('anon','authenticated','authenticator')
              AND pg_has_role(api.oid, r.oid, 'MEMBER'))
ORDER BY r.rolname, c.relname;

SELECT member::regrole, roleid::regrole, grantor::regrole, admin_option, inherit_option, set_option
FROM pg_auth_members ORDER BY 1, 2;

SELECT p.oid::regprocedure AS rutina, p.proowner::regrole, p.prosecdef, p.proacl, p.proconfig,
       has_function_privilege('authenticated',p.oid,'EXECUTE') AS ejecutable,
       pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind = 'f' AND n.nspname IN ('public','product_registration_private')
  AND (p.proname IN ('delete_product','can_update_product','set_product_active','register_product',
                     'update_product','record_inventory_entry','list_inventory_movements','canonical_gtin')
    OR p.prosrc ~* '(products|inventory_movements|sale_items)')
ORDER BY 1;

SELECT r.rolname, has_function_privilege(r.oid,p.oid,'EXECUTE') AS ejecuta_canonical_gtin
FROM pg_roles r CROSS JOIN pg_proc p
WHERE p.oid = to_regprocedure('product_registration_private.canonical_gtin(text)')
  AND r.rolname IN ('authenticated','eagle_product_editor','eagle_product_registrar',
                    'eagle_product_status','eagle_inventory_entry','eagle_sale_writer')
ORDER BY r.rolname;

SELECT DISTINCT v.oid::regclass AS vista, v.relacl, pg_get_viewdef(v.oid) AS definicion
FROM pg_rewrite w JOIN pg_class v ON v.oid = w.ev_class
JOIN pg_depend d ON d.classid = 'pg_rewrite'::regclass AND d.objid = w.oid
WHERE v.relkind IN ('v','m') AND d.refclassid = 'pg_class'::regclass
  AND d.refobjid IN (to_regclass('public.products'), to_regclass('public.inventory_movements'), to_regclass('public.sale_items'));

SELECT t.tgrelid::regclass, pg_get_triggerdef(t.oid)
FROM pg_trigger t
WHERE NOT t.tgisinternal
  AND t.tgrelid IN (to_regclass('public.products'), to_regclass('public.inventory_movements'), to_regclass('public.sale_items'));

SELECT indexrelid::regclass, indisvalid, indisunique, pg_get_indexdef(indexrelid)
FROM pg_index WHERE indrelid IN (to_regclass('public.products'), to_regclass('public.inventory_movements'), to_regclass('public.sale_items'));

ROLLBACK;
