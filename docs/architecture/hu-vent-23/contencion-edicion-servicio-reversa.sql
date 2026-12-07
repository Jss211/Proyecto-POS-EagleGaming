-- VENT-23 · Reversa de contencion-edicion-servicio.sql: devuelve a service_role EXECUTE sobre update_product
-- y can_update_product, con otorgante eagle_product_editor como en la evidencia v3. Ejecutar después de RP
-- (reversa-permisos-productos.sql): con el SELECT del editor aplicado, reabre la ruta que su ajuste prohíbe.
-- Como postgres. Membresía temporal INHERIT TRUE, SET FALSE retirada antes del COMMIT.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL search_path = pg_catalog, public;
DO $p$ BEGIN IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Ejecutar como postgres'; END IF; END $p$;
GRANT eagle_product_editor TO CURRENT_USER WITH INHERIT TRUE, SET FALSE GRANTED BY CURRENT_USER;
GRANT EXECUTE ON FUNCTION public.update_product(text,timestamp without time zone,jsonb), public.can_update_product()
  TO service_role;
REVOKE eagle_product_editor FROM CURRENT_USER GRANTED BY CURRENT_USER;
DO $v$
BEGIN
  IF (SELECT count(*) FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) x
      WHERE p.oid IN ('public.update_product(text,timestamp without time zone,jsonb)'::regprocedure,
                      'public.can_update_product()'::regprocedure)
        AND x.grantee = 'service_role'::regrole AND x.grantor = 'eagle_product_editor'::regrole
        AND x.privilege_type = 'EXECUTE' AND NOT x.is_grantable) <> 2
     OR EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
                AND (inherit_option OR set_option)) THEN
    RAISE EXCEPTION 'No se repuso el EXECUTE de service_role o quedó una membresía temporal';
  END IF;
END $v$;
COMMIT;
