const assert = require("node:assert/strict")
const { resolve } = require("node:path")
const test = require("node:test")
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const { createLoader } = require("./load-ts.cjs")

// Datos de ejemplo con la forma que devuelven las RPC de VENT-09 y VENT-10.
const cashier = "00000000-0000-0000-0000-000000000002"
const rows = [
  { id: "s2", folio: "V-000002", cashierId: cashier, status: "COMPLETADA", createdAt: "2026-12-02T15:00:00.000Z", totalCents: 59000 },
  { id: "s1", folio: "V-000001", cashierId: cashier, status: "COMPLETADA", createdAt: "2026-12-01T15:00:00.000Z", totalCents: 10000 },
]
const indicators = {
  revenueCents: 69000, transactions: 2, previousRevenueCents: 50000, units: 3, cancelled: 1, ticketCents: 34500,
  buckets: [{ start: "2026-12-01", end: "2026-12-01", amountCents: 10000 }, { start: "2026-12-02", end: "2026-12-02", amountCents: 59000 }],
  topProducts: [{ id: "p2", name: "Monitor 27\", 144Hz", units: 1, revenueCents: 59000 }, { id: "p1", name: "=Mouse", units: 2, revenueCents: 10000 }],
  payments: [{ method: "EFECTIVO", count: 1 }, { method: "YAPE", count: 1 }],
  recent: rows.map(row => ({ id: row.id, folio: row.folio, cashierId: row.cashierId, method: "EFECTIVO", totalCents: row.totalCents, createdAt: row.createdAt })),
}
const sale = {
  id: "s1", folio: "V-000001", cashierId: cashier, status: "COMPLETADA", createdAt: "2026-12-01T15:00:00.000Z",
  totalCents: 10000, paymentMethod: "EFECTIVO", amountPaidCents: 15000, changeCents: 5000, subtotalCents: 10000,
  lines: [{ id: "l1", productId: "p1", catalogName: "Mouse gamer", quantity: 2, unitPriceCents: 5000, subtotalCents: 10000 }],
  tax: { inclusive: true, rateBasisPoints: 1800, baseCents: 8475, igvCents: 1525 },
}
function fakeRpc({ canFilterCashier = true, list = rows, hasMore = false, stats = indicators, failure } = {}) {
  const calls = []
  const rpc = async (name, args) => {
    calls.push([name, args])
    if (failure?.[name]) return { ok: false, reason: failure[name] }
    if (name === "get_pos_sales_indicators") return { ok: true, data: structuredClone(stats) }
    if (name === "list_pos_sales") return { ok: true, data: { canFilterCashier, hasMore, rows: structuredClone(list) } }
    if (name === "get_pos_sale") return { ok: true, data: args.p_sale_id === sale.id ? structuredClone(sale) : null }
    throw new Error(`RPC inesperada ${name}`)
  }
  return { rpc, calls }
}

const loader = createLoader()
const service = loader.src("modules/reports/reports-service.ts")
const posRpc = loader.src("lib/pos-rpc.ts")

test("las banderas siguen apagadas y la lectura REAL no toca el cliente remoto", async () => {
  assert.equal(posRpc.posRpcReadsEnabled, false)
  assert.equal(posRpc.posRpcWritesEnabled, false)
  assert.deepEqual(await posRpc.createPosRpc("u:s")("list_pos_sales", {}), { ok: false, reason: "DISABLED" })
  assert.deepEqual(await service.readSalesReport(posRpc.createPosRpc("u:s"), "MES", "2026-12-07"), { ok: false, reason: "DISABLED" })
  assert.equal(loader.stats.remoteCalls, 0)
})

test("con la bandera apagada Reportes muestra DEMO aunque haya sesión", () => {
  const ReportsPage = loader.src("modules/reports/ReportsPage.tsx").default
  for (const session of [undefined, "u:s"]) {
    const html = renderToStaticMarkup(React.createElement(ReportsPage, { session }))
    assert.match(html, /Analíticas DEMO/)
    assert.doesNotMatch(html, /Reportes de ventas<\/h1>/)
  }
  assert.equal(loader.stats.remoteCalls, 0)
})

test("rangos Lima y agrupación por período", () => {
  assert.deepEqual(service.reportRange("HOY", "2026-12-07"), { range: { start: "2026-12-07", end: "2026-12-07" }, bucket: "today" })
  assert.deepEqual(service.reportRange("SEMANA", "2026-12-07"), { range: { start: "2026-12-07", end: "2026-12-13" }, bucket: "week" })
  assert.deepEqual(service.reportRange("SEMANA", "2026-12-06"), { range: { start: "2026-11-30", end: "2026-12-06" }, bucket: "week" })
  assert.deepEqual(service.reportRange("MES", "2026-02-15"), { range: { start: "2026-02-01", end: "2026-02-28" }, bucket: "last30" })
  assert.deepEqual(service.reportRange("ANIO", "2026-12-07"), { range: { start: "2026-01-01", end: "2026-12-31" }, bucket: "month" })
})

test("ADMIN ve todas las cajas: argumentos de ambas RPC y coincidencia de totales", async () => {
  const { rpc, calls } = fakeRpc()
  const result = await service.readSalesReport(rpc, "MES", "2026-12-07")
  assert.equal(result.ok, true)
  assert.equal(result.value.scope, "ADMIN")
  assert.deepEqual(calls, [
    ["get_pos_sales_indicators", { p_from: "2026-12-01", p_until: "2027-01-01", p_bucket: "day" }],
    ["list_pos_sales", { p_folio: null, p_from: "2026-12-01", p_until: "2027-01-01", p_cashier_id: null,
      p_status: "COMPLETADA", p_page: 1, p_limit: 50 }],
  ])
  assert.equal(result.value.indicators.revenueCents, 69000)
  assert.equal(Math.round(result.value.indicators.growth), 38)
  assert.deepEqual(result.value.sales.rows.map(row => row.id), ["s2", "s1"])
  const filtered = await service.readSalesReport(fakeRpc({ list: [rows[0]] }).rpc, "ANIO", "2026-12-07", cashier)
  assert.equal(filtered.ok, true, "el filtro de cajero de ADMIN no exige coincidir con los indicadores globales")
})

test("CAJERO solo lo suyo: sin filtro de cajero y con rechazo si lo intenta", async () => {
  const own = await service.readSalesReport(fakeRpc({ canFilterCashier: false }).rpc, "MES", "2026-12-07")
  assert.equal(own.ok && own.value.scope, "CAJERO")
  const forced = await service.readSalesReport(fakeRpc({ canFilterCashier: false }).rpc, "MES", "2026-12-07", "otro")
  assert.deepEqual(forced, { ok: false, reason: "FORBIDDEN" })
  for (const reason of ["FORBIDDEN", "NETWORK", "DISABLED"]) {
    assert.deepEqual(await service.readSalesReport(fakeRpc({ failure: { list_pos_sales: reason } }).rpc, "HOY", "2026-12-07"),
      { ok: false, reason })
    assert.deepEqual(await service.readSalesReport(fakeRpc({ failure: { get_pos_sales_indicators: reason } }).rpc, "HOY", "2026-12-07"),
      { ok: false, reason })
  }
})

test("respuestas inconsistentes o mal formadas no se muestran", async () => {
  const mismatch = await service.readSalesReport(fakeRpc({ list: [rows[0]] }).rpc, "MES", "2026-12-07")
  assert.deepEqual(mismatch, { ok: false, reason: "UNVERIFIED" })
  const partial = await service.readSalesReport(fakeRpc({ list: [rows[0]], hasMore: true }).rpc, "MES", "2026-12-07")
  assert.equal(partial.ok, true, "con más páginas no se puede exigir la coincidencia")
  const broken = await service.readSalesReport(fakeRpc({ stats: { ...indicators, ticketCents: 1 } }).rpc, "MES", "2026-12-07")
  assert.deepEqual(broken, { ok: false, reason: "UNVERIFIED" })
  const badRow = await service.readSalesReport(fakeRpc({ list: [{ ...rows[0], totalCents: "590" }] }).rpc, "MES", "2026-12-07")
  assert.deepEqual(badRow, { ok: false, reason: "UNVERIFIED" })
})

test("CSV real con comillas y sin fórmulas ejecutables", async () => {
  const result = await service.readSalesReport(fakeRpc().rpc, "MES", "2026-12-07")
  const csv = service.salesReportCsv(result.value, "2026-12-07")
  assert.match(csv, /^Reporte de ventas REAL - EagleGaming\nAlcance,Todas las cajas\n/)
  assert.match(csv, /\n"Monitor 27"", 144Hz",1,590\.00\n/)
  assert.match(csv, /\n"'=Mouse",2,100\.00\n/)
  assert.match(csv, /\nV-000001,2026-12-01T15:00:00\.000Z,00000000-0000-0000-0000-000000000002,100\.00$/)
  assert.equal(service.toCsv([["-1+1", 5, "a;b"]]), `"'-1+1",5,"a;b"`)
})

test("comprobante interno A4 de una venta obtenida con get_pos_sale", async () => {
  const reader = loader.src("modules/sales/sales-service.ts").createSalesHistoryReader(fakeRpc().rpc)
  const detail = await reader.detail("s1")
  assert.equal(detail.ok, true)
  const { prepareInternalSaleTicket, INTERNAL_A4_NOTICE } = loader.src("modules/sales/sales-internal-ticket.ts")
  const { InternalSaleA4 } = loader.src("modules/sales/InternalSaleA4.tsx")
  const html = renderToStaticMarkup(React.createElement(InternalSaleA4, { sale: prepareInternalSaleTicket(detail.value) }))
  assert.match(INTERNAL_A4_NOTICE, /COMPROBANTE INTERNO - NO ES COMPROBANTE DE PAGO TRIBUTARIO/)
  assert.equal(html.split(INTERNAL_A4_NOTICE).length, 3)
  for (const text of ["billing-a4-paper", 'data-internal-sale="s1"', "V-000001", "Mouse gamer", "84.75", "15.25", "100.00", "150.00", "50.00"]) {
    assert.ok(html.includes(text), text)
  }
  assert.doesNotMatch(html, /RUC|FACTURA|BOLETA ELECTR/i)
  assert.deepEqual(await reader.detail("otra"), { ok: false, reason: "NOT_FOUND" })
  assert.equal(prepareInternalSaleTicket({ ...detail.value, status: "ANULADA" }), null, "las anuladas no se imprimen")
  const { RealSalesRecordDetail } = loader.src("modules/sales/SalesRecordDetail.tsx")
  const modal = renderToStaticMarkup(React.createElement(RealSalesRecordDetail, { sale: detail.value, onClose() {} }))
  assert.match(modal, /Imprimir A4 interno/)
  assert.match(modal, /Vista previa del comprobante interno · A4/)
})

test("useBrowserA4Print imprime la hoja REAL aislada y conserva el flujo DEMO", () => {
  const state = []
  let index = 0
  const react = {
    useRef: () => (state[index++] ??= { current: undefined }),
    useState: initial => {
      const slot = index++
      if (!(slot in state)) state[slot] = initial
      return [state[slot], value => { state[slot] = value }]
    },
    useEffect: () => {},
  }
  const body = []
  let printed = 0
  globalThis.document = {
    getElementById: id => body.find(node => node.id === id) ?? null,
    createElement: () => ({ id: "", children: [], append(child) { this.children.push(child) }, remove() { body.splice(body.indexOf(this), 1) } }),
    body: { append: node => body.push(node) },
  }
  globalThis.window = { print: () => { printed++ } }
  try {
    const { useBrowserA4Print } = createLoader({ overrides: { react } })
      .load(resolve(__dirname, "../src/modules/billing/useBrowserA4Print.ts"))
    const render = () => { index = 0; return useBrowserA4Print("s1") }
    assert.equal(render().print(null), false)
    assert.match(render().notice, /no está lista/)
    const source = { cloneNode: deep => ({ clone: deep, sale: "s1" }) }
    assert.equal(render().print(source), true)
    assert.equal(printed, 1)
    assert.equal(body.length, 1)
    assert.equal(body[0].id, "billing-a4-print-root")
    assert.deepEqual(body[0].children, [{ clone: true, sale: "s1" }])
    assert.equal(render().busy, true)
    assert.equal(render().print(source), false, "no abre un segundo cuadro mientras el primero sigue abierto")
    assert.equal(printed, 1)
  } finally {
    delete globalThis.document
    delete globalThis.window
  }
})
