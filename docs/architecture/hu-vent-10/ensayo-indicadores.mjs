import assert from "node:assert/strict"

export function verifyDashboardIndicators({ query, sell, state }) {
  query(`UPDATE public.sales SET "paymentMethod" = 'YAPE' WHERE id = 'history-e';
    INSERT INTO public.sale_items (id, "saleId", "productId", quantity, "unitPrice", subtotal)
    VALUES ('dashboard-line', 'history-e', 'multi-a', 2, 2.50, 5.00)`)
  const before = state()
  const rpc = "SELECT public.get_pos_sales_indicators('2024-06-01', '2024-06-02', 'day')"
  const admin = sell("admin", rpc)
  assert.deepEqual([admin.revenueCents, admin.transactions, admin.units, admin.ticketCents, admin.cancelled], [1000, 2, 3, 500, 1])
  assert.equal(admin.previousRevenueCents, 500)
  assert.deepEqual(admin.buckets, [{ start: "2024-06-01", end: "2024-06-01", amountCents: 1000 }])
  assert.deepEqual(admin.topProducts.map(row => [row.id, row.units, row.revenueCents]), [["multi-a", 2, 500], ["one", 1, 500]])
  assert.deepEqual(admin.payments, [{ method: "EFECTIVO", count: 1 }, { method: "YAPE", count: 1 }])
  assert.deepEqual(admin.recent.map(row => row.id), ["history-e", "history-b"])
  const own = sell("cashier", rpc)
  assert.deepEqual([own.revenueCents, own.transactions, own.units, own.ticketCents, own.cancelled], [500, 1, 1, 500, 1])
  assert.deepEqual(own.recent.map(row => row.id), ["history-b"])
  for (const [actor, stats] of [["admin", admin], ["cashier", own]]) {
    const history = sell(actor, "SELECT public.list_pos_sales(NULL,'2024-06-01','2024-06-02',NULL,'COMPLETADA',1,50)")
    assert.equal(history.rows.length, stats.transactions)
    assert.equal(history.rows.reduce((sum, row) => sum + row.totalCents, 0), stats.revenueCents)
  }
  const empty = sell("admin", "SELECT public.get_pos_sales_indicators('2024-05-01','2024-05-03','day')")
  assert.deepEqual([empty.revenueCents, empty.transactions, empty.units, empty.ticketCents, empty.recent], [0, 0, 0, null, []])
  assert.deepEqual(empty.buckets.map(row => row.amountCents), [0, 0])
  const monthly = sell("admin", "SELECT public.get_pos_sales_indicators('2024-05-01','2024-07-01','month')")
  assert.deepEqual(monthly.buckets, [{ start: "2024-05-01", end: "2024-05-31", amountCents: 500 },
    { start: "2024-06-01", end: "2024-06-30", amountCents: 1500 }])
  sell("client", rpc, /42501: INDICATORS_FORBIDDEN/, "authenticated", "ADMIN")
  sell("admin", rpc, /42501: permission denied/, "anon")
  sell("admin", "SELECT public.get_pos_sales_indicators('2024-06-01','2024-06-01','day')", /22023: INDICATORS_INVALID_RANGE/)
  sell("cashier", "SELECT total FROM public.sales", /42501: permission denied/)
  assert.equal(state(), before)
  console.log("OK · VENT-10: indicadores por cajero, límites Lima, exclusión de anuladas, ranking y coincidencia con historial")
}
