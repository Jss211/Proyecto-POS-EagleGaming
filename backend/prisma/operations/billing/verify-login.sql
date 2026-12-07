-- Ejecutar con el login operativo. Salida booleana sin datos de ventas ni secretos.
SELECT session_user = 'eagle_billing_worker' AND current_user = session_user AS dedicated_login,
       pg_has_role(current_user, 'eagle_billing_dev', 'USAGE')
         AND NOT pg_has_role(current_user, 'eagle_billing_dev', 'SET') AS inherited_without_set_role,
       NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
         AND NOT EXISTS (
           SELECT FROM pg_catalog.pg_roles elevated
           WHERE elevated.rolname IN ('postgres', 'anon', 'authenticated', 'authenticator', 'service_role',
             'pg_read_all_data', 'pg_write_all_data', 'pg_read_server_files', 'pg_write_server_files',
             'pg_execute_server_program')
             AND pg_has_role(current_user, elevated.oid, 'MEMBER')
         ) AS restricted_role
FROM pg_catalog.pg_roles WHERE rolname = current_user;

SELECT row_security_active('public.profiles')
       AND row_security_active('public.sales')
       AND row_security_active('public.sale_items')
       AND row_security_active('sales_private.requests')
       AND row_security_active('billing_private.apisunat_documents')
       AND row_security_active('billing_private.apisunat_dev_series')
       AND row_security_active('billing_private.apisunat_sale_buyers')
       AND row_security_active('billing_private.apisunat_fiscal_snapshots') AS rls_active,
       has_column_privilege('public.profiles', 'role', 'SELECT')
       AND has_column_privilege('public.sales', 'total', 'SELECT')
       AND has_column_privilege('public.sale_items', 'subtotal', 'SELECT')
       AND has_column_privilege('sales_private.requests', 'receipt', 'SELECT')
       AND has_column_privilege('billing_private.apisunat_documents', 'status', 'SELECT')
       AND has_column_privilege('billing_private.apisunat_documents', 'sale_id', 'INSERT')
       AND has_column_privilege('billing_private.apisunat_documents', 'status', 'UPDATE')
       AND has_column_privilege('billing_private.apisunat_dev_series', 'next_number', 'SELECT')
       AND has_column_privilege('billing_private.apisunat_dev_series', 'next_number', 'UPDATE')
       AND has_column_privilege('billing_private.apisunat_sale_buyers', 'buyer', 'SELECT')
       AND has_column_privilege('billing_private.apisunat_fiscal_snapshots', 'document_body', 'SELECT')
       AND has_column_privilege('billing_private.apisunat_fiscal_snapshots', 'document_body', 'INSERT') AS billing_access,
       NOT has_any_column_privilege('public.profiles', 'INSERT,UPDATE,REFERENCES')
       AND NOT has_any_column_privilege('public.sales', 'INSERT,UPDATE,REFERENCES')
       AND NOT has_any_column_privilege('public.sale_items', 'INSERT,UPDATE,REFERENCES')
       AND NOT has_any_column_privilege('sales_private.requests', 'INSERT,UPDATE,REFERENCES')
       AND NOT has_column_privilege('sales_private.requests', 'payload', 'SELECT')
       AND NOT has_column_privilege('public.profiles', 'email', 'SELECT')
       AND NOT has_column_privilege('billing_private.apisunat_documents', 'sequence_number', 'UPDATE')
       AND NOT has_any_column_privilege('billing_private.apisunat_dev_series', 'INSERT,REFERENCES')
       AND NOT has_any_column_privilege('billing_private.apisunat_sale_buyers', 'INSERT,UPDATE,REFERENCES')
       AND NOT has_any_column_privilege('billing_private.apisunat_fiscal_snapshots', 'UPDATE,REFERENCES')
       AND NOT has_column_privilege('billing_private.apisunat_fiscal_snapshots', 'buyer', 'SELECT')
       AND NOT EXISTS (
         SELECT FROM (VALUES ('public.profiles'), ('public.sales'), ('public.sale_items'),
           ('sales_private.requests'), ('billing_private.apisunat_documents'),
           ('billing_private.apisunat_dev_series'), ('billing_private.apisunat_sale_buyers'),
           ('billing_private.apisunat_fiscal_snapshots')) AS protected(name)
         WHERE has_table_privilege(protected.name, 'DELETE,TRUNCATE,TRIGGER')
       ) AS isolated_writes;
