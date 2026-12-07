BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

-- BLOQUE A · Políticas RLS
-- Replica el criterio exacto de retirada de VENT-17 (instalacion-ventas.sql, variable retirables):
-- permisiva, solo authenticated, comando ALL/SELECT/INSERT/UPDATE/DELETE, USING true (INSERT sin USING)
-- y WITH CHECK nulo o true. Una fila con false detiene la instalación.
SELECT p.polrelid::regclass AS relacion, p.polname, p.polcmd AS comando,
       c.relrowsecurity AS rls_activa, c.relforcerowsecurity AS rls_forzada,
       p.polpermissive AND p.polroles = ARRAY[to_regrole('authenticated')::oid]
       AND p.polcmd IN ('*','r','a','w','d')
       AND CASE WHEN p.polcmd = 'a' THEN p.polqual IS NULL
                ELSE coalesce(pg_get_expr(p.polqual, p.polrelid), '') = 'true' END
       AND coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true') = 'true' AS coincide_con_retiro_vent17
FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
WHERE p.polrelid IN (to_regclass('public.sales'), to_regclass('public.sale_items'),
                     to_regclass('public.cash_register_shifts'))
ORDER BY 1, 2;

-- BLOQUE B · Vistas dependientes y rutas indirectas
-- Reproduce el predicado de vistas de hu-vent-02/instalacion-ventas.sql (líneas 128-148, PostgreSQL 17):
-- cualquier regla de reescritura, toda membresía MEMBER y ACL SELECT, INSERT, UPDATE, DELETE,
-- TRUNCATE, TRIGGER y MAINTAIN. Los fragmentos entre INICIO y FIN son copia literal del instalador;
-- si se modifica uno, modificar ambos. aborta_instalador = true es la condición que detiene la instalación.
-- service_role y sus roles se informan por la contención VENT-23, fuera del predicado de Ventas.
-- La consulta no comprueba permisos subyacentes ni ejecuta vistas o funciones.
WITH RECURSIVE objects(origen, oid) AS (
  SELECT o.nombre, to_regclass(o.nombre)::oid
  FROM (VALUES ('public.sales'), ('public.sale_items'), ('public.cash_register_shifts')) o(nombre)
  UNION
  -- INICIO recursión del instalador
  SELECT o.origen, w.ev_class FROM objects o JOIN pg_depend d ON d.refobjid = o.oid
      JOIN pg_rewrite w ON w.oid = d.objid
      WHERE d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
  -- FIN recursión del instalador
), vistas AS (
  SELECT o.oid, array_agg(DISTINCT o.origen ORDER BY o.origen) AS tablas_origen
  FROM objects o JOIN pg_class c ON c.oid = o.oid
  WHERE c.relkind IN ('v','m')
  GROUP BY o.oid
), roles AS (
  SELECT a.oid, a.rolname,
         -- INICIO roles del instalador
         (a.rolname IN ('anon','authenticated','authenticator')
      OR EXISTS (SELECT FROM pg_roles api_role WHERE api_role.rolname IN ('anon','authenticated')
                 AND pg_has_role(api_role.oid, a.oid, 'MEMBER')))
         -- FIN roles del instalador
           AS rol_api_instalador,
         ARRAY(SELECT api.rolname FROM pg_roles api
               WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
                 AND (api.oid = a.oid OR pg_has_role(api.oid, a.oid, 'MEMBER'))
               ORDER BY api.rolname) AS alcanzado_por,
         EXISTS (SELECT FROM pg_roles api
                 WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
                   AND api.oid <> a.oid AND pg_has_role(api.oid, a.oid, 'MEMBER')
                   AND NOT pg_has_role(api.oid, a.oid, 'USAGE')
                   AND NOT pg_has_role(api.oid, a.oid, 'SET')) AS alguna_ruta_solo_member
  FROM pg_roles a
), permisos AS (
  SELECT c.oid::regclass AS vista, c.relkind, v.tablas_origen, c.relowner::regrole AS propietario,
         c.reloptions,
         ARRAY(SELECT format('%s(ev_type=%s)', w.rulename, w.ev_type) FROM pg_rewrite w
               WHERE w.ev_class = c.oid ORDER BY w.rulename) AS reglas,
         a.rolname AS rol, a.alcanzado_por, a.alguna_ruta_solo_member, a.rol_api_instalador,
         has_schema_privilege(a.oid, c.relnamespace, 'USAGE') AS uso_esquema,
         has_any_column_privilege(a.oid, c.oid, 'SELECT') AS acl_select,
         has_any_column_privilege(a.oid, c.oid, 'INSERT') AS acl_insert,
         has_any_column_privilege(a.oid, c.oid, 'UPDATE') AS acl_update,
         has_table_privilege(a.oid, c.oid, 'DELETE') AS acl_delete,
         has_table_privilege(a.oid, c.oid, 'TRUNCATE') AS acl_truncate,
         has_table_privilege(a.oid, c.oid, 'TRIGGER') AS acl_trigger,
         has_table_privilege(a.oid, c.oid, 'MAINTAIN') AS acl_maintain,
         c.relkind IN ('v','m') AND a.rol_api_instalador
           -- INICIO privilegios del instalador (maintenance_privilege vale ',MAINTAIN' en PostgreSQL 17)
      AND has_schema_privilege(a.oid, c.relnamespace, 'USAGE')
      AND (has_any_column_privilege(a.oid, c.oid, 'SELECT,INSERT,UPDATE')
           OR has_table_privilege(a.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER' || ',MAINTAIN'))
           -- FIN privilegios del instalador
           AS aborta_instalador
  FROM vistas v JOIN pg_class c ON c.oid = v.oid
  JOIN roles a ON a.rol_api_instalador OR 'service_role' = ANY (a.alcanzado_por)
)
SELECT vista, relkind, tablas_origen, reglas, propietario, reloptions, rol, alcanzado_por,
       alguna_ruta_solo_member, uso_esquema, acl_select, acl_insert, acl_update, acl_delete,
       acl_truncate, acl_trigger, acl_maintain, aborta_instalador
FROM permisos ORDER BY aborta_instalador DESC, vista, rol;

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
-- update_product tiene dos variantes conocidas que no son intercambiables:
--   HU-PROD-02 (hu-prod-02/edicion-productos.sql) y HU-PROD-03 (hu-prod-03/productos-imagen-y-campos.sql),
--   que además lee imageUrl, brand, specs y minStock (informe-auditoria.md, fila update_product).
-- La variante esperada es HU-PROD-03, la misma huella de referencia que usa este bloque. Si el original
-- instala otra, cotejo_huella marca discrepancia y desajuste_variante = true.
-- Para canonical_gtin se replica el preflight del instalador de Ventas (instalacion-ventas.sql:165-171).
WITH objetivo(firma, huella_esperada, variante_esperada) AS (
  VALUES ('product_registration_private.session_uid()', NULL::text, NULL::text),
         ('product_registration_private.canonical_gtin(text)', 'cefed7e1cba3acea071c6bf9f30054a1', NULL),
         ('public.can_update_product()', '8a467823031716e73881e29684bc2f19', NULL),
         ('public.update_product(text,timestamp without time zone,jsonb)', 'dde9a75a3fe54f43e7fee99209ef69dd',
          'HU-PROD-03'),
         ('public.delete_product(text)', NULL, NULL)
), variantes(firma, huella, variante) AS (
  VALUES ('public.update_product(text,timestamp without time zone,jsonb)', 'cd6135950d5f912a299671a9f32d8200',
          'HU-PROD-02'),
         ('public.update_product(text,timestamp without time zone,jsonb)', 'dde9a75a3fe54f43e7fee99209ef69dd',
          'HU-PROD-03')
)
SELECT o.firma, p.oid IS NOT NULL AS existe, p.prorettype::regtype AS retorna,
       p.proowner::regrole AS propietario, p.prosecdef AS security_definer,
       ARRAY(SELECT v FROM unnest(p.proconfig) v WHERE v LIKE 'search_path=%') AS ruta_fija,
       CASE WHEN p.oid IS NULL THEN 'FIRMA AUSENTE'
            WHEN o.huella_esperada IS NULL THEN 'SIN HUELLA DE REFERENCIA'
            WHEN h.huella = o.huella_esperada THEN 'COINCIDE'
            ELSE 'DISCREPANCIA PENDIENTE DE REVISION' END AS cotejo_huella,
       CASE WHEN o.variante_esperada IS NULL OR p.oid IS NULL THEN NULL
            ELSE coalesce((SELECT va.variante FROM variantes va
                           WHERE va.firma = o.firma AND va.huella = h.huella), 'DESCONOCIDA') END AS variante_observada,
       o.variante_esperada,
       CASE WHEN o.variante_esperada IS NULL THEN NULL
            ELSE p.oid IS NULL OR h.huella IS DISTINCT FROM o.huella_esperada END AS desajuste_variante,
       CASE WHEN o.firma LIKE '%.canonical_gtin(text)' THEN p.provolatile END AS volatilidad,
       CASE WHEN o.firma LIKE '%.canonical_gtin(text)' AND p.oid IS NOT NULL
            THEN has_function_privilege(current_user, p.oid, 'EXECUTE WITH GRANT OPTION') END
         AS ejecutor_execute_con_grant_option,
       CASE WHEN o.firma LIKE '%.canonical_gtin(text)'
            THEN coalesce(p.prorettype = 'text'::regtype AND p.provolatile = 'i' AND NOT p.prosecdef
                          AND p.proowner = current_user::regrole
                          AND has_function_privilege(current_user, p.oid, 'EXECUTE WITH GRANT OPTION'), false)
       END AS cumple_preflight_gtin,
       ARRAY(SELECT r.rolname FROM pg_roles r WHERE r.rolname IN
                ('anon','authenticated','authenticator','service_role','eagle_product_registrar',
                 'eagle_product_editor','eagle_product_status','eagle_inventory_entry')
             AND has_function_privilege(r.oid,p.oid,'EXECUTE') ORDER BY r.rolname) AS ejecutores
FROM objetivo o LEFT JOIN pg_proc p ON p.oid = to_regprocedure(o.firma)
LEFT JOIN LATERAL (SELECT md5(btrim(replace(p.prosrc,E'\r\n',E'\n'),E'\n\r\t ')) AS huella) h ON true
ORDER BY o.firma;

ROLLBACK;
