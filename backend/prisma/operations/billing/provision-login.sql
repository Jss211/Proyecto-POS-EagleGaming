-- PostgreSQL 17. Ejecutar solo con autorización en el entorno aprobado.
-- El rol queda NOLOGIN hasta configurar su contraseña y habilitar el acceso.
BEGIN;

DO $$
BEGIN
  IF current_setting('server_version_num')::int < 170000 THEN
    RAISE EXCEPTION 'Se requiere PostgreSQL 17 o posterior';
  END IF;
  IF NOT EXISTS (
    SELECT FROM pg_catalog.pg_roles
    WHERE rolname = 'eagle_billing_dev'
      AND NOT (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR rolreplication)
  ) OR to_regclass('billing_private.apisunat_documents') IS NULL
    OR to_regclass('billing_private.apisunat_dev_series') IS NULL
    OR to_regclass('sales_private.requests') IS NULL THEN
    RAISE EXCEPTION 'Falta el esquema de billing o eagle_billing_dev tiene atributos incompatibles';
  END IF;
END
$$;

CREATE ROLE eagle_billing_worker NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT eagle_billing_dev TO eagle_billing_worker WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;

COMMIT;

-- En psql, tras revisar el destino y con permiso de administración sobre el login:
-- SET password_encryption = 'scram-sha-256';
-- \password eagle_billing_worker
-- ALTER ROLE eagle_billing_worker LOGIN;
