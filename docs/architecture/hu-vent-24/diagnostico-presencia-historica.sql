-- Pendiente de autorización expresa de lectura de datos del original.
-- Devuelve solo indicadores de existencia generales, sin fechas, recuentos ni identificadores.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '10s';
SET LOCAL lock_timeout = '2s';
-- Si RLS filtraría filas, fallar en lugar de informar falsos negativos.
SET LOCAL row_security = off;

SELECT EXISTS (SELECT FROM public.sales) AS hay_ventas,
       EXISTS (SELECT FROM public.cash_register_shifts) AS hay_turnos,
       EXISTS (SELECT FROM public.cash_register_shifts WHERE status = 'ABIERTO') AS hay_turnos_abiertos,
       EXISTS (SELECT FROM public.cash_register_shifts WHERE "closedAt" IS NOT NULL) AS hay_turnos_con_cierre;

ROLLBACK;
