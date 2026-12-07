BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

SELECT 'vent20_entorno', current_setting('server_version'), current_setting('transaction_read_only');

SELECT p.oid::regprocedure, p.proowner::regrole, p.prosecdef, p.provolatile, p.proisstrict,
       p.proconfig, p.proacl, pg_get_functiondef(p.oid)
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE p.prokind = 'f' AND (
  n.nspname = 'product_registration_private'
  OR (n.nspname = 'public' AND p.proname IN ('update_product','can_update_product','set_product_active',
      'delete_product','register_product','confirm_sale','record_inventory_entry'))
  OR p.proowner = to_regrole('eagle_product_editor')
) ORDER BY 1;

SELECT i.indrelid::regclass AS tabla, i.indexrelid::regclass AS indice, i.indisvalid, i.indisready, i.indisunique,
       pg_get_indexdef(i.indexrelid), pg_get_expr(i.indexprs,i.indrelid) AS expresion,
       pg_get_expr(i.indpred,i.indrelid) AS predicado, p.oid::regprocedure AS dependencia_registrada
FROM pg_index i JOIN pg_class t ON t.oid = i.indrelid JOIN pg_namespace n ON n.oid = t.relnamespace
LEFT JOIN pg_depend d ON d.classid = 'pg_class'::regclass AND d.objid = i.indexrelid
  AND d.refclassid = 'pg_proc'::regclass
LEFT JOIN pg_proc p ON p.oid = d.refobjid
WHERE (i.indexprs IS NOT NULL OR i.indpred IS NOT NULL)
  AND n.nspname NOT IN ('pg_catalog','information_schema')
  AND n.nspname NOT LIKE 'pg_toast%' AND n.nspname NOT LIKE 'pg_temp_%'
ORDER BY 1, 2, 9;

SELECT r.rolname, r.rolcanlogin, r.rolinherit, r.rolsuper, r.rolbypassrls,
       pg_has_role(r.oid,to_regrole('eagle_product_editor'),'MEMBER') AS alcanza_editor,
       has_schema_privilege(r.oid,to_regnamespace('product_registration_private'),'USAGE') AS uso_privado,
       has_function_privilege(r.oid,to_regprocedure('product_registration_private.canonical_gtin(text)'),'EXECUTE') AS ejecuta_gtin,
       has_function_privilege(r.oid,to_regprocedure('product_registration_private.canonical_gtin(text)'),'EXECUTE WITH GRANT OPTION') AS delega_gtin
FROM pg_roles r
WHERE r.rolname LIKE 'eagle_%' OR r.rolname IN ('anon','authenticated','authenticator','service_role')
   OR EXISTS (SELECT FROM pg_roles api WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
              AND pg_has_role(api.oid,r.oid,'MEMBER'))
ORDER BY 1;

SELECT member::regrole, roleid::regrole, grantor::regrole, admin_option, inherit_option, set_option
FROM pg_auth_members ORDER BY 1, 2, 3;

SELECT d.defaclrole::regrole, n.nspname, d.defaclobjtype, d.defaclacl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE d.defaclobjtype = 'f' AND (d.defaclnamespace = 0 OR n.nspname IN ('public','product_registration_private'))
ORDER BY 1, 2;

SELECT a.attname, a.attacl,
       has_column_privilege(to_regrole('eagle_product_editor'),a.attrelid,a.attnum,'SELECT') AS editor_lee,
       has_column_privilege(to_regrole('eagle_product_editor'),a.attrelid,a.attnum,'UPDATE') AS editor_actualiza
FROM pg_attribute a
WHERE a.attrelid = to_regclass('public.products') AND a.attnum > 0 AND NOT a.attisdropped
ORDER BY a.attnum;

SELECT pol.tablename, pol.policyname, pol.permissive, pol.roles, pol.cmd, pol.qual, pol.with_check
FROM pg_policies pol WHERE pol.schemaname = 'public' AND pol.tablename IN ('products','profiles',
  'inventory_movements','sale_items','sales','cash_register_shifts')
ORDER BY 1, 2;

ROLLBACK;
