-- VENT-23 · Contención del borrado de service_role en Productos y Kardex. Prerrequisito de VENT-18.
-- authenticator puede hacer SET ROLE service_role, y service_role tiene DELETE y TRUNCATE en products e
-- inventory_movements por las ACL por defecto de Supabase. La verificación de VENT-18 lo detecta como
-- privilegio destructivo alcanzable desde la API y aborta (comprobado sobre la restauración del original).
-- Retira solo DELETE y TRUNCATE; service_role conserva SELECT, INSERT y UPDATE.
-- Ejecutar solo con autorización expresa, como postgres, archivo completo. Reversa:
-- contencion-borrado-servicio-reversa.sql. Una única transacción.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;
DO $previo$
BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Ejecutar como postgres'; END IF;
  IF NOT has_table_privilege('service_role', 'public.products', 'DELETE') THEN
    RAISE EXCEPTION 'service_role ya no tiene DELETE en products: estado distinto de la evidencia';
  END IF;
END;
$previo$;
REVOKE DELETE, TRUNCATE ON public.products, public.inventory_movements FROM service_role;
DO $verificacion$
BEGIN
  IF has_table_privilege('service_role', 'public.products', 'DELETE,TRUNCATE')
     OR has_table_privilege('service_role', 'public.inventory_movements', 'DELETE,TRUNCATE') THEN
    RAISE EXCEPTION 'service_role conserva DELETE o TRUNCATE (otro otorgante o membresía)';
  END IF;
  IF NOT has_table_privilege('service_role', 'public.products', 'SELECT,INSERT,UPDATE')
     OR NOT has_table_privilege('service_role', 'public.inventory_movements', 'SELECT,INSERT,UPDATE') THEN
    RAISE EXCEPTION 'service_role perdió lectura o escritura no destructiva';
  END IF;
END;
$verificacion$;
COMMIT;
