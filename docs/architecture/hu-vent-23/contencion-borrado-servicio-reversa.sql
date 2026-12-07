-- VENT-23 · Reversa de contencion-borrado-servicio.sql: devuelve a service_role DELETE y TRUNCATE en
-- products e inventory_movements, con otorgante postgres como en la evidencia v3. Ejecutar después de la
-- reversa de VENT-18 (con VENT-18 aplicado, reabre la ruta que su verificación prohíbe). Como postgres.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
DO $p$ BEGIN IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Ejecutar como postgres'; END IF; END $p$;
GRANT DELETE, TRUNCATE ON public.products, public.inventory_movements TO service_role;
DO $v$
BEGIN
  IF (SELECT string_agg(c.relname, ',' ORDER BY c.relname) FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) x
      WHERE c.oid IN ('public.products'::regclass, 'public.inventory_movements'::regclass)
        AND x.grantee = 'service_role'::regrole AND x.grantor = 'postgres'::regrole
        AND x.privilege_type IN ('DELETE','TRUNCATE')) IS DISTINCT FROM 'inventory_movements,inventory_movements,products,products' THEN
    RAISE EXCEPTION 'No se repuso DELETE y TRUNCATE de service_role';
  END IF;
END $v$;
COMMIT;
