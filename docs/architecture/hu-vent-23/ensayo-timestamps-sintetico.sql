-- Prueba de cálculo. No requiere tablas, RPC, migraciones ni filas del POS.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

WITH limites AS (
  SELECT DATE '2026-11-17'::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC' AS desde,
         DATE '2026-11-18'::timestamp AT TIME ZONE 'America/Lima' AT TIME ZONE 'UTC' AS hasta
), marcas(utc_sin_zona, dia_lima_esperado, incluida) AS (
  VALUES (TIMESTAMP '2026-11-17 04:59:59.999', DATE '2026-11-16', false),
         (TIMESTAMP '2026-11-17 05:00:00.000', DATE '2026-11-17', true),
         (TIMESTAMP '2026-11-18 04:59:59.999', DATE '2026-11-17', true),
         (TIMESTAMP '2026-11-18 05:00:00.000', DATE '2026-11-18', false)
), turno AS (
  SELECT TIMESTAMP '2026-11-17 04:55' AS apertura, TIMESTAMP '2026-11-17 05:10' AS cierre
)
SELECT current_setting('TimeZone') AS zona_sesion,
       l.desde = TIMESTAMP '2026-11-17 05:00' AND l.hasta = TIMESTAMP '2026-11-18 05:00' AS limites_lima,
       bool_and((m.utc_sin_zona >= l.desde AND m.utc_sin_zona < l.hasta) = m.incluida) AS historial_limites,
       bool_and(date_trunc('day', (m.utc_sin_zona AT TIME ZONE 'UTC') AT TIME ZONE 'America/Lima')::date
                = m.dia_lima_esperado) AS dashboard_dia,
       t.apertura < l.desde AND t.cierre >= l.desde AND t.cierre - t.apertura = interval '15 minutes'
         AS turno_cruza_medianoche,
       to_char(l.desde, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') = '2026-11-17T05:00:00.000Z' AS json_utc,
       TIMESTAMPTZ '2026-11-17 05:00:00+00'::timestamp =
         (TIMESTAMPTZ '2026-11-17 05:00:00+00' AT TIME ZONE current_setting('TimeZone'))
         AS conversion_implicita_depende_de_sesion,
       (TIMESTAMPTZ '2026-11-17 05:00:00+00')::timestamp AS instante_sin_zona_con_cast_implicito
FROM limites l CROSS JOIN marcas m CROSS JOIN turno t
GROUP BY l.desde,l.hasta,t.apertura,t.cierre;

ROLLBACK;
