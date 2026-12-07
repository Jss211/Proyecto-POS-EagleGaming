-- Requiere autorización separada de lectura de datos. Solo para la etapa previa.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '2s';
-- Aborta si el rol vería solo un subconjunto por RLS.
SET LOCAL row_security = off;

SELECT count(*) AS cajeros_con_turnos_duplicados,
       coalesce(sum(turnos_abiertos - 1), 0) AS turnos_abiertos_excedentes
FROM (
  SELECT count(*) AS turnos_abiertos FROM public.cash_register_shifts
  WHERE status = 'ABIERTO'
  GROUP BY "cashierId" HAVING count(*) > 1
) duplicados;

ROLLBACK;
