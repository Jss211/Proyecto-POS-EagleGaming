-- VENT-21 · Evidencia de catálogo del destino. SOLO LECTURA.
-- Una sola sentencia SELECT que devuelve un único jsonb en una celda. Apta para el SQL Editor de Supabase,
-- que muestra solo el último resultado: pegar el archivo completo, ejecutar y copiar la celda entera a un
-- archivo FUERA del repositorio. Lee catálogos y funciones de privilegios. No lee filas de negocio (en v2
-- solo cuenta las filas de Ventas, Líneas y Caja), no ejecuta rutinas de negocio, DDL, DML ni SET ROLE,
-- y no devuelve cuerpos de funciones ni contraseñas.
--
-- Contenido: meta (version()), bloques A-D de precondiciones-cierre.sql, consulta complementaria,
-- esquemas, roles, membresías (pg_auth_members), ACL por defecto (pg_default_acl), políticas RLS,
-- privilegios sobre Ventas, Líneas y Caja, funciones de Productos con sus ejecutores y publicaciones.
-- v2 añade funciones_public, tablas_public (RLS), conteos de Ventas, Líneas y Caja y rpc_ventas_caja.
-- v3 añade fks: claves foráneas hacia products, sales, sale_items y cash_register_shifts con sus acciones.
--
-- Diferencias con precondiciones-cierre.sql, para que la consulta no falle en PostgreSQL 15 o 16:
--   * MAINTAIN se añade solo desde la versión 17, igual que maintenance_privilege del instalador.
--   * La opción SET de pg_has_role se evalúa solo desde la versión 16.
--   * Roles y membresías usan to_jsonb() para tolerar columnas que cambian entre versiones.
-- Si se modifica un bloque en precondiciones-cierre.sql, actualizarlo también aquí.
WITH RECURSIVE
version AS (
  SELECT current_setting('server_version_num')::int AS num,
         CASE WHEN current_setting('server_version_num')::int >= 170000 THEN ',MAINTAIN' ELSE '' END
           AS maintenance_privilege
),
objetos_api AS (
  SELECT o.nombre, to_regclass(o.nombre) AS relacion
  FROM (VALUES ('public.sales'), ('public.sale_items'), ('public.cash_register_shifts')) o(nombre)
),
-- BLOQUE A · Políticas RLS (criterio exacto de retirada de VENT-17, variable retirables del instalador)
bloque_a AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'relacion', p.polrelid::regclass::text, 'polname', p.polname, 'comando', p.polcmd,
           'rls_activa', c.relrowsecurity, 'rls_forzada', c.relforcerowsecurity,
           'coincide_con_retiro_vent17',
             p.polpermissive AND p.polroles = ARRAY[to_regrole('authenticated')::oid]
             AND p.polcmd IN ('*','r','a','w','d')
             AND CASE WHEN p.polcmd = 'a' THEN p.polqual IS NULL
                      ELSE coalesce(pg_get_expr(p.polqual, p.polrelid), '') = 'true' END
             AND coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true') = 'true')
         ORDER BY p.polrelid::regclass::text, p.polname), '[]') AS datos
  FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
  WHERE p.polrelid IN (SELECT relacion FROM objetos_api)
),
-- BLOQUE B · Vistas dependientes y rutas indirectas (predicado de instalacion-ventas.sql:128-148)
objects(origen, oid) AS (
  SELECT o.nombre, o.relacion::oid FROM objetos_api o WHERE o.relacion IS NOT NULL
  UNION
  SELECT o.origen, w.ev_class FROM objects o JOIN pg_depend d ON d.refobjid = o.oid
      JOIN pg_rewrite w ON w.oid = d.objid
      WHERE d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
),
vistas AS (
  SELECT o.oid, array_agg(DISTINCT o.origen ORDER BY o.origen) AS tablas_origen
  FROM objects o JOIN pg_class c ON c.oid = o.oid
  WHERE c.relkind IN ('v','m')
  GROUP BY o.oid
),
roles_b AS (
  SELECT a.oid, a.rolname,
         (a.rolname IN ('anon','authenticated','authenticator')
      OR EXISTS (SELECT FROM pg_roles api_role WHERE api_role.rolname IN ('anon','authenticated')
                 AND pg_has_role(api_role.oid, a.oid, 'MEMBER'))) AS rol_api_instalador,
         ARRAY(SELECT api.rolname FROM pg_roles api
               WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
                 AND (api.oid = a.oid OR pg_has_role(api.oid, a.oid, 'MEMBER'))
               ORDER BY api.rolname) AS alcanzado_por,
         EXISTS (SELECT FROM pg_roles api CROSS JOIN version v
                 WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
                   AND api.oid <> a.oid AND pg_has_role(api.oid, a.oid, 'MEMBER')
                   AND NOT pg_has_role(api.oid, a.oid, 'USAGE')
                   AND CASE WHEN v.num >= 160000 THEN NOT pg_has_role(api.oid, a.oid, 'SET') ELSE true END)
           AS alguna_ruta_solo_member
  FROM pg_roles a
),
bloque_b AS (
  SELECT coalesce(jsonb_agg(fila ORDER BY fila->>'aborta_instalador' DESC, fila->>'vista', fila->>'rol'), '[]') AS datos
  FROM (
    SELECT jsonb_build_object(
             'vista', c.oid::regclass::text, 'relkind', c.relkind, 'tablas_origen', to_jsonb(vi.tablas_origen),
             'reglas', to_jsonb(ARRAY(SELECT format('%s(ev_type=%s)', w.rulename, w.ev_type) FROM pg_rewrite w
                                      WHERE w.ev_class = c.oid ORDER BY w.rulename)),
             'propietario', c.relowner::regrole::text, 'reloptions', to_jsonb(c.reloptions),
             'rol', a.rolname, 'alcanzado_por', to_jsonb(a.alcanzado_por),
             'alguna_ruta_solo_member', a.alguna_ruta_solo_member,
             'uso_esquema', has_schema_privilege(a.oid, c.relnamespace, 'USAGE'),
             'acl_select', has_any_column_privilege(a.oid, c.oid, 'SELECT'),
             'acl_insert', has_any_column_privilege(a.oid, c.oid, 'INSERT'),
             'acl_update', has_any_column_privilege(a.oid, c.oid, 'UPDATE'),
             'acl_delete', has_table_privilege(a.oid, c.oid, 'DELETE'),
             'acl_truncate', has_table_privilege(a.oid, c.oid, 'TRUNCATE'),
             'acl_trigger', has_table_privilege(a.oid, c.oid, 'TRIGGER'),
             'acl_maintain', CASE WHEN v.num >= 170000 THEN has_table_privilege(a.oid, c.oid, 'MAINTAIN') END,
             'aborta_instalador', c.relkind IN ('v','m') AND a.rol_api_instalador
      AND has_schema_privilege(a.oid, c.relnamespace, 'USAGE')
      AND (has_any_column_privilege(a.oid, c.oid, 'SELECT,INSERT,UPDATE')
           OR has_table_privilege(a.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER' || v.maintenance_privilege))) AS fila
    FROM vistas vi JOIN pg_class c ON c.oid = vi.oid CROSS JOIN version v
    JOIN roles_b a ON a.rol_api_instalador OR 'service_role' = ANY (a.alcanzado_por)
  ) filas
),
-- BLOQUE C · Capacidad del ejecutor y colisiones
bloque_c AS (
  SELECT jsonb_build_object(
           'postgres_17', current_setting('server_version_num')::int BETWEEN 170000 AND 179999,
           'ejecutor_observado', r.rolname, 'identidad_vent17', r.rolname = 'postgres',
           'crea_roles', r.rolcreaterole,
           'puede_create', has_schema_privilege(r.oid, to_regnamespace('public'), 'CREATE'),
           'puede_conceder_create', has_schema_privilege(r.oid, to_regnamespace('public'), 'CREATE WITH GRANT OPTION'),
           'existe_sales_private', to_regnamespace('sales_private') IS NOT NULL,
           'existe_escritor_ventas', to_regrole('eagle_sale_writer') IS NOT NULL,
           'existe_escritor_caja', to_regrole('eagle_cash_writer') IS NOT NULL,
           'existe_lector_ventas', to_regrole('eagle_sales_reader') IS NOT NULL,
           'existe_indice_historial_fecha', to_regclass('public.eagle_history_date_idx') IS NOT NULL,
           'existe_indice_historial_cajero', to_regclass('public.eagle_history_cashier_date_idx') IS NOT NULL,
           'revisar_indice_historial_linea', to_regclass('public.eagle_history_line_sale_idx') IS NOT NULL) AS datos
  FROM pg_roles r WHERE r.rolname = current_user
),
-- BLOQUE D · Firmas, propietarios, huellas, variante de update_product y preflight de canonical_gtin
objetivo_d(firma, huella_esperada, variante_esperada) AS (
  VALUES ('product_registration_private.session_uid()', NULL::text, NULL::text),
         ('product_registration_private.canonical_gtin(text)', 'cefed7e1cba3acea071c6bf9f30054a1', NULL),
         ('public.can_update_product()', '8a467823031716e73881e29684bc2f19', NULL),
         ('public.update_product(text,timestamp without time zone,jsonb)', 'dde9a75a3fe54f43e7fee99209ef69dd',
          'HU-PROD-03'),
         ('public.delete_product(text)', NULL, NULL)
),
variantes_d(firma, huella, variante) AS (
  VALUES ('public.update_product(text,timestamp without time zone,jsonb)', 'cd6135950d5f912a299671a9f32d8200',
          'HU-PROD-02'),
         ('public.update_product(text,timestamp without time zone,jsonb)', 'dde9a75a3fe54f43e7fee99209ef69dd',
          'HU-PROD-03')
),
bloque_d AS (
  SELECT jsonb_agg(jsonb_build_object(
           'firma', o.firma, 'existe', p.oid IS NOT NULL, 'retorna', p.prorettype::regtype::text,
           'propietario', p.proowner::regrole::text, 'security_definer', p.prosecdef,
           'ruta_fija', to_jsonb(ARRAY(SELECT x FROM unnest(p.proconfig) x WHERE x LIKE 'search_path=%')),
           'huella_observada', h.huella,
           'cotejo_huella', CASE WHEN p.oid IS NULL THEN 'FIRMA AUSENTE'
                                 WHEN o.huella_esperada IS NULL THEN 'SIN HUELLA DE REFERENCIA'
                                 WHEN h.huella = o.huella_esperada THEN 'COINCIDE'
                                 ELSE 'DISCREPANCIA PENDIENTE DE REVISION' END,
           'variante_observada', CASE WHEN o.variante_esperada IS NULL OR p.oid IS NULL THEN NULL
                                      ELSE coalesce((SELECT va.variante FROM variantes_d va
                                                     WHERE va.firma = o.firma AND va.huella = h.huella), 'DESCONOCIDA') END,
           'variante_esperada', o.variante_esperada,
           'desajuste_variante', CASE WHEN o.variante_esperada IS NULL THEN NULL
                                      ELSE p.oid IS NULL OR h.huella IS DISTINCT FROM o.huella_esperada END,
           'volatilidad', CASE WHEN o.firma LIKE '%.canonical_gtin(text)' THEN p.provolatile END,
           'ejecutor_execute_con_grant_option', CASE WHEN o.firma LIKE '%.canonical_gtin(text)' AND p.oid IS NOT NULL
                                                     THEN has_function_privilege(current_user, p.oid, 'EXECUTE WITH GRANT OPTION') END,
           'cumple_preflight_gtin', CASE WHEN o.firma LIKE '%.canonical_gtin(text)'
                                         THEN coalesce(p.prorettype = 'text'::regtype AND p.provolatile = 'i' AND NOT p.prosecdef
                                                       AND p.proowner = current_user::regrole
                                                       AND has_function_privilege(current_user, p.oid, 'EXECUTE WITH GRANT OPTION'), false) END,
           'ejecutores', to_jsonb(ARRAY(SELECT r.rolname FROM pg_roles r WHERE r.rolname IN
                            ('anon','authenticated','authenticator','service_role','eagle_product_registrar',
                             'eagle_product_editor','eagle_product_status','eagle_inventory_entry')
                          AND has_function_privilege(r.oid, p.oid, 'EXECUTE') ORDER BY r.rolname)))
         ORDER BY o.firma) AS datos
  FROM objetivo_d o LEFT JOIN pg_proc p ON p.oid = to_regprocedure(o.firma)
  LEFT JOIN LATERAL (SELECT md5(btrim(replace(p.prosrc, E'\r\n', E'\n'), E'\n\r\t ')) AS huella) h ON true
),
-- Consulta complementaria: condiciones de aborto del instalador que A-D no cubren
complementaria AS (
  SELECT jsonb_build_object(
    'triggers_activos_tablas_rpc', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('relacion', tgrelid::regclass::text, 'trigger', tgname,
                                                   'tgenabled', tgenabled) ORDER BY tgrelid::regclass::text, tgname), '[]')
      FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D'
        AND tgrelid IN (SELECT to_regclass(n) FROM unnest(ARRAY['public.sales','public.sale_items',
                                                                'public.products','public.inventory_movements']) n)),
    'escrituras_api_productos_kardex', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('rol', r.rolname, 'relacion', t.relacion::text,
               'ins_upd', has_any_column_privilege(r.oid, t.relacion, 'INSERT,UPDATE'),
               'del_trunc_trig', has_table_privilege(r.oid, t.relacion, 'DELETE,TRUNCATE,TRIGGER'))
             ORDER BY r.rolname, t.relacion::text), '[]')
      FROM pg_roles r CROSS JOIN (SELECT to_regclass(n) AS relacion
                                  FROM unnest(ARRAY['public.products','public.inventory_movements']) n) t
      WHERE t.relacion IS NOT NULL
        AND (r.rolname IN ('anon','authenticated','authenticator')
             OR EXISTS (SELECT FROM pg_roles a WHERE a.rolname IN ('anon','authenticated')
                        AND pg_has_role(a.oid, r.oid, 'MEMBER')))),
    'caja_service_role', (
      SELECT has_any_column_privilege(r.oid, to_regclass('public.cash_register_shifts'), 'SELECT,INSERT,UPDATE,REFERENCES')
          OR has_table_privilege(r.oid, to_regclass('public.cash_register_shifts'),
                                 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' || v.maintenance_privilege)
      FROM pg_roles r CROSS JOIN version v
      WHERE r.rolname = 'service_role' AND to_regclass('public.cash_register_shifts') IS NOT NULL)) AS datos
),
esquemas AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object('esquema', n.nspname, 'propietario', n.nspowner::regrole::text,
           'acl', to_jsonb(n.nspacl::text[])) ORDER BY n.nspname), '[]') AS datos
  FROM pg_namespace n
  WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema'
),
roles AS (
  SELECT coalesce(jsonb_agg(to_jsonb(r) - 'rolpassword' - 'oid' ORDER BY r.rolname), '[]') AS datos
  FROM pg_roles r WHERE r.rolname NOT LIKE 'pg\_%'
),
membresias AS (
  SELECT coalesce(jsonb_agg(to_jsonb(m) - 'oid' - 'roleid' - 'member' - 'grantor'
           || jsonb_build_object('rol', m.roleid::regrole::text, 'miembro', m.member::regrole::text,
                                 'otorgante', m.grantor::regrole::text)
         ORDER BY m.roleid::regrole::text, m.member::regrole::text, m.grantor::regrole::text), '[]') AS datos
  FROM pg_auth_members m
),
acl_por_defecto AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'rol', d.defaclrole::regrole::text,
           'esquema', CASE WHEN d.defaclnamespace = 0 THEN NULL ELSE d.defaclnamespace::regnamespace::text END,
           'tipo_objeto', d.defaclobjtype,
           'otorgante', x.grantor::regrole::text,
           'beneficiario', CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
           'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
         ORDER BY d.defaclrole::regrole::text, d.defaclnamespace::regnamespace::text, d.defaclobjtype, CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, x.privilege_type), '[]') AS datos
  FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) x
),
politicas AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'relacion', p.polrelid::regclass::text, 'politica', p.polname, 'comando', p.polcmd,
           'permisiva', p.polpermissive,
           'roles', to_jsonb(ARRAY(SELECT CASE WHEN r = 0 THEN 'PUBLIC' ELSE r::regrole::text END
                                   FROM unnest(p.polroles) r ORDER BY 1)),
           'using', pg_get_expr(p.polqual, p.polrelid), 'with_check', pg_get_expr(p.polwithcheck, p.polrelid),
           'rls_activa', c.relrowsecurity, 'rls_forzada', c.relforcerowsecurity)
         ORDER BY p.polrelid::regclass::text, p.polname), '[]') AS datos
  FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema'
),
privilegios_ventas_caja AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'relacion', o.nombre, 'existe', o.relacion IS NOT NULL,
           'propietario', c.relowner::regrole::text, 'rls_activa', c.relrowsecurity, 'rls_forzada', c.relforcerowsecurity,
           'acl_tabla', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                            'otorgante', x.grantor::regrole::text,
                            'beneficiario', CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
                            'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                          ORDER BY CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, x.privilege_type), '[]')
                         FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x),
           'acl_columnas', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                               'columna', a.attname, 'otorgante', x.grantor::regrole::text,
                               'beneficiario', CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
                               'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                             ORDER BY a.attnum, CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, x.privilege_type), '[]')
                            FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
                            WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped),
           'efectivos_no_superusuario', (
             SELECT coalesce(jsonb_agg(jsonb_build_object('rol', e.rolname, 'privilegios', to_jsonb(e.privs))
                                       ORDER BY e.rolname), '[]')
             FROM (SELECT r.rolname,
                          ARRAY(SELECT pr FROM unnest(string_to_array(
                                  'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' || v.maintenance_privilege, ',')) pr
                                WHERE has_table_privilege(r.oid, c.oid, pr)
                                   OR (pr IN ('SELECT','INSERT','UPDATE','REFERENCES')
                                       AND has_any_column_privilege(r.oid, c.oid, pr))) AS privs
                   FROM pg_roles r CROSS JOIN version v
                   WHERE NOT r.rolsuper AND r.rolname NOT LIKE 'pg\_%') e
             WHERE cardinality(e.privs) > 0))
         ORDER BY o.nombre), '[]') AS datos
  FROM objetos_api o LEFT JOIN pg_class c ON c.oid = o.relacion
),
funciones_productos AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'firma', p.oid::regprocedure::text, 'propietario', p.proowner::regrole::text,
           'security_definer', p.prosecdef, 'volatilidad', p.provolatile, 'config', to_jsonb(p.proconfig),
           'huella', md5(btrim(replace(p.prosrc, E'\r\n', E'\n'), E'\n\r\t ')),
           'acl', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                      'otorgante', x.grantor::regrole::text,
                      'beneficiario', CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
                      'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                    ORDER BY CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END, x.privilege_type), '[]')
                   FROM aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x),
           'ejecutores_no_superusuario', to_jsonb(ARRAY(
             SELECT r.rolname FROM pg_roles r
             WHERE NOT r.rolsuper AND r.rolname NOT LIKE 'pg\_%' AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
             ORDER BY r.rolname)))
         ORDER BY p.oid::regprocedure::text), '[]') AS datos
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname IN ('public', 'product_registration_private', 'sales_private')
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid
                      AND d.deptype = 'e')
),
-- v2 · Todas las funciones de public con sus ejecutores (incluye superusuarios excluidos y PUBLIC aparte).
funciones_public AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'firma', p.oid::regprocedure::text, 'propietario', p.proowner::regrole::text,
           'security_definer', p.prosecdef,
           'execute_public', has_function_privilege('public', p.oid, 'EXECUTE'),
           'ejecutores', to_jsonb(ARRAY(
             SELECT r.rolname FROM pg_roles r
             WHERE NOT r.rolsuper AND r.rolname NOT LIKE 'pg\_%' AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
             ORDER BY r.rolname)))
         ORDER BY p.oid::regprocedure::text), '[]') AS datos
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND NOT EXISTS (SELECT FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid
                      AND d.deptype = 'e')
),
-- v2 · Tablas de public con su estado de RLS.
tablas_public AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'tabla', c.oid::regclass::text, 'propietario', c.relowner::regrole::text,
           'rls_activa', c.relrowsecurity, 'rls_forzada', c.relforcerowsecurity,
           'politicas', (SELECT count(*) FROM pg_policy p WHERE p.polrelid = c.oid))
         ORDER BY c.oid::regclass::text), '[]') AS datos
  FROM pg_class c
  WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r','p')
),
-- v2 · Conteo exacto de filas de Ventas, Líneas y Caja (único dato de negocio: solo el número de filas).
conteos AS (
  SELECT coalesce(jsonb_object_agg(o.nombre,
           CASE WHEN o.relacion IS NULL THEN NULL
                ELSE (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %s', o.relacion),
                                                          false, true, '')))[1]::text::bigint END
           ORDER BY o.nombre), '{}') AS datos
  FROM objetos_api o
),
-- v2 · RPC previstas de Ventas y Caja: existencia y firmas encontradas en public.
rpc_ventas_caja AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'rpc', n.nombre,
           'existe', EXISTS (SELECT FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = n.nombre),
           'firmas', to_jsonb(ARRAY(SELECT p.oid::regprocedure::text FROM pg_proc p
                                    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = n.nombre ORDER BY 1)))
         ORDER BY n.nombre), '[]') AS datos
  FROM unnest(ARRAY['confirm_sale','list_pos_sales','get_pos_sale','get_pos_sales_indicators',
                    'get_active_cash_shift','open_cash_shift','close_cash_shift']) n(nombre)
),
-- v3 · Claves foráneas que referencian Productos, Ventas, Líneas y Caja, con sus acciones.
fks AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object(
           'restriccion', con.conname, 'tabla', con.conrelid::regclass::text,
           'columnas', to_jsonb(ARRAY(SELECT a.attname FROM unnest(con.conkey) WITH ORDINALITY k(attnum, orden)
                                      JOIN pg_attribute a ON a.attrelid = con.conrelid AND a.attnum = k.attnum
                                      ORDER BY k.orden)),
           'tabla_referenciada', con.confrelid::regclass::text,
           'columnas_referenciadas', to_jsonb(ARRAY(SELECT a.attname FROM unnest(con.confkey) WITH ORDINALITY k(attnum, orden)
                                                    JOIN pg_attribute a ON a.attrelid = con.confrelid AND a.attnum = k.attnum
                                                    ORDER BY k.orden)),
           'on_delete', CASE con.confdeltype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
                                             WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END,
           'on_update', CASE con.confupdtype WHEN 'a' THEN 'NO ACTION' WHEN 'r' THEN 'RESTRICT' WHEN 'c' THEN 'CASCADE'
                                             WHEN 'n' THEN 'SET NULL' WHEN 'd' THEN 'SET DEFAULT' END,
           'validada', con.convalidated, 'diferible', con.condeferrable,
           'triggers_activos', (SELECT bool_and(t.tgenabled <> 'D') FROM pg_trigger t WHERE t.tgconstraint = con.oid))
         ORDER BY con.confrelid::regclass::text, con.conrelid::regclass::text, con.conname), '[]') AS datos
  FROM pg_constraint con
  WHERE con.contype = 'f'
    AND con.confrelid IN (SELECT to_regclass(n) FROM unnest(ARRAY['public.products', 'public.sales',
                                                                  'public.sale_items', 'public.cash_register_shifts']) n)
),
-- Antes de un pg_dump con el mismo usuario: tablas de esquemas propios que ese usuario no puede leer.
tablas_volcables AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object('tabla', c.oid::regclass::text, 'propietario', c.relowner::regrole::text,
           'usuario_puede_leer', has_table_privilege(c.oid, 'SELECT'))
         ORDER BY c.oid::regclass::text), '[]') AS datos
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('r','p','S') AND n.nspname IN ('public', 'product_registration_private', 'sales_private')
),
publicaciones AS (
  SELECT coalesce(jsonb_agg(jsonb_build_object('publicacion', pt.pubname, 'tabla', pt.schemaname || '.' || pt.tablename)
                            ORDER BY pt.pubname, pt.schemaname, pt.tablename), '[]') AS datos
  FROM pg_publication_tables pt
  WHERE (pt.schemaname, pt.tablename) IN (('public','sales'), ('public','sale_items'), ('public','cash_register_shifts'))
)
SELECT jsonb_build_object(
  'meta', jsonb_build_object('consulta', 'VENT-21 evidencia-catalogo-original v3', 'version', version(),
                             'server_version_num', current_setting('server_version_num')::int,
                             'base', current_database(), 'usuario', current_user,
                             'propietario_base', (SELECT datdba::regrole::text FROM pg_database
                                                  WHERE datname = current_database()),
                             'acl_base', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                                            'otorgante', x.grantor::regrole::text,
                                            'beneficiario', CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
                                            'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                                          ORDER BY CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END,
                                                   x.privilege_type), '[]')
                                          FROM pg_database d CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) x
                                          WHERE d.datname = current_database()),
                             'fecha', to_char(statement_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
  'bloque_a', (SELECT datos FROM bloque_a),
  'bloque_b', (SELECT datos FROM bloque_b),
  'bloque_c', (SELECT datos FROM bloque_c),
  'bloque_d', (SELECT datos FROM bloque_d),
  'complementaria', (SELECT datos FROM complementaria),
  'esquemas', (SELECT datos FROM esquemas),
  'roles', (SELECT datos FROM roles),
  'membresias', (SELECT datos FROM membresias),
  'acl_por_defecto', (SELECT datos FROM acl_por_defecto),
  'politicas', (SELECT datos FROM politicas),
  'privilegios_ventas_caja', (SELECT datos FROM privilegios_ventas_caja),
  'funciones_productos', (SELECT datos FROM funciones_productos),
  'publicaciones', (SELECT datos FROM publicaciones),
  'tablas_volcables', (SELECT datos FROM tablas_volcables),
  'funciones_public', (SELECT datos FROM funciones_public),
  'tablas_public', (SELECT datos FROM tablas_public),
  'conteos', (SELECT datos FROM conteos),
  'rpc_ventas_caja', (SELECT datos FROM rpc_ventas_caja),
  'fks', (SELECT datos FROM fks)
) AS evidencia_vent21;
