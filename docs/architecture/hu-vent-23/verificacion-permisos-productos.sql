-- Verificación de los permisos de Productos de la ventana. SOLO LECTURA.
-- Una sola sentencia SELECT, apta para el SQL Editor (que muestra solo el último resultado). En local se
-- ejecuta dentro de BEGIN READ ONLY … ROLLBACK. Lee catálogos y funciones de privilegios; no lee filas.
-- Antes de la ventana (evidencia v3): kardex_gtin, estado_gtin, edicion_gtin, editor_select y
-- edicion_sin_servicio en false; sin_acceso_api en true; gtin_ejecutores {eagle_product_registrar,postgres}.
-- Tras Kardex–GTIN, VENT-19, VENT-20, la contención de edición y el SELECT del editor: todas en true.
WITH
helper AS (SELECT 'product_registration_private.canonical_gtin(text)'::regprocedure AS oid),
api AS (SELECT oid FROM pg_roles WHERE rolname IN ('anon', 'authenticated', 'authenticator', 'service_role')),
tecnicos AS (SELECT oid FROM pg_roles
             WHERE rolname IN ('eagle_inventory_entry', 'eagle_product_status', 'eagle_product_editor'))
SELECT
  has_function_privilege('eagle_inventory_entry', h.oid, 'EXECUTE')
    AND NOT has_function_privilege('eagle_inventory_entry', h.oid, 'EXECUTE WITH GRANT OPTION') AS kardex_gtin,
  has_function_privilege('eagle_product_status', h.oid, 'EXECUTE')
    AND NOT has_function_privilege('eagle_product_status', h.oid, 'EXECUTE WITH GRANT OPTION') AS estado_gtin,
  has_function_privilege('eagle_product_editor', h.oid, 'EXECUTE')
    AND NOT has_function_privilege('eagle_product_editor', h.oid, 'EXECUTE WITH GRANT OPTION') AS edicion_gtin,
  (SELECT bool_and(has_column_privilege('eagle_product_editor', 'public.products', c, 'SELECT')
          AND NOT has_column_privilege('eagle_product_editor', 'public.products', c, 'SELECT WITH GRANT OPTION'))
     FROM unnest(ARRAY['imageUrl', 'brand', 'specs', 'minStock']) c)
    AND NOT has_column_privilege('eagle_product_editor', 'public.products', 'costPrice', 'SELECT')
    AND NOT has_table_privilege('eagle_product_editor', 'public.products', 'SELECT') AS editor_select,
  NOT EXISTS (
    SELECT FROM api a
    WHERE has_function_privilege(a.oid, h.oid, 'EXECUTE')
       OR EXISTS (SELECT FROM tecnicos t WHERE pg_has_role(a.oid, t.oid, 'MEMBER'))
  ) AS sin_acceso_api,
  NOT has_function_privilege('service_role', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
    AND NOT has_function_privilege('service_role', 'public.can_update_product()', 'EXECUTE')
    AND has_function_privilege('authenticated', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
    AS edicion_sin_servicio,
  (SELECT array_agg(a.grantee::regrole::text ORDER BY a.grantee::regrole::text)
     FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a WHERE p.oid = h.oid) AS gtin_ejecutores
FROM helper h;
