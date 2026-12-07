const assert = require("node:assert/strict")
const { existsSync, readFileSync, writeFileSync } = require("node:fs")
const { dirname, resolve } = require("node:path")
const test = require("node:test")
const ts = require("typescript")
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")

// Carga los módulos TS con las dependencias instaladas y bloquea el cliente remoto.
const loaded = new Map()
let remoteCalls = 0
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports
  const module = { exports: {} }
  loaded.set(file, module)
  const compiled = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: {
    target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  }, fileName: file }).outputText
  const localRequire = id => {
    if (id.endsWith(".css")) return {}
    if (id === "@/lib/company") return { COMPANY_LOGO_URL: "data:image/png;base64," +
      readFileSync(resolve(__dirname, "../public/image.png")).toString("base64") }
    if (id === "@/lib/supabase") return { supabase: new Proxy({}, { get() {
      remoteCalls++
      throw new Error("Acceso remoto inesperado")
    } }) }
    if (id.startsWith("@/")) return load(resolve(__dirname, "../src", id.slice(2) + ".ts"))
    if (!id.startsWith(".")) return require(id)
    const target = resolve(dirname(file), id)
    return load(target + (existsSync(target + ".ts") ? ".ts" : ".tsx"))
  }
  new Function("module", "exports", "require", compiled)(module, module.exports, localRequire)
  return module.exports
}
const sales = file => load(resolve(__dirname, "../src/modules/sales", file))
const { createRealSaleCheckout, completePreparedSale } = sales("sales-confirmation.ts")
const { createSupabaseSaleTransport, createSalesHistoryReader } = sales("sales-service.ts")
const { createSaleAttemptJournal } = sales("sales-attempt-journal.ts")
const { summarizeCart } = sales("sales-model.ts")
const { commitDemoStore, registerDemoSale } = sales("sales-storage.ts")
const { deriveDemoStock } = sales("sales-stock.ts")
const { default: SalesCart } = sales("SalesCart.tsx")
const { createCashShiftFlow, createRpcCashShiftGateway } = load(resolve(__dirname, "../src/modules/cash-register/cash-shifts.ts"))
const { createPosRpc } = load(resolve(__dirname, "../src/lib/pos-rpc.ts"))
const { default: RealCashControls } = load(resolve(__dirname, "../src/modules/cash-register/RealCashControls.tsx"))

const actor = "00000000-0000-4000-8000-000000000001"
const requestId = "00000000-0000-4000-8000-000000000002"
const saleId = "00000000-0000-4000-8000-000000000003"
const shift = { id: "shift-1", cashierId: actor, status: "ABIERTO" }
const product = { id: "test-item", name: "Producto de prueba", sku: "TEST", priceCents: 590, available: 3 }
const items = [{ productId: product.id, quantity: 2 }]
const summary = summarizeCart(items, "0", [product])
const receipt = { id: saleId, folio: `POS-${saleId}`, createdAt: "2026-01-01T10:00:00.000Z",
  paymentMethod: "EFECTIVO", totalCents: 1180, subtotalCents: 1180, discountCents: 0, amountPaidCents: 1200,
  changeCents: 20, tax: { inclusive: true, rateBasisPoints: 1800, baseCents: 1000, igvCents: 180 },
  items: [{ saleItemId: requestId, productId: product.id, quantity: 2, unitPriceCents: 590, subtotalCents: 1180 }] }
const success = { status: 200, error: null, data: receipt }
const checkout = (transport, options = {}) => createRealSaleCheckout(transport, { nextId: () => requestId, ...options })

test("prepara la firma SQL exacta y un único intento mientras espera el recibo", async () => {
  let calls = 0
  let resolveResponse
  const flow = checkout(() => { calls++; return new Promise(resolve => { resolveResponse = resolve }) })
  const prepared = flow.prepare(summary, "12.00", shift, actor)
  assert.deepEqual(prepared.attempt.request, {
    p_request_id: requestId, p_items: [{ productId: product.id, quantity: 2, expectedUnitPriceCents: 590 }],
    p_shift_id: shift.id, p_discount_cents: 0, p_expected_total_cents: 1180, p_amount_paid_cents: 1200,
  })
  const pending = flow.submit()
  assert.equal((await flow.submit()).status, "loading")
  assert.equal(calls, 1)
  resolveResponse(success)
  assert.equal((await pending).receipt.id, saleId)
  assert.equal((await flow.submit()).status, "confirmed")
  assert.equal(calls, 1)
})

test("bloquea carrito inválido, descuento, pago insuficiente y turno ajeno o cerrado", () => {
  const flow = checkout(() => assert.fail("No debe enviar una carga inválida"))
  for (const unavailable of [null, { ...shift, status: "CERRADO" }, { ...shift, cashierId: saleId }]) {
    assert.equal(flow.prepare(summary, "12", unavailable, actor).reason, "SHIFT_NOT_OPEN")
  }
  assert.equal(flow.prepare({ ...summary, discountCents: 1 }, "12", shift, actor).reason, "INVALID_CART")
  assert.equal(flow.prepare(summary, "11", shift, actor).reason, "INSUFFICIENT_PAYMENT")
  assert.equal(flow.prepare(summarizeCart([], "0", []), "12", shift, actor).reason, "INVALID_CART")
})

test("las respuestas SQL de stock, turno, precio y permisos conservan el carrito", async () => {
  for (const [code, message] of [["22023", "INSUFFICIENT_STOCK"], ["22023", "SHIFT_NOT_OPEN"],
    ["22023", "PRICE_CHANGED"], ["42501", "SALE_FORBIDDEN"]]) {
    const flow = checkout(async () => ({ status: 400, error: { code, message }, data: null }))
    flow.prepare(summary, "12", shift, actor)
    const result = await flow.submit()
    assert.equal(result.status, "rejected")
    assert.equal(result.reason, message)
    assert.deepEqual(items, [{ productId: product.id, quantity: 2 }])
    assert.equal(result.attempt.request.p_items[0].quantity, 2)
  }
})

test("timeout conserva UUID y carga después de remontar, sin reenviar", async () => {
  let saved
  const journal = {
    read: async () => saved,
    save: async attempt => { assert.equal(saved, undefined); saved = structuredClone(attempt) },
    clear: async () => assert.fail("No se debe eliminar una venta incierta"),
  }
  const calls = []
  const flow = checkout(async (attempt, signal) => {
    calls.push(attempt)
    return new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)))
  }, { timeoutMs: 20, journal })
  await flow.recover()
  const prepared = flow.prepare(summary, "12", shift, actor)
  assert.equal((await flow.submit()).reason, "TIMEOUT")
  assert.equal(flow.prepare(summary, "25", shift, actor).attempt, prepared.attempt)
  assert.equal((await flow.submit()).status, "uncertain")
  const reopened = checkout(() => assert.fail("El intento recuperado no debe enviarse"), { journal })
  assert.deepEqual(await reopened.recover(), { status: "recovery-blocked", attempt: prepared.attempt })
  assert.equal(reopened.prepare(summary, "25", shift, actor).status, "recovery-blocked")
  assert.equal((await reopened.submit()).status, "recovery-blocked")
  assert.equal(calls.length, 1)
})

test("recibo inconsistente y conflicto de UUID conservan el bloqueo", async () => {
  for (const [response, reason] of [[{ ...success, data: { ...receipt, totalCents: 1 } }, "RESULT_UNKNOWN"],
    [{ status: 400, data: null, error: { code: "22023", message: "REQUEST_CONFLICT" } }, "REQUEST_CONFLICT"]]) {
    const flow = checkout(async () => response)
    flow.prepare(summary, "12", shift, actor)
    assert.equal((await flow.submit()).reason, reason)
    assert.equal((await flow.submit()).status, "uncertain")
  }
})

test("un segundo controlador no sobrescribe el intento y solo se elimina al reconocer un recibo confirmado", async () => {
  let saved
  const journal = {
    read: async () => saved,
    save: async attempt => { if (saved) throw new Error("Existe un intento"); saved = structuredClone(attempt) },
    clear: async id => { assert.equal(id, saved.request.p_request_id); saved = undefined },
  }
  const first = checkout(async () => success, { journal })
  const second = checkout(() => assert.fail("No se debe enviar otro intento"), { journal })
  await Promise.all([first.recover(), second.recover()])
  first.prepare(summary, "12", shift, actor)
  second.prepare(summary, "24", shift, actor)
  assert.equal((await first.submit()).status, "confirmed")
  assert.equal((await second.submit()).status, "recovery-unavailable")
  assert.equal(saved.request.p_amount_paid_cents, 1200)
  await first.acknowledgeConfirmed()
  assert.equal(saved, undefined)
})

test("Caja abre y consulta solo un turno propio confirmado, y valida el cierre y sus diferencias", async () => {
  const open = { ...shift, openedAt: "2026-01-01T10:00:00.000Z", initialCents: 10000 }
  let rows = []
  const gateway = {
    active: async () => ({ ok: true, value: rows }),
    open: async cents => {
      assert.equal(cents, 10000)
      if (rows.length) return { ok: false, reason: "ALREADY_OPEN" }
      rows = [open]
      return { ok: true, value: open }
    },
    close: async (id, cents) => ({ ok: true, value: { id, cashierId: actor, status: "CERRADO",
      closedAt: "2026-01-01T11:00:00.000Z", expectedCents: 12000, countedCents: cents, differenceCents: cents - 12000 } }),
  }
  const cash = createCashShiftFlow(actor, gateway)
  assert.equal((await cash.active()).reason, "NOT_OPEN")
  assert.deepEqual((await cash.open("100")).value, open)
  assert.equal((await cash.open("100")).reason, "ALREADY_OPEN")
  assert.deepEqual((await cash.active()).value, open)
  assert.equal((await cash.close(open, "118.50")).value.differenceCents, -150)
  assert.equal((await cash.close(open, "121")).value.differenceCents, 100)
  for (const invalid of [[open, open], [{ ...open, status: "CERRADO" }], [{ ...open, cashierId: saleId }]]) {
    rows = invalid
    assert.equal((await cash.active()).reason, "UNVERIFIED")
  }
  assert.equal((await createCashShiftFlow("no-session", gateway).open("100")).reason, "FORBIDDEN")
  const forbidden = createCashShiftFlow(actor, { ...gateway, open: async () => ({ ok: false, reason: "FORBIDDEN" }) })
  assert.equal((await forbidden.open("100")).reason, "FORBIDDEN")
})

test("confirmación REAL queda deshabilitada tanto en el carrito como en el transporte", async () => {
  const html = renderToStaticMarkup(React.createElement(SalesCart, {
    demo: false, summary, discount: "0", actionLabel: "Confirmar venta", onCheckout: () => assert.fail(),
  }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>Confirmar venta/)
  const flow = checkout(createSupabaseSaleTransport("session-test"))
  flow.prepare(summary, "12", shift, actor)
  assert.equal((await flow.submit()).reason, "CHECKOUT_DISABLED")
  assert.equal(remoteCalls, 0)
})

test("checkout DEMO registra solo en el almacenamiento local", () => {
  const products = deriveDemoStock([]).products
  const demoCart = summarizeCart([{ productId: products[0].id, quantity: 1 }], "0", products)
  const memory = new Map()
  const result = commitDemoStore(data => registerDemoSale(data, demoCart, "Tarjeta", ""), {
    getItem: key => memory.get(key) ?? null, setItem: (key, value) => memory.set(key, value),
  })
  assert.equal(result.value.status, "Registrada DEMO")
  assert.equal(memory.size, 1)
  assert.equal(remoteCalls, 0)
})

test("adaptador Caja respeta la firma RPC, el dueño, el cierre repetido y los errores de red", async () => {
  const open = { ...shift, openedAt: "2026-01-01T10:00:00.000Z", initialCents: 10000 }
  const closed = { id: shift.id, cashierId: actor, status: "CERRADO", closedAt: "2026-01-01T11:00:00.000Z",
    expectedCents: 11180, countedCents: 11000, differenceCents: -180 }
  const replies = [null, open, open, { ...open, cashierId: saleId }, closed,
    { reason: "NOT_OPEN" }, { reason: "NETWORK" }]
  const calls = []
  const cash = createCashShiftFlow(actor, createRpcCashShiftGateway(async (...args) => {
    calls.push(args)
    const reply = replies.shift()
    return reply?.reason ? { ok: false, reason: reply.reason } : { ok: true, data: reply }
  }))
  assert.equal((await cash.active()).reason, "NOT_OPEN")
  assert.deepEqual((await cash.open("100")).value, open)
  assert.deepEqual((await cash.active()).value, open)
  assert.equal((await cash.active()).reason, "UNVERIFIED")
  assert.deepEqual((await cash.close(open, "110")).value, closed)
  assert.equal((await cash.close(open, "110")).reason, "NOT_OPEN")
  assert.equal((await cash.active()).reason, "NETWORK")
  assert.deepEqual(calls, [["get_active_cash_shift"], ["open_cash_shift", { p_initial_cents: 10000 }],
    ["get_active_cash_shift"], ["get_active_cash_shift"], ["close_cash_shift", { p_shift_id: shift.id, p_counted_cents: 11000 }],
    ["close_cash_shift", { p_shift_id: shift.id, p_counted_cents: 11000 }], ["get_active_cash_shift"]])
})

test("conciliación tras recarga conserva la carga hasta recibir un recibo compatible", async () => {
  const initial = checkout(() => assert.fail())
  let saved = initial.prepare(summary, "12", shift, actor).attempt
  const original = structuredClone(saved)
  let cleared = 0
  const journal = {
    read: async () => structuredClone(saved),
    save: async () => assert.fail("No debe crear intentos"),
    clear: async id => { assert.equal(id, requestId); cleared++; saved = undefined },
  }
  const replies = [
    { ok: true, data: { status: "INEXISTENTE", retryAllowed: false } },
    { ok: true, data: { status: "INCIERTO", retryAllowed: false } },
    { ok: false, reason: "NETWORK" },
    { ok: true, data: { status: "CONFIRMADO", retryAllowed: false, receipt: { ...receipt, changeCents: 21 } } },
    { ok: true, data: { status: "CONFIRMADO", retryAllowed: false, receipt } },
  ]
  const flow = checkout(() => assert.fail("No debe reenviar"), { journal, lookup: async (...args) => {
    assert.deepEqual(args, ["get_sale_request_result", { p_request_id: requestId }])
    return replies.shift()
  } })
  assert.equal((await flow.recover()).status, "recovery-blocked")
  assert.equal(replies.length, 5)
  for (const reason of ["INEXISTENTE", "INCIERTO", "NETWORK", "UNVERIFIED"]) {
    const pending = flow.reconcile()
    assert.equal((await flow.reconcile()).status, "reconciling")
    assert.equal((await pending).reason, reason)
    assert.deepEqual(saved, original)
    assert.equal((await flow.submit()).status, "recovery-blocked")
  }
  assert.equal((await flow.reconcile()).receipt.folio, receipt.folio)
  assert.equal(cleared, 1)
})

test("los cuatro endpoints quedan bloqueados antes de acceder a la sesión real", async () => {
  const rpc = createPosRpc("session-test")
  for (const args of [["get_active_cash_shift"], ["open_cash_shift", { p_initial_cents: 0 }],
    ["close_cash_shift", { p_shift_id: "test", p_counted_cents: 0 }],
    ["get_sale_request_result", { p_request_id: requestId }]]) {
    assert.deepEqual(await rpc(...args), { ok: false, reason: "DISABLED" })
  }
  assert.equal(remoteCalls, 0)
})

test("los controles de Caja REAL se renderizan sin habilitar apertura ni consulta", () => {
  const html = renderToStaticMarkup(React.createElement(RealCashControls, { session: `${actor}:fixture` }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>Abrir turno REAL/)
  assert.match(html, /<button[^>]*disabled=""[^>]*>Consultar turno REAL/)
  assert.equal(remoteCalls, 0)
})

test("el envío desde el checkout solo limpia el carrito una vez y tras confirmar el recibo", async () => {
  for (const response of [success, { status: 400, data: null, error: { code: "22023", message: "INSUFFICIENT_STOCK" } },
    { ...success, data: { ...receipt, changeCents: 99 } }]) {
    const flow = checkout(async () => response)
    flow.prepare(summary, "12", shift, actor)
    const states = []
    let cleared = 0
    const run = () => completePreparedSale(flow, state => states.push(state.status), () => { cleared++ })
    const [result] = await Promise.all([run(), run()])
    assert.deepEqual(states, ["loading", result.status])
    assert.equal(cleared, response === success ? 1 : 0)
  }
})

test("el journal IndexedDB mantiene intentos separados por proyecto y cajero", async t => {
  const records = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB")
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "indexedDB", original)
    else delete globalThis.indexedDB
  })
  Object.defineProperty(globalThis, "indexedDB", { configurable: true, value: {
    open() {
      const request = { result: { close() {}, transaction() {
        const tx = { objectStore: () => ({
          add: (value, key) => records.set(key, structuredClone(value)),
          get(key) {
            const read = { result: records.get(key) }
            queueMicrotask(() => read.onsuccess())
            return read
          },
        }) }
        setImmediate(() => tx.oncomplete())
        return tx
      } } }
      queueMicrotask(() => request.onsuccess())
      return request
    },
  } })
  const a = createSaleAttemptJournal("project-a", actor)
  const otherCashier = createSaleAttemptJournal("project-a", saleId)
  const otherProject = createSaleAttemptJournal("project-b", actor)
  const prepared = checkout(() => assert.fail()).prepare(summary, "12", shift, actor).attempt
  await a.save(prepared)
  assert.deepEqual(await a.read(), prepared)
  assert.equal(await otherCashier.read(), undefined)
  assert.equal(await otherProject.read(), undefined)
})

test("historial REAL distingue vacío, red y permiso y envía fechas Lima sin convertirlas a UTC", async () => {
  const filters = { folio: "  POS-  ", from: "2024-06-01", until: "2024-06-02", cashierId: "", status: "COMPLETADA" }
  const calls = []
  const replies = [
    { ok: true, data: { rows: [], hasMore: false, canFilterCashier: false } },
    { ok: false, reason: "NETWORK" },
    { ok: false, reason: "FORBIDDEN" },
  ]
  const reader = createSalesHistoryReader(async (...args) => { calls.push(args); return replies.shift() })
  assert.equal((await reader.list({ ...filters, until: filters.from }, 1)).reason, "INVALID_FILTER")
  assert.deepEqual((await reader.list(filters, 1)).value.rows, [])
  assert.equal((await reader.list(filters, 2)).reason, "NETWORK")
  assert.equal((await reader.list(filters, 3)).reason, "FORBIDDEN")
  assert.equal(calls.length, 3)
  assert.deepEqual(calls[0], ["list_pos_sales", { p_folio: "POS-", p_from: "2024-06-01",
    p_until: "2024-06-02", p_cashier_id: null, p_status: "COMPLETADA", p_page: 1, p_limit: 8 }])
})

test("detalle REAL conserva importes guardados y trata un IGV ausente o inconsistente como no confirmado", async () => {
  const record = { ...receipt, cashierId: actor, status: "COMPLETADA", lines: receipt.items.map(line => ({
    ...line, id: line.saleItemId, catalogName: null,
  })) }
  const replies = [record, { ...record, tax: null }, { ...record, tax: { ...record.tax, igvCents: 1 } }, null,
    { ...record, id: requestId }, { ...record, subtotalCents: 1179 }]
  const reader = createSalesHistoryReader(async (...args) => {
    assert.deepEqual(args, ["get_pos_sale", { p_sale_id: saleId }])
    return { ok: true, data: replies.shift() }
  })
  const first = await reader.detail(saleId)
  assert.deepEqual(first.value.tax, receipt.tax)
  assert.equal(first.value.changeCents, 20)
  assert.equal((await reader.detail(saleId)).value.tax, null)
  assert.equal((await reader.detail(saleId)).value.tax, null)
  assert.equal((await reader.detail(saleId)).reason, "NOT_FOUND")
  assert.equal((await reader.detail(saleId)).reason, "UNVERIFIED")
  assert.equal((await reader.detail(saleId)).reason, "UNVERIFIED")
})

test("las lecturas de historial están bloqueadas antes de obtener sesión", async () => {
  const reader = createSalesHistoryReader(createPosRpc("fixture"))
  assert.equal((await reader.detail(saleId)).reason, "DISABLED")
  assert.equal((await reader.list({ folio: "", from: "", until: "", cashierId: "", status: "" }, 1)).reason, "DISABLED")
  assert.equal(remoteCalls, 0)
})

const dashboard = file => load(resolve(__dirname, "../src/modules/dashboard", file))
const { readDashboardIndicators } = dashboard("dashboard-service.ts")
const { periodRange, todayInLima } = dashboard("dashboard-model.ts")

test("indicadores pasan fechas Lima y emplean el medio y los importes realmente guardados", async () => {
  const date = todayInLima(new Date("2026-01-09T04:59:59.999Z"))
  assert.equal(date, "2026-01-08")
  assert.deepEqual(periodRange("last7", date), { start: "2026-01-02", end: "2026-01-08" })
  assert.deepEqual(periodRange("last30", date), { start: "2025-12-10", end: "2026-01-08" })
  const data = { revenueCents: 59000, previousRevenueCents: 29500, transactions: 1, ticketCents: 59000, units: 1, cancelled: 2,
    buckets: [{ start: date, end: date, amountCents: 59000 }],
    topProducts: [{ id: "catalog-id", name: "Producto", units: 1, revenueCents: 59000 }],
    payments: [{ method: "YAPE", count: 1 }],
    recent: [{ id: saleId, folio: receipt.folio, cashierId: actor, method: "YAPE", totalCents: 59000,
      createdAt: "2026-01-09T04:59:59.999Z" }],
  }
  const rpc = async (...args) => {
    assert.deepEqual(args, ["get_pos_sales_indicators", { p_from: date, p_until: "2026-01-09", p_bucket: "day" }])
    return { ok: true, data }
  }
  const result = await readDashboardIndicators(rpc, periodRange("today", date), "today")
  assert.equal(result.value.ticketCents, 59000)
  assert.equal(result.value.cancelled, 2)
  assert.equal(result.value.growth, 100)
  assert.equal(result.value.payments[0].method, "Yape")
  assert.equal(result.value.recent[0].totalCents, 59000)
  data.payments[0].method = "INVENTADO"
  assert.equal((await readDashboardIndicators(rpc, periodRange("today", date), "today")).reason, "UNVERIFIED")
})

test("dashboard conserva errores de acceso, red y bloqueo sin mostrar datos de demostración", async () => {
  const range = periodRange("week", "2026-01-08")
  for (const reason of ["NETWORK", "FORBIDDEN"]) {
    assert.equal((await readDashboardIndicators(async () => ({ ok: false, reason }), range, "week")).reason, reason)
  }
  assert.equal((await readDashboardIndicators(createPosRpc("fixture"), range, "week")).reason, "DISABLED")
  assert.equal(remoteCalls, 0)
})

const { prepareInternalSaleTicket, INTERNAL_TICKET_NOTICE } = sales("sales-internal-ticket.ts")
if (process.env.VENT14_LOCAL_SALE) {
  test("VENT-14: ticket desde detalle SQL", () => {
    const sale = JSON.parse(process.env.VENT14_LOCAL_SALE)
    const ticket = prepareInternalSaleTicket(sale)
    assert.ok(ticket)
    assert.deepEqual([ticket.totalCents, ticket.amountPaidCents, ticket.changeCents], [59000, 60000, 1000])
    assert.deepEqual(ticket.tax, { inclusive: true, rateBasisPoints: 1800, baseCents: 50000, igvCents: 9000 })
    const markup = renderToStaticMarkup(React.createElement(InternalSaleThermalTicket, { ticket }))
    assert.ok(markup.includes(INTERNAL_TICKET_NOTICE) && markup.includes(sale.folio) && markup.includes("Producto piloto"))
  })
}
const { InternalSaleThermalTicket } = sales("InternalSaleThermalTicket.tsx")
const ticketSale = { ...receipt, cashierId: actor, status: "COMPLETADA", lines: receipt.items.map(item => ({
  id: item.saleItemId, productId: item.productId, catalogName: null, quantity: item.quantity,
  unitPriceCents: item.unitPriceCents, subtotalCents: item.subtotalCents,
})) }

test("ticket interno utiliza importes persistidos, folio, logo, efectivo y vuelto", () => {
  const ticket = prepareInternalSaleTicket(ticketSale)
  assert.deepEqual(ticket.tax, receipt.tax)
  const markup = renderToStaticMarkup(React.createElement(InternalSaleThermalTicket, { ticket }))
  assert.ok(markup.includes(INTERNAL_TICKET_NOTICE))
  for (const value of ["billing-ticket-logo", receipt.folio, actor, product.id, "EFECTIVO RECIBIDO", "VUELTO", "IGV INCLUIDO"]) {
    assert.ok(markup.includes(value))
  }
  assert.doesNotMatch(markup, /RUC DEMO|SIN VALIDEZ TRIBUTARIA|SUNAT|APISUNAT|Código QR/)
})

test("ticket rechaza venta ausente, anulada, sin líneas o con importes incompatibles", () => {
  for (const sale of [undefined, null, { ...ticketSale, status: "ANULADA" }, { ...ticketSale, lines: [] },
    { ...ticketSale, changeCents: 1 }, { ...ticketSale, subtotalCents: null },
    { ...ticketSale, lines: [{ ...ticketSale.lines[0], subtotalCents: 100 }] }]) {
    assert.equal(prepareInternalSaleTicket(sale), null)
  }
  for (const tax of [null, { ...receipt.tax, igvCents: 1 }]) {
    const ticket = prepareInternalSaleTicket({ ...ticketSale, tax })
    assert.equal(ticket.tax, null)
    assert.doesNotMatch(renderToStaticMarkup(React.createElement(InternalSaleThermalTicket, { ticket })), /IGV INCLUIDO/)
  }
})

test("ticket de varias líneas conserva identidad e importes máximos al reimprimir", () => {
  const longName = "Nombre de catálogo " + "EXTENSO".repeat(22)
  const sale = { ...ticketSale, tax: null, totalCents: 9_999_999_999, subtotalCents: 9_999_999_999,
    amountPaidCents: 9_999_999_999, changeCents: 0, lines: [
      { id: "line-a", productId: "producto-a", catalogName: longName, quantity: 999999999, unitPriceCents: 1, subtotalCents: 999999999 },
      { id: "line-b", productId: "producto-b", catalogName: null, quantity: 1, unitPriceCents: 9000000000, subtotalCents: 9000000000 },
    ] }
  const markup = () => renderToStaticMarkup(React.createElement(InternalSaleThermalTicket, { ticket: prepareInternalSaleTicket(sale) }))
  const first = markup()
  assert.equal(markup(), first)
  assert.match(first, /999999999/)
  assert.ok(first.includes(longName) && first.includes("catálogo actual"))
  assert.equal((first.match(/billing-ticket-item/g) ?? []).length, 2)
  if (process.env.VENT_TICKET_LAYOUT_OUTPUT) {
    const css = readFileSync(resolve(__dirname, "../src/modules/billing/billing-print.css"), "utf8")
    writeFileSync(process.env.VENT_TICKET_LAYOUT_OUTPUT, `<!doctype html><meta charset="UTF-8">
      <style>${css}:root{font-size:16px}body,dd,dl,p,h4,ul,li{margin:0;padding:0}*{box-sizing:border-box}
      .font-mono{font-family:ui-monospace,Consolas,monospace}.font-bold{font-weight:700}.billing-ticket-output--preview{display:flow-root}</style>
      <div class="billing-ticket-output billing-ticket-output--preview">${first}</div>
      <pre id="result">PENDING</pre>
      <script>document.fonts.ready.then(() => {
        const paper = document.querySelector('.billing-ticket-paper');
        const fields = [...document.querySelectorAll('.billing-ticket-number')];
        const right = paper.getBoundingClientRect().right;
        const fits = Math.abs(paper.offsetWidth - 80 * 96 / 25.4) < 1 &&
          fields.every(field => {
            const range = document.createRange(); range.selectNodeContents(field);
            const bounds = range.getBoundingClientRect();
            return bounds.left >= field.getBoundingClientRect().left - 1 && bounds.right <= right;
          });
        document.getElementById('result').textContent = fits ? 'TICKET_80MM_FITS' : 'TICKET_OVERFLOW';
      });</script>`, "utf8")
  }
})

test("el servicio de impresión prepara y retira dos copias de 80 mm sin llamar a print", async t => {
  const { prepareTicketPrint } = load(resolve(__dirname, "../src/modules/billing/billing-ticket-print.ts"))
  const original = Object.getOwnPropertyDescriptor(globalThis, "document")
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "document", original)
    else delete globalThis.document
  })
  const nodes = new Set()
  const append = node => nodes.add(node)
  Object.defineProperty(globalThis, "document", { configurable: true, value: {
    createElement() {
      const node = { dataset: {}, classList: { remove() {} }, setAttribute() {}, append() {}, remove() { nodes.delete(node) } }
      return node
    },
    body: { append }, head: { append }, fonts: { ready: Promise.resolve() },
  } })
  const source = { cloneNode: () => ({ getBoundingClientRect: () => ({ height: 550 }), scrollHeight: 560, querySelector: () => null }) }
  const first = await prepareTicketPrint(source)
  assert.equal(nodes.size, 2)
  const style = [...nodes].find(node => node.media === "print")
  assert.match(style.textContent, /size: 80mm [0-9.]+mm; margin: 2mm 0/)
  first.dispose()
  const second = await prepareTicketPrint(source)
  assert.equal(second.pageHeightMm, first.pageHeightMm)
  second.dispose()
  assert.equal(nodes.size, 0)
})

test("Facturación DESARROLLO muestra el registro fiscal sin habilitar emisión ni imprimir el ticket", () => {
  const { default: BillingDevelopmentSection } = load(resolve(__dirname, "../src/modules/billing/BillingDevelopmentSection.tsx"))
  const html = renderToStaticMarkup(React.createElement(BillingDevelopmentSection, { rows: [
    { saleId, folio: receipt.folio, saleDate: receipt.createdAt, status: "ACEPTADO", type: "03",
      environment: "DESARROLLO", series: "B001", number: "00000042", totalCents: 1180, customer: null },
    { saleId: requestId, folio: "POS-UNCERTAIN", saleDate: receipt.createdAt, status: "RESULTADO_INCIERTO", type: "03",
      environment: "DESARROLLO", series: null, number: null, totalCents: 1180, customer: null },
  ] }))
  assert.match(html, /<button[^>]*disabled=""[^>]*>Emitir boleta electrónica/)
  assert.match(html, /Aceptado en DESARROLLO/)
  assert.match(html, /Conciliar antes de cualquier nuevo intento/)
  assert.match(html, /carecen de validez tributaria/)
  assert.match(html, /B001-00000042/)
  assert.doesNotMatch(html, /TICKET INTERNO|Imprimir|Reimprimir/)
  assert.equal(remoteCalls, 0)
})
