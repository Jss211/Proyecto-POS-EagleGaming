-- Solo catálogos y comprobaciones de privilegios. No cambia de rol.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

SELECT 'entorno' AS section, current_database(), current_user,
       current_setting('server_version'), current_setting('transaction_read_only');

SELECT 'roles' AS section, rolname, rolcanlogin, rolinherit, rolsuper, rolcreaterole, rolcreatedb,
       rolreplication, rolbypassrls
FROM pg_roles
WHERE rolname LIKE 'eagle\_%' OR rolname IN ('anon','authenticated','authenticator','service_role',current_user)
ORDER BY rolname;

WITH RECURSIVE inherited(role_oid) AS (
  SELECT oid FROM pg_roles WHERE rolname LIKE 'eagle\_%'
    OR rolname IN ('anon','authenticated','authenticator','service_role',current_user)
  UNION
  SELECT m.roleid FROM pg_auth_members m JOIN inherited i ON m.member = i.role_oid
)
SELECT 'membresias' AS section, pg_get_userbyid(m.member) AS member, pg_get_userbyid(m.roleid) AS granted_role,
       pg_get_userbyid(m.grantor) AS grantor, m.admin_option,
       to_jsonb(m)->>'inherit_option' AS inherit_option, to_jsonb(m)->>'set_option' AS set_option
FROM pg_auth_members m JOIN inherited i ON i.role_oid = m.member
ORDER BY member, granted_role, grantor;

SELECT 'esquemas' AS section, nspname, pg_get_userbyid(nspowner) AS owner, nspacl
FROM pg_namespace
WHERE nspname IN ('public','sales_private','billing_private','product_registration_private')
ORDER BY nspname;

SELECT 'acl_por_defecto' AS section, pg_get_userbyid(d.defaclrole) AS owner,
       n.nspname AS schema_name, d.defaclobjtype, d.defaclacl
FROM pg_default_acl d LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE d.defaclnamespace = 0 OR n.nspname IN ('public','sales_private','billing_private','product_registration_private')
ORDER BY owner, schema_name, d.defaclobjtype;

SELECT 'acl_objetos' AS section, c.oid::regclass AS relation, c.relacl,
       a.attname AS column_name, a.attacl AS column_acl
FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
LEFT JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
WHERE c.relkind IN ('r','p') AND (n.nspname IN ('sales_private','billing_private','product_registration_private')
   OR (n.nspname = 'public' AND c.relname IN
     ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts')))
ORDER BY c.oid::regclass::text, a.attnum;

SELECT 'acceso_efectivo' AS section, r.rolname, c.oid::regclass AS relation,
       has_schema_privilege(r.oid,n.oid,'USAGE') AS schema_usage,
       has_table_privilege(r.oid,c.oid,'SELECT') AS table_read,
       has_any_column_privilege(r.oid,c.oid,'SELECT') AS column_read,
       has_any_column_privilege(r.oid,c.oid,'INSERT') AS can_insert,
       has_any_column_privilege(r.oid,c.oid,'UPDATE') AS can_update,
       has_table_privilege(r.oid,c.oid,'DELETE') AS can_delete,
       has_table_privilege(r.oid,c.oid,'TRUNCATE') AS can_truncate,
       has_table_privilege(r.oid,c.oid,'TRIGGER') AS can_trigger
FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE (r.rolname LIKE 'eagle\_%' OR r.rolname IN ('anon','authenticated','authenticator','service_role'))
  AND c.relkind IN ('r','p') AND (n.nspname IN ('sales_private','billing_private','product_registration_private')
  OR (n.nspname = 'public' AND c.relname IN
    ('profiles','products','inventory_movements','sales','sale_items','cash_register_shifts')))
ORDER BY r.rolname, c.oid::regclass::text;

SELECT 'ejecucion_rpc' AS section, r.rolname, p.oid::regprocedure AS signature,
       has_schema_privilege(r.oid,n.oid,'USAGE') AS schema_usage,
       has_function_privilege(r.oid,p.oid,'EXECUTE') AS can_execute
FROM pg_roles r CROSS JOIN pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (r.rolname LIKE 'eagle\_%' OR r.rolname IN ('anon','authenticated','authenticator','service_role'))
  AND p.prokind = 'f' AND (n.nspname IN ('sales_private','billing_private','product_registration_private')
  OR (n.nspname = 'public' AND p.proname ~
    '^(handle_new_user|.*product.*|.*inventor.*|confirm_sale|.*cash_shift|.*sale_request.*|.*pos_sale.*)$'))
ORDER BY r.rolname, p.oid::regprocedure::text;

ROLLBACK;
