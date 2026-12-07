-- Predecesor de VENT-17. Ejecutar únicamente tras autorizar la pérdida de acceso
-- directo de service_role a Ventas, Líneas y Caja y confirmar sus consumidores y grantors.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '15s';

LOCK TABLE public.sales, public.sale_items, public.cash_register_shifts IN ACCESS EXCLUSIVE MODE;

DO $caja$
DECLARE
  objetivo regclass;
  servicio constant regrole := 'service_role'::regrole;
  columnas text;
BEGIN
  IF current_setting('server_version_num')::integer NOT BETWEEN 170000 AND 179999
     OR (SELECT count(*) FROM pg_class WHERE oid IN ('public.sales'::regclass,
           'public.sale_items'::regclass,'public.cash_register_shifts'::regclass)
         AND relkind = 'r' AND relrowsecurity) <> 3 THEN
    RAISE EXCEPTION 'VENT-23 requiere PostgreSQL 17 y las tres tablas ordinarias con RLS';
  END IF;

  FOREACH objetivo IN ARRAY ARRAY['public.sales'::regclass, 'public.sale_items'::regclass,
                                       'public.cash_register_shifts'::regclass] LOOP
    SELECT string_agg(format('%I', attname), ', ' ORDER BY attnum) INTO columnas
    FROM pg_attribute WHERE attrelid = objetivo AND attnum > 0 AND NOT attisdropped;

    -- Adelantar el cierre de PUBLIC previsto por VENT-17 para las tres tablas.
    -- Así un grant de PUBLIC no mantiene activo el acceso efectivo del servicio.
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM service_role, PUBLIC RESTRICT', objetivo);
    EXECUTE format('REVOKE ALL PRIVILEGES (%s) ON TABLE %s FROM service_role, PUBLIC RESTRICT', columnas, objetivo);

    IF EXISTS (
      SELECT FROM pg_roles r WHERE pg_has_role(servicio, r.oid, 'MEMBER')
        AND (r.rolsuper
          OR has_any_column_privilege(r.oid, objetivo, 'SELECT,INSERT,UPDATE,REFERENCES')
          OR has_table_privilege(r.oid, objetivo, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER,MAINTAIN'))
    ) THEN
      RAISE EXCEPTION 'VENT-23 detectó acceso residual de service_role a %; revisar ACL y membresías', objetivo;
    END IF;
  END LOOP;

  IF EXISTS (
    WITH RECURSIVE dependientes(oid) AS (
      VALUES ('public.sales'::regclass::oid), ('public.sale_items'::regclass::oid),
             ('public.cash_register_shifts'::regclass::oid)
      UNION
      SELECT w.ev_class FROM dependientes o
      JOIN pg_depend d ON d.refobjid = o.oid AND d.refclassid = 'pg_class'::regclass
        AND d.classid = 'pg_rewrite'::regclass
      JOIN pg_rewrite w ON w.oid = d.objid
    )
    SELECT FROM dependientes d JOIN pg_class c ON c.oid = d.oid CROSS JOIN pg_roles r
    WHERE c.relkind IN ('v','m') AND pg_has_role(servicio,r.oid,'MEMBER')
      AND has_schema_privilege(r.oid,c.relnamespace,'USAGE')
      AND (has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE')
           OR has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN'))
  ) THEN
    RAISE EXCEPTION 'VENT-23 detectó una vista de Ventas o Caja accesible a service_role; revisar consumidores';
  END IF;
END;
$caja$;

COMMIT;
