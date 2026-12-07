import assert from "node:assert/strict"

export function verifySalesHistory({ query, sell, uuid, literal, state, adminSale }) {
  const list = ({ folio = null, from = null, until = null, cashier = null, status = null, page = 1, limit = 8 } = {}) => {
    const arg = value => value === null ? "NULL" : literal(value)
    return `SELECT public.list_pos_sales(${[folio, from, until, cashier, status].map(arg).join(",")}, ${page}, ${limit})`
  }
  const detail = id => `SELECT coalesce(public.get_pos_sale(${literal(id)}), 'null'::jsonb)`
  query(`INSERT INTO public.sales (id, folio, "cashierId", total, "amountPaid", status, "createdAt") VALUES
    ('history-a','HIST-09-A',${literal(uuid(2))},5,5,'COMPLETADA','2024-06-01 04:59:59.999'),
    ('history-b','HIST-09-B',${literal(uuid(2))},5,5,'COMPLETADA','2024-06-01 05:00:00.000'),
    ('history-c','HIST-09-C',${literal(uuid(2))},5,5,'ANULADA','2024-06-02 04:59:59.999'),
    ('history-d','HIST-09-D',${literal(uuid(1))},5,5,'COMPLETADA','2024-06-02 05:00:00.000'),
    ('history-e','HIST-09-E',${literal(uuid(1))},5,5,'COMPLETADA','2024-06-01 05:00:00.000');
    INSERT INTO public.sale_items (id, "saleId", "productId", quantity, "unitPrice", subtotal)
      VALUES ('history-line','history-b','one',1,5,5); `)
  const before = state()
  assert.deepEqual(sell("cashier", list({ folio: "missing" })), { rows: [], hasMore: false, canFilterCashier: false })
  assert.deepEqual(sell("admin", list({ folio: "hist-09-b" })).rows.map(row => row.id), ["history-b"])
  const day = { from: "2024-06-01", until: "2024-06-02", folio: "HIST-09-" }
  assert.deepEqual(sell("admin", list(day)).rows.map(row => row.id), ["history-c", "history-e", "history-b"])
  assert.deepEqual(sell("cashier", list(day)).rows.map(row => row.id), ["history-c", "history-b"])
  assert.deepEqual(sell("admin", list({ ...day, cashier: uuid(2), status: "ANULADA" })).rows.map(row => row.id), ["history-c"])
  const first = sell("admin", list({ ...day, limit: 2 }))
  const second = sell("admin", list({ ...day, limit: 2, page: 2 }))
  assert.deepEqual([first.hasMore, second.hasMore, first.canFilterCashier], [true, false, true])
  assert.deepEqual([...first.rows, ...second.rows].map(row => row.id), ["history-c", "history-e", "history-b"])
  assert.equal(sell("cashier", detail(adminSale.id)), null)
  assert.equal(sell("cashier", detail("history-missing")), null)
  const historical = sell("cashier", detail("history-b"))
  assert.equal(historical.tax, null)
  assert.equal(historical.subtotalCents, 500)
  assert.equal(historical.lines[0].catalogName, "one")
  const live = sell("admin", detail(adminSale.id))
  assert.deepEqual(live.tax, adminSale.tax)
  for (const field of ["id", "folio", "createdAt", "totalCents", "amountPaidCents", "changeCents", "subtotalCents"]) {
    assert.equal(live[field], adminSale[field])
  }
  assert.deepEqual(live.lines.map(line => [line.productId, line.quantity, line.unitPriceCents, line.subtotalCents]),
    adminSale.items.map(line => [line.productId, line.quantity, line.unitPriceCents, line.subtotalCents]))
  sell("cashier", list({ cashier: uuid(2) }), /42501: HISTORY_FORBIDDEN/)
  sell("client", list(), /42501: HISTORY_FORBIDDEN/, "authenticated", "ADMIN")
  sell("client", detail("history-b"), /42501: HISTORY_FORBIDDEN/)
  sell("admin", list({ page: 0 }), /22023: HISTORY_INVALID_FILTER/)
  sell("admin", list(), /42501: permission denied/, "anon")
  for (const table of ["public.sales", "public.sale_items", "sales_private.requests"]) {
    sell("admin", `SELECT * FROM ${table}`, /42501: permission denied/)
  }
  assert.equal(state(), before)
  console.log("OK · VENT-09: historial propio, filtros Lima, paginación, detalle, IGV persistido y permisos de solo lectura")
}
