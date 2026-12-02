-- Prueba local de los contratos de lectura. No usa tablas del POS ni ejecuta RPC.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

WITH limites AS (
  SELECT DATE '2026-11-17'::timestamp AT TIME ZONE 'America/Lima' AS inicio,
         DATE '2026-11-18'::timestamp AT TIME ZONE 'America/Lima' AS fin
), marcas(caso, almacenada, origen_conocido, dia_esperado) AS (
  VALUES ('utc_antes', TIMESTAMP '2026-11-17 04:59:59.999', 'UTC', DATE '2026-11-16'),
         ('utc_inicio', TIMESTAMP '2026-11-17 05:00:00.000', 'UTC', DATE '2026-11-17'),
         ('utc_ultimo_ms', TIMESTAMP '2026-11-18 04:59:59.999', 'UTC', DATE '2026-11-17'),
         ('utc_fin', TIMESTAMP '2026-11-18 05:00:00.000', 'UTC', DATE '2026-11-18'),
         ('lima_inicio', TIMESTAMP '2026-11-17 00:00:00.000', 'America/Lima', DATE '2026-11-17'),
         -- El mismo valor físico que lima_inicio representa otro día en UTC.
         ('utc_homografa', TIMESTAMP '2026-11-17 00:00:00.000', 'UTC', DATE '2026-11-16'),
         ('sin_evidencia', TIMESTAMP '2026-11-17 00:00:00.000', NULL, NULL)
), interpretaciones AS (
  SELECT m.*,
         m.almacenada AT TIME ZONE 'UTC' AS utc_por_defecto,
         CASE WHEN m.origen_conocido IS NOT NULL
              THEN m.almacenada AT TIME ZONE m.origen_conocido END AS instante_verificado
  FROM marcas m
), turno AS (
  SELECT TIMESTAMP '2026-11-17 04:55' AT TIME ZONE 'UTC' AS abre,
         TIMESTAMP '2026-11-17 05:10' AT TIME ZONE 'UTC' AS cierra,
         TIMESTAMP '2026-11-16 23:55' AT TIME ZONE 'America/Lima' AS apertura_alternativa
), vacio AS (
  SELECT * FROM interpretaciones WHERE false
), comprobaciones(nombre, ok) AS (
  SELECT 'historial_intervalo_semiabierto',
         array_agg(i.caso ORDER BY i.caso) = ARRAY['utc_inicio','utc_ultimo_ms']
  FROM interpretaciones i CROSS JOIN limites l
  WHERE i.caso IN ('utc_antes','utc_inicio','utc_ultimo_ms','utc_fin')
    AND i.utc_por_defecto >= l.inicio AND i.utc_por_defecto < l.fin
  UNION ALL
  SELECT 'dashboard_agrupacion_por_dia_lima',
         bool_and(date_trunc('day', i.utc_por_defecto AT TIME ZONE 'America/Lima')::date = i.dia_esperado)
  FROM interpretaciones i WHERE i.origen_conocido = 'UTC'
  UNION ALL
  SELECT 'turno_cruza_medianoche_sin_cambiar_duracion',
         t.abre < l.inicio AND t.cierra > l.inicio AND t.cierra - t.abre = interval '15 minutes'
           AND t.abre = t.apertura_alternativa
  FROM turno t CROSS JOIN limites l
  UNION ALL
  SELECT 'interpretar_lima_como_utc_desplaza_cinco_horas',
         instante_verificado - utc_por_defecto = interval '5 hours'
           AND (utc_por_defecto AT TIME ZONE 'America/Lima')::date <> dia_esperado
  FROM interpretaciones WHERE caso = 'lima_inicio'
  UNION ALL
  SELECT 'mismo_valor_sin_zona_distinto_dia',
         a.almacenada = b.almacenada
           AND (a.instante_verificado AT TIME ZONE 'America/Lima')::date <>
               (b.instante_verificado AT TIME ZONE 'America/Lima')::date
  FROM interpretaciones a CROSS JOIN interpretaciones b
  WHERE a.caso = 'lima_inicio' AND b.caso = 'utc_homografa'
  UNION ALL
  SELECT 'lectura_por_cohorte_solo_con_origen_verificado',
         bool_and((instante_verificado AT TIME ZONE 'America/Lima')::date = dia_esperado)
           AND count(instante_verificado) = 6
  FROM interpretaciones
  UNION ALL
  SELECT 'fecha_desconocida_sin_conversion', instante_verificado IS NULL
  FROM interpretaciones WHERE caso = 'sin_evidencia'
  UNION ALL
  SELECT 'historial_vacio_y_dashboard_sin_actividad',
         coalesce(jsonb_agg(caso), '[]'::jsonb) = '[]'::jsonb
           AND count(*) = 0 AND coalesce(sum(1),0) = 0
  FROM vacio
)
SELECT nombre, ok IS TRUE AS pasa FROM comprobaciones ORDER BY nombre;

ROLLBACK;
