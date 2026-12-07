-- VENT-18 · Reversa de proteccion-historial.sql hacia el estado de la evidencia v3 del original
-- (evidencia-original.json, SHA-256 1e368eb970b6a7a8c7349c7705c532a2ee82e209267b979a6c77a4690f59661a).
-- Ejecutar solo con autorización expresa, como postgres en el SQL Editor, con el archivo completo.
-- Una única transacción: si una comprobación falla, no queda ningún cambio.
--
-- Reabre el riesgo que VENT-18 cierra: con inventory_movements.productId en CASCADE, borrar un producto
-- borra su Kardex. Usarla solo para devolver el original a la evidencia previa (por ejemplo, antes de la
-- reversa de Ventas). Si solo hay que detener el borrado, preferir la medida acotada de plan-activacion.md:
-- conservar las FK RESTRICT y retirar el EXECUTE de authenticated sobre delete_product.
--
-- Repone: FK de Kardex a Productos en CASCADE (sale_items.productId ya era RESTRICT y no se toca),
-- DELETE de eagle_product_editor en Kardex, SELECT ("productId") de eagle_product_editor en líneas, el cuerpo
-- original de delete_product (huella f2dd281a78d4946a7fc00d2317ff7622) y su EXECUTE a anon y service_role.
-- Si el retiro de anon (hu-vent-21/revocar-anon-delete-product.sql) debe mantenerse, ejecutarlo después.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public;

LOCK TABLE public.products, public.sale_items, public.inventory_movements IN ACCESS EXCLUSIVE MODE;

DO $previo$
BEGIN
  IF current_user <> 'postgres' THEN
    RAISE EXCEPTION 'Ejecutar como postgres';
  END IF;
  IF (SELECT proowner FROM pg_proc WHERE oid = to_regprocedure('public.delete_product(text)'))
     IS DISTINCT FROM to_regrole('eagle_product_editor') THEN
    RAISE EXCEPTION 'delete_product no existe o no pertenece a eagle_product_editor';
  END IF;
  IF (SELECT string_agg(conname || '=' || confdeltype::text, ',' ORDER BY conname) FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'public.products'::regclass)
     IS DISTINCT FROM 'inventory_movements_productId_fkey=r,sale_items_productId_fkey=r' THEN
    RAISE EXCEPTION 'Las FK hacia products no están en el estado que deja VENT-18; revisar antes de revertir';
  END IF;
END;
$previo$;

ALTER TABLE public.inventory_movements DROP CONSTRAINT "inventory_movements_productId_fkey",
  ADD CONSTRAINT "inventory_movements_productId_fkey" FOREIGN KEY ("productId")
    REFERENCES public.products(id) ON UPDATE CASCADE ON DELETE CASCADE;

GRANT DELETE ON public.inventory_movements TO eagle_product_editor;
GRANT SELECT ("productId") ON public.sale_items TO eagle_product_editor;

-- postgres solo tiene ADMIN sobre eagle_product_editor: membresía temporal con INHERIT, como en proteccion-historial.sql.
GRANT eagle_product_editor TO CURRENT_USER WITH INHERIT TRUE, SET FALSE GRANTED BY CURRENT_USER;

CREATE OR REPLACE FUNCTION public.delete_product(p_product_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'pg_temp'
AS $function$
DECLARE
  deleted_id text;
BEGIN
  IF NOT public.can_update_product() THEN
    RAISE EXCEPTION 'Eliminación no autorizada' USING ERRCODE = '42501';
  END IF;

  IF nullif(btrim(p_product_id), '') IS NULL THEN
    RAISE EXCEPTION 'Identificador de producto inválido' USING ERRCODE = '22023';
  END IF;

  -- Evita borrar productos que forman parte de comprobantes/ventas históricas
  IF EXISTS (
    SELECT 1 FROM public.sale_items WHERE "productId" = p_product_id
  ) THEN
    RAISE EXCEPTION 'El producto tiene ventas registradas y debe desactivarse en su lugar'
      USING ERRCODE = '23503';
  END IF;

  DELETE FROM public.products
  WHERE id = p_product_id
  RETURNING id INTO deleted_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'El producto ya no está disponible' USING ERRCODE = 'P0002';
  END IF;

  RETURN jsonb_build_object('id', deleted_id);
END;
$function$;

-- Concedido por el propietario: otorgante eagle_product_editor, como en la evidencia.
GRANT EXECUTE ON FUNCTION public.delete_product(text) TO anon, service_role;
REVOKE eagle_product_editor FROM CURRENT_USER GRANTED BY CURRENT_USER;

DO $verificacion$
DECLARE
  rutina regprocedure := 'public.delete_product(text)'::regprocedure;
BEGIN
  IF EXISTS (SELECT FROM pg_auth_members WHERE roleid = 'eagle_product_editor'::regrole
             AND member = current_user::regrole AND grantor = current_user::regrole) THEN
    RAISE EXCEPTION 'Quedó la membresía temporal en eagle_product_editor';
  END IF;
  IF (SELECT md5(btrim(replace(prosrc, E'\r\n', E'\n'), E'\n\r\t ')) FROM pg_proc WHERE oid = rutina)
     <> 'f2dd281a78d4946a7fc00d2317ff7622' THEN
    RAISE EXCEPTION 'El cuerpo de delete_product no coincide con la huella de la evidencia';
  END IF;
  IF (SELECT string_agg(x.grantee::regrole::text || '/' || x.grantor::regrole::text, ',' ORDER BY x.grantee::regrole::text)
      FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl) x WHERE p.oid = rutina AND NOT x.is_grantable)
     IS DISTINCT FROM 'anon/eagle_product_editor,authenticated/eagle_product_editor,eagle_product_editor/eagle_product_editor,service_role/eagle_product_editor' THEN
    RAISE EXCEPTION 'El EXECUTE de delete_product no coincide con la evidencia';
  END IF;
  IF (SELECT string_agg(conname || '=' || confdeltype::text || confupdtype::text, ',' ORDER BY conname) FROM pg_constraint
      WHERE contype = 'f' AND confrelid = 'public.products'::regclass AND convalidated)
     IS DISTINCT FROM 'inventory_movements_productId_fkey=cc,sale_items_productId_fkey=rc' THEN
    RAISE EXCEPTION 'Las FK hacia products no coinciden con la evidencia';
  END IF;
  IF NOT has_table_privilege('eagle_product_editor', 'public.inventory_movements', 'DELETE')
     OR NOT has_column_privilege('eagle_product_editor', 'public.sale_items', 'productId', 'SELECT') THEN
    RAISE EXCEPTION 'No se repusieron los grants de eagle_product_editor';
  END IF;
END;
$verificacion$;

COMMIT;
