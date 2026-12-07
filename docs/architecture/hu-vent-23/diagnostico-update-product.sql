-- Consulta de catálogo para revisión humana. Devuelve las definiciones como texto.
WITH firmas(orden, firma) AS (
  VALUES
    (1, 'public.update_product(text,timestamp without time zone,jsonb)'),
    (2, 'public.can_update_product()')
)
SELECT f.firma, p.oid IS NOT NULL AS existe,
       p.proowner::pg_catalog.regrole AS propietario,
       p.prosecdef AS security_definer, p.proconfig AS configuracion,
       pg_catalog.pg_get_functiondef(p.oid) AS definicion
FROM firmas f
LEFT JOIN pg_catalog.pg_proc p
  ON p.oid = pg_catalog.to_regprocedure(f.firma) AND p.prokind = 'f'
ORDER BY f.orden;
