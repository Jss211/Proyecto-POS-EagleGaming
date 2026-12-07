import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

// Ejecutar al final del arnés desechable de VENT-17.
export async function verifyProductHistory({ query, sell, request, product, literal, state, bootstrap, repo, registered, movement }) {
  const readSql = relative => readFile(join(repo, "docs/architecture", relative), "utf8")
  query(await readSql("hu-prod-02/edicion-productos.sql"))
  const statusDdl = await readSql("hu-prod-02/estado-productos.sql")
  assert.match(statusDdl, /\bROLLBACK;\s*$/)
  query(statusDdl.replace(/\bROLLBACK;\s*$/, "COMMIT;")) // Solo en el clúster desechable.
  query(await readSql("hu-prod-03/eliminar-producto.sql"))

  // Reconstruir el estado legado que Prisma ya no genera. Solo fixtures.
  query(`ALTER TABLE public.inventory_movements DROP CONSTRAINT "inventory_movements_productId_fkey",
    ADD CONSTRAINT "inventory_movements_productId_fkey" FOREIGN KEY ("productId")
      REFERENCES public.products(id) ON UPDATE CASCADE ON DELETE CASCADE;
    ALTER TABLE public.sale_items DROP CONSTRAINT "sale_items_productId_fkey",
    ADD CONSTRAINT "sale_items_productId_fkey" FOREIGN KEY ("productId")
      REFERENCES public.products(id) ON UPDATE CASCADE ON DELETE CASCADE;
    INSERT INTO public.products (id, barcode, name, price, "costPrice", stock, "isActive", "updatedAt")
      VALUES ('vent18-empty','VENT18-EMPTY','VENT-18 sin referencias',10,5,2,true,timestamp '2025-01-01'),
             ('vent18-sale','VENT18-SALE','VENT-18 con venta',10,5,2,true,timestamp '2025-01-01');
    INSERT INTO public.sales (id, folio, "cashierId", "shiftId", total, "amountPaid", "createdAt")
      SELECT 'vent18-legacy','POS-LEGACY-VENT18',"cashierId",id,10,10,timestamp '2025-01-01'
      FROM public.cash_register_shifts WHERE id = 'cashier-closed';
    INSERT INTO public.sale_items (id,"saleId","productId",quantity,"unitPrice",subtotal)
      VALUES ('vent18-line','vent18-legacy','vent18-sale',1,10,10);
    UPDATE public.products SET "isActive" = true WHERE id = ${literal(registered.id)};`)

  const migration = await readSql("hu-vent-18/proteccion-historial.sql")
  const original = state()
  const constraints = () => query(`SELECT string_agg(confdeltype::text, ',' ORDER BY conrelid)
    FROM pg_constraint WHERE contype = 'f' AND confrelid = 'public.products'::regclass`)
  const routine = () => query("SELECT pg_get_functiondef('public.delete_product(text)'::regprocedure)")
  const previousRoutine = routine()
  query(`CREATE TABLE public.vent18_extra (product_id text REFERENCES public.products(id) ON DELETE CASCADE)`)
  query(migration, bootstrap, /se esperaban Kardex/)
  query("DROP TABLE public.vent18_extra")
  query(`CREATE ROLE vent18_residual;
    GRANT DELETE ON public.products TO vent18_residual;
    GRANT vent18_residual TO authenticated;`, bootstrap)
  query(migration, bootstrap, /permisos destructivos heredados/)
  assert.equal(constraints(), "c,c")
  assert.equal(routine(), previousRoutine)
  assert.equal(state(), original)
  query("REVOKE vent18_residual FROM authenticated; REVOKE DELETE ON public.products FROM vent18_residual; DROP ROLE vent18_residual;", bootstrap)

  const diagnosis = await readSql("hu-vent-18/diagnostico.sql")
  assert.match(query(diagnosis, bootstrap), /vent18_entorno\|17\.12\|on/)
  query(migration, bootstrap)
  assert.equal(constraints(), "r,r")
  assert.equal(state(), original)
  query(migration, bootstrap)
  assert.equal(state(), original)
  assert.equal(query(`SELECT has_column_privilege('eagle_product_editor','public.sale_items','productId','SELECT')
    OR has_table_privilege('eagle_product_editor','public.inventory_movements','DELETE')`), "f")

  const remove = id => `SELECT public.delete_product(${literal(id)})`
  sell("admin", "DELETE FROM public.products WHERE id = 'vent18-empty'", /42501:/)
  sell("cashier", remove("vent18-empty"), /42501:/)
  sell("admin", remove("vent18-sale"), /23503:/)
  sell("admin", remove(registered.id), /23503:/)
  assert.equal(state(), original)
  assert.deepEqual(sell("admin", remove("vent18-empty")), { id: "vent18-empty" })
  sell("admin", remove("vent18-empty"), /P0002:/)

  const stamp = query(`SELECT "updatedAt" FROM public.products WHERE id = ${literal(registered.id)}`)
  const deactivate = `SELECT public.set_product_active(${literal(registered.id)},${literal(stamp)},false)`
  sell("cashier", deactivate, /42501:/)
  const beforeDeactivation = state()
  sell("admin", deactivate, /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), beforeDeactivation)
  // El índice auxiliar del arnés fuerza un UPDATE no-HOT incluso sin tocar GTIN.
  // Retirarlo solo del fixture para verificar el caso compatible, manteniendo las ACL.
  query("DROP INDEX public.synthetic_products_updates")
  assert.equal(sell("admin", deactivate).isActive, false)
  const inactive = state()
  // El fixture de venta queda inactivo explícitamente y con stock positivo.
  const saleStamp = query(`SELECT "updatedAt" FROM public.products WHERE id = 'vent18-sale'`)
  assert.equal(sell("admin", `SELECT public.set_product_active('vent18-sale',${literal(saleStamp)},false)`).isActive, false)
  const beforeSale = state()
  sell("admin", request(2180, [product("vent18-sale", 1, 1000)], "admin-open", 1000), /22023: PRODUCT_INACTIVE/)
  assert.equal(state(), beforeSale)
  assert.deepEqual(JSON.parse(beforeSale).movements, JSON.parse(inactive).movements)
  const history = sell("admin", "SELECT public.list_inventory_movements(0,100)")
  assert.ok(history.some(row => row.id === movement.movement.id && row.productId === registered.id))

  query('CREATE INDEX synthetic_products_updates ON public.products ("updatedAt")')
  const entry = sell("admin", `SELECT public.record_inventory_entry(
    '00000000-0000-0000-0000-000000002181',${literal(registered.id)},2,'Entrada VENT-18',NULL)`)
  assert.equal(entry.stock, movement.stock + 2)
  assert.equal(query(`SELECT stock FROM public.products WHERE id = ${literal(registered.id)}`), String(entry.stock))
  assert.equal(query(`SELECT indisvalid AND indisunique FROM pg_index
    WHERE indexrelid = 'public.products_canonical_gtin_uidx'::regclass`), "t")
  const duplicateGtin = literal(JSON.stringify({ name: "GTIN duplicado", barcode: "0123456789012",
    barcodeKind: "gtin", category: "GENERAL", price: "10.00", costPrice: "5.00" }))
  sell("admin", `SELECT public.register_product(${duplicateGtin})`, /23505:.*products_canonical_gtin_uidx/)
  console.log("OK · VENT-18: rollback, ACL, eliminación, historial, desactivación, stock y GTIN")
}
