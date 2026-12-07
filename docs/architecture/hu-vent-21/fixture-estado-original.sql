-- VENT-21 · Fixture SOLO PARA CLÚSTERES TEMPORALES. No ejecutar en Supabase.
-- Reproduce el estado de seguridad del Supabase original descrito por evidencia-original.json (hallazgos
-- 1-6; los hallazgos 7 y 8 se cumplen con la base sintética: PostgreSQL 17 y sin eagle_billing_worker).
-- Aplicar como postgres sobre la base sintética (base-prisma, esquema-sintetico, migracion HU-PROD-02 y
-- entradas HU-INV-01) y ANTES de cargar las funciones de Productos (edicion-productos, estado-productos,
-- eliminar-producto y la transacción de Productos de productos-imagen-y-campos), para que las ACL por
-- defecto actúen sobre ellas como en Supabase. Los nombres de las cuatro políticas son aproximados: la
-- evidencia los muestra truncados. El instalador las reconoce por su forma, no por su nombre.
BEGIN;

-- 5. ACL por defecto de public: todo objeto nuevo de postgres queda abierto a los roles de API.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;

-- 2 y 3. Todos los privilegios de tabla para anon, authenticated y service_role en Ventas, Líneas y Caja.
GRANT ALL ON public.sales, public.sale_items, public.cash_register_shifts TO anon, authenticated, service_role;

-- 1. Cuatro políticas abiertas adicionales para authenticated (comandos a y r). Las tres de comando *
--    (old_sales, old_items, old_shifts) ya existen en la base sintética.
CREATE POLICY "Permitir insercion de items de venta a usuarios autenticados" ON public.sale_items
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Permitir lectura de items de venta a usuarios autenticados" ON public.sale_items
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Permitir insercion de ventas a usuarios autenticados" ON public.sales
  FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Permitir lectura de ventas a usuarios autenticados" ON public.sales
  FOR SELECT TO authenticated USING (true);

-- 4. Realtime: public.sales en la publicación supabase_realtime.
CREATE PUBLICATION supabase_realtime FOR TABLE public.sales;

COMMIT;
-- 6. EXECUTE de anon sobre delete_product(text): no se concede aquí. Debe resultar de la ACL por defecto
--    al cargar eliminar-producto.sql, que solo revoca PUBLIC. El ensayo lo comprueba.
