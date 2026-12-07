-- Ejecutar manualmente. El diagnóstico anterior complementa este desglose.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '30s';

-- Cada ACL con otorgante, destinatario, nivel y vía efectiva o vía por membresía.
-- acldefault distingue ACL implícita del propietario de ACL guardadas explícitamente.
WITH target AS (
  SELECT oid, relowner, relacl FROM pg_class
  WHERE oid IN (to_regclass('public.sales'), to_regclass('public.sale_items'))
), acl AS (
  SELECT t.oid, NULL::name AS column_name, x.*, t.relacl IS NULL AS implicit_acl
  FROM target t CROSS JOIN LATERAL aclexplode(coalesce(t.relacl, acldefault('r', t.relowner))) x
  UNION ALL
  SELECT t.oid, a.attname, x.*, false
  FROM target t JOIN pg_attribute a ON a.attrelid = t.oid
  CROSS JOIN LATERAL aclexplode(a.attacl) x
  WHERE a.attnum > 0 AND NOT a.attisdropped
)
SELECT a.oid::regclass AS relation, a.column_name, a.privilege_type, a.is_grantable,
       pg_get_userbyid(a.grantor) AS grantor, a.implicit_acl,
       CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee)::text END AS grantee,
       api.rolname AS api_role,
       CASE WHEN a.grantee = 0 THEN 'PUBLIC'
            WHEN a.grantee = api.oid THEN 'DIRECTO'
            WHEN pg_has_role(api.oid, a.grantee, 'USAGE') THEN 'HEREDADO'
            WHEN pg_has_role(api.oid, a.grantee, 'MEMBER') THEN 'MEMBRESIA'
            ELSE 'SIN RUTA' END AS route
FROM acl a CROSS JOIN pg_roles api
WHERE api.rolname IN ('anon','authenticated','authenticator')
ORDER BY a.oid, a.column_name, api.rolname, a.privilege_type, a.grantee;

-- Cadena de membresías, incluyendo rol otorgante y opciones registradas por el servidor.
WITH RECURSIVE reachable(role_oid) AS (
  SELECT oid FROM pg_roles WHERE rolname IN ('anon','authenticated','authenticator')
  UNION
  SELECT m.roleid FROM pg_auth_members m JOIN reachable r ON r.role_oid = m.member
)
SELECT member.rolname AS member, inherited.rolname AS granted_role,
       inherited.rolsuper, inherited.rolbypassrls, inherited.rolcanlogin,
       to_jsonb(m) - 'oid' - 'roleid' - 'member' AS membership_options
FROM pg_auth_members m JOIN reachable r ON r.role_oid = m.member
JOIN pg_roles member ON member.oid = m.member
JOIN pg_roles inherited ON inherited.oid = m.roleid
ORDER BY member.rolname, inherited.rolname;

SELECT * FROM pg_policies
WHERE schemaname = 'public' AND tablename IN ('sales','sale_items')
ORDER BY tablename, policyname;

-- Vistas dependientes, incluso encadenadas, y privilegios de los roles API.
WITH RECURSIVE objects(oid) AS (
  SELECT c.oid FROM pg_class c WHERE c.oid IN (to_regclass('public.sales'), to_regclass('public.sale_items'))
  UNION
  SELECT w.ev_class FROM objects o JOIN pg_depend d ON d.refobjid = o.oid
  JOIN pg_rewrite w ON w.oid = d.objid
  WHERE d.refclassid = 'pg_class'::regclass AND d.classid = 'pg_rewrite'::regclass
)
SELECT c.oid::regclass AS view_name, c.relkind, c.reloptions, pg_get_userbyid(c.relowner) AS owner,
       r.rolname, pg_relation_is_updatable(c.oid, true) AS updatable_mask,
       has_schema_privilege(r.oid, c.relnamespace, 'USAGE') AS schema_usage,
       has_any_column_privilege(r.oid, c.oid, 'SELECT') AS can_select,
       has_any_column_privilege(r.oid, c.oid, 'INSERT, UPDATE')
         OR has_table_privilege(r.oid, c.oid, 'DELETE, TRUNCATE, TRIGGER' ||
              CASE WHEN current_setting('server_version_num')::integer >= 170000 THEN ', MAINTAIN' ELSE '' END) AS can_write
FROM objects o JOIN pg_class c ON c.oid = o.oid CROSS JOIN pg_roles r
WHERE c.relkind IN ('v','m') AND r.rolname IN ('anon','authenticated','authenticator')
ORDER BY c.oid, r.rolname;

-- Candidatos textuales, dependencias conocidas o triggers en tablas relevantes.
-- Revisar también helpers y SQL dinámico manualmente; este filtro no es exhaustivo.
SELECT p.oid::regprocedure AS routine, pg_get_userbyid(p.proowner) AS owner,
       p.prosecdef, p.proconfig,
       ARRAY(SELECT r.rolname FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','authenticator')
             AND has_schema_privilege(r.oid, n.oid, 'USAGE')
             AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY r.rolname) AS api_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname NOT IN ('pg_catalog','information_schema') AND p.prokind IN ('f','p')
  AND (p.proname ~* 'sale|sell|venta|invoice|bill|stock|shift|cashier'
       OR p.prosrc ~* '\m(sales|sale_items|products|inventory_movements|cash_register_shifts)\M'
       OR EXISTS (
         SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid
           AND d.refclassid = 'pg_class'::regclass
           AND d.refobjid IN (to_regclass('public.sales'), to_regclass('public.sale_items'))
       )
       OR EXISTS (
         SELECT 1 FROM pg_trigger t WHERE t.tgfoid = p.oid AND NOT t.tgisinternal
           AND t.tgrelid IN (to_regclass('public.sales'), to_regclass('public.sale_items'),
                            to_regclass('public.products'), to_regclass('public.inventory_movements'),
                            to_regclass('public.cash_register_shifts'))
       ))
ORDER BY p.oid::regprocedure::text;

SELECT t.tgrelid::regclass AS relation, t.tgname, t.tgenabled,
       t.tgfoid::regprocedure AS routine, pg_get_triggerdef(t.oid) AS definition
FROM pg_trigger t
WHERE NOT t.tgisinternal AND t.tgrelid IN (
  to_regclass('public.sales'), to_regclass('public.sale_items'), to_regclass('public.products'),
  to_regclass('public.inventory_movements'), to_regclass('public.cash_register_shifts'))
ORDER BY t.tgrelid, t.tgname;

ROLLBACK;
