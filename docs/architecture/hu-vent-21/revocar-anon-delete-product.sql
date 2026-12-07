-- VENT-21 · Retirar el EXECUTE de anon sobre public.delete_product(text).
-- Cambio independiente del instalador de Ventas. Ejecutar solo con autorización expresa, como postgres, con
-- el archivo completo en una sesión. Es una única transacción: si una comprobación falla, no queda ningún
-- cambio. Reversa: revocar-anon-delete-product-reversa.sql.
--
-- El EXECUTE de anon procede de las ACL por defecto de public y su otorgante es el propietario de la función
-- (eagle_product_editor). PostgreSQL solo permite revocar a quien concedió, así que la revocación se hace
-- con el rol propietario mediante una membresía temporal, igual que los instaladores. authenticated
-- conserva su EXECUTE: el frontend usa esta RPC y su cuerpo exige un perfil ADMIN.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL createrole_self_grant = '';

DO $previo$
DECLARE
  rutina regprocedure := to_regprocedure('public.delete_product(text)');
BEGIN
  IF rutina IS NULL THEN
    RAISE EXCEPTION 'No existe public.delete_product(text)';
  END IF;
  IF (SELECT proowner FROM pg_proc WHERE oid = rutina) IS DISTINCT FROM to_regrole('eagle_product_editor') THEN
    RAISE EXCEPTION 'delete_product no pertenece a eagle_product_editor; revisar antes de continuar';
  END IF;
  IF NOT has_function_privilege('authenticated', rutina, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated no tiene EXECUTE sobre delete_product; el estado no es el esperado';
  END IF;
END;
$previo$;

-- Concesión del propietario, que es la que producen las ACL por defecto. Una concesión de otro otorgante
-- no se retira aquí: la verificación final la detecta y revierte toda la transacción.
GRANT eagle_product_editor TO CURRENT_USER WITH INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
SET LOCAL ROLE eagle_product_editor;
REVOKE EXECUTE ON FUNCTION public.delete_product(text) FROM anon;
SET LOCAL ROLE NONE;
REVOKE eagle_product_editor FROM CURRENT_USER GRANTED BY CURRENT_USER;

DO $verificacion$
DECLARE
  rutina regprocedure := 'public.delete_product(text)'::regprocedure;
BEGIN
  IF has_function_privilege('anon', rutina, 'EXECUTE') THEN
    RAISE EXCEPTION 'anon conserva EXECUTE sobre delete_product (grant de otro otorgante, PUBLIC o membresía)';
  END IF;
  IF has_function_privilege('public', rutina, 'EXECUTE') THEN
    RAISE EXCEPTION 'PUBLIC tiene EXECUTE sobre delete_product';
  END IF;
  IF NOT has_function_privilege('authenticated', rutina, 'EXECUTE') THEN
    RAISE EXCEPTION 'authenticated perdió EXECUTE sobre delete_product';
  END IF;
  IF EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
             AND member = current_user::regrole AND grantor = current_user::regrole) THEN
    RAISE EXCEPTION 'Quedó la membresía temporal en eagle_product_editor';
  END IF;
END;
$verificacion$;

COMMIT;
