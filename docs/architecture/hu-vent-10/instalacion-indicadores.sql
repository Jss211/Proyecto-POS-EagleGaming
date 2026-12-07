-- VENT-10 · Indicadores. PostgreSQL 17. Después de Historial (VENT-09), que crea eagle_sales_reader.
-- En el original solo dentro de la ventana VENT-23 (guion-ventana-hoy.md, paso 8b), con autorización expresa y
-- como postgres; ensayado sobre la restauración del volcado real. Reversa: hu-vent-23/reversa-caja-historial.sql.
BEGIN;
-- Los nombres ya van cualificados: search_path solo cierra la resolución a pg_catalog, public y pg_temp al final.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

CREATE FUNCTION public.get_pos_sales_indicators(p_from date, p_until date, p_bucket text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := product_registration_private.session_uid()::text;
  access_role text := sales_private.history_role();
  from_utc timestamp;
  until_utc timestamp;
  previous_utc timestamp;
  stride interval;
  result jsonb;
BEGIN
  IF access_role IS NULL THEN RAISE EXCEPTION 'INDICATORS_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_from IS NULL OR p_until IS NULL OR NOT isfinite(p_from) OR NOT isfinite(p_until)
    OR p_from < DATE '1900-01-01' OR p_until > DATE '9999-12-31'
    OR p_from >= p_until OR p_until - p_from > 3660 OR p_bucket IS NULL
    OR p_bucket NOT IN ('day','month','year') OR (p_bucket = 'day' AND p_until - p_from > 31) THEN
    RAISE EXCEPTION 'INDICATORS_INVALID_RANGE' USING ERRCODE = '22023';
  END IF;
  stride := CASE p_bucket WHEN 'day' THEN interval '1 day' WHEN 'month' THEN interval '1 month' ELSE interval '1 year' END;
  from_utc := p_from::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC';
  until_utc := p_until::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC';
  previous_utc := (CASE WHEN p_bucket = 'day' THEN (p_from - (p_until - p_from))::timestamp
    ELSE p_from::timestamp - age(p_until::timestamp, p_from::timestamp) END)
    AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC';

  WITH current_sales AS MATERIALIZED (
    SELECT id, folio, "createdAt", "cashierId", status, "paymentMethod", total FROM public.sales
    WHERE "createdAt" >= from_utc AND "createdAt" < until_utc AND (access_role = 'ADMIN' OR "cashierId" = actor)
  ), confirmed AS MATERIALIZED (
    SELECT * FROM current_sales WHERE status = 'COMPLETADA'
  ), totals AS (
    SELECT count(*) AS count, coalesce(sum(total * 100), 0) AS revenue FROM confirmed
  ), previous AS (
    SELECT coalesce(sum(total * 100), 0) AS revenue FROM public.sales
    WHERE status = 'COMPLETADA' AND "createdAt" >= previous_utc AND "createdAt" < from_utc
      AND (access_role = 'ADMIN' OR "cashierId" = actor)
  ), products AS (
    SELECT i."productId" AS id, sum(i.quantity) AS units, sum(i.subtotal * 100) AS revenue
    FROM public.sale_items i JOIN confirmed c ON c.id = i."saleId" GROUP BY i."productId"
  ), product_ranking AS (
    SELECT products.*, p.name FROM products LEFT JOIN public.products p ON p.id = products.id
    ORDER BY units DESC, products.id LIMIT 5
  ), payments AS (
    SELECT "paymentMethod" AS method, count(*) AS count FROM confirmed GROUP BY "paymentMethod"
  ), grouped AS (
    SELECT date_trunc(p_bucket, ("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima') AS bucket,
      sum(total * 100) AS revenue FROM confirmed GROUP BY 1
  ), series AS (
    SELECT bucket::date AS start, least((bucket + stride)::date, p_until) - 1 AS "end",
      coalesce(grouped.revenue, 0) AS revenue
    FROM generate_series(date_trunc(p_bucket, p_from::timestamp), (p_until - 1)::timestamp, stride) AS b(bucket)
    LEFT JOIN grouped USING (bucket)
  ), recent AS (
    SELECT id, folio, "createdAt", "cashierId", "paymentMethod", total FROM confirmed ORDER BY "createdAt" DESC, id DESC LIMIT 10
  )
  SELECT jsonb_build_object(
    'revenueCents', totals.revenue, 'transactions', totals.count, 'previousRevenueCents', previous.revenue,
    'ticketCents', CASE WHEN totals.count > 0 THEN round(totals.revenue / totals.count) END,
    'units', (SELECT coalesce(sum(units), 0) FROM products),
    'cancelled', (SELECT count(*) FROM current_sales WHERE status = 'ANULADA'),
    'buckets', (SELECT jsonb_agg(jsonb_build_object('start', greatest(start, p_from), 'end', "end", 'amountCents', revenue)
      ORDER BY start) FROM series),
    'topProducts', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', coalesce(name, id), 'units', units,
      'revenueCents', revenue) ORDER BY units DESC, id) FROM product_ranking), '[]'::jsonb),
    'payments', coalesce((SELECT jsonb_agg(jsonb_build_object('method', method, 'count', count) ORDER BY method) FROM payments), '[]'::jsonb),
    'recent', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'folio', folio, 'cashierId', "cashierId",
      'createdAt', to_char("createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'method', "paymentMethod",
      'totalCents', total * 100) ORDER BY "createdAt" DESC, id DESC) FROM recent), '[]'::jsonb)
  ) INTO result FROM totals CROSS JOIN previous;
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION public.get_pos_sales_indicators(date,date,text) FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT EXECUTE ON FUNCTION public.get_pos_sales_indicators(date,date,text) TO authenticated;
GRANT eagle_sales_reader TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
GRANT CREATE ON SCHEMA public TO eagle_sales_reader;
ALTER FUNCTION public.get_pos_sales_indicators(date,date,text) OWNER TO eagle_sales_reader;
REVOKE CREATE ON SCHEMA public FROM eagle_sales_reader RESTRICT;
REVOKE eagle_sales_reader FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    WHERE p.oid = 'public.get_pos_sales_indicators(date,date,text)'::regprocedure
      AND acl.grantee NOT IN (p.proowner, 'authenticated'::regrole)
  ) THEN RAISE EXCEPTION 'Permisos adicionales sobre los indicadores'; END IF;
END
$$;
COMMIT;
