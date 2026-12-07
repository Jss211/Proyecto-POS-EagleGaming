-- VENT-23 · R0: reversa de Caja (VENT-05), Historial (VENT-09) e Indicadores (VENT-10). PostgreSQL 17.
-- Ejecutar como postgres, completo y en una sola ejecución, ANTES de la reversa de Ventas (R3) y después de
-- R1 y R2 si se aplicaron. Una única transacción: si una comprobación falla, no queda ningún cambio.
-- Admite instalación parcial (Caja sin Historial, Historial sin Indicadores). No toca objetos de Ventas.
-- Se niega si ya hay turnos o solicitudes de venta: entonces se corrige hacia delante. La guardia se evalúa
-- con las tablas ya bloqueadas, para que no pueda entrar un turno ni una solicitud entre la guardia y los DROP.
-- eagle_history_line_sale_idx solo se borra si lo creó el instalador de Historial (marca verificable abajo).
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

LOCK TABLE public.cash_register_shifts, public.sales, public.sale_items IN ACCESS EXCLUSIVE MODE;
DO $bloqueo$
BEGIN
  IF to_regclass('sales_private.requests') IS NOT NULL THEN
    LOCK TABLE sales_private.requests IN ACCESS EXCLUSIVE MODE;
  END IF;
END
$bloqueo$;

DO $guardia$
BEGIN
  IF EXISTS (SELECT FROM public.cash_register_shifts) THEN
    RAISE EXCEPTION 'Caja ya registró turnos: R0 no se aplica, corregir hacia delante';
  END IF;
  IF to_regclass('sales_private.requests') IS NOT NULL THEN
    IF EXISTS (SELECT FROM sales_private.requests) THEN
      RAISE EXCEPTION 'confirm_sale ya registró solicitudes: R0 no se aplica, corregir hacia delante';
    END IF;
  END IF;
END
$guardia$;

-- Los roles técnicos son propietarios de las RPC. En Supabase postgres solo tiene ADMIN sobre ellos: una
-- membresía temporal con INHERIT y sin SET permite DROP OWNED sin cambiar de rol; DROP ROLE la elimina.
DO $roles$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['eagle_sales_reader', 'eagle_cash_writer'] LOOP
    IF to_regrole(r) IS NOT NULL THEN
      EXECUTE format('GRANT %I TO CURRENT_USER WITH INHERIT TRUE, SET FALSE GRANTED BY CURRENT_USER', r);
      EXECUTE format('DROP OWNED BY %I', r);
      EXECUTE format('REVOKE %I FROM CURRENT_USER GRANTED BY CURRENT_USER', r);
      EXECUTE format('DROP ROLE %I', r);
    END IF;
  END LOOP;
END
$roles$;

-- Objetos de postgres creados por los instaladores (no los cubre DROP OWNED de los roles).
DROP FUNCTION IF EXISTS sales_private.history_role();
DROP TRIGGER IF EXISTS eagle_cash_track_sale_request ON sales_private.requests;
DROP FUNCTION IF EXISTS sales_private.cash_request_lock();
DROP FUNCTION IF EXISTS sales_private.cash_actor();
-- instalacion-historial.sql crea eagle_history_line_sale_idx con IF NOT EXISTS: si ya existía, no es suyo.
-- Marca verificable sin tocar el instalador: es una sola transacción, así que el índice que crea comparte
-- xmin en pg_class con eagle_history_date_idx y eagle_history_cashier_date_idx (creados sin IF NOT EXISTS).
-- Si no coincide (índice previo, o REINDEX/ALTER posterior), se conserva y se avisa; la comparación de
-- evidencia posterior lo señalará para revisión.
DO $indice_linea$
DECLARE
  linea xid := (SELECT xmin FROM pg_class WHERE oid = to_regclass('public.eagle_history_line_sale_idx'));
BEGIN
  IF linea IS NULL THEN
    RETURN;
  ELSIF EXISTS (SELECT FROM pg_class WHERE oid IN (to_regclass('public.eagle_history_date_idx'),
                  to_regclass('public.eagle_history_cashier_date_idx')) AND xmin = linea) THEN
    DROP INDEX public.eagle_history_line_sale_idx;
  ELSE
    RAISE WARNING 'eagle_history_line_sale_idx no lo creó el instalador de Historial: se conserva';
  END IF;
END
$indice_linea$;
DROP INDEX IF EXISTS public.eagle_cash_one_open_shift, public.eagle_history_date_idx,
  public.eagle_history_cashier_date_idx;

DO $comprobacion$
BEGIN
  IF to_regrole('eagle_cash_writer') IS NOT NULL OR to_regrole('eagle_sales_reader') IS NOT NULL
    OR EXISTS (SELECT FROM pg_proc WHERE proname IN ('open_cash_shift', 'close_cash_shift', 'get_active_cash_shift',
      'get_sale_request_result', 'list_pos_sales', 'get_pos_sale', 'get_pos_sales_indicators',
      'cash_actor', 'cash_request_lock', 'history_role'))
    OR EXISTS (SELECT FROM pg_policy WHERE polname LIKE 'eagle\_cash\_%' OR polname LIKE 'eagle\_history\_%')
    OR EXISTS (SELECT FROM pg_trigger WHERE tgname = 'eagle_cash_track_sale_request')
    OR EXISTS (SELECT FROM pg_class WHERE relname IN ('eagle_cash_one_open_shift', 'eagle_history_date_idx',
      'eagle_history_cashier_date_idx')) THEN
    RAISE EXCEPTION 'Quedan objetos de Caja, Historial o Indicadores';
  END IF;
END
$comprobacion$;

COMMIT;
