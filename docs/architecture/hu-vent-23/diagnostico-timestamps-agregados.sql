-- Ejecutar solo con autorización de lectura de datos, tras confirmar los tipos.
-- Sustituir la fecha de ejemplo por una medianoche de Lima con evidencia independiente.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '20s';
SET LOCAL lock_timeout = '2s';
SET LOCAL row_security = off;
SET LOCAL TimeZone = 'UTC';

WITH fecha(dia_lima) AS (VALUES (DATE '2026-11-17')),
compatibilidad AS (
  SELECT count(*) = 3 AS tipos_compatibles
  FROM pg_attribute a
  WHERE NOT a.attisdropped
    AND format_type(a.atttypid,a.atttypmod) = 'timestamp(3) without time zone'
    AND ((a.attrelid = to_regclass('public.sales') AND a.attname = 'createdAt')
      OR (a.attrelid = to_regclass('public.cash_register_shifts') AND a.attname IN ('openedAt','closedAt')))
), limites AS (
  SELECT f.dia_lima, c.tipos_compatibles, v.hipotesis, v.mediana
  FROM fecha f CROSS JOIN compatibilidad c
  CROSS JOIN LATERAL (VALUES
    ('UTC sin zona', f.dia_lima::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC'),
    ('Lima sin zona', f.dia_lima::timestamp)
  ) v(hipotesis, mediana)
), ventas AS (
  SELECT l.hipotesis,
         count(*) FILTER (WHERE s."createdAt" < l.mediana) AS ventas_antes,
         count(*) FILTER (WHERE s."createdAt" >= l.mediana) AS ventas_desde
  FROM limites l JOIN public.sales s ON l.tipos_compatibles
    AND s."createdAt" >= l.mediana - interval '15 minutes'
    AND s."createdAt" < l.mediana + interval '15 minutes'
  GROUP BY l.hipotesis
), turnos AS (
  SELECT l.hipotesis, count(*) AS turnos_que_cruzan
  FROM limites l JOIN public.cash_register_shifts c ON l.tipos_compatibles
    AND c."openedAt" < l.mediana AND c."closedAt" >= l.mediana
  GROUP BY l.hipotesis
)
SELECT l.dia_lima, l.tipos_compatibles, l.hipotesis, l.mediana AS corte_guardado_bajo_hipotesis,
       CASE WHEN l.tipos_compatibles THEN coalesce(v.ventas_antes,0) END AS ventas_15_min_antes,
       CASE WHEN l.tipos_compatibles THEN coalesce(v.ventas_desde,0) END AS ventas_15_min_desde,
       CASE WHEN l.tipos_compatibles THEN coalesce(t.turnos_que_cruzan,0) END AS turnos_que_cruzan
FROM limites l LEFT JOIN ventas v USING (hipotesis) LEFT JOIN turnos t USING (hipotesis)
ORDER BY l.hipotesis;

ROLLBACK;
