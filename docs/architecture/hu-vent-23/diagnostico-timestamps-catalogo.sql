BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '2s';

SELECT current_setting('server_version') AS version,
       current_setting('transaction_read_only') AS solo_lectura,
       current_setting('TimeZone') AS zona_sesion_activa
       -- Es la sesión de auditoría. No describe a los escritores históricos.
;

WITH campos(tabla, columna) AS (
  VALUES ('public.sales','createdAt'), ('public.cash_register_shifts','openedAt'),
         ('public.cash_register_shifts','closedAt'), ('public.inventory_movements','createdAt'),
         ('public.products','createdAt'), ('public.products','updatedAt'),
         ('public.profiles','createdAt'), ('public.profiles','updatedAt')
)
SELECT c.tabla, c.columna, a.attnum IS NOT NULL AS existe,
       format_type(a.atttypid,a.atttypmod) AS tipo, a.attnotnull AS obligatorio,
       pg_get_expr(d.adbin,d.adrelid) AS defecto, a.attgenerated AS generado
FROM campos c LEFT JOIN pg_attribute a ON a.attrelid = to_regclass(c.tabla)
  AND a.attname = c.columna AND a.attnum > 0 AND NOT a.attisdropped
LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
ORDER BY c.tabla,c.columna;

-- Solo se informa TimeZone, sin nombres de roles ni otros valores de configuración.
SELECT CASE WHEN s.setdatabase = 0 THEN 'global' ELSE 'base actual' END AS alcance_base,
       CASE WHEN s.setrole = 0 THEN 'todos' ELSE 'rol específico' END AS alcance_rol,
       opt.valor AS ajuste, count(*) AS reglas
FROM pg_db_role_setting s CROSS JOIN LATERAL unnest(s.setconfig) opt(valor)
WHERE (s.setdatabase = 0 OR s.setdatabase = (SELECT oid FROM pg_database WHERE datname = current_database()))
  AND opt.valor ~* '^timezone='
GROUP BY 1,2,3 ORDER BY 1,2,3;

-- Firmas, configuración y pistas textuales. No se invoca ni se devuelve el cuerpo.
WITH objetivos AS (
  SELECT to_regclass(v.nombre) AS oid FROM (VALUES ('public.sales'),
    ('public.cash_register_shifts'), ('public.products'), ('public.inventory_movements'),
    ('public.profiles'), ('auth.users')) v(nombre)
), triggers AS (
  SELECT t.tgfoid, t.tgrelid, t.tgname, t.tgenabled
  FROM pg_trigger t JOIN objetivos o ON o.oid = t.tgrelid WHERE NOT t.tgisinternal
), rutinas AS (
  SELECT p.* FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE p.prokind IN ('f','p') AND (
    EXISTS (SELECT FROM triggers t WHERE t.tgfoid = p.oid)
    OR (n.nspname NOT IN ('pg_catalog','information_schema') AND n.nspname !~ '^pg_'
      AND (p.proname IN ('confirm_sale','open_cash_shift','close_cash_shift','get_active_cash_shift',
                        'get_sale_request_result','list_pos_sales','get_pos_sale','get_pos_sales_indicators',
                        'register_product','update_product','set_product_active','record_inventory_entry','handle_new_user')
           OR p.prosrc ~* '\m(sales|cash_register_shifts|inventory_movements)\M'))
  )
)
SELECT p.oid::regprocedure AS firma, p.prosecdef AS seguridad_definer,
       ARRAY(SELECT v FROM unnest(p.proconfig) v WHERE v ~* '^timezone=') AS zona_fijada,
       md5(pg_get_functiondef(p.oid)) AS huella_definicion,
       p.prosrc ~* 'at[[:space:]]+time[[:space:]]+zone[[:space:]]+''UTC''' AS menciona_conversion_utc,
       p.prosrc ~* 'America/Lima' AS menciona_lima,
       p.prosrc ~* '\m(current_timestamp|now|clock_timestamp|statement_timestamp|localtimestamp)\M' AS menciona_reloj,
       ARRAY(SELECT format('%s.%I [%s]',t.tgrelid::regclass,t.tgname,t.tgenabled)
             FROM triggers t WHERE t.tgfoid = p.oid ORDER BY t.tgrelid,t.tgname) AS triggers_asociados,
       count(*) OVER () AS total_candidatas
FROM rutinas p ORDER BY 1 LIMIT 100;

ROLLBACK;
