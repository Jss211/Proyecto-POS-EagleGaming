-- B · ACL efectivas del editor y rutas de membresía hacia y desde ese rol.
WITH objetivo AS (
  SELECT pg_catalog.to_regrole('eagle_product_editor')::oid AS editor,
         pg_catalog.to_regclass('public.products')::oid AS productos,
         pg_catalog.to_regnamespace('product_registration_private')::oid AS privado,
         pg_catalog.to_regprocedure('product_registration_private.canonical_gtin(text)')::oid AS gtin
), membresias AS (
  SELECT m.member::pg_catalog.regrole::text AS miembro, m.roleid::pg_catalog.regrole::text AS rol,
         m.grantor::pg_catalog.regrole::text AS otorgante, m.admin_option, m.inherit_option, m.set_option,
         pg_catalog.count(*) OVER () AS total_aristas
  FROM pg_catalog.pg_auth_members m CROSS JOIN objetivo o
  WHERE pg_catalog.pg_has_role(m.roleid,o.editor,'MEMBER')
     OR pg_catalog.pg_has_role(o.editor,m.member,'MEMBER')
  ORDER BY 1, 2, 3
  LIMIT 50
)
SELECT o.editor IS NOT NULL AS existe_editor,
       r.rolcanlogin, r.rolsuper, r.rolbypassrls, r.rolinherit,
       pg_catalog.has_schema_privilege(o.editor,o.privado,'USAGE') AS uso_esquema_privado,
       pg_catalog.has_schema_privilege(o.editor,o.privado,'CREATE') AS crea_en_esquema_privado,
       pg_catalog.has_function_privilege(o.editor,o.gtin,'EXECUTE') AS ejecuta_gtin,
       pg_catalog.has_function_privilege(o.editor,o.gtin,'EXECUTE WITH GRANT OPTION') AS delega_gtin,
       pg_catalog.has_table_privilege(o.editor,o.productos,'DELETE') AS borra_producto,
       (
         SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'columna', c.nombre, 'existe', a.attnum IS NOT NULL,
           'select', pg_catalog.has_column_privilege(o.editor,o.productos,a.attnum,'SELECT'),
           'update', pg_catalog.has_column_privilege(o.editor,o.productos,a.attnum,'UPDATE')
         ) ORDER BY c.nombre)
         FROM (VALUES ('id'),('updatedAt'),('name'),('sku'),('description'),('price'),('category'),
                      ('imageUrl'),('brand'),('specs'),('minStock'),('barcode'),('costPrice'),
                      ('stock'),('isActive')) AS c(nombre)
         LEFT JOIN pg_catalog.pg_attribute a
           ON a.attrelid = o.productos AND a.attname = c.nombre AND a.attnum > 0 AND NOT a.attisdropped
       ) AS columnas,
       (
         SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'rol', api.rolname, 'membresia_editor', pg_catalog.pg_has_role(api.oid,o.editor,'MEMBER'),
           'hereda_editor', pg_catalog.pg_has_role(api.oid,o.editor,'USAGE'),
           'puede_set_editor', pg_catalog.pg_has_role(api.oid,o.editor,'SET'),
           'ejecuta_gtin', pg_catalog.has_function_privilege(api.oid,o.gtin,'EXECUTE')
         ) ORDER BY api.rolname)
         FROM pg_catalog.pg_roles api
         WHERE api.rolname IN ('anon','authenticated','authenticator','service_role')
       ) AS acceso_api,
       (SELECT pg_catalog.jsonb_agg(m ORDER BY m.miembro,m.rol,m.otorgante) FROM membresias m) AS membresias
FROM objetivo o LEFT JOIN pg_catalog.pg_roles r ON r.oid = o.editor;
