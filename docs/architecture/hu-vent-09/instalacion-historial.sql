-- VENT-09 · Historial. PostgreSQL 17. Después de Caja (VENT-05) y del instalador de Ventas (VENT-02).
-- En el original solo dentro de la ventana VENT-23 (guion-ventana-hoy.md, paso 8b), con autorización expresa y
-- como postgres; ensayado sobre la restauración del volcado real. Reversa: hu-vent-23/reversa-caja-historial.sql.
BEGIN;
-- Los nombres ya van cualificados: search_path solo cierra la resolución a pg_catalog, public y pg_temp al final.
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

DO $$
BEGIN
  IF (SELECT format_type(atttypid, atttypmod) FROM pg_attribute
      WHERE attrelid = 'public.sales'::regclass AND attname = 'createdAt' AND NOT attisdropped)
      IS DISTINCT FROM 'timestamp(3) without time zone'
    OR EXISTS (
      SELECT FROM pg_class
      WHERE oid IN ('public.sales'::regclass, 'public.sale_items'::regclass, 'public.profiles'::regclass,
        'public.products'::regclass, 'sales_private.requests'::regclass) AND NOT relrowsecurity
    ) OR EXISTS (
      SELECT FROM pg_roles r CROSS JOIN (VALUES ('public.sales'), ('public.sale_items'), ('sales_private.requests')) t(rel)
      WHERE rolname IN ('anon', 'authenticated', 'authenticator', 'service_role')
        AND has_any_column_privilege(r.oid, t.rel, 'SELECT')
    ) THEN
    RAISE EXCEPTION 'Revisar el contrato UTC, RLS y acceso directo antes de instalar Historial';
  END IF;
END
$$;

CREATE ROLE eagle_sales_reader NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public, sales_private, product_registration_private TO eagle_sales_reader;
GRANT EXECUTE ON FUNCTION product_registration_private.session_uid() TO eagle_sales_reader;
GRANT SELECT (id, role) ON public.profiles TO eagle_sales_reader;
GRANT SELECT (id, folio, "cashierId", "createdAt", status, "paymentMethod", total, "amountPaid", change)
  ON public.sales TO eagle_sales_reader;
GRANT SELECT (id, "saleId", "productId", quantity, "unitPrice", subtotal) ON public.sale_items TO eagle_sales_reader;
GRANT SELECT (id, name) ON public.products TO eagle_sales_reader;
GRANT SELECT (cashier_id, receipt) ON sales_private.requests TO eagle_sales_reader;

CREATE INDEX eagle_history_date_idx ON public.sales ("createdAt" DESC, id DESC);
CREATE INDEX eagle_history_cashier_date_idx ON public.sales ("cashierId", "createdAt" DESC, id DESC);
CREATE INDEX IF NOT EXISTS eagle_history_line_sale_idx ON public.sale_items ("saleId");

CREATE POLICY eagle_history_profile ON public.profiles FOR SELECT TO eagle_sales_reader
  USING (id = (SELECT product_registration_private.session_uid())::text);

CREATE FUNCTION sales_private.history_role() RETURNS text
LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT role::text FROM public.profiles
  WHERE id = (SELECT product_registration_private.session_uid())::text AND role IN ('ADMIN', 'CAJERO');
$$;
REVOKE ALL ON FUNCTION sales_private.history_role() FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT EXECUTE ON FUNCTION sales_private.history_role() TO eagle_sales_reader;

CREATE POLICY eagle_history_sales ON public.sales FOR SELECT TO eagle_sales_reader
  USING ((SELECT sales_private.history_role()) = 'ADMIN'
    OR ((SELECT sales_private.history_role()) = 'CAJERO' AND "cashierId" = (SELECT product_registration_private.session_uid())::text));
CREATE POLICY eagle_history_items ON public.sale_items FOR SELECT TO eagle_sales_reader
  USING (EXISTS (SELECT FROM public.sales s WHERE s.id = "saleId"));
CREATE POLICY eagle_history_products ON public.products FOR SELECT TO eagle_sales_reader
  USING (EXISTS (SELECT FROM public.sale_items i WHERE i."productId" = products.id));
CREATE POLICY eagle_history_receipts ON sales_private.requests FOR SELECT TO eagle_sales_reader
  USING (receipt IS NOT NULL AND ((SELECT sales_private.history_role()) = 'ADMIN'
    OR ((SELECT sales_private.history_role()) = 'CAJERO' AND cashier_id = (SELECT product_registration_private.session_uid())::text)));

CREATE FUNCTION public.list_pos_sales(
  p_folio text, p_from date, p_until date, p_cashier_id text, p_status text, p_page integer, p_limit integer
) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := product_registration_private.session_uid()::text;
  access_role text := sales_private.history_role();
  from_utc timestamp := p_from::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC';
  until_utc timestamp := p_until::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC';
  result jsonb;
BEGIN
  IF access_role IS NULL OR (access_role <> 'ADMIN' AND p_cashier_id IS NOT NULL) THEN
    RAISE EXCEPTION 'HISTORY_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF length(p_folio) > 128 OR length(p_cashier_id) > 128
    OR (p_status IS NOT NULL AND p_status NOT IN ('COMPLETADA', 'ANULADA'))
    OR (p_from IS NOT NULL AND NOT isfinite(p_from)) OR (p_until IS NOT NULL AND NOT isfinite(p_until))
    OR (p_from IS NOT NULL AND p_until IS NOT NULL AND p_from >= p_until)
    OR p_page IS NULL OR p_page NOT BETWEEN 1 AND 10000 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'HISTORY_INVALID_FILTER' USING ERRCODE = '22023';
  END IF;
  WITH matches AS (
    SELECT id, folio, "cashierId", "createdAt", status, total FROM public.sales
    WHERE (access_role = 'ADMIN' OR "cashierId" = actor)
      AND (p_cashier_id IS NULL OR "cashierId" = p_cashier_id)
      AND (p_folio IS NULL OR starts_with(lower(folio), lower(p_folio)))
      AND (p_status IS NULL OR status::text = p_status)
      AND (from_utc IS NULL OR "createdAt" >= from_utc)
      AND (until_utc IS NULL OR "createdAt" < until_utc)
    ORDER BY "createdAt" DESC, id DESC OFFSET ((p_page - 1) * p_limit) LIMIT (p_limit + 1)
  ), page_rows AS (
    SELECT * FROM matches ORDER BY "createdAt" DESC, id DESC LIMIT p_limit
  )
  SELECT jsonb_build_object('canFilterCashier', access_role = 'ADMIN',
    'hasMore', (SELECT count(*) FROM matches) > p_limit,
    'rows', coalesce(jsonb_agg(jsonb_build_object('id', id, 'folio', folio, 'cashierId', "cashierId",
      'createdAt', to_char("createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'status', status,
      'totalCents', (total * 100)::bigint) ORDER BY "createdAt" DESC, id DESC), '[]'::jsonb))
  INTO result FROM page_rows;
  RETURN result;
END
$$;

CREATE FUNCTION public.get_pos_sale(p_sale_id text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := product_registration_private.session_uid()::text;
  access_role text := sales_private.history_role();
  result jsonb;
BEGIN
  IF access_role IS NULL THEN RAISE EXCEPTION 'HISTORY_FORBIDDEN' USING ERRCODE = '42501'; END IF;
  IF p_sale_id IS NULL OR length(p_sale_id) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'HISTORY_INVALID_ID' USING ERRCODE = '22023';
  END IF;
  SELECT jsonb_build_object('id', s.id, 'folio', s.folio, 'cashierId', s."cashierId",
    'createdAt', to_char(s."createdAt", 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'status', s.status, 'paymentMethod', s."paymentMethod", 'totalCents', (s.total * 100)::bigint,
    'amountPaidCents', (s."amountPaid" * 100)::bigint, 'changeCents', (s.change * 100)::bigint,
    'subtotalCents', lines.subtotal, 'lines', lines.items, 'tax', tax.value)
  INTO result
  FROM public.sales s
  CROSS JOIN LATERAL (
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'productId', i."productId",
      'catalogName', p.name, 'quantity', i.quantity, 'unitPriceCents', (i."unitPrice" * 100)::bigint,
      'subtotalCents', (i.subtotal * 100)::bigint) ORDER BY i.id), '[]'::jsonb) AS items,
      (sum(i.subtotal) * 100)::bigint AS subtotal
    FROM public.sale_items i LEFT JOIN public.products p ON p.id = i."productId" WHERE i."saleId" = s.id
  ) lines
  CROSS JOIN LATERAL (
    -- Solo una instantánea inequívoca y consistente habilita el desglose fiscal.
    SELECT CASE WHEN count(*) = 1 AND bool_and(
      r.receipt @> jsonb_build_object('folio', s.folio, 'paymentMethod', s."paymentMethod",
        'totalCents', (s.total * 100)::bigint, 'subtotalCents', lines.subtotal,
        'amountPaidCents', (s."amountPaid" * 100)::bigint, 'changeCents', (s.change * 100)::bigint)
        AND jsonb_typeof(r.receipt -> 'tax') = 'object'
    ) THEN jsonb_agg(jsonb_build_object('baseCents', r.receipt #> '{tax,baseCents}',
          'igvCents', r.receipt #> '{tax,igvCents}', 'inclusive', r.receipt #> '{tax,inclusive}',
          'rateBasisPoints', r.receipt #> '{tax,rateBasisPoints}')) -> 0 END AS value
    FROM sales_private.requests r
    WHERE r.cashier_id = s."cashierId" AND r.receipt IS NOT NULL AND r.receipt ->> 'id' = s.id
  ) tax
  WHERE s.id = p_sale_id AND (access_role = 'ADMIN' OR s."cashierId" = actor);
  RETURN result;
END
$$;

REVOKE ALL ON FUNCTION public.list_pos_sales(text,date,date,text,text,integer,integer), public.get_pos_sale(text)
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT EXECUTE ON FUNCTION public.list_pos_sales(text,date,date,text,text,integer,integer), public.get_pos_sale(text) TO authenticated;
GRANT eagle_sales_reader TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
GRANT CREATE ON SCHEMA public TO eagle_sales_reader;
ALTER FUNCTION public.list_pos_sales(text,date,date,text,text,integer,integer) OWNER TO eagle_sales_reader;
ALTER FUNCTION public.get_pos_sale(text) OWNER TO eagle_sales_reader;
REVOKE CREATE ON SCHEMA public FROM eagle_sales_reader RESTRICT;
REVOKE eagle_sales_reader FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;
DO $$
BEGIN
  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
    WHERE p.oid IN ('public.list_pos_sales(text,date,date,text,text,integer,integer)'::regprocedure,
      'public.get_pos_sale(text)'::regprocedure) AND acl.grantee NOT IN (p.proowner, 'authenticated'::regrole)
  ) THEN RAISE EXCEPTION 'Permisos adicionales sobre las funciones de Historial'; END IF;
END
$$;
COMMIT;
