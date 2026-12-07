-- Etapa independiente. Requiere autorización expresa para abrir y cerrar turnos.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

DO $preflight$
BEGIN
  IF (SELECT count(*) FROM pg_proc p
      WHERE p.oid IN (to_regprocedure('public.open_cash_shift(bigint)'),
                      to_regprocedure('public.close_cash_shift(text,bigint)'))
        AND p.proowner = to_regrole('eagle_cash_writer') AND p.prosecdef
        AND p.proconfig = ARRAY['search_path=pg_catalog, pg_temp']) <> 2
    OR NOT EXISTS (
      SELECT FROM pg_class c JOIN pg_index i ON i.indrelid = c.oid
      WHERE c.oid = to_regclass('public.cash_register_shifts') AND c.relrowsecurity
        AND i.indexrelid = to_regclass('public.eagle_cash_one_open_shift')
        AND i.indisunique AND i.indisvalid AND i.indisready AND i.indpred IS NOT NULL
    )
    OR to_regprocedure('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)') IS NULL THEN
    RAISE EXCEPTION 'Instalar y verificar Caja y Ventas antes de autorizar Caja';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles via
    CROSS JOIN (VALUES
      ('public.open_cash_shift(bigint)'::regprocedure),
      ('public.close_cash_shift(text,bigint)'::regprocedure),
      ('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)'::regprocedure)
    ) AS escritura(rpc)
    WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
      AND pg_has_role(api.oid,via.oid,'MEMBER')
      AND has_function_privilege(via.oid,escritura.rpc,'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Existe EXECUTE efectivo o alcanzable de Caja o Ventas antes de la autorización';
  END IF;
END;
$preflight$;

GRANT eagle_cash_writer TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
SET LOCAL ROLE eagle_cash_writer;
GRANT EXECUTE ON FUNCTION public.open_cash_shift(bigint), public.close_cash_shift(text,bigint) TO authenticated;
SET LOCAL ROLE NONE;
REVOKE eagle_cash_writer FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;

DO $postflight$
BEGIN
  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE p.oid IN ('public.open_cash_shift(bigint)'::regprocedure,'public.close_cash_shift(text,bigint)'::regprocedure)
      AND a.grantee <> p.proowner
      AND (a.grantee <> 'authenticated'::regrole OR a.is_grantable)
  ) OR EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles via
    CROSS JOIN (VALUES ('public.open_cash_shift(bigint)'::regprocedure),
                       ('public.close_cash_shift(text,bigint)'::regprocedure)) AS escritura(rpc)
    WHERE api.rolname IN ('anon','service_role') AND pg_has_role(api.oid,via.oid,'MEMBER')
      AND has_function_privilege(via.oid,escritura.rpc,'EXECUTE')
  ) OR has_function_privilege('authenticator','public.open_cash_shift(bigint)','EXECUTE')
    OR has_function_privilege('authenticator','public.close_cash_shift(text,bigint)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.open_cash_shift(bigint)','EXECUTE')
    OR NOT has_function_privilege('authenticated','public.close_cash_shift(text,bigint)','EXECUTE') THEN
    RAISE EXCEPTION 'La autorización de Caja excede el contrato previsto';
  END IF;
END;
$postflight$;

COMMIT;
