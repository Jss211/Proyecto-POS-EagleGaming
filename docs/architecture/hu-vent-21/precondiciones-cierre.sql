BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

-- BLOQUE A · Políticas RLS
-- Replica el criterio exacto de retirada de VENT-17.
SELECT p.polrelid::regclass AS relacion, p.polname,
       c.relrowsecurity AS rls_activa, c.relforcerowsecurity AS rls_forzada,
       p.polcmd = '*' AND p.polpermissive
       AND p.polroles = ARRAY[to_regrole('authenticated')::oid]
       AND coalesce(pg_get_expr(p.polqual, p.polrelid), '') = 'true'
       AND coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true') = 'true' AS coincide_con_retiro_vent17
FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
WHERE p.polrelid IN (to_regclass('public.sales'), to_regclass('public.sale_items'),
                     to_regclass('public.cash_register_shifts'))
ORDER BY 1, 2;

-- BLOQUE B · Vistas dependientes y rutas indirectas
-- Una ACL alcanzable identifica una candidata, incluso para una vista security_invoker.
-- La consulta no comprueba sus permisos subyacentes ni ejecuta vistas o funciones.
WITH RECURSIVE dependientes(origen, oid) AS (
  SELECT o.nombre, to_regclass(o.nombre)::oid
  FROM (VALUES ('public.sales'), ('public.sale_items'), ('public.cash_register_shifts')) o(nombre)
  UNION
  SELECT o.origen, w.ev_class FROM dependientes o
  JOIN pg_depend d ON d.refobjid = o.oid AND d.refclassid = 'pg_class'::regclass
    AND d.classid = 'pg_rewrite'::regclass
  JOIN pg_rewrite w ON w.oid = d.objid AND w.rulename = '_RETURN' AND w.ev_type = '1'
  JOIN pg_class vista ON vista.oid = w.ev_class AND vista.relkind IN ('v','m')
), vistas AS (
  SELECT d.oid, array_agg(d.origen ORDER BY d.origen) AS tablas_origen
  FROM dependientes d JOIN pg_class c ON c.oid = d.oid AND c.relkind IN ('v','m')
  GROUP BY d.oid
), rutas AS (
  SELECT api.rolname AS api, via.oid, via.rolname AS rol,
         api.oid = via.oid AS sesion_directa,
         api.oid <> via.oid AND EXISTS (SELECT FROM pg_auth_members m
           WHERE m.member = api.oid AND m.roleid = via.oid) AS membresia_directa,
         api.oid <> via.oid AND pg_has_role(api.oid,via.oid,'USAGE') AS hereda,
         api.oid <> via.oid AND pg_has_role(api.oid,via.oid,'SET') AS permite_set
  FROM pg_roles api CROSS JOIN pg_roles via
  WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
    AND (api.oid = via.oid OR pg_has_role(api.oid,via.oid,'MEMBER'))
), permisos AS (
  SELECT c.oid::regclass AS vista, v.tablas_origen, c.relowner::regrole AS propietario, c.reloptions,
         r.api, r.rol AS rol_alcanzable, r.membresia_directa, r.hereda, r.permite_set,
         CASE WHEN r.sesion_directa THEN 'SESION (incluye herencia)'
              WHEN r.permite_set THEN 'SET ROLE'
              WHEN r.hereda THEN 'HERENCIA (evaluada en SESION)'
              ELSE 'SOLO MEMBER' END AS via,
         r.sesion_directa OR r.permite_set AS contexto_ejecutable,
         has_schema_privilege(r.oid,c.relnamespace,'USAGE') AS uso_esquema,
         has_any_column_privilege(r.oid,c.oid,'SELECT') AS acl_select,
         has_any_column_privilege(r.oid,c.oid,'INSERT') AND (u.mascara & 8) <> 0 AS puede_insertar,
         has_any_column_privilege(r.oid,c.oid,'UPDATE') AND (u.mascara & 4) <> 0 AS puede_actualizar,
         has_table_privilege(r.oid,c.oid,'DELETE') AND (u.mascara & 16) <> 0 AS puede_borrar,
         c.relkind = 'm' AND has_table_privilege(r.oid,c.oid,'MAINTAIN') AS acl_mantener
  FROM vistas v JOIN pg_class c ON c.oid = v.oid CROSS JOIN rutas r
  CROSS JOIN LATERAL (SELECT pg_relation_is_updatable(c.oid,true)) AS u(mascara)
)
SELECT vista, tablas_origen, propietario, reloptions, api, rol_alcanzable,
       membresia_directa, hereda, permite_set, via, uso_esquema,
       contexto_ejecutable AND uso_esquema AND acl_select AS lectura_candidata,
       contexto_ejecutable AND uso_esquema AND (puede_insertar OR puede_actualizar OR puede_borrar)
         AS escritura_candidata,
       contexto_ejecutable AND uso_esquema AND acl_mantener AS mantenimiento_candidato
FROM permisos ORDER BY vista, api, rol_alcanzable;

-- BLOQUE C · Capacidad del ejecutor y colisiones
SELECT current_setting('server_version_num')::int BETWEEN 170000 AND 179999 AS postgres_17,
       r.rolname AS ejecutor_observado, r.rolname = 'postgres' AS identidad_vent17,
       r.rolcreaterole AS crea_roles,
       has_schema_privilege(r.oid,to_regnamespace('public'),'CREATE') AS puede_create,
       has_schema_privilege(r.oid,to_regnamespace('public'),'CREATE WITH GRANT OPTION') AS puede_conceder_create,
       to_regnamespace('sales_private') IS NOT NULL AS existe_sales_private,
       to_regrole('eagle_sale_writer') IS NOT NULL AS existe_escritor_ventas,
       to_regrole('eagle_cash_writer') IS NOT NULL AS existe_escritor_caja,
       to_regrole('eagle_sales_reader') IS NOT NULL AS existe_lector_ventas,
       to_regclass('public.eagle_history_date_idx') IS NOT NULL AS existe_indice_historial_fecha,
       to_regclass('public.eagle_history_cashier_date_idx') IS NOT NULL AS existe_indice_historial_cajero,
       to_regclass('public.eagle_history_line_sale_idx') IS NOT NULL AS revisar_indice_historial_linea
FROM pg_roles r WHERE r.rolname = current_user;

-- BLOQUE D · Firmas, propietarios y huellas de funciones
-- Coincidencia textual contra los cuerpos locales. Una diferencia requiere cotejo humano.
WITH objetivo(firma, huella_esperada) AS (
  VALUES ('product_registration_private.session_uid()', NULL::text),
         ('product_registration_private.canonical_gtin(text)', 'cefed7e1cba3acea071c6bf9f30054a1'),
         ('public.can_update_product()', '8a467823031716e73881e29684bc2f19'),
         ('public.update_product(text,timestamp without time zone,jsonb)', 'dde9a75a3fe54f43e7fee99209ef69dd'),
         ('public.delete_product(text)', NULL)
)
SELECT o.firma, p.oid IS NOT NULL AS existe, p.prorettype::regtype AS retorna,
       p.proowner::regrole AS propietario, p.prosecdef AS security_definer,
       ARRAY(SELECT v FROM unnest(p.proconfig) v WHERE v LIKE 'search_path=%') AS ruta_fija,
       CASE WHEN p.oid IS NULL THEN 'FIRMA AUSENTE'
            WHEN o.huella_esperada IS NULL THEN 'SIN HUELLA DE REFERENCIA'
            WHEN md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E'\n\r\t ')) = o.huella_esperada THEN 'COINCIDE'
            ELSE 'DISCREPANCIA PENDIENTE DE REVISION' END AS cotejo_huella,
       ARRAY(SELECT r.rolname FROM pg_roles r WHERE r.rolname IN
                ('anon','authenticated','authenticator','service_role','eagle_product_registrar',
                 'eagle_product_editor','eagle_product_status','eagle_inventory_entry')
             AND has_function_privilege(r.oid,p.oid,'EXECUTE') ORDER BY r.rolname) AS ejecutores
FROM objetivo o LEFT JOIN pg_proc p ON p.oid = to_regprocedure(o.firma)
ORDER BY o.firma;

ROLLBACK;
