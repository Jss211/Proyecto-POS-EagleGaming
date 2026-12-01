import assert from "node:assert/strict"

export async function verifySalesPilot({ query, sell, request, product, uuid, literal, state, openSession, closeSession, bootstrap }) {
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
