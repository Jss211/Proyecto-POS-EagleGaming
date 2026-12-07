-- Ejecutar después de VENT-20 y de aprobar el cambio en el destino.
BEGIN;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
LOCK TABLE public.products, public.profiles IN SHARE ROW EXCLUSIVE MODE;

DO $editor$
DECLARE
  editor regrole := to_regrole('eagle_product_editor');
  editar regprocedure := to_regprocedure('public.update_product(text,timestamp without time zone,jsonb)');
  autorizar regprocedure := to_regprocedure('public.can_update_product()');
  productos constant regclass := 'public.products'::regclass;
  columnas constant text[] := ARRAY['imageUrl','brand','specs','minStock'];
  regla constant text := '^\(SELECT(public\.)?can_update_product\(\)(AScan_update_product)?\)$';
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_roles r WHERE r.oid = editor
      AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolbypassrls OR rolcreaterole
               OR rolcreatedb OR rolreplication)
  ) OR EXISTS (SELECT FROM pg_auth_members WHERE member = editor)
    OR EXISTS (
      SELECT FROM pg_auth_members WHERE roleid = editor
        AND (member <> current_user::regrole OR inherit_option OR set_option)
    ) THEN
    RAISE EXCEPTION 'Editor con atributos o membresías incompatibles';
  END IF;

  -- Huellas de los cuerpos locales HU-PROD-03 y HU-PROD-02, sin CRLF ni espacios exteriores.
  IF (SELECT count(*) FROM pg_proc p WHERE p.oid IN (editar, autorizar)
      AND p.proowner = editor AND p.prosecdef
      AND p.proconfig = ARRAY['search_path=pg_catalog, pg_temp']
      AND md5(btrim(replace(p.prosrc, E'\r\n', E'\n'), E'\n\r\t ')) =
          CASE WHEN p.oid = editar THEN 'dde9a75a3fe54f43e7fee99209ef69dd'
               ELSE '8a467823031716e73881e29684bc2f19' END) <> 2 THEN
    RAISE EXCEPTION 'La definición de edición o autorización difiere de la variante auditada';
  END IF;

  IF (SELECT count(*) FROM pg_class WHERE oid IN (productos, 'public.profiles'::regclass)
      AND relrowsecurity AND relowner <> editor) <> 2
    OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid = productos AND p.polpermissive
        AND p.polroles = ARRAY[editor::oid] AND p.polcmd IN ('r','w')
        AND regexp_replace(pg_get_expr(p.polqual,p.polrelid), '\s+', '', 'g') ~* regla
        AND (p.polcmd = 'r' OR regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid), '\s+', '', 'g') ~* regla)) <> 2
    OR (SELECT count(*) FROM pg_policy p WHERE p.polrelid = productos AND p.polpermissive
        AND p.polcmd IN ('r','w','*') AND (0 = ANY(p.polroles) OR editor::oid = ANY(p.polroles))) <> 2 THEN
    RAISE EXCEPTION 'RLS de edición incompatible';
  END IF;

  IF NOT has_function_privilege(editor, 'product_registration_private.canonical_gtin(text)', 'EXECUTE')
    OR has_table_privilege(editor, productos, 'SELECT')
    OR has_column_privilege(editor, productos, 'costPrice', 'SELECT')
    OR (SELECT count(*) FROM pg_attribute a WHERE a.attrelid = productos
          AND a.attname = ANY(columnas) AND a.attnum > 0 AND NOT a.attisdropped
          AND has_column_privilege(editor, productos, a.attnum, 'UPDATE')
          AND NOT has_column_privilege(editor, productos, a.attnum, 'SELECT WITH GRANT OPTION')) <> 4 THEN
    RAISE EXCEPTION 'Revisar primero VENT-20 y las ACL de columnas del editor';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles via
    WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
      AND pg_has_role(api.oid, via.oid, 'MEMBER')
      AND (via.oid = editor OR (api.rolname IN ('anon','service_role')
        AND (has_function_privilege(via.oid,editar,'EXECUTE')
             OR has_function_privilege(via.oid,autorizar,'EXECUTE'))))
  ) THEN
    RAISE EXCEPTION 'Acceso indirecto o ejecución de la RPC fuera del contrato de API';
  END IF;

  GRANT SELECT ("imageUrl", brand, specs, "minStock") ON public.products TO eagle_product_editor;

  IF EXISTS (
    SELECT FROM unnest(columnas) c(nombre)
    WHERE NOT has_column_privilege(editor, productos, c.nombre, 'SELECT')
       OR has_column_privilege(editor, productos, c.nombre, 'SELECT WITH GRANT OPTION')
  ) THEN
    RAISE EXCEPTION 'No se pudo verificar el SELECT mínimo del editor';
  END IF;
END;
$editor$;

COMMIT;
