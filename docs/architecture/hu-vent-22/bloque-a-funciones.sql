-- A · Devuelve la definición y los atributos de las tres firmas esperadas.
WITH firmas(orden, firma) AS (
  VALUES
    (1, 'public.update_product(text,timestamp without time zone,jsonb)'),
    (2, 'public.set_product_active(text,timestamp without time zone,boolean)'),
    (3, 'product_registration_private.canonical_gtin(text)')
)
SELECT f.firma,
       p.oid IS NOT NULL AS existe,
       p.proowner::pg_catalog.regrole AS propietario,
       CASE p.prosecdef
         WHEN true THEN 'SECURITY DEFINER'
         WHEN false THEN 'SECURITY INVOKER'
       END AS seguridad,
       CASE p.provolatile
         WHEN 'i' THEN 'IMMUTABLE'
         WHEN 's' THEN 'STABLE'
         WHEN 'v' THEN 'VOLATILE'
       END AS volatilidad,
       p.proisstrict AS estricto,
       ARRAY(
         SELECT c.valor FROM pg_catalog.unnest(p.proconfig) AS c(valor)
         WHERE c.valor LIKE 'search_path=%'
       ) AS search_path_fijo,
       pg_catalog.pg_get_functiondef(p.oid) AS definicion
FROM firmas f
LEFT JOIN pg_catalog.pg_proc p
  ON p.oid = pg_catalog.to_regprocedure(f.firma) AND p.prokind = 'f'
ORDER BY f.orden;
