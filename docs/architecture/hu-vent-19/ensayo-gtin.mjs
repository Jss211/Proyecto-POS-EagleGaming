import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

// Ejecutar después del ensayo VENT-18, que deja instalado el índice auxiliar sobre updatedAt.
export async function verifyStatusGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered }) {
  const directory = join(repo, "docs/architecture/hu-vent-19")
  const migration = await readFile(join(directory, "permiso-gtin-estado.sql"), "utf8")
  const diagnosis = await readFile(join(directory, "diagnostico.sql"), "utf8")
  const helper = "product_registration_private.canonical_gtin(text)"
  const grant = `GRANT EXECUTE ON FUNCTION ${helper} TO eagle_product_status;`
  const residual = /VENT-19 detectó EXECUTE residual/
  const acl = () => JSON.parse(query(`SELECT jsonb_agg(jsonb_build_array(grantor, grantee, privilege_type, is_grantable)
      ORDER BY grantor, grantee, privilege_type)
    FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl)
    WHERE p.oid = '${helper}'::regprocedure`))
  const statusOid = query("SELECT 'eagle_product_status'::regrole::oid")
  const stamp = id => query(`SELECT "updatedAt" FROM public.products WHERE id = ${literal(id)}`)
  const change = (id, active) => `SELECT public.set_product_active(${literal(id)},${literal(stamp(id))},${active})`

  assert.match(query(diagnosis), /vent19_entorno\|17\.12\|on/)
  assert.equal(query(`SELECT has_schema_privilege('eagle_product_status','product_registration_private','USAGE')
    AND NOT has_function_privilege('eagle_product_status','${helper}','EXECUTE')
    AND has_function_privilege('eagle_inventory_entry','${helper}','EXECUTE')`), "t")
  assert.equal(query(`SELECT EXISTS (
    SELECT FROM pg_index WHERE indexrelid = 'public.synthetic_products_updates'::regclass AND indisvalid)`), "t")
  const original = state()
  sell("admin", change(registered.id, true), /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), original)

  // El arnés simula ACL por defecto de plataforma. La migración debe detenerse ante esa exposición.
  const platformAcl = acl()
  assert.equal(query(`SELECT has_function_privilege('service_role','${helper}','EXECUTE')`), "t")
  query(migration, "postgres", residual)
  assert.deepEqual(acl(), platformAcl)
  query(`REVOKE EXECUTE ON FUNCTION ${helper} FROM service_role;`) // Ajuste únicamente de la fixture.

  const before = acl()
  query(`CREATE ROLE vent19_bridge;
    GRANT eagle_product_status TO vent19_bridge WITH INHERIT FALSE, SET TRUE;
    GRANT vent19_bridge TO authenticated WITH INHERIT FALSE, SET TRUE;`, bootstrap)
  query(migration, "postgres", residual)
  assert.deepEqual(acl(), before)
  query("DROP ROLE vent19_bridge", bootstrap)

  assert.ok(migration.includes(grant))
  query(migration.replace(grant, `${grant} RAISE EXCEPTION 'vent19 rollback after grant';`),
    "postgres", /vent19 rollback after grant/)
  assert.deepEqual(acl(), before)
  assert.equal(state(), original)

  query(migration)
  const after = acl()
  assert.deepEqual(after.filter(row => row[1] !== statusOid), before)
  assert.deepEqual(after.filter(row => row[1] === statusOid).map(row => row.slice(2)), [["EXECUTE", false]])
  query(migration)
  assert.deepEqual(acl(), after)
  assert.equal(state(), original)
  assert.match(query(diagnosis), /eagle_product_status\|f\|f\|f\|f\|t\|f\|t\|f\|t\|t/)

  sell("cashier", change(registered.id, true), /42501:/)
  sell("admin", "SELECT product_registration_private.canonical_gtin('123456789012')", /42501:/)
  sell("admin", "UPDATE public.products SET \"isActive\" = true WHERE id = 'vent18-sale'", /42501:/)
  const history = sell("admin", "SELECT public.list_inventory_movements(0,100)")
  for (const id of [registered.id, "vent18-sale"]) {
    assert.equal(sell("admin", change(id, true)).isActive, true)
    assert.equal(sell("admin", change(id, false)).isActive, false)
    sell("admin", `SELECT public.delete_product(${literal(id)})`, /23503:/)
  }
  assert.deepEqual(sell("admin", "SELECT public.list_inventory_movements(0,100)"), history)
  assert.deepEqual(JSON.parse(state()).items, JSON.parse(original).items)
  const beforeSale = state()
  sell("admin", request(2190, [product("vent18-sale", 1, 1000)], "admin-open", 1000), /22023: PRODUCT_INACTIVE/)
  assert.equal(state(), beforeSale)
  assert.equal(sell("admin", change("vent18-sale", true)).isActive, true)
  const sale = sell("admin", request(2190, [product("vent18-sale", 1, 1000)], "admin-open", 1000))
  assert.equal(sale.totalCents, 1000)
  assert.equal(query(`SELECT stock FROM public.products WHERE id = 'vent18-sale'`), "1")

  const stock = Number(query(`SELECT stock FROM public.products WHERE id = ${literal(registered.id)}`))
  const entry = sell("admin", `SELECT public.record_inventory_entry(
    '00000000-0000-0000-0000-000000002191',${literal(registered.id)},2,'Entrada VENT-19',NULL)`)
  assert.equal(entry.stock, stock + 2)
  const gtin = literal(JSON.stringify({ name: "Duplicado VENT-19", barcode: "0123456789012",
    barcodeKind: "gtin", category: "GENERAL", price: "10.00", costPrice: "5.00" }))
  sell("admin", `SELECT public.register_product(${gtin})`, /23505:.*products_canonical_gtin_uidx/)

  // El editor tiene otro contrato. Su eventual ajuste requiere un alcance separado.
  const beforeEdit = state()
  const edit = literal(JSON.stringify({ name: "Edición VENT-19", sku: null, category: "GENERAL",
    description: null, price: "10.00" }))
  sell("admin", `SELECT public.update_product('vent18-sale',${literal(stamp("vent18-sale"))},${edit})`,
    /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), beforeEdit)
  console.log("OK · VENT-19: cambio de estado no-HOT, GTIN, stock, historial, permisos y rollback")
}
