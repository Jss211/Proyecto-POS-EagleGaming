-- RP · Reversa de los permisos de Productos de la ventana: Kardex–GTIN (VENT-17), Estado–GTIN (VENT-19),
-- Edición–GTIN (VENT-20) y SELECT del editor. Devuelve el estado de la evidencia v3 del original:
-- EXECUTE de canonical_gtin solo para su propietario y eagle_product_registrar (y eagle_sale_writer mientras
-- Ventas siga instalada; R3 lo retira con DROP OWNED) y el editor sin SELECT en imageUrl, brand, specs ni
-- minStock. Admite aplicación parcial. Ejecutar como propietario de canonical_gtin, que es también el
-- otorgante de esas ACL. Tras la reversa, Inventario, Estado y Edición vuelven a fallar con 42501.
BEGIN;
SET LOCAL search_path = pg_catalog, pg_temp;
SET LOCAL statement_timeout = '15s';
SET LOCAL lock_timeout = '3s';
LOCK TABLE public.products IN SHARE ROW EXCLUSIVE MODE;

DO $rp$
DECLARE
  helper constant regprocedure := to_regprocedure('product_registration_private.canonical_gtin(text)');
  columnas constant text[] := ARRAY['imageUrl','brand','specs','minStock'];
  tecnicos constant text[] := ARRAY['eagle_inventory_entry','eagle_product_status','eagle_product_editor'];
BEGIN
  IF helper IS NULL OR to_regrole('eagle_product_editor') IS NULL
     OR (SELECT proowner FROM pg_proc WHERE oid = helper) <> current_user::regrole THEN
    RAISE EXCEPTION 'RP requiere canonical_gtin, el rol editor y ejecución por el propietario del helper';
  END IF;

  -- Solo se retiran concesiones hechas por el propietario; otra procedencia se revisa a mano.
  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) a
    WHERE p.oid = helper AND a.grantee::regrole::text = ANY (tecnicos) AND a.grantor <> p.proowner
  ) OR EXISTS (
    SELECT FROM pg_attribute t CROSS JOIN LATERAL aclexplode(t.attacl) a
    WHERE t.attrelid = 'public.products'::regclass AND t.attname = ANY (columnas)
      AND a.grantee = 'eagle_product_editor'::regrole AND a.privilege_type = 'SELECT'
      AND a.grantor <> current_user::regrole
  ) THEN
    RAISE EXCEPTION 'RP encontró concesiones de otro otorgante: revisar antes de revertir';
  END IF;

  REVOKE SELECT ("imageUrl", brand, specs, "minStock") ON public.products FROM eagle_product_editor RESTRICT;
  REVOKE EXECUTE ON FUNCTION product_registration_private.canonical_gtin(text)
    FROM eagle_product_editor, eagle_product_status, eagle_inventory_entry RESTRICT;

  IF EXISTS (
    SELECT FROM pg_proc p CROSS JOIN LATERAL aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
    WHERE p.oid = helper AND a.grantee <> p.proowner
      AND a.grantee::regrole::text NOT IN ('eagle_product_registrar', 'eagle_sale_writer')
  ) OR EXISTS (
    SELECT FROM unnest(columnas) c(nombre)
    WHERE has_column_privilege('eagle_product_editor', 'public.products', c.nombre, 'SELECT')
       OR NOT has_column_privilege('eagle_product_editor', 'public.products', c.nombre, 'UPDATE')
  ) OR NOT has_function_privilege('eagle_product_registrar', helper, 'EXECUTE') THEN
    RAISE EXCEPTION 'RP no dejó canonical_gtin y las columnas del editor como en la evidencia previa';
  END IF;
END
$rp$;

COMMIT;
