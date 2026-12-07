-- D · Firmas previstas, políticas RLS y permisos efectivos de Ventas y Caja.
WITH roles AS (
  SELECT r.oid, r.rolname, r.rolbypassrls FROM pg_catalog.pg_roles r
  WHERE r.rolname IN ('authenticated','service_role')
), firmas(firma) AS (
  VALUES
    ('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)'),
    ('public.open_cash_shift(bigint)'),
    ('public.get_active_cash_shift()'),
    ('public.close_cash_shift(text,bigint)'),
    ('public.get_sale_request_result(uuid)'),
    ('public.list_pos_sales(text,date,date,text,text,integer,integer)'),
    ('public.get_pos_sale(text)'),
    ('public.get_pos_sales_indicators(date,date,text)')
), rpc AS (
  SELECT f.firma, p.oid IS NOT NULL AS existe, p.proowner::pg_catalog.regrole::text AS propietario,
         p.prosecdef AS security_definer,
         (SELECT pg_catalog.jsonb_object_agg(r.rolname, pg_catalog.jsonb_build_object(
            'execute', pg_catalog.has_function_privilege(r.oid,p.oid,'EXECUTE'),
            'uso_esquema', pg_catalog.has_schema_privilege(r.oid,p.pronamespace,'USAGE')
         )) FROM roles r) AS permisos
  FROM firmas f LEFT JOIN pg_catalog.pg_proc p
    ON p.oid = pg_catalog.to_regprocedure(f.firma) AND p.prokind = 'f'
), variantes AS (
  SELECT p.oid::pg_catalog.regprocedure::text AS firma, p.proowner::pg_catalog.regrole::text AS propietario,
         pg_catalog.count(*) OVER () AS total_variantes
  FROM pg_catalog.pg_proc p
  WHERE p.pronamespace = pg_catalog.to_regnamespace('public') AND p.prokind = 'f'
    AND EXISTS (SELECT FROM firmas f WHERE pg_catalog.split_part(f.firma,'(',1) = 'public.' || p.proname)
    AND NOT EXISTS (SELECT FROM firmas f WHERE p.oid = pg_catalog.to_regprocedure(f.firma))
  ORDER BY 1
  LIMIT 25
), objetivos(nombre) AS (
  VALUES ('public.sales'),('public.sale_items'),('public.cash_register_shifts'),('sales_private.requests')
), tablas AS (
  SELECT o.nombre, c.oid, c.relnamespace, c.relrowsecurity, c.relforcerowsecurity,
         c.relowner::pg_catalog.regrole::text AS propietario
  FROM objetivos o LEFT JOIN pg_catalog.pg_class c ON c.oid = pg_catalog.to_regclass(o.nombre)
), politicas AS (
  SELECT t.nombre AS tabla, p.polname, p.polcmd, p.polpermissive,
         ARRAY(SELECT CASE WHEN x.rol = 0 THEN 'PUBLIC' ELSE x.rol::pg_catalog.regrole::text END
               FROM pg_catalog.unnest(p.polroles) AS x(rol)) AS roles,
         pg_catalog.pg_get_expr(p.polqual,p.polrelid) AS using_expr,
         pg_catalog.pg_get_expr(p.polwithcheck,p.polrelid) AS check_expr,
         pg_catalog.count(*) OVER () AS total_politicas
  FROM tablas t JOIN pg_catalog.pg_policy p ON p.polrelid = t.oid
  ORDER BY 1, 2
  LIMIT 50
), acceso AS (
  SELECT t.nombre AS tabla, r.rolname AS rol, r.rolbypassrls AS bypass_rls,
         pg_catalog.has_schema_privilege(r.oid,t.relnamespace,'USAGE') AS uso_esquema,
         pg_catalog.has_any_column_privilege(r.oid,t.oid,'SELECT') AS lee,
         pg_catalog.has_any_column_privilege(r.oid,t.oid,'INSERT') AS inserta,
         pg_catalog.has_any_column_privilege(r.oid,t.oid,'UPDATE') AS actualiza,
         pg_catalog.has_table_privilege(r.oid,t.oid,'DELETE') AS borra,
         pg_catalog.has_table_privilege(r.oid,t.oid,'TRUNCATE') AS trunca,
         pg_catalog.has_table_privilege(r.oid,t.oid,'TRIGGER') AS trigger,
         pg_catalog.has_any_column_privilege(r.oid,t.oid,'REFERENCES') AS referencia,
         pg_catalog.has_table_privilege(r.oid,t.oid,
           CASE WHEN pg_catalog.current_setting('server_version_num')::integer >= 170000
                THEN 'MAINTAIN' ELSE NULL END) AS maintain
  FROM tablas t CROSS JOIN roles r
)
SELECT (SELECT pg_catalog.jsonb_agg(r ORDER BY r.firma) FROM rpc r) AS rpc,
       (SELECT pg_catalog.jsonb_agg(v ORDER BY v.firma) FROM variantes v) AS otras_firmas,
       (SELECT pg_catalog.jsonb_agg(t ORDER BY t.nombre) FROM tablas t) AS tablas_rls,
       (SELECT pg_catalog.jsonb_agg(p ORDER BY p.tabla,p.polname) FROM politicas p) AS politicas,
       (SELECT pg_catalog.jsonb_agg(a ORDER BY a.tabla,a.rol) FROM acceso a) AS permisos;
