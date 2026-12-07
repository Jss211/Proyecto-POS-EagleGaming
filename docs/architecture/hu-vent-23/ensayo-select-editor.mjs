import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export async function verifyExtendedEditor({ query, sell, literal, state, bootstrap, repo }) {
  const sql = await readFile(join(repo, "docs/architecture/hu-vent-23/permiso-select-editor.sql"), "utf8")
  const rpc = "public.update_product(text,timestamp without time zone,jsonb)"
  const acl = () => JSON.parse(query(`SELECT jsonb_agg(jsonb_build_array(a.attname, x.grantor::text,
       x.grantee::text, x.privilege_type, x.is_grantable) ORDER BY a.attname,x.grantor,x.grantee,x.privilege_type)
    FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
    WHERE a.attrelid = 'public.products'::regclass`))
  const editorOid = query("SELECT 'eagle_product_editor'::regrole::oid")
  const beforeAcl = acl()
  const before = state()
  const payload = { name: "Edición extendida VENT-23", category: "ACCESORIOS", price: "12.00",
    sku: null, description: null, brand: "Prueba VENT-23", imageUrl: "https://fixture.invalid/producto.png",
    specs: "Especificación sintética", minStock: 4 }
  const edit = data => {
    const version = query(`SELECT "updatedAt" FROM public.products WHERE id = 'vent18-sale'`)
    return `SELECT public.update_product('vent18-sale',${literal(version)},${literal(JSON.stringify(data))})`
  }
  assert.equal(query(`SELECT indisvalid FROM pg_index WHERE indexrelid = 'public.synthetic_products_updates'::regclass`), "t")
  sell("admin", edit(payload), /42501: permission denied for table products/)
  query(sql, "postgres", /Acceso indirecto o ejecución de la RPC fuera del contrato/)
  assert.deepEqual(acl(), beforeAcl)
  // La fixture instala EXECUTE por defecto para service_role. Corregir solo la fixture.
  query(`REVOKE EXECUTE ON FUNCTION ${rpc}, public.can_update_product() FROM service_role;`, bootstrap)
  query(`CREATE ROLE vent23_editor_puente;
    GRANT eagle_product_editor TO vent23_editor_puente WITH INHERIT FALSE, SET TRUE;
    GRANT vent23_editor_puente TO authenticated WITH INHERIT FALSE, SET TRUE;`, bootstrap)
  query(sql, "postgres", /Editor con atributos o membresías incompatibles/)
  assert.deepEqual(acl(), beforeAcl)
  query("DROP ROLE vent23_editor_puente", bootstrap)

  query("CREATE POLICY vent23_editor_abierta ON public.products FOR SELECT TO PUBLIC USING (true)")
  query(sql, "postgres", /RLS de edición incompatible/)
  assert.deepEqual(acl(), beforeAcl)
  query("DROP POLICY vent23_editor_abierta ON public.products")

  const grant = 'GRANT SELECT ("imageUrl", brand, specs, "minStock") ON public.products TO eagle_product_editor;'
  assert.ok(sql.includes(grant))
  query(sql.replace(grant, `${grant} RAISE EXCEPTION 'rollback después del grant';`), "postgres", /rollback después del grant/)
  assert.deepEqual(acl(), beforeAcl)
  assert.equal(state(), before)

  query(sql)
  const added = row => row[2] === editorOid && row[3] === "SELECT" && ["brand","imageUrl","minStock","specs"].includes(row[0])
  const afterAcl = acl()
  assert.deepEqual(afterAcl.filter(row => !added(row)), beforeAcl)
  assert.deepEqual(afterAcl.filter(added).map(row => [row[0],row[4]]),
    [["brand",false],["imageUrl",false],["minStock",false],["specs",false]])
  assert.equal(state(), before)
  query(sql)
  assert.deepEqual(acl(), afterAcl)

  for (const role of ["anon","service_role"]) {
    query(`BEGIN; SET LOCAL ROLE ${role}; ${edit(payload)}; COMMIT;`, bootstrap, /42501:/)
  }
  sell("cashier", edit(payload), /42501:/)
  sell("admin", `UPDATE public.products SET brand = 'directo' WHERE id = 'vent18-sale'`, /42501:/)
  assert.deepEqual(sell("admin", edit(payload)), { id: "vent18-sale" })
  assert.deepEqual(sell("admin", edit({ name: payload.name, category: payload.category, price: payload.price })), { id: "vent18-sale" })
  assert.equal(query(`SELECT "imageUrl",brand,specs,"minStock" FROM public.products WHERE id = 'vent18-sale'`),
    "https://fixture.invalid/producto.png|Prueba VENT-23|Especificación sintética|4")
  assert.deepEqual(JSON.parse(state()).movements, JSON.parse(before).movements)
  assert.deepEqual(JSON.parse(state()).items, JSON.parse(before).items)
  console.log("OK · SELECT mínimo del editor: edición extendida no-HOT, ACL, RLS, membresías y rollback")
}
