-- VENT-23 · Contención de la edición de service_role. Prerrequisito de permiso-select-editor.sql.
-- En la evidencia v3, service_role tiene EXECUTE sobre update_product y can_update_product (otorgante
-- eagle_product_editor). El ajuste de SELECT del editor exige que ni anon ni service_role puedan ejecutar la
-- RPC de edición o su autorización, y aborta con «Acceso indirecto o ejecución de la RPC fuera del contrato
-- de API» (comprobado sobre la restauración del volcado real). Retira solo esos dos EXECUTE; authenticated
-- y el editor los conservan. En Supabase postgres solo tiene ADMIN sobre el editor: una membresía temporal
-- INHERIT TRUE, SET FALSE hace que el REVOKE actúe como el propietario (otorgante original) y se retira
-- antes del COMMIT, como en VENT-18. GRANTED BY no sirve: en privilegios de objeto solo admite CURRENT_USER.
-- Ejecutar solo con autorización expresa y tras confirmar que ningún consumidor de service_role edita
-- productos (pendiente 2), como postgres, archivo completo. Reversa: contencion-edicion-servicio-reversa.sql.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '30s';
SET LOCAL search_path = pg_catalog, public;
DO $previo$
BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Ejecutar como postgres'; END IF;
  IF NOT has_function_privilege('service_role', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('service_role', 'public.can_update_product()', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role ya no ejecuta la edición: estado distinto de la evidencia';
  END IF;
  IF EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
             AND (inherit_option OR set_option)) THEN
    RAISE EXCEPTION 'Membresía con INHERIT o SET en el editor: estado distinto de la evidencia';
  END IF;
END;
$previo$;
GRANT eagle_product_editor TO CURRENT_USER WITH INHERIT TRUE, SET FALSE GRANTED BY CURRENT_USER;
REVOKE EXECUTE ON FUNCTION public.update_product(text,timestamp without time zone,jsonb), public.can_update_product()
  FROM service_role;
REVOKE eagle_product_editor FROM CURRENT_USER GRANTED BY CURRENT_USER;
DO $verificacion$
BEGIN
  IF has_function_privilege('service_role', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
     OR has_function_privilege('service_role', 'public.can_update_product()', 'EXECUTE') THEN
    RAISE EXCEPTION 'service_role conserva la edición (otro otorgante o membresía)';
  END IF;
  IF NOT has_function_privilege('authenticated', 'public.update_product(text,timestamp without time zone,jsonb)', 'EXECUTE')
     OR NOT has_function_privilege('authenticated', 'public.can_update_product()', 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated perdió la edición';
  END IF;
  IF EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
             AND (inherit_option OR set_option)) THEN
    RAISE EXCEPTION 'Quedó una membresía temporal en el editor';
  END IF;
END;
$verificacion$;
COMMIT;
