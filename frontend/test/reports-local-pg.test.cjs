// Reportes e impresión A4 contra una copia restaurada en un CLÚSTER TEMPORAL local con Ventas, Caja,
// Historial e Indicadores instalados. Se omite sin EAGLE_PG_BIN y EAGLE_PG_PORT. Nunca usa 5432 ni 5433
// ni otro host que 127.0.0.1. Las ventas sembradas son sintéticas y viven solo en ese clúster.
const assert = require("node:assert/strict")
const { spawnSync } = require("node:child_process")
const { join } = require("node:path")
const test = require("node:test")
const React = require("react")
const { renderToStaticMarkup } = require("react-dom/server")
const { createLoader } = require("./load-ts.cjs")

const bin = process.env.EAGLE_PG_BIN
const port = Number(process.env.EAGLE_PG_PORT)
const superuser = process.env.EAGLE_PG_USER || "supabase_admin"
const enabled = Boolean(bin && port)
if (enabled) assert.ok(Number.isInteger(port) && port > 1024 && ![5432, 5433].includes(port), "Puerto no permitido")

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
const literal = value => "'" + String(value).replace(/'/g, "''") + "'"
const admin = "00000000-0000-4000-8000-0000000000a1"
const cashier = "00000000-0000-4000-8000-0000000000c2"
const stranger = "00000000-0000-4000-8000-0000000000f3"

function psql(sql) {
  const result = spawnSync(join(bin, "psql" + (process.platform === "win32" ? ".exe" : "")),
    ["-X", "-qAt", "-h", "127.0.0.1", "-p", String(port), "-U", superuser, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"],
    { env, input: sql, encoding: "utf8", windowsHide: true, timeout: 30000 })
  assert.ifError(result.error)
  return result
}

// PosRpc equivalente al de PostgREST: rol authenticated con los claims JWT del usuario.
function localRpc(uid) {
  return async (name, args) => {
    const params = Object.entries(args ?? {}).map(([key, value]) =>
      `${key} => ${value === null ? "NULL" : typeof value === "number" ? value : literal(value)}`).join(", ")
    const result = psql(`BEGIN; SET LOCAL ROLE authenticated;
      SET LOCAL request.jwt.claims = ${literal(JSON.stringify({ sub: uid, role: "authenticated" }))};
      SELECT coalesce(to_jsonb(public.${name}(${params})), 'null'::jsonb); COMMIT;`)
    if (result.status !== 0) return { ok: false, reason: /42501/.test(result.stderr) ? "FORBIDDEN" : "UNVERIFIED" }
    return { ok: true, data: JSON.parse(result.stdout.trim()) }
  }
}

test("Reportes y A4 interno contra la copia restaurada (clúster temporal)", { skip: !enabled && "sin clúster temporal" }, async () => {
  const installed = psql(`SELECT string_agg(proname, ',' ORDER BY proname) FROM pg_proc
    WHERE pronamespace = 'public'::regnamespace AND proname IN
    ('confirm_sale','get_active_cash_shift','list_pos_sales','get_pos_sale','get_pos_sales_indicators')`)
  assert.equal(installed.stdout.trim(), "confirm_sale,get_active_cash_shift,get_pos_sale,get_pos_sales_indicators,list_pos_sales")
  assert.equal(psql("SELECT count(*) FROM public.sales").stdout.trim(), "0", "la copia restaurada debe llegar sin ventas")
  const products = psql(`SELECT id || '|' || name FROM public.products ORDER BY id LIMIT 2`).stdout.trim().split(/\r?\n/)
  assert.equal(products.length, 2, "se necesitan dos productos en la copia restaurada")
  const [[p1, n1], [p2]] = products.map(row => row.split("|"))
  const seeded = psql(`BEGIN;
    INSERT INTO public.profiles (id, email, role, "updatedAt") VALUES
      (${literal(admin)}, 'admin@reportes.invalid', 'ADMIN', now()), (${literal(cashier)}, 'cajero@reportes.invalid', 'CAJERO', now());
    INSERT INTO public.sales (id, folio, "cashierId", total, "amountPaid", change, "paymentMethod", status, "createdAt") VALUES
      ('rep-a','REP-0001',${literal(admin)},100,150,50,'EFECTIVO','COMPLETADA','2026-12-02 15:00:00'),
      ('rep-b','REP-0002',${literal(cashier)},59,59,0,'YAPE','COMPLETADA','2026-12-03 15:00:00'),
      ('rep-c','REP-0003',${literal(cashier)},20,20,0,'EFECTIVO','ANULADA','2026-12-04 15:00:00'),
      ('rep-d','REP-0004',${literal(cashier)},30,30,0,'EFECTIVO','COMPLETADA','2026-12-05 15:00:00'),
      ('rep-e','REP-0005',${literal(admin)},40,40,0,'EFECTIVO','COMPLETADA','2026-11-30 15:00:00');
    INSERT INTO public.sale_items (id, "saleId", "productId", quantity, "unitPrice", subtotal) VALUES
      ('rep-a1','rep-a',${literal(p1)},2,50,100), ('rep-b1','rep-b',${literal(p2)},1,59,59),
      ('rep-c1','rep-c',${literal(p1)},1,20,20), ('rep-d1','rep-d',${literal(p1)},1,30,30), ('rep-e1','rep-e',${literal(p2)},1,40,40);
    COMMIT;`)
  assert.equal(seeded.status, 0, seeded.stderr)

  const loader = createLoader()
  const { readSalesReport, salesReportCsv } = loader.src("modules/reports/reports-service.ts")
  const { createSalesHistoryReader } = loader.src("modules/sales/sales-service.ts")

  const all = await readSalesReport(localRpc(admin), "MES", "2026-12-07")
  assert.equal(all.ok, true, JSON.stringify(all))
  assert.equal(all.value.scope, "ADMIN")
  assert.deepEqual(all.value.sales.rows.map(row => row.id), ["rep-d", "rep-b", "rep-a"])
  assert.deepEqual([all.value.indicators.revenueCents, all.value.indicators.transactions, all.value.indicators.units,
    all.value.indicators.cancelled, all.value.indicators.previousRevenueCents], [18900, 3, 4, 1, 4000])
  assert.deepEqual(all.value.indicators.payments, [{ method: "Efectivo", count: 2 }, { method: "Yape", count: 1 }])
  assert.match(salesReportCsv(all.value, "2026-12-07"), /Alcance,Todas las cajas/)

  const own = await readSalesReport(localRpc(cashier), "MES", "2026-12-07")
  assert.equal(own.ok, true, JSON.stringify(own))
  assert.equal(own.value.scope, "CAJERO")
  assert.deepEqual(own.value.sales.rows.map(row => row.id), ["rep-d", "rep-b"])
  assert.deepEqual([own.value.indicators.revenueCents, own.value.indicators.transactions, own.value.indicators.cancelled], [8900, 2, 1])

  const filtered = await readSalesReport(localRpc(admin), "MES", "2026-12-07", cashier)
  assert.deepEqual(filtered.ok && filtered.value.sales.rows.map(row => row.id), ["rep-d", "rep-b"])
  assert.deepEqual(await readSalesReport(localRpc(cashier), "MES", "2026-12-07", admin), { ok: false, reason: "FORBIDDEN" })
  assert.deepEqual(await readSalesReport(localRpc(stranger), "MES", "2026-12-07"), { ok: false, reason: "FORBIDDEN" })
  const today = await readSalesReport(localRpc(admin), "HOY", "2026-12-07")
  assert.deepEqual(today.ok && [today.value.indicators.transactions, today.value.sales.rows.length], [0, 0])

  // A4 interno con la venta real de get_pos_sale; el CAJERO no obtiene ventas ajenas.
  assert.deepEqual(await createSalesHistoryReader(localRpc(cashier)).detail("rep-a"), { ok: false, reason: "NOT_FOUND" })
  const detail = await createSalesHistoryReader(localRpc(admin)).detail("rep-a")
  assert.equal(detail.ok, true, JSON.stringify(detail))
  const { prepareInternalSaleTicket, INTERNAL_A4_NOTICE } = loader.src("modules/sales/sales-internal-ticket.ts")
  const ticket = prepareInternalSaleTicket(detail.value)
  assert.ok(ticket, "la venta restaurada debe ser imprimible")
  const { InternalSaleA4 } = loader.src("modules/sales/InternalSaleA4.tsx")
  const html = renderToStaticMarkup(React.createElement(InternalSaleA4, { sale: ticket }))
  assert.equal(detail.value.lines[0].catalogName, n1, JSON.stringify(detail.value.lines))
  for (const text of [INTERNAL_A4_NOTICE, "REP-0001", n1, "100.00", "150.00", "50.00"]) {
    assert.ok(html.includes(text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")), text)
  }
  assert.equal(loader.stats.remoteCalls, 0)
})
