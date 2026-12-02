-- Requiere autorización separada de lectura de datos. Solo para la etapa previa.
-- Ejecutar después de confirmar por catálogo nombres, tipos y relaciones.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '2s';
-- Si RLS filtra filas para el ejecutor, abortar en lugar de producir falsos ceros.
SET LOCAL row_security = off;

SELECT 'kardex_sin_producto' AS comprobacion, count(*) AS incidencias FROM public.inventory_movements m
WHERE m."productId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.products p WHERE p.id = m."productId")
UNION ALL
SELECT 'lineas_sin_producto', count(*) FROM public.sale_items i
WHERE i."productId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.products p WHERE p.id = i."productId")
UNION ALL
SELECT 'lineas_sin_venta', count(*) FROM public.sale_items i
WHERE i."saleId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.sales s WHERE s.id = i."saleId")
UNION ALL
SELECT 'ventas_sin_turno_referenciado', count(*) FROM public.sales s
WHERE s."shiftId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.cash_register_shifts c WHERE c.id = s."shiftId")
UNION ALL
SELECT 'ventas_sin_cajero_referenciado', count(*) FROM public.sales s
WHERE s."cashierId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.profiles p WHERE p.id = s."cashierId")
UNION ALL
SELECT 'turnos_sin_cajero_referenciado', count(*) FROM public.cash_register_shifts c
WHERE c."cashierId" IS NOT NULL AND NOT EXISTS (SELECT FROM public.profiles p WHERE p.id = c."cashierId");

ROLLBACK;
