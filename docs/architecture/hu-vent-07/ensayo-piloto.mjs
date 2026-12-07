import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { join } from "node:path"

export async function verifySalesPilot({ query, sell, request, product, uuid, literal, state, openSession, closeSession, bootstrap, beforeClose }) {
  const active = "SELECT coalesce(public.get_active_cash_shift(), 'null'::jsonb)"
  const outcome = id => `SELECT public.get_sale_request_result(${literal(uuid(id))})`
  const productId = "vent07-pilot-item"
  query(`INSERT INTO public.products (id, barcode, name, price, "costPrice", stock, "updatedAt")
    VALUES (${literal(productId)}, 'VENT07-SYNTHETIC', 'Producto piloto', 590, 250, 10, timestamp '2026-01-01')`)
  assert.equal(sell("cashier", active), null)
  const shift = sell("cashier", "SELECT public.open_cash_shift(10000)")
  assert.equal(shift.initialCents, 10000)
  assert.equal(shift.cashierId, uuid(2))
  assert.equal(shift.status, "ABIERTO")
  assert.deepEqual(sell("cashier", active), shift)
  assert.notEqual(sell("admin", active)?.id, shift.id)
  const close = `SELECT public.close_cash_shift(${literal(shift.id)}, 69000)`
  sell("admin", close, /22023: CASH_NOT_OPEN/)
  sell("client", active, /42501: CASH_FORBIDDEN/, "authenticated", "ADMIN")
  for (const statement of [
    "INSERT INTO public.sales DEFAULT VALUES", "INSERT INTO public.sale_items DEFAULT VALUES",
    "UPDATE public.products SET stock = 0", "INSERT INTO public.inventory_movements DEFAULT VALUES",
    "UPDATE public.cash_register_shifts SET status = 'CERRADO'", "SELECT receipt FROM sales_private.requests",
  ]) sell("cashier", statement, /42501: permission denied/)

  const pending = request(170, [product(productId, 1, 59000)], shift.id, 59000, 60000)
  const before = state()
  const session = openSession("vent07_disconnected")
  try {
    session.child.stdin.write(`BEGIN; SET LOCAL ROLE authenticated;
      SET LOCAL request.jwt.claims = ${literal(JSON.stringify({ sub: uuid(2), role: "authenticated" }))};
      ${pending};\n`)
    assert.equal(JSON.parse((await session.lines.next()).value).totalCents, 59000)
    assert.deepEqual(sell("cashier", outcome(170)), { status: "INCIERTO", retryAllowed: false })
    assert.deepEqual(sell("admin", outcome(170)), { status: "INEXISTENTE", retryAllowed: false })
    assert.equal(query(`SELECT pg_terminate_backend(pid, 5000)
      FROM pg_stat_activity WHERE application_name = 'vent07_disconnected'`, bootstrap), "t")
  } finally {
    await closeSession(session)
  }
  assert.equal(state(), before)
  assert.deepEqual(sell("cashier", outcome(170)), { status: "INEXISTENTE", retryAllowed: false })

  const sale = request(171, [product(productId, 1, 59000)], shift.id, 59000, 60000)
  const receipt = sell("cashier", sale)
  assert.equal(receipt.totalCents, 59000)
  assert.equal(receipt.amountPaidCents, 60000)
  assert.equal(receipt.changeCents, 1000)
  assert.deepEqual(receipt.tax, { inclusive: true, rateBasisPoints: 1800, baseCents: 50000, igvCents: 9000 })
  assert.equal(receipt.items.length, 1)
  assert.deepEqual(sell("cashier", sale), receipt)
  assert.deepEqual(sell("cashier", outcome(171)), { status: "CONFIRMADO", retryAllowed: false, receipt })
  assert.deepEqual(sell("admin", outcome(171)), { status: "INEXISTENTE", retryAllowed: false })
  assert.equal(query(`SELECT count(*) FROM public.sales WHERE "shiftId" = ${literal(shift.id)}`), "1")
  assert.equal(query(`SELECT count(*) FROM public.sale_items WHERE "saleId" = ${literal(receipt.id)}`), "1")
  assert.equal(query(`SELECT stock FROM public.products WHERE id = ${literal(productId)}`), "9")
  assert.equal(query(`SELECT count(*) FROM public.inventory_movements WHERE "productId" = ${literal(productId)}`), "1")
  assert.equal(query(`SELECT type || '|' || quantity || '|' || "stockBefore" || '|' || "stockAfter"
    FROM public.inventory_movements WHERE "saleItemId" = ${literal(receipt.items[0].saleItemId)}`), "SALIDA_VENTA|1|10|9")
  await beforeClose?.({ receipt, productId })
  const closed = sell("cashier", close)
  assert.equal(closed.status, "CERRADO")
  assert.equal(closed.expectedCents, 69000)
  assert.equal(closed.countedCents, 69000)
  assert.equal(closed.differenceCents, 0)
  sell("cashier", close, /22023: CASH_NOT_OPEN/)
  assert.equal(sell("cashier", active), null)
  assert.deepEqual(sell("cashier", sale), receipt)
  console.log("OK · VENT-07: S/ 100.00 + S/ 590.00 = S/ 690.00; stock 10 → 9, un movimiento, recibo idempotente y rollback")
}

export async function verifyIntegratedSale({ receipt, productId, query, sell, literal, state, db, uuid, repo,
  backendRequire, createApisunatDevelopmentService }) {
  const list = sell("cashier", `SELECT public.list_pos_sales(${literal(receipt.folio)},NULL,NULL,NULL,'COMPLETADA',1,50)`)
  assert.deepEqual(list.rows.map(row => [row.id, row.totalCents]), [[receipt.id, 59000]])
  const detail = sell("cashier", `SELECT public.get_pos_sale(${literal(receipt.id)})`)
  assert.deepEqual(detail.tax, receipt.tax)
  const day = query(`SELECT ((${literal(receipt.createdAt)}::timestamptz AT TIME ZONE 'America/Lima')::date)::text`)
  const range = `${literal(day)},${literal(day)}::date + 1`
  const history = sell("cashier", `SELECT public.list_pos_sales(NULL,${range},NULL,'COMPLETADA',1,50)`)
  const indicators = sell("cashier", `SELECT public.get_pos_sales_indicators(${range},'day')`)
  assert.equal(history.hasMore, false)
  assert.equal(indicators.revenueCents, history.rows.reduce((sum, row) => sum + row.totalCents, 0))
  assert.equal(indicators.transactions, history.rows.length)
  assert.ok(indicators.recent.some(row => row.id === receipt.id))
  assert.ok(indicators.topProducts.some(row => row.id === productId && row.units === 1 && row.revenueCents === 59000))

  const ticket = spawnSync(process.execPath, ["--test", "--test-name-pattern=VENT-14", "test/sales-confirmation.test.cjs"], {
    cwd: join(repo, "frontend"), encoding: "utf8", timeout: 25000, windowsHide: true,
    env: { ...process.env, VENT14_LOCAL_SALE: JSON.stringify(detail) },
  })
  assert.ifError(ticket.error)
  assert.equal(ticket.status, 0, ticket.stdout + ticket.stderr)
  assert.match(ticket.stdout, /VENT-14: ticket desde detalle SQL/)

  const { createApisunatClient } = backendRequire("./dist/modules/billing/apisunat-client")
  const { createApisunatStore } = backendRequire("./dist/modules/billing/apisunat-store")
  const { fiscalBodySha256 } = backendRequire("./dist/modules/billing/apisunat-document")
  const personaId = "api10-fixture"
  const personaToken = "synthetic-fixture"
  const ruc = "20000000028"
  query(`INSERT INTO billing_private.apisunat_dev_series VALUES (${literal(ruc)},'B001',1)`)
  const before = state()
  const connection = db("eagle_billing_worker")
  const restarted = db("eagle_billing_worker")
  let posts = 0
  let reads = 0
  const documentId = "vent14-synthetic"
  try {
    const service = createApisunatDevelopmentService(connection, {
      APISUNAT_ENVIRONMENT: "DESARROLLO", APISUNAT_PERSONA_ID: personaId, APISUNAT_PERSONA_TOKEN: personaToken,
    }, { ruc, series: "B001" })
    const fiscal = { issuedAt: receipt.createdAt,
      issuer: { ruc, legalName: "Emisor ficticio VENT-14", address: "Domicilio de prueba", establishmentCode: "0000" },
      customer: { kind: "anonymous", identificationRequested: false },
      products: [{ productId, code: productId, description: "Producto piloto", unit: "NIU", taxAffectation: "10" }] }
    await assert.rejects(service.prepare(uuid(2), receipt.id, fiscal, 1), { code: "FORBIDDEN" })
    await assert.rejects(service.prepare(uuid(1), receipt.id, { ...fiscal, products: [] }, 1), { code: "INVALID_FISCAL_DATA" })
    assert.equal(query(`SELECT next_number FROM billing_private.apisunat_dev_series WHERE issuer_ruc = ${literal(ruc)}`), "1")
    const draft = await service.prepare(uuid(1), receipt.id, fiscal, 1)
    const { fileName } = draft
    assert.equal(draft.status, "PREPARADO")
    const snapshot = createApisunatStore(connection, { preparedOnly: true })
    const persisted = await snapshot.readFiscalSnapshot({ saleId: receipt.id, fileName, personaId, environment: "DESARROLLO" })
    assert.equal(persisted.sha256, fiscalBodySha256(persisted.body))
    assert.deepEqual(JSON.parse(persisted.body), draft.documentBody)
    const clientFor = store => createApisunatClient({
      store, config: { environment: "DESARROLLO", personaId, personaToken },
      async transport(_url, init) {
        if (init.method === "POST") {
          posts++
          assert.ok(init.body.endsWith(`"documentBody":${persisted.body}}`))
          return Response.json({ status: "PENDIENTE", documentId })
        }
        assert.equal(init.method, "GET")
        reads++
        return Response.json({ status: "ACEPTADO", production: false, personaId, fileName, type: "03" })
      },
    })
    assert.deepEqual(await clientFor(snapshot).submitPersistedBoleta(receipt.id, fileName), { status: "PENDIENTE", documentId })
    assert.equal(query(`SELECT status FROM billing_private.apisunat_documents WHERE sale_id = ${literal(receipt.id)}`), "PENDIENTE")
    await connection.$disconnect()
    const afterRestart = clientFor(createApisunatStore(restarted, { preparedOnly: true }))
    assert.deepEqual(await afterRestart.reconcile(receipt.id, fileName), { status: "ACEPTADO", documentId })
    await assert.rejects(afterRestart.submitPersistedBoleta(receipt.id, fileName), { code: "DUPLICATE_SUBMISSION" })
    assert.deepEqual([posts, reads], [1, 1])
    assert.equal(query(`SELECT status FROM billing_private.apisunat_documents WHERE sale_id = ${literal(receipt.id)}`), "ACEPTADO")
    assert.equal(state(), before)
  } finally {
    await Promise.all([connection.$disconnect(), restarted.$disconnect()])
  }
  console.log("OK · VENT-14: misma venta en historial, indicadores, ticket y boleta; reinicio del cliente y conciliación sin reenvío")
}
