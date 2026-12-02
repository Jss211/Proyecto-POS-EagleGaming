-- C · Índices de GTIN y Caja, y relaciones que protegen Productos, Kardex y Ventas.
WITH indices AS (
  SELECT i.indexrelid::pg_catalog.regclass::text AS indice,
         i.indrelid::pg_catalog.regclass::text AS tabla,
         i.indisunique AS unico, i.indisvalid AS valido, i.indisready AS listo, i.indislive AS activo,
         pg_catalog.pg_get_indexdef(i.indexrelid) AS definicion,
         pg_catalog.pg_get_expr(i.indpred, i.indrelid) AS predicado,
         ARRAY(
           SELECT d.refobjid::pg_catalog.regprocedure::text
           FROM pg_catalog.pg_depend d
           WHERE d.classid = 'pg_catalog.pg_class'::pg_catalog.regclass
             AND d.objid = i.indexrelid
             AND d.refclassid = 'pg_catalog.pg_proc'::pg_catalog.regclass
           ORDER BY 1
         ) AS funciones_dependientes,
         pg_catalog.count(*) OVER () AS total_indices
  FROM pg_catalog.pg_index i
  WHERE i.indexrelid = pg_catalog.to_regclass('public.products_canonical_gtin_uidx')
     OR (i.indrelid = pg_catalog.to_regclass('public.cash_register_shifts')
         AND (i.indpred IS NOT NULL OR i.indexrelid = pg_catalog.to_regclass('public.eagle_cash_one_open_shift')))
  ORDER BY 2, 1
  LIMIT 25
), claves AS (
  SELECT c.conrelid::pg_catalog.regclass::text AS tabla, c.conname AS restriccion,
         c.confrelid::pg_catalog.regclass::text AS referenciada,
         pg_catalog.pg_get_constraintdef(c.oid) AS definicion,
         c.convalidated AS validada, c.condeferrable AS diferible,
         ARRAY(SELECT t.tgenabled::text FROM pg_catalog.pg_trigger t
               WHERE t.tgconstraint = c.oid ORDER BY t.oid) AS estado_triggers,
         pg_catalog.count(*) OVER () AS total_fk
  FROM pg_catalog.pg_constraint c
  WHERE c.contype = 'f'
    AND (c.conrelid IN (pg_catalog.to_regclass('public.products'), pg_catalog.to_regclass('public.inventory_movements'),
                       pg_catalog.to_regclass('public.sale_items'), pg_catalog.to_regclass('public.sales'),
                       pg_catalog.to_regclass('public.cash_register_shifts'))
      OR c.confrelid IN (pg_catalog.to_regclass('public.products'), pg_catalog.to_regclass('public.inventory_movements'),
                        pg_catalog.to_regclass('public.sale_items'), pg_catalog.to_regclass('public.sales')))
  ORDER BY 1, 2
  LIMIT 50
)
SELECT pg_catalog.to_regclass('public.products_canonical_gtin_uidx') IS NOT NULL AS existe_indice_gtin,
       EXISTS (
         SELECT FROM pg_catalog.pg_attribute a
         WHERE a.attrelid = pg_catalog.to_regclass('public.inventory_movements')
           AND a.attname = 'saleItemId' AND a.attnum > 0 AND NOT a.attisdropped
       ) AS existe_sale_item_id,
       (SELECT pg_catalog.jsonb_agg(i ORDER BY i.tabla,i.indice) FROM indices i) AS indices,
       (SELECT pg_catalog.jsonb_agg(c ORDER BY c.tabla,c.restriccion) FROM claves c) AS claves_foraneas;
