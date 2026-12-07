-- VENT-21 · Reversa de revocar-anon-delete-product.sql: devolver a anon el EXECUTE sobre
-- public.delete_product(text), con el mismo otorgante que tenía (el propietario, eagle_product_editor).
-- Reabre una superficie innecesaria: ejecutar solo si la revocación causó un fallo comprobado y con
-- autorización expresa. Como postgres, archivo completo, una única transacción.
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
END;
$previo$;

GRANT eagle_product_editor TO CURRENT_USER WITH INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
SET LOCAL ROLE eagle_product_editor;
GRANT EXECUTE ON FUNCTION public.delete_product(text) TO anon;
SET LOCAL ROLE NONE;
REVOKE eagle_product_editor FROM CURRENT_USER GRANTED BY CURRENT_USER;

DO $verificacion$
DECLARE
  rutina regprocedure := 'public.delete_product(text)'::regprocedure;
BEGIN
  IF NOT EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
    WHERE p.oid = rutina AND x.grantee = 'anon'::regrole AND x.grantor = p.proowner
      AND x.privilege_type = 'EXECUTE' AND NOT x.is_grantable
  ) THEN
    RAISE EXCEPTION 'anon no recuperó el EXECUTE concedido por el propietario';
  END IF;
  IF EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
             AND member = current_user::regrole AND grantor = current_user::regrole) THEN
    RAISE EXCEPTION 'Quedó la membresía temporal en eagle_product_editor';
  END IF;
END;
$verificacion$;

COMMIT;
