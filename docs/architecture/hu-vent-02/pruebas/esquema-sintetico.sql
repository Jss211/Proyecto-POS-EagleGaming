CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE ROLE service_role;
CREATE ROLE authenticator LOGIN NOINHERIT;
GRANT anon, authenticated TO authenticator;
-- Ejecutar después del DDL generado desde schema.prisma. No es una base para Supabase.
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_register_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY old_sales ON sales FOR ALL TO authenticated USING (true);
CREATE POLICY old_items ON sale_items FOR ALL TO authenticated USING (true);
CREATE POLICY old_shifts ON cash_register_shifts FOR ALL TO authenticated USING (true);
GRANT ALL ON sales, sale_items TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON cash_register_shifts TO authenticated;
GRANT UPDATE("initialAmount") ON cash_register_shifts TO PUBLIC;
GRANT UPDATE(total) ON sales TO PUBLIC;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
AS $$ SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb NOT NULL DEFAULT '{}');
-- Precondiciones históricas de HU-PROD-02; el arnés carga el cuerpo histórico del propio instalador.
CREATE POLICY "Permitir gestion de productos a usuarios autenticados" ON products FOR ALL TO authenticated USING (true);
CREATE POLICY "Permitir lectura de productos a usuarios autenticados" ON products FOR SELECT TO authenticated USING (true);
CREATE POLICY "Permitir lectura de perfiles a usuarios autenticados" ON profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Permitir actualizar su propio perfil" ON profiles FOR UPDATE TO authenticated USING (auth.uid()::text = id);
CREATE POLICY "Permitir movimientos de inventario a usuarios autenticados"
  ON inventory_movements FOR ALL TO authenticated USING (true);

INSERT INTO profiles (id, email, role, "updatedAt")
SELECT id, email, role::"Role", timestamp '2025-01-01' FROM (VALUES
  ('00000000-0000-0000-0000-000000000001','admin@example.invalid','ADMIN'),
  ('00000000-0000-0000-0000-000000000002','cashier@example.invalid','CAJERO'),
  ('00000000-0000-0000-0000-000000000003','client@example.invalid','CLIENTE')
) AS fixture(id, email, role);
INSERT INTO cash_register_shifts (id, "cashierId", status, "initialAmount") VALUES
  ('admin-open','00000000-0000-0000-0000-000000000001','ABIERTO',0),
  ('cashier-open','00000000-0000-0000-0000-000000000002','ABIERTO',0),
  ('cashier-closed','00000000-0000-0000-0000-000000000002','CERRADO',0),
  ('client-open','00000000-0000-0000-0000-000000000003','ABIERTO',0);
INSERT INTO products (id, barcode, name, price, "costPrice", stock, "isActive", "updatedAt")
SELECT id, CASE WHEN id = 'one' THEN '123456789012' ELSE id END, id,
       price, cost, stock, active, stamp::timestamp(3)
FROM (VALUES
  ('one',12.34,5,8,true,'2025-01-01'),
  ('multi-a',3.00,1,10,true,'2025-01-01'),
  ('multi-b',7.35,2,10,true,'2025-01-01'),
  ('inactive',1.00,0,10,false,'2025-01-01'),
  ('no-stock',1.00,0,0,true,'2025-01-01'),
  ('changed',2.00,0,1,true,'2025-01-01'),
  ('race-stock',4.00,0,1,true,'2025-01-01'),
  ('race-idempotency',6.00,0,3,true,'2025-01-01'),
  ('fail-a',1.00,0,2,true,'2025-01-01'),
  ('fail-b',1.00,0,2,true,'2025-01-01'),
  ('interrupted',1.00,0,2,true,'2025-01-01'),
  ('rounding',0.01,0,4,true,'2025-01-01'),
  ('max-price',99999999.99,0,2,true,'2025-01-01')
) AS fixture(id, price, cost, stock, active, stamp);
-- Obliga a probar UPDATE no-HOT. El índice GTIN se reevalúa incluso sin cambiar barcode.
CREATE INDEX synthetic_products_updates ON public.products ("updatedAt");

-- Simula una ACL por defecto de plataforma susceptible de abrir funciones nuevas.
ALTER DEFAULT PRIVILEGES GRANT EXECUTE ON FUNCTIONS TO service_role;
