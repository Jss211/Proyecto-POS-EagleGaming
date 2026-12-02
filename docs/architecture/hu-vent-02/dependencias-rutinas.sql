-- Consulta única de metadatos. No ejecuta las rutinas que enumera.
WITH RECURSIVE
targets AS (
  SELECT name, to_regclass(name)::oid AS oid
  FROM unnest(ARRAY['public.sales', 'public.sale_items', 'public.cash_register_shifts',
                    'public.products', 'public.inventory_movements']) AS t(name)
),
routines AS (
  SELECT p.oid, n.oid AS schema_oid, n.nspname, p.proname, p.proowner, p.prosecdef, p.proacl, p.proconfig,
         p.proname ~* '(sale|sell|venta|caja|cashier|register_shift|shift|turno|invoice|billing|factur|receipt|ticket)' AS matching_name,
         p.prosrc ~* '\m(sales|sale_items)\M' AS mentions_sales,
         p.prosrc ~* '\m(cash_register_shifts|inventory_movements|products|SALIDA_VENTA)\M' AS mentions_related
  FROM pg_catalog.pg_proc p
  JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace
  WHERE p.prokind IN ('f','p') AND n.nspname NOT IN ('pg_catalog','information_schema')
    AND n.nspname !~ '^pg_'
),
relation_edges AS (
  SELECT d.objid AS routine_oid, t.name
  FROM pg_catalog.pg_depend d JOIN targets t ON t.oid = d.refobjid
  WHERE d.classid = 'pg_catalog.pg_proc'::regclass AND d.refclassid = 'pg_catalog.pg_class'::regclass
),
triggers AS (
  SELECT t.tgfoid AS routine_oid, t.tgrelid::regclass::text AS relation,
         t.tgname AS name, t.tgenabled AS enabled, pg_get_triggerdef(t.oid) AS definition,
         EXISTS (SELECT FROM targets x WHERE x.oid = t.tgrelid) AS on_target
  FROM pg_catalog.pg_trigger t WHERE NOT t.tgisinternal
),
ddl_triggers AS (
  SELECT e.evtfoid AS routine_oid, e.evtname AS name, e.evtevent AS event,
         e.evtenabled AS enabled, e.evttags AS tags
  FROM pg_catalog.pg_event_trigger e
  WHERE e.evtevent IN ('ddl_command_start','ddl_command_end','sql_drop')
),
seed AS (
  SELECT r.oid FROM routines r
  WHERE r.matching_name OR r.mentions_sales OR r.mentions_related
     OR EXISTS (SELECT FROM relation_edges e WHERE e.routine_oid = r.oid)
     OR EXISTS (SELECT FROM triggers t WHERE t.routine_oid = r.oid AND t.on_target)
     OR EXISTS (SELECT FROM ddl_triggers t WHERE t.routine_oid = r.oid)
),
-- Recorre llamadores que PostgreSQL haya registrado en el catálogo.
candidates(oid) AS (
  SELECT oid FROM seed
  UNION
  SELECT d.objid FROM candidates c
  JOIN pg_catalog.pg_depend d ON d.refobjid = c.oid
  JOIN routines r ON r.oid = d.objid
  WHERE d.classid = 'pg_catalog.pg_proc'::regclass AND d.refclassid = 'pg_catalog.pg_proc'::regclass
    AND d.deptype = 'n'
)
SELECT format('%I.%I(%s)', r.nspname, r.proname, pg_get_function_identity_arguments(r.oid)) AS rutina,
       owner.rolname AS propietario, r.prosecdef AS security_definer,
       owner.rolsuper OR owner.rolbypassrls AS propietario_omite_rls,
       r.matching_name AS coincide_nombre, r.mentions_sales AS menciona_ventas,
       r.mentions_related AS menciona_caja_o_inventario,
       ARRAY(SELECT DISTINCT e.name FROM relation_edges e WHERE e.routine_oid = r.oid ORDER BY e.name)
         AS dependencias_catalogo,
       ARRAY(SELECT DISTINCT d.refobjid::regprocedure::text
             FROM pg_catalog.pg_depend d JOIN candidates callee ON callee.oid = d.refobjid
             WHERE d.classid = 'pg_catalog.pg_proc'::regclass AND d.objid = r.oid
               AND d.refclassid = 'pg_catalog.pg_proc'::regclass AND d.deptype = 'n' ORDER BY 1)
         AS llama_a_candidatas,
       EXISTS (SELECT FROM aclexplode(coalesce(r.proacl, acldefault('f', r.proowner))) a
               WHERE a.grantee = 0 AND a.privilege_type = 'EXECUTE') AS execute_public,
       ARRAY(SELECT a.rolname FROM pg_catalog.pg_roles a
             WHERE a.rolname IN ('anon','authenticated','authenticator','service_role')
               AND has_schema_privilege(a.oid, r.schema_oid, 'USAGE')
               AND has_function_privilege(a.oid, r.oid, 'EXECUTE') ORDER BY a.rolname)
         AS ejecutores_efectivos,
       ARRAY(SELECT format('%s -> %s', api.rolname, via.rolname)
             FROM pg_catalog.pg_roles api CROSS JOIN pg_catalog.pg_roles via
             WHERE api.rolname IN ('anon','authenticated') AND api.oid <> via.oid
               AND pg_has_role(api.oid, via.oid, 'SET')
               AND has_schema_privilege(via.oid, r.schema_oid, 'USAGE')
               AND has_function_privilege(via.oid, r.oid, 'EXECUTE') ORDER BY 1)
         AS ejecutores_por_membresia,
       ARRAY(SELECT v FROM unnest(r.proconfig) AS v WHERE v LIKE 'search_path=%') AS search_path_fijo,
       coalesce((SELECT jsonb_agg(to_jsonb(t) - 'routine_oid' ORDER BY t.relation, t.name)
                 FROM triggers t WHERE t.routine_oid = r.oid), '[]') AS triggers_de_tabla,
       coalesce((SELECT jsonb_agg(to_jsonb(t) - 'routine_oid' ORDER BY t.name)
                 FROM ddl_triggers t WHERE t.routine_oid = r.oid), '[]') AS triggers_ddl
FROM candidates c JOIN routines r ON r.oid = c.oid
JOIN pg_catalog.pg_roles owner ON owner.oid = r.proowner
ORDER BY rutina;
