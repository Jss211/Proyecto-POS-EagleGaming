import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export async function verifyEditorGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered }) {
  const directory = join(repo, "docs/architecture/hu-vent-20")
  const migration = await readFile(join(directory, "permiso-gtin-edicion.sql"), "utf8")
  const diagnosis = await readFile(join(directory, "diagnostico.sql"), "utf8")
  const helper = "product_registration_private.canonical_gtin(text)"
  const grant = `GRANT EXECUTE ON FUNCTION ${helper} TO eagle_product_editor;`
  const acl = () => JSON.parse(query(`SELECT jsonb_agg(jsonb_build_array(grantor, grantee, privilege_type, is_grantable)
    ORDER BY grantor, grantee, privilege_type)
    FROM pg_proc p CROSS JOIN LATERAL aclexplode(p.proacl)
    WHERE p.oid = '${helper}'::regprocedure`))
  const editorOid = query("SELECT 'eagle_product_editor'::regrole::oid")
  const id = "vent18-sale"
  const stamp = target => query(`SELECT "updatedAt" FROM public.products WHERE id = ${literal(target)}`)
  const fields = { name: "Producto VENT-20", category: "GENERAL", price: "10.00", sku: null, description: null }
  const edit = (payload, version = stamp(id)) =>
    `SELECT public.update_product(${literal(id)},${literal(version)},${literal(JSON.stringify(payload))})`
  const change = (target, active) =>
    `SELECT public.set_product_active(${literal(target)},${literal(stamp(target))},${active})`

  const catalog = query(diagnosis)
  assert.match(catalog, /vent20_entorno\|17\.12\|on/)
  assert.match(catalog, /products_canonical_gtin_uidx[^\r\n]*canonical_gtin\(text\)/)
  assert.equal(query(`SELECT indisvalid FROM pg_index WHERE indexrelid = 'public.synthetic_products_updates'::regclass`), "t")
  const original = state()
  sell("admin", edit(fields), /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), original)
  const before = acl()

  query(`CREATE ROLE vent20_bridge;
    GRANT eagle_product_editor TO vent20_bridge WITH INHERIT FALSE, SET TRUE;
    GRANT vent20_bridge TO authenticated WITH INHERIT FALSE, SET TRUE;`, bootstrap)
  query(migration, "postgres", /VENT-20 detectó EXECUTE residual/)
  assert.deepEqual(acl(), before)
  query("DROP ROLE vent20_bridge", bootstrap)
  query(`ALTER FUNCTION ${helper} CALLED ON NULL INPUT`)
  query(migration, "postgres", /VENT-20 requiere canonical_gtin/)
  assert.deepEqual(acl(), before)
  query(`ALTER FUNCTION ${helper} STRICT`)
  assert.ok(migration.includes(grant))
  query(migration.replace(grant, `${grant} RAISE EXCEPTION 'vent20 rollback after grant';`),
    "postgres", /vent20 rollback after grant/)
  assert.deepEqual(acl(), before)
  assert.equal(state(), original)
  query(migration)
  const after = acl()
  assert.deepEqual(after.filter(row => row[1] !== editorOid), before)
  assert.deepEqual(after.filter(row => row[1] === editorOid).map(row => row.slice(2)), [["EXECUTE", false]])
  query(migration)
  assert.deepEqual(acl(), after)
  assert.equal(state(), original)

  const version = stamp(id)
  assert.deepEqual(sell("admin", edit(fields, version)), { id })
  sell("admin", edit(fields, version), /P0002:/)
  assert.deepEqual(sell("admin", edit({ ...fields, price: "12.00" })), { id })
  const saved = { ...fields, price: "12.00", category: "ACCESORIOS" }
  assert.deepEqual(sell("admin", edit(saved)), { id })
  assert.equal(query(`SELECT name, price, category FROM public.products WHERE id = ${literal(id)}`),
    "Producto VENT-20|12.00|ACCESORIOS")

  const beforeDenials = state()
  sell("admin", edit({ ...saved, costPrice: "7.00" }), /22023: Campos de edición inválidos/)
  sell("admin", edit({ ...saved, barcode: "0123456789012" }), /22023: Campos de edición inválidos/)
  sell("cashier", edit(saved), /42501:/)
  sell("admin", `UPDATE public.products SET "costPrice" = 7 WHERE id = ${literal(id)}`, /42501:/)
  sell("admin", `UPDATE public.products SET barcode = '0123456789012' WHERE id = ${literal(id)}`, /42501:/)
  sell("admin", `DELETE FROM public.products WHERE id = ${literal(id)}`, /42501:/)
  sell("admin", "SELECT product_registration_private.canonical_gtin('123456789012')", /42501:/)
  assert.equal(state(), beforeDenials)

  const draft = { name: "GTIN VENT-20", barcode: "036000291452", barcodeKind: "gtin",
    category: "GENERAL", price: "11.00", costPrice: "7.00" }
  const fresh = sell("admin", `SELECT public.register_product(${literal(JSON.stringify(draft))})`)
  assert.equal(query(`SELECT barcode, "costPrice" FROM public.products WHERE id = ${literal(fresh.id)}`),
    "036000291452|7.00")
  const beforeDuplicate = state()
  const alias = { ...draft, barcode: "0036000291452" }
  sell("admin", `SELECT public.register_product(${literal(JSON.stringify(alias))})`, /23505:.*products_canonical_gtin_uidx/)
  assert.equal(state(), beforeDuplicate)

  const history = JSON.parse(state()).movements
  assert.equal(sell("admin", change(id, false)).isActive, false)
  sell("admin", request(2200, [product(id, 1, 1200)], "admin-open", 1200), /22023: PRODUCT_INACTIVE/)
  assert.equal(sell("admin", change(id, true)).isActive, true)
  assert.deepEqual(JSON.parse(state()).movements, history)
  sell("admin", `SELECT public.delete_product(${literal(registered.id)})`, /23503:/)
  sell("admin", `SELECT public.delete_product(${literal(id)})`, /23503:/)
  assert.deepEqual(JSON.parse(state()).movements, history)
  const entry = sell("admin", `SELECT public.record_inventory_entry(
    '00000000-0000-0000-0000-000000002201',${literal(id)},2,'Entrada VENT-20',NULL)`)
  const sale = sell("admin", request(2200, [product(id, 1, 1200)], "admin-open", 1200))
  assert.equal(sale.totalCents, 1200)
  assert.equal(Number(query(`SELECT stock FROM public.products WHERE id = ${literal(id)}`)), entry.stock - 1)
  assert.equal(sell("admin", "SELECT public.get_active_cash_shift()").id, "admin-open")

  // Ensayar solo la transacción de Productos. El bloque posterior corresponde a Storage.
  const extended = await readFile(join(repo, "docs/architecture/hu-prod-03/productos-imagen-y-campos.sql"), "utf8")
  const productsTransaction = extended.match(/^BEGIN;[\s\S]*?^COMMIT;$/m)?.[0]
  assert.ok(productsTransaction)
  query(productsTransaction)
  const beforeExtended = state()
  sell("admin", edit(saved), /42501: permission denied for table products/)
  assert.equal(state(), beforeExtended)

  // Simular un destino que ya concede la lectura de esos campos. Revertir toda la simulación.
  const extendedEdit = query(`BEGIN;
    GRANT SELECT ("imageUrl", brand, specs, "minStock") ON public.products TO eagle_product_editor;
    SET LOCAL ROLE authenticated;
    SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
    ${edit({ ...saved, brand: "VENT-20" })};
    ROLLBACK;`, bootstrap)
  assert.deepEqual(JSON.parse(extendedEdit), { id })
  assert.equal(state(), beforeExtended)
  assert.equal(query(`SELECT has_column_privilege('eagle_product_editor','public.products','brand','SELECT')`), "f")
  console.log("OK · VENT-20: edición no-HOT, permisos, rollback, stock e historial; verificado el límite de HU-PROD-03")
}
