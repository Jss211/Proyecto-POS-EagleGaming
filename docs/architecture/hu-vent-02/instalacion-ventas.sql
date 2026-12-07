-- INSTALACIÓN DEFINITIVA. Ejecutar solo tras autorización expresa y respaldo verificado.
-- Revisar plan-despliegue-produccion.md. Requiere el rol administrativo postgres.
-- La RPC se instala sin EXECUTE para clientes; su apertura es un cambio separado.
BEGIN;
SET LOCAL search_path = pg_catalog, public, pg_temp;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';

-- Cierre definitivo de Ventas y Caja. Los ensayos de VENT-02 solo cubren Ventas.
LOCK TABLE public.sales, public.sale_items, public.cash_register_shifts IN ACCESS EXCLUSIVE MODE;

DO $close_sales$
DECLARE
  relation regclass;
  columns text;
  policy record;
  api record;
  preserved_acl jsonb;
  actual_acl jsonb;
  preserved_policies jsonb;
  retirables text[];
  maintenance_privilege text := CASE WHEN current_setting('server_version_num')::integer >= 170000
    THEN ',MAINTAIN' ELSE '' END;
BEGIN
  FOREACH relation IN ARRAY ARRAY[
    'public.sales'::regclass, 'public.sale_items'::regclass, 'public.cash_register_shifts'::regclass
  ] LOOP
    IF NOT EXISTS (SELECT FROM pg_class WHERE oid = relation AND relkind = 'r' AND relrowsecurity) THEN
      RAISE EXCEPTION 'Se requiere una tabla ordinaria con RLS: %', relation;
    END IF;

    -- Criterio de retirada VENT-17: políticas permisivas abiertas solo para authenticated, con comando
    -- ALL, SELECT, INSERT, UPDATE o DELETE, USING true (INSERT no tiene USING) y WITH CHECK nulo o true.
    -- Se calcula una sola vez; cualquier otra política sobre la tabla detiene la instalación más abajo.
    SELECT coalesce(array_agg(p.polname ORDER BY p.polname), '{}') INTO retirables
    FROM pg_policy p WHERE p.polrelid = relation
      AND p.polpermissive AND p.polroles = ARRAY['authenticated'::regrole::oid]
      AND p.polcmd IN ('*','r','a','w','d')
      AND CASE WHEN p.polcmd = 'a' THEN p.polqual IS NULL
               ELSE coalesce(pg_get_expr(p.polqual, p.polrelid), '') = 'true' END
      AND coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true') = 'true';

    -- Fotografiar ACL ajenas al cierre, incluidas las opciones de concesión y sus otorgantes.
    SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.polname), '[]') INTO preserved_policies
    FROM pg_policy p WHERE p.polrelid = relation AND p.polname <> ALL (retirables);

    SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum) INTO columns
    FROM pg_attribute WHERE attrelid = relation AND attnum > 0 AND NOT attisdropped;
    SELECT coalesce(jsonb_agg(to_jsonb(acl) ORDER BY acl.attnum, acl.grantor, acl.grantee, acl.privilege_type), '[]')
      INTO preserved_acl
    FROM (
      SELECT 0 AS attnum, x.* FROM pg_class c
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x WHERE c.oid = relation
      UNION ALL
      SELECT a.attnum, x.* FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
      WHERE a.attrelid = relation AND a.attnum > 0 AND NOT a.attisdropped
    ) acl WHERE acl.grantee NOT IN (0, 'anon'::regrole::oid, 'authenticated'::regrole::oid);

    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM PUBLIC, anon, authenticated RESTRICT', relation);
    EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE %s FROM PUBLIC, anon, authenticated RESTRICT', columns, relation);

    SELECT coalesce(jsonb_agg(to_jsonb(acl) ORDER BY acl.attnum, acl.grantor, acl.grantee, acl.privilege_type), '[]')
      INTO actual_acl
    FROM (
      SELECT 0 AS attnum, x.* FROM pg_class c
      CROSS JOIN LATERAL aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x WHERE c.oid = relation
      UNION ALL
      SELECT a.attnum, x.* FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
      WHERE a.attrelid = relation AND a.attnum > 0 AND NOT a.attisdropped
    ) acl;
    IF actual_acl IS DISTINCT FROM preserved_acl THEN
      RAISE EXCEPTION 'ACL final inesperada sobre %. Queda un grant directo o cambió un grant legítimo', relation;
    END IF;

    FOR policy IN SELECT unnest(retirables) AS polname LOOP
      EXECUTE format('DROP POLICY %I ON %s', policy.polname, relation);
    END LOOP;

    IF preserved_policies IS DISTINCT FROM (
      SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY p.polname), '[]')
      FROM pg_policy p WHERE p.polrelid = relation
    ) OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid = relation) THEN
      RAISE EXCEPTION 'Cambios no previstos en políticas o RLS sobre %', relation;
    END IF;

    IF EXISTS (
      SELECT FROM pg_policy p CROSS JOIN LATERAL unnest(p.polroles) AS target(role_oid)
      WHERE p.polrelid = relation AND p.polpermissive
        AND CASE
          WHEN p.polcmd = 'a' THEN coalesce(pg_get_expr(p.polwithcheck, p.polrelid), 'true') = 'true'
          WHEN p.polcmd IN ('w','*') THEN coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') = 'true'
                        OR coalesce(pg_get_expr(p.polwithcheck, p.polrelid),
                                    pg_get_expr(p.polqual, p.polrelid), 'true') = 'true'
          ELSE coalesce(pg_get_expr(p.polqual, p.polrelid), 'true') = 'true'
        END
        AND (target.role_oid = 0 OR EXISTS (
          SELECT FROM pg_roles a WHERE a.rolname IN ('anon','authenticated','authenticator')
            AND (a.oid = target.role_oid
                 OR (a.rolname <> 'authenticator' AND pg_has_role(a.oid, nullif(target.role_oid, 0), 'MEMBER'))
                 OR pg_has_role(a.oid, nullif(target.role_oid, 0), 'USAGE'))
        ))
    ) THEN
      RAISE EXCEPTION 'Política permisiva abierta adicional sobre %. Revisar antes de continuar', relation;
    END IF;

    -- Solo se admiten las políticas que retira VENT-17. Una política con condición real, para otro rol
    -- o restrictiva requiere revisar su consumidor antes de cerrar la tabla.
    IF EXISTS (SELECT FROM pg_policy p WHERE p.polrelid = relation) THEN
      RAISE EXCEPTION 'Política no prevista sobre %: %. Revisar antes de continuar', relation,
        (SELECT string_agg(format('%I', p.polname), ', ' ORDER BY p.polname) FROM pg_policy p WHERE p.polrelid = relation);
    END IF;

    -- No modificar roles compartidos. Abortar si queda una ruta efectiva o por SET ROLE.
    FOR api IN
      SELECT r.oid, r.rolname, r.rolsuper, r.rolbypassrls
      FROM pg_roles r
      WHERE r.rolname IN ('anon','authenticated','authenticator')
         OR EXISTS (SELECT FROM pg_roles a WHERE a.rolname IN ('anon','authenticated')
                    AND pg_has_role(a.oid, r.oid, 'MEMBER'))
    LOOP
      IF api.rolsuper OR api.rolbypassrls OR
         has_any_column_privilege(api.oid, relation, 'SELECT,INSERT,UPDATE,REFERENCES') OR
         has_table_privilege(api.oid, relation, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' || maintenance_privilege) THEN
        RAISE EXCEPTION 'Privilegio residual de % sobre %. Revisar ACL y membresías', api.rolname, relation;
      END IF;
    END LOOP;
    -- El instalador de Caja exige que tampoco service_role tenga ACL directa.
    IF relation = 'public.cash_register_shifts'::regclass AND EXISTS (
      SELECT FROM pg_roles r WHERE r.rolname = 'service_role' AND (
        has_any_column_privilege(r.oid, relation, 'SELECT,INSERT,UPDATE,REFERENCES') OR
        has_table_privilege(r.oid, relation, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER' || maintenance_privilege)
      )
    ) THEN
      RAISE EXCEPTION 'Caja conserva ACL efectiva de service_role; revisar consumidores antes de instalar';
    END IF;
  END LOOP;

  IF EXISTS (
    WITH RECURSIVE objects(oid) AS (
      VALUES ('public.sales'::regclass::oid), ('public.sale_items'::regclass::oid),
             ('public.cash_register_shifts'::regclass::oid)
      UNION
      SELECT w.ev_class FROM objects o JOIN pg_depend d ON d.refobjid = o.oid
      JOIN pg_rewrite w ON w.oid = d.objid
      WHERE d.classid = 'pg_rewrite'::regclass AND d.refclassid = 'pg_class'::regclass
    )
    SELECT FROM objects o JOIN pg_class c ON c.oid = o.oid CROSS JOIN pg_roles a
    WHERE c.relkind IN ('v','m') AND (
      a.rolname IN ('anon','authenticated','authenticator')
      OR EXISTS (SELECT FROM pg_roles api_role WHERE api_role.rolname IN ('anon','authenticated')
                 AND pg_has_role(api_role.oid, a.oid, 'MEMBER'))
    )
      AND has_schema_privilege(a.oid, c.relnamespace, 'USAGE')
      AND (has_any_column_privilege(a.oid, c.oid, 'SELECT,INSERT,UPDATE')
           OR has_table_privilege(a.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER' || maintenance_privilege))
  ) THEN
    RAISE EXCEPTION 'Existe una vista dependiente accesible para API. Revisar antes de continuar';
  END IF;
END;
$close_sales$;

LOCK TABLE public.profiles, public.products,
           public.inventory_movements IN ACCESS EXCLUSIVE MODE;

DO $preflight$
BEGIN
  IF current_setting('server_version_num')::integer < 160000
     OR NOT EXISTS (SELECT FROM pg_roles WHERE rolname = current_user AND rolcreaterole)
     OR NOT has_schema_privilege(current_user, 'public', 'CREATE WITH GRANT OPTION') THEN
    RAISE EXCEPTION 'Se requiere PostgreSQL 16+, CREATEROLE y CREATE con opción de concesión en public';
  END IF;

  IF current_user <> 'postgres'
     OR to_regprocedure('product_registration_private.session_uid()') IS NULL
     OR NOT EXISTS (
       SELECT FROM pg_proc p
       WHERE p.oid = to_regprocedure('product_registration_private.canonical_gtin(text)')
         AND p.prorettype = 'text'::regtype AND p.provolatile = 'i' AND NOT p.prosecdef
         AND p.proowner = current_user::regrole
         AND has_function_privilege(current_user, p.oid, 'EXECUTE WITH GRANT OPTION')
     )
     OR (SELECT prorettype FROM pg_proc
         WHERE oid = to_regprocedure('product_registration_private.session_uid()')) <> 'uuid'::regtype
     OR EXISTS (
       SELECT FROM pg_class WHERE oid IN ('public.profiles'::regclass, 'public.cash_register_shifts'::regclass,
                                          'public.products'::regclass, 'public.inventory_movements'::regclass)
       AND (relkind <> 'r' OR NOT relrowsecurity)
     ) THEN
    RAISE EXCEPTION 'Se requiere postgres, helpers de sesión y GTIN compatibles, y RLS en las tablas';
  END IF;

  IF EXISTS (
    SELECT FROM (VALUES
      ('sales','id','text'), ('sales','folio','text'), ('sales','cashierId','text'),
      ('sales','shiftId','text'), ('sales','total','numeric(10,2)'), ('sales','amountPaid','numeric(10,2)'),
      ('sales','change','numeric(10,2)'), ('sales','createdAt','timestamp(3) without time zone'),
      ('sale_items','id','text'), ('sale_items','saleId','text'), ('sale_items','productId','text'),
      ('sale_items','quantity','integer'), ('sale_items','unitPrice','numeric(10,2)'),
      ('sale_items','subtotal','numeric(10,2)'), ('profiles','id','text'),
      ('cash_register_shifts','id','text'), ('cash_register_shifts','cashierId','text'),
      ('products','id','text'), ('products','price','numeric(10,2)'), ('products','stock','integer'),
      ('products','isActive','boolean'), ('products','updatedAt','timestamp(3) without time zone'),
      ('inventory_movements','id','text'), ('inventory_movements','productId','text'),
      ('inventory_movements','quantity','integer'), ('inventory_movements','stockBefore','integer'),
      ('inventory_movements','stockAfter','integer'), ('inventory_movements','reason','text'),
      ('inventory_movements','createdAt','timestamp(3) without time zone')
    ) AS expected(relation, column_name, data_type)
    WHERE NOT EXISTS (
      SELECT FROM pg_attribute a WHERE a.attrelid = to_regclass('public.' || expected.relation)
        AND a.attname = expected.column_name AND a.attnum > 0 AND NOT a.attisdropped
        AND a.attgenerated = '' AND a.attidentity = ''
        AND format_type(a.atttypid, a.atttypmod) = expected.data_type
    )
  ) OR EXISTS (
    SELECT FROM (VALUES ('sales','paymentMethod','EFECTIVO'), ('sales','status','COMPLETADA'),
                        ('inventory_movements','type','SALIDA_VENTA'), ('cash_register_shifts','status','ABIERTO'),
                        ('profiles','role','ADMIN'), ('profiles','role','CAJERO')) AS expected(relation, column_name, label)
    WHERE NOT EXISTS (
      SELECT FROM pg_attribute a JOIN pg_enum e ON e.enumtypid = a.atttypid
      WHERE a.attrelid = to_regclass('public.' || expected.relation)
        AND a.attname = expected.column_name AND a.attnum > 0 AND NOT a.attisdropped
        AND a.attgenerated = '' AND a.attidentity = '' AND e.enumlabel = expected.label
    )
  ) THEN
    RAISE EXCEPTION 'Tipos incompatibles con el contrato de ventas; revisar diagnóstico';
  END IF;

  IF EXISTS (
    SELECT FROM (VALUES ('sales','id'), ('sales','folio'), ('sale_items','id'), ('products','id'),
                        ('cash_register_shifts','id'), ('profiles','id'), ('inventory_movements','id'))
      AS expected(relation, column_name)
    WHERE NOT EXISTS (
      SELECT FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = i.indkey[0]
      WHERE i.indrelid = to_regclass('public.' || expected.relation) AND a.attname = expected.column_name
        AND a.attnotnull AND i.indisunique AND i.indisvalid AND i.indisready AND i.indimmediate
        AND i.indnkeyatts = 1 AND i.indpred IS NULL
    )
  ) OR EXISTS (
    SELECT FROM (VALUES ('sales','cashierId','profiles'), ('sales','shiftId','cash_register_shifts'),
                        ('sale_items','saleId','sales'), ('sale_items','productId','products'),
                        ('inventory_movements','productId','products'), ('cash_register_shifts','cashierId','profiles'))
      AS expected(relation, column_name, parent)
    WHERE NOT EXISTS (
      SELECT FROM pg_constraint fk
      JOIN pg_attribute a ON a.attrelid = fk.conrelid AND fk.conkey = ARRAY[a.attnum]
      JOIN pg_attribute b ON b.attrelid = fk.confrelid AND fk.confkey = ARRAY[b.attnum]
      WHERE fk.contype = 'f' AND fk.convalidated
        AND fk.conrelid = to_regclass('public.' || expected.relation) AND a.attname = expected.column_name
        AND fk.confrelid = to_regclass('public.' || expected.parent) AND b.attname = 'id'
    )
  ) THEN
    RAISE EXCEPTION 'Faltan índices únicos o relaciones verificadas para Ventas';
  END IF;

  IF EXISTS (
    SELECT FROM pg_trigger WHERE NOT tgisinternal AND tgenabled <> 'D'
      AND tgrelid IN ('public.sales'::regclass, 'public.sale_items'::regclass,
                      'public.products'::regclass, 'public.inventory_movements'::regclass)
  ) THEN
    RAISE EXCEPTION 'Trigger activo en tabla escrita por la RPC; revisar sus efectos antes de continuar';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles r CROSS JOIN (VALUES ('public.products'::regclass),
      ('public.inventory_movements'::regclass)) AS target(relation)
    WHERE (r.rolname IN ('anon','authenticated','authenticator')
           OR EXISTS (SELECT FROM pg_roles a WHERE a.rolname IN ('anon','authenticated')
                      AND pg_has_role(a.oid, r.oid, 'MEMBER')))
      AND (has_any_column_privilege(r.oid, target.relation, 'INSERT,UPDATE')
           OR has_table_privilege(r.oid, target.relation, 'DELETE,TRUNCATE,TRIGGER'))
  ) THEN
    RAISE EXCEPTION 'Persisten escrituras directas de API hacia Productos o Kardex';
  END IF;
END;
$preflight$;

-- Evitar opciones implícitas de SET o INHERIT configuradas para el creador.
SET LOCAL createrole_self_grant = '';
CREATE ROLE eagle_sale_writer NOLOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS
  NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE SCHEMA sales_private;
REVOKE ALL ON SCHEMA sales_private FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT USAGE ON SCHEMA sales_private, product_registration_private, public TO eagle_sale_writer;
-- Los UPDATE no-HOT del stock pueden reevaluar el índice GTIN.
GRANT EXECUTE ON FUNCTION product_registration_private.session_uid(),
  product_registration_private.canonical_gtin(text) TO eagle_sale_writer;

CREATE TABLE sales_private.requests (
  cashier_id text NOT NULL REFERENCES public.profiles(id),
  request_id uuid NOT NULL,
  payload jsonb NOT NULL,
  receipt jsonb,
  PRIMARY KEY (cashier_id, request_id)
);
ALTER TABLE sales_private.requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON sales_private.requests FROM PUBLIC, anon, authenticated, authenticator, service_role;

-- Las filas históricas quedan con vínculo nulo. Las nuevas salidas de este rol requieren vínculo.
ALTER TABLE public.inventory_movements ADD COLUMN "saleItemId" text;
ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_sale_item_fk FOREIGN KEY ("saleItemId") REFERENCES public.sale_items(id),
  ADD CONSTRAINT inventory_sale_item_unique UNIQUE ("saleItemId"),
  ADD CONSTRAINT inventory_sale_item_type CHECK ("saleItemId" IS NULL OR type = 'SALIDA_VENTA');

GRANT SELECT (id, role) ON public.profiles TO eagle_sale_writer;
GRANT SELECT (id, "cashierId", status), UPDATE (id) ON public.cash_register_shifts TO eagle_sale_writer;
GRANT SELECT (id, price, stock, "isActive", "updatedAt"), UPDATE (stock, "updatedAt") ON public.products TO eagle_sale_writer;
GRANT INSERT (id, folio, "cashierId", "shiftId", total, "amountPaid", change, "paymentMethod", status, "createdAt")
  ON public.sales TO eagle_sale_writer;
GRANT INSERT (id, "saleId", "productId", quantity, "unitPrice", subtotal) ON public.sale_items TO eagle_sale_writer;
GRANT INSERT (id, "productId", type, quantity, "stockBefore", "stockAfter", reason, "createdAt", "saleItemId")
  ON public.inventory_movements TO eagle_sale_writer;
GRANT SELECT (cashier_id, request_id, payload, receipt), INSERT (cashier_id, request_id, payload), UPDATE (receipt)
  ON sales_private.requests TO eagle_sale_writer;

CREATE POLICY eagle_sale_profile ON public.profiles FOR SELECT TO eagle_sale_writer
  USING (id = (SELECT product_registration_private.session_uid())::text);

CREATE FUNCTION sales_private.can_sell()
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (
    SELECT FROM public.profiles
    WHERE id = (SELECT product_registration_private.session_uid())::text AND role IN ('ADMIN','CAJERO')
  );
$$;
REVOKE ALL ON FUNCTION sales_private.can_sell() FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT EXECUTE ON FUNCTION sales_private.can_sell() TO eagle_sale_writer;

CREATE POLICY eagle_sale_shift_read ON public.cash_register_shifts FOR SELECT TO eagle_sale_writer
  USING ((SELECT sales_private.can_sell()) AND "cashierId" = (SELECT product_registration_private.session_uid())::text);
-- El permiso UPDATE de una columna permite adquirir el bloqueo de fila.
-- La política restrictiva impide una actualización efectiva, aun con otra policy permisiva.
CREATE POLICY eagle_sale_shift_lock ON public.cash_register_shifts FOR UPDATE TO eagle_sale_writer
  USING ((SELECT sales_private.can_sell()) AND "cashierId" = (SELECT product_registration_private.session_uid())::text)
  WITH CHECK (false);
CREATE POLICY eagle_sale_shift_no_write ON public.cash_register_shifts AS RESTRICTIVE FOR UPDATE TO eagle_sale_writer
  USING (true) WITH CHECK (false);

CREATE POLICY eagle_sale_products_read ON public.products FOR SELECT TO eagle_sale_writer
  USING ((SELECT sales_private.can_sell()));
CREATE POLICY eagle_sale_products_stock ON public.products FOR UPDATE TO eagle_sale_writer
  USING ((SELECT sales_private.can_sell()))
  WITH CHECK ((SELECT sales_private.can_sell()) AND "isActive" IS TRUE AND stock >= 0);
CREATE POLICY eagle_sale_insert ON public.sales FOR INSERT TO eagle_sale_writer
  WITH CHECK ((SELECT sales_private.can_sell()) AND "cashierId" = (SELECT product_registration_private.session_uid())::text);
CREATE POLICY eagle_sale_item_insert ON public.sale_items FOR INSERT TO eagle_sale_writer
  WITH CHECK ((SELECT sales_private.can_sell()) AND quantity > 0 AND "unitPrice" >= 0 AND subtotal = quantity * "unitPrice");
CREATE POLICY eagle_sale_movement_insert ON public.inventory_movements FOR INSERT TO eagle_sale_writer
  WITH CHECK ((SELECT sales_private.can_sell()) AND type = 'SALIDA_VENTA' AND "saleItemId" IS NOT NULL
              AND quantity > 0 AND "stockAfter" >= 0 AND "stockAfter"::bigint = "stockBefore"::bigint - quantity);
CREATE POLICY eagle_sale_request ON sales_private.requests TO eagle_sale_writer
  USING ((SELECT sales_private.can_sell()) AND cashier_id = (SELECT product_registration_private.session_uid())::text)
  WITH CHECK ((SELECT sales_private.can_sell()) AND cashier_id = (SELECT product_registration_private.session_uid())::text);

-- Decisiones conservadoras del borrador: turno propio abierto, efectivo, descuento cero.
-- Los céntimos enviados son importes esperados o efectivo entregado; el total se recalcula.
CREATE FUNCTION public.confirm_sale(
  p_request_id uuid, p_items jsonb, p_shift_id text, p_discount_cents bigint,
  p_expected_total_cents bigint, p_amount_paid_cents bigint
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp AS $$
DECLARE
  actor text := product_registration_private.session_uid()::text;
  normalized_items jsonb;
  requested jsonb;
  saved_payload jsonb;
  receipt_value jsonb;
  sale_id text;
  folio_value text;
  line_id text;
  item record;
  checked_lines jsonb := '[]'::jsonb;
  receipt_lines jsonb := '[]'::jsonb;
  unit_cents bigint;
  line_cents bigint;
  subtotal_cents bigint := 0;
  total_cents bigint;
  change_cents bigint;
  tax_base_cents bigint;
  tax_rate_bps constant integer := 1800;
  line_count integer := 0;
  stamp timestamp(3) := date_trunc('milliseconds', clock_timestamp() AT TIME ZONE 'UTC');
  max_cents constant bigint := 9999999999;
BEGIN
  IF actor IS NULL OR NOT sales_private.can_sell() THEN
    RAISE EXCEPTION 'SALE_FORBIDDEN' USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR p_shift_id IS NULL OR length(p_shift_id) NOT BETWEEN 1 AND 128
     OR p_discount_cents IS DISTINCT FROM 0
     OR p_expected_total_cents IS NULL OR p_expected_total_cents NOT BETWEEN 0 AND max_cents
     OR p_amount_paid_cents IS NULL OR p_amount_paid_cents NOT BETWEEN 0 AND max_cents
     OR jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'INVALID_SALE_REQUEST' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) NOT BETWEEN 1 AND 100 OR octet_length(p_items::text) > 65536 THEN
    RAISE EXCEPTION 'INVALID_SALE_ITEMS' USING ERRCODE = '22023';
  END IF;

  FOR item IN SELECT value AS line FROM jsonb_array_elements(p_items) LOOP
    IF jsonb_typeof(item.line) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'INVALID_SALE_LINE' USING ERRCODE = '22023';
    END IF;
    IF (item.line - ARRAY['productId','quantity','expectedUnitPriceCents']) <> '{}'::jsonb
       OR jsonb_typeof(item.line -> 'productId') IS DISTINCT FROM 'string'
       OR length(item.line ->> 'productId') NOT BETWEEN 1 AND 128
       OR jsonb_typeof(item.line -> 'quantity') IS DISTINCT FROM 'number'
       OR coalesce(item.line ->> 'quantity', '') !~ '^[1-9][0-9]{0,8}$'
       OR jsonb_typeof(item.line -> 'expectedUnitPriceCents') IS DISTINCT FROM 'number'
       OR coalesce(item.line ->> 'expectedUnitPriceCents', '') !~ '^[0-9]{1,10}$' THEN
      RAISE EXCEPTION 'INVALID_SALE_LINE' USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF (SELECT count(DISTINCT value ->> 'productId') FROM jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) THEN
    RAISE EXCEPTION 'DUPLICATE_PRODUCT' USING ERRCODE = '22023';
  END IF;

  SELECT jsonb_agg(value ORDER BY (value ->> 'productId') COLLATE "C") INTO normalized_items
  FROM jsonb_array_elements(p_items);
  requested := jsonb_build_object('items', normalized_items, 'shiftId', p_shift_id,
    'discountCents', p_discount_cents, 'expectedTotalCents', p_expected_total_cents,
    'amountPaidCents', p_amount_paid_cents, 'paymentMethod', 'EFECTIVO');
  INSERT INTO sales_private.requests (cashier_id, request_id, payload)
  VALUES (actor, p_request_id, requested) ON CONFLICT (cashier_id, request_id) DO NOTHING;
  IF NOT FOUND THEN
    SELECT payload, receipt INTO saved_payload, receipt_value
    FROM sales_private.requests WHERE cashier_id = actor AND request_id = p_request_id;
    IF saved_payload IS DISTINCT FROM requested THEN
      RAISE EXCEPTION 'REQUEST_CONFLICT' USING ERRCODE = '22023';
    END IF;
    IF receipt_value IS NULL THEN
      RAISE EXCEPTION 'REQUEST_INCOMPLETE' USING ERRCODE = '40001';
    END IF;
    RETURN receipt_value;
  END IF;

  PERFORM FROM public.cash_register_shifts
  WHERE id = p_shift_id AND "cashierId" = actor AND status = 'ABIERTO' FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'SHIFT_NOT_OPEN' USING ERRCODE = '22023';
  END IF;

  FOR item IN
    SELECT p.id, p.price, p.stock, p."isActive" AS active,
           (j.line ->> 'quantity')::integer AS quantity,
           (j.line ->> 'expectedUnitPriceCents')::bigint AS expected_price
    FROM jsonb_array_elements(normalized_items) AS j(line)
    JOIN public.products p ON p.id = j.line ->> 'productId'
    ORDER BY p.id COLLATE "C"
    FOR UPDATE OF p
  LOOP
    IF item.active IS DISTINCT FROM true THEN
      RAISE EXCEPTION 'PRODUCT_INACTIVE' USING ERRCODE = '22023';
    END IF;
    IF item.stock IS NULL OR item.stock < item.quantity THEN
      RAISE EXCEPTION 'INSUFFICIENT_STOCK' USING ERRCODE = '22023';
    END IF;
    IF item.price IS NULL OR NOT (item.price BETWEEN 0 AND max_cents::numeric / 100) THEN
      RAISE EXCEPTION 'INVALID_PRODUCT_PRICE' USING ERRCODE = '22023';
    END IF;
    unit_cents := (item.price * 100)::bigint;
    IF unit_cents <> item.expected_price THEN
      RAISE EXCEPTION 'PRICE_CHANGED' USING ERRCODE = '22023';
    END IF;
    IF unit_cents > max_cents / item.quantity THEN
      RAISE EXCEPTION 'TOTAL_OUT_OF_RANGE' USING ERRCODE = '22003';
    END IF;
    line_cents := unit_cents * item.quantity;
    subtotal_cents := subtotal_cents + line_cents;
    IF subtotal_cents > max_cents THEN
      RAISE EXCEPTION 'TOTAL_OUT_OF_RANGE' USING ERRCODE = '22003';
    END IF;
    line_count := line_count + 1;
    checked_lines := checked_lines || jsonb_build_array(jsonb_build_object(
      'productId', item.id, 'quantity', item.quantity, 'stockBefore', item.stock,
      'unitPriceCents', unit_cents, 'subtotalCents', line_cents));
  END LOOP;
  IF line_count <> jsonb_array_length(normalized_items) THEN
    RAISE EXCEPTION 'PRODUCT_NOT_FOUND' USING ERRCODE = '22023';
  END IF;
  total_cents := subtotal_cents - p_discount_cents;
  IF total_cents <> p_expected_total_cents THEN
    RAISE EXCEPTION 'TOTAL_CHANGED' USING ERRCODE = '22023';
  END IF;
  IF p_amount_paid_cents < total_cents THEN
    RAISE EXCEPTION 'INSUFFICIENT_PAYMENT' USING ERRCODE = '22023';
  END IF;
  change_cents := p_amount_paid_cents - total_cents;
  -- Contrato inicial propuesto: todos los productos admitidos son gravados.
  -- El precio publicado es bruto. Redondear la base una vez por venta y
  -- obtener el IGV por diferencia; el impuesto no aumenta el total cobrado.
  tax_base_cents := round(total_cents::numeric * 10000 / (10000 + tax_rate_bps))::bigint;

  sale_id := gen_random_uuid()::text;
  folio_value := 'POS-' || sale_id;
  INSERT INTO public.sales (id, folio, "cashierId", "shiftId", total, "amountPaid", change,
                            "paymentMethod", status, "createdAt")
  VALUES (sale_id, folio_value, actor, p_shift_id, total_cents::numeric / 100,
          p_amount_paid_cents::numeric / 100, change_cents::numeric / 100, 'EFECTIVO', 'COMPLETADA', stamp);

  FOR item IN SELECT * FROM jsonb_to_recordset(checked_lines) AS line(
    "productId" text, quantity integer, "stockBefore" integer, "unitPriceCents" bigint, "subtotalCents" bigint)
  LOOP
    line_id := gen_random_uuid()::text;
    INSERT INTO public.sale_items (id, "saleId", "productId", quantity, "unitPrice", subtotal)
    VALUES (line_id, sale_id, item."productId", item.quantity,
            item."unitPriceCents"::numeric / 100, item."subtotalCents"::numeric / 100);
    receipt_lines := receipt_lines || jsonb_build_array(jsonb_build_object(
      'saleItemId', line_id, 'productId', item."productId", 'quantity', item.quantity,
      'unitPriceCents', item."unitPriceCents", 'subtotalCents', item."subtotalCents"));
    UPDATE public.products
    SET stock = stock - item.quantity,
        "updatedAt" = greatest("updatedAt" + interval '1 millisecond', stamp)
    WHERE id = item."productId" AND stock = item."stockBefore" AND stock >= item.quantity AND "isActive" IS TRUE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'STOCK_WRITE_FAILED' USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.inventory_movements (id, "productId", type, quantity, "stockBefore", "stockAfter",
                                             reason, "createdAt", "saleItemId")
    VALUES (gen_random_uuid()::text, item."productId", 'SALIDA_VENTA', item.quantity, item."stockBefore",
            item."stockBefore" - item.quantity, folio_value, stamp, line_id);
  END LOOP;

  -- Instantánea de la venta interna para reintentos y futuras lecturas por ID.
  receipt_value := jsonb_build_object('id', sale_id, 'folio', folio_value, 'paymentMethod', 'EFECTIVO',
    'createdAt', to_char(stamp, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'items', receipt_lines,
    'tax', jsonb_build_object('inclusive', true, 'rateBasisPoints', tax_rate_bps,
      'baseCents', tax_base_cents, 'igvCents', total_cents - tax_base_cents),
    'subtotalCents', subtotal_cents, 'discountCents', p_discount_cents, 'totalCents', total_cents,
    'amountPaidCents', p_amount_paid_cents, 'changeCents', change_cents);
  UPDATE sales_private.requests SET receipt = receipt_value
  WHERE cashier_id = actor AND request_id = p_request_id AND receipt IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'RECEIPT_WRITE_FAILED' USING ERRCODE = '40001';
  END IF;
  RETURN receipt_value;
END;
$$;

REVOKE ALL ON FUNCTION public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
-- No conceder EXECUTE a clientes durante la instalación.

-- ALTER OWNER exige poder asumir el rol destino y que este pueda crear en public.
-- La membresía temporal pertenece al instalador y se retira completa tras el traspaso.
GRANT eagle_sale_writer TO CURRENT_USER WITH ADMIN FALSE, INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
GRANT CREATE ON SCHEMA public TO eagle_sale_writer;
ALTER FUNCTION public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint) OWNER TO eagle_sale_writer;
REVOKE CREATE ON SCHEMA public FROM eagle_sale_writer RESTRICT;
REVOKE eagle_sale_writer FROM CURRENT_USER GRANTED BY CURRENT_USER RESTRICT;

DO $verify$
DECLARE
  rpc regprocedure := 'public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)'::regprocedure;
BEGIN
  IF NOT EXISTS (
       SELECT FROM pg_proc p JOIN pg_roles r ON r.oid = p.proowner
       WHERE p.oid = rpc AND p.prosecdef AND r.rolname = 'eagle_sale_writer'
         AND NOT (r.rolcanlogin OR r.rolsuper OR r.rolbypassrls OR r.rolinherit OR r.rolcreaterole)
     )
     OR has_schema_privilege('eagle_sale_writer', 'public', 'CREATE')
     OR EXISTS (
       SELECT FROM pg_auth_members m
       WHERE m.roleid = 'eagle_sale_writer'::regrole
         AND (m.set_option OR m.inherit_option OR m.member <> current_user::regrole)
     )
     OR EXISTS (
       SELECT FROM pg_roles r
       WHERE (r.rolname IN ('anon','authenticated','authenticator','service_role')
              OR EXISTS (SELECT FROM pg_roles api WHERE api.rolname IN ('anon','authenticated')
                         AND pg_has_role(api.oid, r.oid, 'SET')))
         AND has_function_privilege(r.oid, rpc, 'EXECUTE')
     )
     OR EXISTS (
       SELECT FROM pg_class c
       WHERE c.oid IN ('public.sales'::regclass, 'public.sale_items'::regclass,
                       'public.products'::regclass, 'public.inventory_movements'::regclass,
                       'public.profiles'::regclass, 'public.cash_register_shifts'::regclass,
                       'sales_private.requests'::regclass)
         AND NOT c.relrowsecurity
     )
     OR EXISTS (SELECT FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','authenticator','service_role')
                 AND (pg_has_role(r.oid, 'eagle_sale_writer', 'MEMBER')
                      OR has_schema_privilege(r.oid, 'sales_private', 'USAGE')
                      OR has_any_column_privilege(r.oid, 'sales_private.requests', 'SELECT,INSERT,UPDATE,REFERENCES')
                      OR has_table_privilege(r.oid, 'sales_private.requests', 'DELETE,TRUNCATE,TRIGGER')))
     OR EXISTS (SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) acl
                WHERE p.oid = rpc AND acl.grantee <> p.proowner AND acl.privilege_type = 'EXECUTE')
     OR NOT has_function_privilege('eagle_sale_writer', 'product_registration_private.canonical_gtin(text)', 'EXECUTE')
     OR has_function_privilege('eagle_sale_writer', 'product_registration_private.canonical_gtin(text)', 'EXECUTE WITH GRANT OPTION')
     OR has_column_privilege('eagle_sale_writer', 'public.products', 'costPrice', 'SELECT')
     OR has_any_column_privilege('eagle_sale_writer', 'public.sales', 'UPDATE')
     OR has_any_column_privilege('eagle_sale_writer', 'public.sale_items', 'UPDATE') THEN
    RAISE EXCEPTION 'Permisos inseguros en la instalación de Ventas';
  END IF;
END;
$verify$;

COMMIT;
