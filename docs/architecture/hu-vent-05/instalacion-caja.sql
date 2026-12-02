-- PostgreSQL 17. Instalar después de HU-VENT-02 con el propietario del esquema.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

DO $$
BEGIN
  IF current_setting('server_version_num')::int < 170000
    OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname = current_user AND rolcreaterole)
    OR to_regprocedure('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)') IS NULL
    OR EXISTS (
      SELECT FROM (VALUES ('public.profiles'), ('public.sales'), ('public.cash_register_shifts'),
        ('sales_private.requests')) AS target(name)
      LEFT JOIN pg_class c ON c.oid = to_regclass(target.name)
      WHERE c.oid IS NULL OR c.relkind <> 'r' OR NOT c.relrowsecurity
    ) OR EXISTS (
      SELECT FROM (VALUES ('id','text'), ('cashierId','text'), ('initialAmount','numeric(10,2)'),
        ('expectedAmount','numeric(10,2)'), ('finalAmount','numeric(10,2)'), ('difference','numeric(10,2)'),
        ('openedAt','timestamp(3) without time zone'), ('closedAt','timestamp(3) without time zone')) AS expected(name, type)
      WHERE NOT EXISTS (
        SELECT FROM pg_attribute a WHERE a.attrelid = to_regclass('public.cash_register_shifts')
          AND a.attname = expected.name AND NOT a.attisdropped AND format_type(a.atttypid, a.atttypmod) = expected.type
      )
    ) OR EXISTS (
      SELECT FROM (VALUES ('ABIERTO'), ('CERRADO')) AS expected(label)
      WHERE NOT EXISTS (
        SELECT FROM pg_attribute a JOIN pg_enum e ON e.enumtypid = a.atttypid
        WHERE a.attrelid = to_regclass('public.cash_register_shifts') AND a.attname = 'status'
          AND NOT a.attisdropped AND e.enumlabel = expected.label
      )
    ) OR EXISTS (
      SELECT FROM pg_roles r CROSS JOIN (VALUES ('public.cash_register_shifts'), ('sales_private.requests')) AS target(name)
      WHERE r.rolname IN ('anon','authenticated','authenticator','service_role')
        AND (has_any_column_privilege(r.oid, target.name, 'SELECT,INSERT,UPDATE,REFERENCES')
          OR has_table_privilege(r.oid, target.name, 'DELETE,TRUNCATE,TRIGGER'))
    ) THEN
    RAISE EXCEPTION 'Revisar predecesores, RLS y permisos directos de Caja antes de instalar';
  END IF;
END
$$;

-- Un duplicado histórico aborta la instalación; no se cierra ningún turno aquí.
LOCK TABLE public.cash_register_shifts IN SHARE MODE;
DO $duplicate_open_shift$
BEGIN
  IF EXISTS (
    SELECT FROM public.cash_register_shifts
    WHERE status = 'ABIERTO'
    GROUP BY "cashierId" HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'eagle_cash_one_open_shift: existen turnos abiertos duplicados'
      USING ERRCODE = '23505';
  END IF;
END
$duplicate_open_shift$;
CREATE UNIQUE INDEX eagle_cash_one_open_shift
  ON public.cash_register_shifts ("cashierId") WHERE status = 'ABIERTO';

CREATE ROLE eagle_cash_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public, sales_private, product_registration_private TO eagle_cash_writer;
GRANT EXECUTE ON FUNCTION product_registration_private.session_uid() TO eagle_cash_writer;
GRANT SELECT (id, role) ON public.profiles TO eagle_cash_writer;
GRANT SELECT (id, "cashierId", status, "initialAmount", "openedAt"),
  INSERT (id, "cashierId", status, "initialAmount", "openedAt"),
  UPDATE (status, "finalAmount", "expectedAmount", difference, "closedAt")
  ON public.cash_register_shifts TO eagle_cash_writer;
GRANT SELECT ("shiftId", "cashierId", total, status, "paymentMethod") ON public.sales TO eagle_cash_writer;
GRANT SELECT (cashier_id, request_id, receipt) ON sales_private.requests TO eagle_cash_writer;

CREATE POLICY eagle_cash_own_profile ON public.profiles FOR SELECT TO eagle_cash_writer
  USING (id = (SELECT product_registration_private.session_uid())::text);
CREATE POLICY eagle_cash_shift_read ON public.cash_register_shifts FOR SELECT TO eagle_cash_writer
  USING ("cashierId" = (SELECT product_registration_private.session_uid())::text);
CREATE POLICY eagle_cash_shift_open ON public.cash_register_shifts FOR INSERT TO eagle_cash_writer
  WITH CHECK ("cashierId" = (SELECT product_registration_private.session_uid())::text AND status = 'ABIERTO');
CREATE POLICY eagle_cash_shift_close ON public.cash_register_shifts FOR UPDATE TO eagle_cash_writer
  USING ("cashierId" = (SELECT product_registration_private.session_uid())::text AND status = 'ABIERTO')
  WITH CHECK ("cashierId" = (SELECT product_registration_private.session_uid())::text AND status = 'CERRADO');
CREATE POLICY eagle_cash_confirmed_sales ON public.sales FOR SELECT TO eagle_cash_writer
  USING ("cashierId" = (SELECT product_registration_private.session_uid())::text
    AND status = 'COMPLETADA' AND "paymentMethod" = 'EFECTIVO');
CREATE POLICY eagle_cash_own_receipts ON sales_private.requests FOR SELECT TO eagle_cash_writer
  USING (cashier_id = (SELECT product_registration_private.session_uid())::text);

CREATE FUNCTION sales_private.cash_actor() RETURNS text
LANGUAGE plpgsql STABLE SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := product_registration_private.session_uid()::text;
BEGIN
  IF actor IS NULL OR NOT EXISTS (SELECT FROM public.profiles WHERE id = actor AND role IN ('ADMIN','CAJERO')) THEN
    RAISE EXCEPTION 'CASH_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  RETURN actor;
END
$$;

-- Un lock por actor/UUID permite clasificar una reserva aún invisible por MVCC.
-- Una colisión del hash solo causa un INCIERTO conservador.
CREATE FUNCTION sales_private.cash_request_lock() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('eagle.sale:' || NEW.cashier_id || ':' || NEW.request_id::text, 0));
  RETURN NEW;
END
$$;
CREATE TRIGGER eagle_cash_track_sale_request BEFORE INSERT ON sales_private.requests
  FOR EACH ROW EXECUTE FUNCTION sales_private.cash_request_lock();

CREATE FUNCTION public.open_cash_shift(p_initial_cents bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := sales_private.cash_actor();
  shift_id text := gen_random_uuid()::text;
  stamp timestamp(3) := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
BEGIN
  IF p_initial_cents IS NULL OR p_initial_cents NOT BETWEEN 0 AND 9999999999 THEN
    RAISE EXCEPTION 'CASH_INVALID_AMOUNT' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.cash_register_shifts (id, "cashierId", status, "initialAmount", "openedAt")
    VALUES (shift_id, actor, 'ABIERTO', p_initial_cents::numeric / 100, stamp)
    ON CONFLICT ("cashierId") WHERE status = 'ABIERTO' DO NOTHING;
  IF NOT FOUND THEN RAISE EXCEPTION 'CASH_ALREADY_OPEN' USING ERRCODE = '23505'; END IF;
  RETURN jsonb_build_object('id', shift_id, 'cashierId', actor, 'status', 'ABIERTO',
    'openedAt', to_char(stamp, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'initialCents', p_initial_cents);
END
$$;

CREATE FUNCTION public.get_active_cash_shift() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := sales_private.cash_actor(); result jsonb;
BEGIN
  SELECT jsonb_build_object('id', id, 'cashierId', actor, 'status', 'ABIERTO',
    'openedAt', to_char("openedAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'initialCents', ("initialAmount" * 100)::bigint)
  INTO result FROM public.cash_register_shifts WHERE "cashierId" = actor AND status = 'ABIERTO';
  RETURN result;
END
$$;

CREATE FUNCTION public.close_cash_shift(p_shift_id text, p_counted_cents bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := sales_private.cash_actor();
  initial numeric;
  opened timestamp(3);
  expected numeric;
  difference_cents bigint;
  stamp timestamp(3);
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'CASH_READ_COMMITTED_REQUIRED' USING ERRCODE = '25001';
  END IF;
  IF p_shift_id IS NULL OR length(p_shift_id) NOT BETWEEN 1 AND 128
    OR p_counted_cents IS NULL OR p_counted_cents NOT BETWEEN 0 AND 9999999999 THEN
    RAISE EXCEPTION 'CASH_INVALID_CLOSE' USING ERRCODE = '22023';
  END IF;
  SELECT "initialAmount", "openedAt" INTO initial, opened FROM public.cash_register_shifts
    WHERE id = p_shift_id AND "cashierId" = actor AND status = 'ABIERTO' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'CASH_NOT_OPEN' USING ERRCODE = '22023'; END IF;

  -- Sentencia posterior al bloqueo: ve ventas que confirmaron mientras esperaba.
  SELECT (initial + coalesce(sum(total), 0)) * 100 INTO expected FROM public.sales
    WHERE "shiftId" = p_shift_id AND "cashierId" = actor AND status = 'COMPLETADA' AND "paymentMethod" = 'EFECTIVO';
  IF expected IS NULL OR expected NOT BETWEEN 0 AND 9999999999 THEN
    RAISE EXCEPTION 'CASH_EXPECTED_OUT_OF_RANGE' USING ERRCODE = '22003';
  END IF;
  difference_cents := p_counted_cents - expected::bigint;
  stamp := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
  IF opened IS NULL OR stamp < opened THEN
    RAISE EXCEPTION 'CASH_INVALID_OPENED_AT' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cash_register_shifts
    SET status = 'CERRADO', "expectedAmount" = expected / 100, "finalAmount" = p_counted_cents::numeric / 100,
      difference = difference_cents::numeric / 100, "closedAt" = stamp
    WHERE id = p_shift_id AND "cashierId" = actor AND status = 'ABIERTO';
  IF NOT FOUND THEN RAISE EXCEPTION 'CASH_NOT_OPEN' USING ERRCODE = '22023'; END IF;
  RETURN jsonb_build_object('id', p_shift_id, 'cashierId', actor, 'status', 'CERRADO',
    'closedAt', to_char(stamp, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'expectedCents', expected::bigint, 'countedCents', p_counted_cents, 'differenceCents', difference_cents);
END
$$;

CREATE FUNCTION public.get_sale_request_result(p_request_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE actor text := sales_private.cash_actor(); result jsonb;
BEGIN
  IF p_request_id IS NULL THEN RAISE EXCEPTION 'CASH_INVALID_REQUEST' USING ERRCODE = '22023'; END IF;
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'CASH_READ_COMMITTED_REQUIRED' USING ERRCODE = '25001';
  END IF;
  IF NOT pg_try_advisory_xact_lock(hashtextextended('eagle.sale:' || actor || ':' || p_request_id::text, 0)) THEN
    RETURN jsonb_build_object('status', 'INCIERTO', 'retryAllowed', false);
  END IF;
  SELECT receipt INTO result FROM sales_private.requests WHERE cashier_id = actor AND request_id = p_request_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'INEXISTENTE', 'retryAllowed', false); END IF;
  IF result IS NULL THEN RETURN jsonb_build_object('status', 'INCIERTO', 'retryAllowed', false); END IF;
  RETURN jsonb_build_object('status', 'CONFIRMADO', 'retryAllowed', false, 'receipt', result);
END
$$;

REVOKE ALL ON FUNCTION sales_private.cash_request_lock(), sales_private.cash_actor(),
  public.open_cash_shift(bigint), public.get_active_cash_shift(), public.close_cash_shift(text,bigint),
  public.get_sale_request_result(uuid) FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT EXECUTE ON FUNCTION sales_private.cash_actor() TO eagle_cash_writer;
GRANT EXECUTE ON FUNCTION public.get_active_cash_shift(), public.get_sale_request_result(uuid) TO authenticated;

GRANT eagle_cash_writer TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
GRANT CREATE ON SCHEMA public TO eagle_cash_writer;
ALTER FUNCTION public.open_cash_shift(bigint) OWNER TO eagle_cash_writer;
ALTER FUNCTION public.get_active_cash_shift() OWNER TO eagle_cash_writer;
ALTER FUNCTION public.close_cash_shift(text,bigint) OWNER TO eagle_cash_writer;
ALTER FUNCTION public.get_sale_request_result(uuid) OWNER TO eagle_cash_writer;
REVOKE CREATE ON SCHEMA public FROM eagle_cash_writer RESTRICT;
REVOKE eagle_cash_writer FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;

DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    WHERE p.oid IN ('public.open_cash_shift(bigint)'::regprocedure, 'public.get_active_cash_shift()'::regprocedure,
      'public.close_cash_shift(text,bigint)'::regprocedure, 'public.get_sale_request_result(uuid)'::regprocedure)
      AND acl.grantee NOT IN (p.proowner, 'authenticated'::regrole)
  ) THEN
    RAISE EXCEPTION 'Hay permisos de ejecución adicionales sobre las funciones de Caja';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles api CROSS JOIN pg_roles via
    CROSS JOIN (VALUES
      ('public.open_cash_shift(bigint)'::regprocedure),
      ('public.close_cash_shift(text,bigint)'::regprocedure),
      ('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)'::regprocedure)
    ) AS escritura(rpc)
    WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
      AND pg_has_role(api.oid, via.oid, 'MEMBER')
      AND has_function_privilege(via.oid, escritura.rpc, 'EXECUTE')
  ) THEN
    RAISE EXCEPTION 'Una escritura de Caja o Ventas conserva EXECUTE efectivo o alcanzable desde la API';
  END IF;
END
$$;

COMMIT;
