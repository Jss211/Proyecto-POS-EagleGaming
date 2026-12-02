import assert from "node:assert/strict"
import { spawn, spawnSync } from "node:child_process"
import { mkdtemp, readFile, realpath, rm } from "node:fs/promises"
import { createServer } from "node:net"
import { basename, dirname, join, resolve } from "node:path"
import { createInterface } from "node:readline"
import { setTimeout as delay } from "node:timers/promises"
import { fileURLToPath } from "node:url"

const directory = dirname(fileURLToPath(import.meta.url))
const repo = resolve(directory, "../../../..")
const binaryDirectory = process.argv[2]
assert.ok(binaryDirectory, "Indica la ruta bin de PostgreSQL 17.12.")
const bin = name => join(resolve(binaryDirectory), name + (process.platform === "win32" ? ".exe" : ""))
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
const options = { env, windowsHide: true }
const bootstrap = "bootstrap_fixture"
const database = "postgres"
const actors = { admin: "1", cashier: "2", client: "3" }
const uuid = (value) => "00000000-0000-0000-0000-" + String(value).padStart(12, "0")
const literal = value => "'" + String(value).replaceAll("'", "''") + "'"
const product = (productId, quantity, expectedUnitPriceCents) => ({ productId, quantity, expectedUnitPriceCents })

async function freePort() {
  const server = createServer()
  const port = await new Promise((done, fail) => {
    server.once("error", fail)
    server.listen(0, "127.0.0.1", () => done(server.address().port))
  })
  await new Promise((done, fail) => server.close(error => error ? fail(error) : done()))
  return port
}

const port = await freePort()
const root = await realpath(directory)
const cluster = await mkdtemp(join(root, ".pg-hu-vent-02-"))
const args = user => ["-X", "-qAt", "-h", "127.0.0.1", "-p", String(port), "-U", user,
  "-d", database, "-v", "ON_ERROR_STOP=1", "-v", "VERBOSITY=verbose"]

function run(name, parameters, input) {
  const result = spawnSync(bin(name), parameters, { ...options, input, encoding: "utf8", timeout: 25000 })
  assert.ifError(result.error)
  return result
}

function query(input, user = "postgres", expectedError) {
  const result = run("psql", args(user), input)
  if (expectedError) {
    assert.notEqual(result.status, 0, "La sentencia debía fallar")
    assert.match(result.stderr, expectedError)
    return
  }
  assert.equal(result.status, 0, result.stderr)
  return result.stdout.trim()
}

function authenticated(actor, role = "authenticated", jwtRole = role) {
  const claims = actor ? { sub: uuid(actors[actor]), role: jwtRole } : { role: jwtRole }
  return `SET LOCAL ROLE ${role}; SET LOCAL request.jwt.claims = ${literal(JSON.stringify(claims))};`
}

function request(id, items, shift, total, paid = total, discount = 0) {
  return `SELECT public.confirm_sale(${literal(uuid(id))}, ${literal(JSON.stringify(items))}::jsonb,
    ${literal(shift)}, ${discount}, ${total}, ${paid})`
}

function sell(actor, statement, expectedError, role, jwtRole) {
  const output = query(`BEGIN; ${authenticated(actor, role, jwtRole)} ${statement}; COMMIT;`, "authenticator", expectedError)
  if (!expectedError) return JSON.parse(output)
}

function state() {
  return query(`SELECT jsonb_build_object(
    'products', (SELECT jsonb_agg(to_jsonb(p) ORDER BY id) FROM products p),
    'sales', (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM sales s),
    'items', (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM sale_items i),
    'movements', (SELECT jsonb_agg(to_jsonb(m) ORDER BY id) FROM inventory_movements m),
    'requests', (SELECT jsonb_agg(to_jsonb(r) ORDER BY cashier_id, request_id) FROM sales_private.requests r)
  )`)
}

function existingRoutines() {
  return query(`SELECT jsonb_agg(jsonb_build_array(p.oid, p.proowner, p.proacl, pg_get_functiondef(p.oid)) ORDER BY p.oid)
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE (n.nspname = 'public' AND p.proname IN ('register_product','record_inventory_entry','list_inventory_movements'))
       OR (n.nspname = 'product_registration_private' AND p.proname IN ('session_uid', 'canonical_gtin'))`)
}

function assertExistingRoutines(before) {
  const baseline = JSON.parse(before)
  for (const helper of ["session_uid()", "canonical_gtin("]) {
    const entry = baseline.find(routine => routine[3].startsWith(
      "CREATE OR REPLACE FUNCTION product_registration_private." + helper))
    entry[2].push("eagle_sale_writer=X/postgres")
  }
  assert.deepEqual(JSON.parse(existingRoutines()), baseline)
}

function openSession(applicationName, user = "authenticator") {
  const child = spawn(bin("psql"), args(user), {
    ...options, env: { ...env, PGAPPNAME: applicationName }, stdio: ["pipe", "pipe", "pipe"],
  })
  let errorText = ""
  child.stderr.setEncoding("utf8").on("data", chunk => { errorText += chunk })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })[Symbol.asyncIterator]()
  const exited = new Promise((done, fail) => {
    child.once("error", fail)
    child.once("close", status => done({ status, errorText }))
  })
  return { child, lines, exited }
}

async function waitForBlock(blocked, blocker) {
  for (let attempt = 0; attempt < 50; attempt++) {
    if (query(`SELECT EXISTS (
      SELECT FROM pg_stat_activity b JOIN pg_stat_activity a ON a.pid = ANY(pg_blocking_pids(b.pid))
      WHERE b.application_name = ${literal(blocked)} AND a.application_name = ${literal(blocker)}
    )`) === "t") return
    await delay(40)
  }
  assert.fail("La sesión debía esperar el bloqueo de otra transacción")
}

async function closeSession(session) {
  if (session.child.exitCode === null) {
    session.child.stdin.destroy()
    session.child.kill()
  }
  await session.exited
}

async function concurrently(firstActor, first, secondActor, second, expectedError) {
  const a = openSession("hu_vent_a")
  const b = openSession("hu_vent_b")
  try {
    a.child.stdin.write(`BEGIN; ${authenticated(firstActor)} ${first};\n`)
    const firstResult = await a.lines.next()
    assert.equal(firstResult.done, false, "La primera venta no devolvió recibo")
    b.child.stdin.end(`BEGIN; ${authenticated(secondActor)} ${second}; COMMIT;\n`)

    await waitForBlock("hu_vent_b", "hu_vent_a")
    a.child.stdin.end("COMMIT;\n")
    const resultA = await a.exited
    assert.equal(resultA.status, 0, resultA.errorText)
    const secondResult = await b.lines.next()
    const resultB = await b.exited
    if (expectedError) {
      assert.notEqual(resultB.status, 0)
      assert.match(resultB.errorText, expectedError)
    } else {
      assert.equal(resultB.status, 0, resultB.errorText)
      assert.deepEqual(JSON.parse(secondResult.value), JSON.parse(firstResult.value))
    }
  } finally {
    await Promise.all([closeSession(a), closeSession(b)])
  }
}

let server
try {
  const initialized = run("initdb", ["-D", cluster, "-U", bootstrap, "--no-locale", "-E", "UTF8", "-A", "trust"])
  assert.equal(initialized.status, 0, initialized.stderr)
  server = spawn(bin("postgres"), ["-D", cluster, "-h", "127.0.0.1", "-p", String(port),
    "-c", "statement_timeout=12000", "-c", "idle_in_transaction_session_timeout=16000"],
  { ...options, stdio: "ignore" })
  let listening = false
  for (let attempt = 0; attempt < 50 && !listening; attempt++) {
    listening = run("pg_isready", ["-q", "-h", "127.0.0.1", "-p", String(port)]).status === 0
    if (!listening) await delay(100)
  }
  assert.ok(listening, "No se inició el clúster efímero")
  assert.equal(query("SHOW server_version", bootstrap), "17.12")
  query("CREATE ROLE postgres LOGIN CREATEROLE; ALTER DATABASE postgres OWNER TO postgres;", bootstrap)
  query(await readFile(join(directory, "base-prisma.sql"), "utf8"))
  query(await readFile(join(directory, "esquema-sintetico.sql"), "utf8"))
  const productsDdl = await readFile(join(repo, "docs/architecture/hu-prod-02/migracion.sql"), "utf8")
  const historicalTrigger = productsDdl.match(/original_body constant text := \$body\$([\s\S]*?)\$body\$/)?.[1]
  assert.ok(historicalTrigger)
  query(`CREATE FUNCTION public.handle_new_user() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
    AS $fixture$${historicalTrigger}$fixture$;
    CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users
      FOR EACH ROW EXECUTE FUNCTION public.handle_new_user()`)
  query(productsDdl)
  const inventoryDdl = await readFile(join(repo, "docs/architecture/hu-inv-01/entradas.sql"), "utf8")
  assert.match(inventoryDdl, /\bROLLBACK;\s*$/)
  query(inventoryDdl.replace(/\bROLLBACK;\s*$/, "COMMIT;")) // Promoción solo en el clúster desechable.
  const routinesBefore = existingRoutines()
  const installer = await readFile(join(directory, "..", "instalacion-ventas.sql"), "utf8")
  assert.match(installer, /\bCOMMIT;\s*$/)
  query(installer.replace(/\bCOMMIT;\s*$/, "ROLLBACK;"))
  assert.equal(query(`SELECT to_regprocedure('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)') IS NULL
    AND to_regrole('eagle_sale_writer') IS NULL AND to_regnamespace('sales_private') IS NULL
    AND has_table_privilege('anon', 'public.sales', 'TRUNCATE')`), "t")
  assert.equal(existingRoutines(), routinesBefore)
  query(`INSERT INTO public.sales (id, folio, "cashierId", "shiftId", total, "amountPaid", "createdAt")
    VALUES ('legacy-vent17','POS-LEGACY-VENT17',${literal(uuid(2))},'cashier-closed',12.34,12.34,timestamp '2025-01-01 11:00');
    INSERT INTO public.sale_items (id,"saleId","productId",quantity,"unitPrice",subtotal)
    VALUES ('legacy-line-vent17','legacy-vent17','one',1,12.34,12.34)`)
  const historicalData = () => query(`SELECT jsonb_build_array(
    (SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sales s),
    (SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM public.sale_items i),
    (SELECT jsonb_agg(to_jsonb(c) ORDER BY id) FROM public.cash_register_shifts c))`)
  const { prepareObservedAcl } = await import("../../hu-vent-23/ensayo-cierre.mjs")
  const verifyObservedAcl = await prepareObservedAcl({ query, installer, historicalData, bootstrap, repo })
  const historicalCash = historicalData()
  query("CREATE POLICY unexpected_cash_api ON public.cash_register_shifts FOR UPDATE TO PUBLIC USING (true)")
  query(installer, "postgres", /P0001: .*permisiva.*cash_register_shifts/)
  assert.equal(query("SELECT has_table_privilege('authenticated','public.cash_register_shifts','UPDATE')"), "t")
  query("DROP POLICY unexpected_cash_api ON public.cash_register_shifts")
  query("CREATE ROLE fixture_cash_acl; GRANT UPDATE ON public.cash_register_shifts TO fixture_cash_acl; GRANT fixture_cash_acl TO authenticated")
  query(installer, "postgres", /P0001: Privilegio residual de (authenticated|fixture_cash_acl) sobre cash_register_shifts/)
  query("REVOKE fixture_cash_acl FROM authenticated; REVOKE UPDATE ON public.cash_register_shifts FROM fixture_cash_acl; DROP ROLE fixture_cash_acl")
  assert.equal(historicalData(), historicalCash)
  // Instalar la variante definitiva solo en el clúster efímero y probar su cierre.
  query(installer)
  verifyObservedAcl()
  assert.equal(historicalData(), historicalCash)
  query("DELETE FROM public.sale_items WHERE id = 'legacy-line-vent17'; DELETE FROM public.sales WHERE id = 'legacy-vent17'")
  assertExistingRoutines(routinesBefore)
  const signature = "public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)"
  const closedRequest = request(1, [product("one", 2, 1234)], "admin-open", 2468, 3000)
  sell("admin", closedRequest, /42501: permission denied for function confirm_sale/)
  const temporaryAccess = `BEGIN; GRANT eagle_sale_writer TO CURRENT_USER WITH INHERIT FALSE, SET TRUE GRANTED BY CURRENT_USER;
    SET LOCAL ROLE eagle_sale_writer;`
  const restoreAccess = "SET LOCAL ROLE NONE; REVOKE eagle_sale_writer FROM CURRENT_USER GRANTED BY CURRENT_USER; COMMIT;"
  query(`${temporaryAccess} GRANT EXECUTE ON FUNCTION ${signature} TO authenticated; ${restoreAccess}`)
  console.log("OK · Ensayo con ROLLBACK e instalación efímera con acceso de API cerrado")

  const start = state()
  const one = request(1, [product("one", 2, 1234)], "admin-open", 2468, 3000)
  sell("client", one, /42501: SALE_FORBIDDEN/, "authenticated", "ADMIN")
  sell(undefined, one, /42501: SALE_FORBIDDEN/)
  sell(undefined, one, /42501: permission denied for function confirm_sale/, "anon")
  sell("cashier", "DELETE FROM public.sales", /42501: permission denied/)
  sell("cashier", "INSERT INTO public.sales DEFAULT VALUES", /42501: permission denied/)
  sell("cashier", "UPDATE public.sales SET total = 0", /42501: permission denied/)
  sell("admin", "UPDATE public.cash_register_shifts SET \"initialAmount\" = 0", /42501: permission denied/)
  sell("cashier", "DELETE FROM public.cash_register_shifts", /42501: permission denied/)
  assert.equal(query("SELECT count(*) FROM pg_policy WHERE polname IN ('old_sales','old_items','old_shifts')"), "0")
  sell("cashier", "TRUNCATE public.sale_items", /42501: permission denied/)
  sell("cashier", "UPDATE public.products SET stock = 0", /42501: permission denied/)
  sell("cashier", "DELETE FROM public.inventory_movements", /42501: permission denied/)
  sell("cashier", "SELECT * FROM sales_private.requests", /42501: permission denied/)
  assert.equal(state(), start)
  console.log("OK · CLIENTE, anónimo, sesión sin identidad y acceso directo rechazados")

  query("REVOKE EXECUTE ON FUNCTION product_registration_private.canonical_gtin(text) FROM eagle_sale_writer;")
  sell("admin", one, /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), start)
  query("GRANT EXECUTE ON FUNCTION product_registration_private.canonical_gtin(text) TO eagle_sale_writer;")
  const adminSale = sell("admin", one)
  assert.equal(adminSale.changeCents, 532)
  assert.equal(adminSale.amountPaidCents, 3000)
  assert.equal(adminSale.totalCents, 2468)
  assert.equal(adminSale.folio, "POS-" + adminSale.id)
  assert.equal(adminSale.paymentMethod, "EFECTIVO")
  assert.deepEqual(adminSale.tax, { inclusive: true, rateBasisPoints: 1800, baseCents: 2092, igvCents: 376 })
  assert.match(adminSale.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
  assert.deepEqual(adminSale.items, [{
    saleItemId: query(`SELECT id FROM sale_items WHERE "saleId" = ${literal(adminSale.id)}`),
    productId: "one", quantity: 2, unitPriceCents: 1234, subtotalCents: 2468,
  }])
  console.log("OK · Índice GTIN en UPDATE no-HOT, instantánea interna y desglose IGV")
  const lines = [product("multi-b", 2, 735), product("multi-a", 1, 300)]
  const multi = sell("cashier", request(2, lines, "cashier-open", 1770))
  assert.equal(multi.subtotalCents, 1770)
  assert.equal(multi.changeCents, 0)
  assert.equal(multi.discountCents, 0)
  assert.notEqual(multi.folio, adminSale.folio)
  assert.equal(query(`SELECT count(*) FROM sales s JOIN sale_items i ON i."saleId" = s.id
    JOIN inventory_movements m ON m."saleItemId" = i.id JOIN products p ON p.id = i."productId"
    WHERE m."productId" = i."productId" AND m.type = 'SALIDA_VENTA' AND m.quantity = i.quantity
      AND m."stockAfter" = m."stockBefore" - i.quantity AND m."stockAfter" = p.stock
      AND m.reason = s.folio AND i.subtotal = i."unitPrice" * i.quantity
      AND s."amountPaid" - s.total = s.change AND s.status = 'COMPLETADA'
      AND s."paymentMethod" = 'EFECTIVO'`), "3")
  assert.equal(query(`SELECT string_agg("cashierId" || ':' || "shiftId", ',' ORDER BY "cashierId") FROM sales`),
    uuid(1) + ":admin-open," + uuid(2) + ":cashier-open")
  assert.equal(query(`SELECT string_agg(folio, ',' ORDER BY folio) FROM sales s WHERE s.total <>
    (SELECT sum(i.subtotal) FROM sale_items i WHERE i."saleId" = s.id)`), "")
  assert.equal(query("SELECT string_agg(id || ':' || stock, ',' ORDER BY id) FROM products WHERE id IN ('one','multi-a','multi-b')"),
    "multi-a:9,multi-b:8,one:6")

  const beforeRetry = state()
  assert.deepEqual(sell("cashier", request(2, [...lines].reverse(), "cashier-open", 1770)), multi)
  sell("cashier", request(2, lines, "cashier-open", 1770, 2000), /22023: REQUEST_CONFLICT/)
  assert.equal(state(), beforeRetry)
  console.log("OK · ADMIN y CAJERO, líneas, efectivo, vuelto, folios, Kardex e idempotencia con orden normalizado")

  const beforeErrors = state()
  for (const [products, shift, total, paid, discount, error] of [
    [[product("no-stock", 1, 100)], "cashier-open", 100, 100, 0, "INSUFFICIENT_STOCK"],
    [[product("inactive", 1, 100)], "cashier-open", 100, 100, 0, "PRODUCT_INACTIVE"],
    [[product("changed", 1, 100)], "cashier-open", 100, 100, 0, "PRICE_CHANGED"],
    [[product("missing", 1, 100)], "cashier-open", 100, 100, 0, "PRODUCT_NOT_FOUND"],
    [[product("one", 1, 1234)], "cashier-closed", 1234, 1234, 0, "SHIFT_NOT_OPEN"],
    [[product("one", 1, 1234)], "admin-open", 1234, 1234, 0, "SHIFT_NOT_OPEN"],
    [[product("one", 1, 1234)], "cashier-open", 1233, 1234, 0, "TOTAL_CHANGED"],
    [[product("one", 1, 1234)], "cashier-open", 1234, 1233, 0, "INSUFFICIENT_PAYMENT"],
    [[product("one", 1, 1234)], "cashier-open", 1233, 1233, 1, "INVALID_SALE_REQUEST"],
    [[product("one", 1, 1234), product("one", 1, 1234)], "cashier-open", 2468, 2468, 0, "DUPLICATE_PRODUCT"],
  ]) sell("cashier", request(3, products, shift, total, paid, discount), new RegExp("22023: " + error))
  sell("cashier", request(3, [product("one", 1, 1234)], "cashier-open", 1234).replace(/\)$/, ", 'TARJETA')"),
    /42883: function public.confirm_sale/)
  sell("cashier", request(3, [product("max-price", 2, 9999999999)], "cashier-open", 9999999999),
    /22003: TOTAL_OUT_OF_RANGE/)
  assert.equal(state(), beforeErrors)
  console.log("OK · Stock, actividad, precio, turnos, totales, pago, métodos y descuentos inválidos sin efectos")

  const rounded = sell("admin", request(4, [product("rounding", 4, 1)], "admin-open", 4))
  assert.equal(rounded.totalCents, 4)
  assert.equal(rounded.tax.baseCents, 3)
  assert.equal(rounded.tax.igvCents, 1)
  const maximum = sell("admin", request(5, [product("max-price", 1, 9999999999)], "admin-open", 9999999999))
  assert.equal(maximum.tax.baseCents + maximum.tax.igvCents, 9999999999)
  assert.equal(query(`SELECT total::text FROM sales WHERE id = ${literal(maximum.id)}`), "99999999.99")
  console.log("OK · Redondeo del IGV sobre el total y límite de numeric(10,2)")

  const stockLine = [product("race-stock", 1, 400)]
  await concurrently("admin", request(10, stockLine, "admin-open", 400),
    "cashier", request(11, stockLine, "cashier-open", 400), /22023: INSUFFICIENT_STOCK/)
  const same = request(12, [product("race-idempotency", 1, 600)], "cashier-open", 600)
  await concurrently("cashier", same, "cashier", same)
  assert.equal(query(`SELECT string_agg(p.id || ':' || p.stock || ':' || n.movements, ',' ORDER BY p.id)
    FROM products p CROSS JOIN LATERAL (SELECT count(*) AS movements FROM inventory_movements m
      WHERE m."productId" = p.id AND m.type = 'SALIDA_VENTA') n WHERE p.id LIKE 'race-%'`),
  "race-idempotency:2:1,race-stock:0:1")
  assert.equal(query(`SELECT count(*) FROM sales_private.requests WHERE request_id = ${literal(uuid(11))}`), "0")
  console.log("OK · Dos conexiones con bloqueo observado, última unidad y reintento simultáneo")

  const beforeClosing = state()
  const closing = openSession("hu_vent_closing", "postgres")
  const selling = openSession("hu_vent_wait_shift")
  try {
    closing.child.stdin.write(`BEGIN; UPDATE cash_register_shifts SET status = 'CERRADO'
      WHERE id = 'cashier-open' RETURNING id;\n`)
    assert.equal((await closing.lines.next()).value, "cashier-open")
    selling.child.stdin.end(`BEGIN; ${authenticated("cashier")}
      ${request(13, [product("one", 1, 1234)], "cashier-open", 1234)}; COMMIT;\n`)
    await waitForBlock("hu_vent_wait_shift", "hu_vent_closing")
    closing.child.stdin.end("COMMIT;\n")
    assert.equal((await closing.exited).status, 0)
    const result = await selling.exited
    assert.notEqual(result.status, 0)
    assert.match(result.errorText, /22023: SHIFT_NOT_OPEN/)
    assert.equal(state(), beforeClosing)
  } finally {
    await Promise.all([closeSession(closing), closeSession(selling)])
  }
  assert.deepEqual(sell("cashier", request(2, lines, "cashier-open", 1770)), multi)
  console.log("OK · Cierre de turno concurrente; se rechaza una venta nueva y se recupera un recibo previo")

  const beforeInterruption = state()
  const interrupted = openSession("hu_vent_interrupted")
  const interruptedRequest = request(14, [product("interrupted", 1, 100)], "admin-open", 100)
  try {
    interrupted.child.stdin.write(`BEGIN; ${authenticated("admin")} ${interruptedRequest};\n`)
    assert.equal(JSON.parse((await interrupted.lines.next()).value).totalCents, 100)
    assert.equal(query(`SELECT pg_terminate_backend(pid, 5000)
      FROM pg_stat_activity WHERE application_name = 'hu_vent_interrupted'`, bootstrap), "t")
    interrupted.child.stdin.end()
    await interrupted.exited
    assert.equal(state(), beforeInterruption)
  } finally {
    await closeSession(interrupted)
  }
  assert.equal(sell("admin", interruptedRequest).totalCents, 100)
  assert.equal(query(`SELECT count(*) FROM inventory_movements WHERE "productId" = 'interrupted'`), "1")
  console.log("OK · Sesión terminada antes de COMMIT; reversión íntegra y reintento con la misma clave")

  query(`CREATE FUNCTION public.fail_second_movement_fixture() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER
    SET search_path = pg_catalog, pg_temp AS $$
    BEGIN
      IF NOT EXISTS (SELECT FROM public.inventory_movements WHERE "productId" = 'fail-a' AND type = 'SALIDA_VENTA')
         OR (SELECT stock FROM public.products WHERE id = 'fail-b') IS DISTINCT FROM 1 THEN
        RAISE EXCEPTION 'FIXTURE_FAILURE_NOT_INTERMEDIATE';
      END IF;
      RAISE EXCEPTION 'FIXTURE_MOVEMENT_FAILURE';
    END;
    $$;
    CREATE TRIGGER fail_second_movement_fixture BEFORE INSERT ON inventory_movements
    FOR EACH ROW WHEN (NEW."productId" = 'fail-b') EXECUTE FUNCTION public.fail_second_movement_fixture();`)
  const beforeFailure = state()
  const retryable = request(20, [product("fail-b", 1, 100), product("fail-a", 1, 100)], "admin-open", 200)
  sell("admin", retryable, /P0001: FIXTURE_MOVEMENT_FAILURE/)
  assert.equal(state(), beforeFailure)
  query("DROP TRIGGER fail_second_movement_fixture ON inventory_movements; DROP FUNCTION public.fail_second_movement_fixture();")
  assert.equal(sell("admin", retryable).totalCents, 200)
  assert.equal(query("SELECT count(*) FROM inventory_movements WHERE \"productId\" IN ('fail-a','fail-b')"), "2")
  assertExistingRoutines(routinesBefore)
  console.log("OK · Fallo en segundo movimiento, reversión completa y reintento con la misma clave")

  const saleDefinition = query(`SELECT pg_get_functiondef('${signature}'::regprocedure)`)
  query(`${temporaryAccess} REVOKE EXECUTE ON FUNCTION ${signature} FROM authenticated; ${restoreAccess}`)

  const cashInstall = await readFile(join(repo, "docs/architecture/hu-vent-05/instalacion-caja.sql"), "utf8")
  const cashActivation = await readFile(join(repo, "docs/architecture/hu-vent-05/activar-escrituras-caja.sql"), "utf8")
  query(cashActivation, "postgres", /Instalar y verificar Caja y Ventas/)
  query(`INSERT INTO public.cash_register_shifts (id,"cashierId","initialAmount") VALUES
    ('vent05-duplicate',${literal(uuid(1))},0)`)
  query(cashInstall, "postgres", /23505:.*eagle_cash_one_open_shift/)
  assert.equal(query("SELECT to_regrole('eagle_cash_writer') IS NULL"), "t")
  query("DELETE FROM public.cash_register_shifts WHERE id = 'vent05-duplicate'")
  const beforeCashInstall = state()
  query(`${temporaryAccess} GRANT EXECUTE ON FUNCTION ${signature} TO authenticated; ${restoreAccess}`)
  query(cashInstall, "postgres", /escritura de Caja o Ventas conserva EXECUTE/)
  assert.equal(query("SELECT to_regrole('eagle_cash_writer') IS NULL AND to_regclass('public.eagle_cash_one_open_shift') IS NULL"), "t")
  assert.equal(state(), beforeCashInstall)
  query(`${temporaryAccess} REVOKE EXECUTE ON FUNCTION ${signature} FROM authenticated; ${restoreAccess}`)
  query(cashInstall)
  assert.equal(state(), beforeCashInstall)
  assert.equal(query(`SELECT pg_get_functiondef('${signature}'::regprocedure)`), saleDefinition)
  assert.equal(query(`SELECT count(*) = 4 AND bool_and(p.prosecdef AND p.proconfig = ARRAY['search_path=pg_catalog, pg_temp']
    AND pg_get_userbyid(p.proowner) = 'eagle_cash_writer'
    AND has_function_privilege('authenticated',p.oid,'EXECUTE') = (p.proname IN ('get_active_cash_shift','get_sale_request_result'))
    AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
    AND p.proname IN ('open_cash_shift','get_active_cash_shift','close_cash_shift','get_sale_request_result')`), "t")
  assert.equal(query(`SELECT bool_and(relrowsecurity) FROM pg_class WHERE oid IN ('public.cash_register_shifts'::regclass,
    'public.sales'::regclass, 'sales_private.requests'::regclass)`), "t")
  const openCash = "SELECT public.open_cash_shift(100)"
  const closeBeforeActivation = "SELECT public.close_cash_shift('admin-open',0)"
  for (const [actor, role] of [["admin","authenticated"], [undefined,"anon"]]) {
    sell(actor, openCash, /42501: permission denied for function/, role)
    sell(actor, closeBeforeActivation, /42501: permission denied for function/, role)
  }
  query("BEGIN; SET LOCAL ROLE service_role; " + openCash + "; ROLLBACK;", bootstrap, /42501: permission denied for function/)
  sell("admin", closedRequest, /42501: permission denied for function confirm_sale/)
  assert.equal(sell("admin", "SELECT public.get_active_cash_shift()").id, "admin-open")
  query("GRANT authenticated TO anon WITH INHERIT FALSE, SET TRUE", bootstrap)
  query(cashActivation, "postgres", /autorización de Caja excede/)
  query("REVOKE authenticated FROM anon", bootstrap)
  sell("admin", openCash, /42501: permission denied for function/)
  sell("admin", closeBeforeActivation, /42501: permission denied for function/)
  assert.equal(state(), beforeCashInstall)
  query(cashActivation)
  assert.equal(state(), beforeCashInstall)
  assert.equal(query("SELECT has_function_privilege('authenticated','public.open_cash_shift(bigint)','EXECUTE') AND has_function_privilege('authenticated','public.close_cash_shift(text,bigint)','EXECUTE')"), "t")
  sell("admin", closedRequest, /42501: permission denied for function confirm_sale/)
  console.log("OK · Caja instalada con escrituras cerradas, activación local independiente y rollback")
  // Ventas se autoriza únicamente en esta fixture para cubrir el flujo completo.
  query(`${temporaryAccess} GRANT EXECUTE ON FUNCTION ${signature} TO authenticated; ${restoreAccess}`)
  const active = "SELECT coalesce(public.get_active_cash_shift(), 'null'::jsonb)"
  const outcome = id => `SELECT public.get_sale_request_result(${literal(uuid(id))})`
  const closeCash = (shiftId, amount) => `SELECT public.close_cash_shift(${literal(shiftId)}, ${amount})`
  sell(undefined, "SELECT public.open_cash_shift(100)", /42501: CASH_FORBIDDEN/)
  sell("admin", active, /42501: permission denied/, "anon")
  sell("client", "SELECT public.open_cash_shift(100)", /42501: CASH_FORBIDDEN/, "authenticated", "ADMIN")
  sell("cashier", "SELECT public.open_cash_shift(-1)", /22023: CASH_INVALID_AMOUNT/)
  sell("cashier", "SELECT id FROM public.cash_register_shifts", /42501: permission denied/)
  sell("cashier", "UPDATE public.cash_register_shifts SET status = 'CERRADO'", /42501: permission denied/)
  sell("cashier", "SELECT receipt FROM sales_private.requests", /42501: permission denied/)
  assert.equal(sell("cashier", active), null)
  assert.equal(sell("admin", active).id, "admin-open")
  sell("cashier", closeCash("admin-open", 0), /22023: CASH_NOT_OPEN/)
  await concurrently("cashier", "SELECT public.open_cash_shift(10000)", "cashier",
    "SELECT public.open_cash_shift(10000)", /23505: CASH_ALREADY_OPEN/)
  const cashShift = sell("cashier", active)
  assert.equal(cashShift.cashierId, uuid(2))
  assert.equal(cashShift.status, "ABIERTO")
  assert.equal(cashShift.initialCents, 10000)
  assert.match(cashShift.openedAt, /\.\d{3}Z$/)
  assert.deepEqual(sell("cashier", outcome(1)), { status: "INEXISTENTE", retryAllowed: false })
  assert.deepEqual(sell("admin", outcome(1)), { status: "CONFIRMADO", retryAllowed: false, receipt: adminSale })
  assert.deepEqual(sell("cashier", outcome(90)), { status: "INEXISTENTE", retryAllowed: false })
  query(`INSERT INTO sales_private.requests (cashier_id, request_id, payload)
    VALUES (${literal(uuid(2))}, ${literal(uuid(91))}, '{}')`)
  assert.deepEqual(sell("cashier", outcome(91)), { status: "INCIERTO", retryAllowed: false })
  sell("cashier", closeCash(cashShift.id, -1), /22023: CASH_INVALID_CLOSE/)
  query(`BEGIN; ${authenticated("cashier")} ${closeCash(cashShift.id, 10000)}; ROLLBACK;`, "authenticator")
  assert.deepEqual(sell("cashier", active), cashShift)

  const vent05Sale = openSession("vent05_sale")
  const vent05Close = openSession("vent05_close")
  try {
    vent05Sale.child.stdin.write(`BEGIN; ${authenticated("cashier")}
      ${request(90, [product("one", 1, 1234)], cashShift.id, 1234, 1500)};\n`)
    const receipt = JSON.parse((await vent05Sale.lines.next()).value)
    assert.deepEqual(sell("cashier", outcome(90)), { status: "INCIERTO", retryAllowed: false })
    assert.deepEqual(sell("admin", outcome(90)), { status: "INEXISTENTE", retryAllowed: false })
    vent05Close.child.stdin.end(`BEGIN; ${authenticated("cashier")} ${closeCash(cashShift.id, 11000)}; COMMIT;\n`)
    await waitForBlock("vent05_close", "vent05_sale")
    vent05Sale.child.stdin.end("COMMIT;\n")
    assert.equal((await vent05Sale.exited).status, 0)
    const closed = JSON.parse((await vent05Close.lines.next()).value)
    const result = await vent05Close.exited
    assert.equal(result.status, 0, result.errorText)
    assert.equal(closed.expectedCents, 11234)
    assert.equal(closed.countedCents, 11000)
    assert.equal(closed.differenceCents, -234)
    assert.equal(closed.status, "CERRADO")
    assert.equal(query(`SELECT status || '|' || "expectedAmount" || '|' || "finalAmount" || '|' || difference
      FROM public.cash_register_shifts WHERE id = ${literal(cashShift.id)}`), "CERRADO|112.34|110.00|-2.34")
    assert.deepEqual(sell("cashier", outcome(90)), { status: "CONFIRMADO", retryAllowed: false, receipt })
  } finally {
    await Promise.all([closeSession(vent05Sale), closeSession(vent05Close)])
  }
  sell("cashier", closeCash(cashShift.id, 11000), /22023: CASH_NOT_OPEN/)
  assert.equal(sell("cashier", active), null)
  const secondShift = sell("cashier", "SELECT public.open_cash_shift(1000)")
  const beforeBlockedSale = state()
  await concurrently("cashier", closeCash(secondShift.id, 1200), "cashier",
    request(92, [product("one", 1, 1234)], secondShift.id, 1234), /22023: SHIFT_NOT_OPEN/)
  assert.equal(state(), beforeBlockedSale)
  assert.equal(query(`SELECT difference FROM public.cash_register_shifts WHERE id = ${literal(secondShift.id)}`), "2.00")
  assert.deepEqual(sell("cashier", outcome(92)), { status: "INEXISTENTE", retryAllowed: false })
  console.log("OK · VENT-05: apertura concurrente, RLS, recibos privados, cierre concurrente y rollback")
  const { verifySalesPilot } = await import("../../hu-vent-07/ensayo-piloto.mjs")
  query(await readFile(join(repo, "docs/architecture/hu-vent-09/instalacion-historial.sql"), "utf8"))
  const { verifySalesHistory } = await import("../../hu-vent-09/ensayo-historial.mjs")
  verifySalesHistory({ query, sell, uuid, literal, state, adminSale })
  query(await readFile(join(repo, "docs/architecture/hu-vent-10/instalacion-indicadores.sql"), "utf8"))
  const { verifyDashboardIndicators } = await import("../../hu-vent-10/ensayo-indicadores.mjs")
  verifyDashboardIndicators({ query, sell, state })
  await verifySalesPilot({ query, sell, request, product, uuid, literal, state, openSession, closeSession, bootstrap })
  const beforeDiagnostics = state()
  const diagnostic = name => readFile(join(repo, "docs/architecture/hu-vent-15", name), "utf8")
  const schema = query(await diagnostic("diagnostico-esquema.sql"))
  const access = query(await diagnostic("diagnostico-acceso.sql"))
  assert.match(schema, /^entorno\|[^\r\n]*\|on/m)
  assert.match(access, /^entorno\|[^\r\n]*\|on/m)
  assert.match(schema, /^rpc\|public\|confirm_sale\|/m)
  assert.match(schema, /^columnas\|public\|sales\|[^\r\n]*\|createdAt\|timestamp\(3\) without time zone\|/m)
  assert.match(schema, /^restricciones\|public\.inventory_movements\|inventory_sale_item_fk\|f\|t\|/m)
  assert.equal(state(), beforeDiagnostics)
  console.log("OK · VENT-15: diagnóstico de esquema y acceso con transacción de solo lectura")

  const newProfile = uuid(217)
  query(`INSERT INTO auth.users (id,email,raw_user_meta_data)
    VALUES (${literal(newProfile)},'vent17@example.invalid','{"role":"ADMIN"}')`)
  assert.equal(query(`SELECT role FROM public.profiles WHERE id = ${literal(newProfile)}`), "CLIENTE")
  assert.equal(sell("cashier", `SELECT to_jsonb(count(*)) FROM public.profiles WHERE id = ${literal(newProfile)}`), 0)
  const draftProduct = literal(JSON.stringify({ name: "Producto VENT-17", barcode: "VENT17-SYNTHETIC",
    barcodeKind: "internal", category: "GENERAL", price: "590.00", costPrice: "250.00" }))
  sell("client", `SELECT public.register_product(${draftProduct})`, /42501:/)
  const registered = sell("admin", `SELECT public.register_product(${draftProduct})`)
  const entry = `SELECT public.record_inventory_entry(${literal(uuid(218))},${literal(registered.id)},10,'Entrada VENT-17',NULL)`
  sell("cashier", entry, /42501:/)
  const beforeEntry = state()
  sell("admin", entry, /42501: permission denied for function canonical_gtin/)
  assert.equal(state(), beforeEntry)
  query(await readFile(join(repo, "docs/architecture/hu-vent-17/compatibilidad-kardex-gtin.sql"), "utf8"))
  assert.equal(query("SELECT has_function_privilege('authenticated','product_registration_private.canonical_gtin(text)','EXECUTE')"), "f")
  const movement = sell("admin", entry)
  assert.equal(movement.stock, 10)
  assert.equal(movement.movement.type, "ENTRADA_COMPRA")
  assert.equal(sell("admin", entry).replayed, true)
  assert.equal(query(`SELECT stock FROM public.products WHERE id = ${literal(registered.id)}`), "10")
  console.log("OK · VENT-17: Auth local, Productos e Inventario reales tras el cierre de ACL")
  const { verifyProductHistory } = await import("../../hu-vent-18/ensayo-historial.mjs")
  await verifyProductHistory({ query, sell, request, product, literal, state, bootstrap, repo, registered, movement })
  const { verifyStatusGtin } = await import("../../hu-vent-19/ensayo-gtin.mjs")
  await verifyStatusGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered })
  const { verifyEditorGtin } = await import("../../hu-vent-20/ensayo-edicion.mjs")
  await verifyEditorGtin({ query, sell, request, product, literal, state, bootstrap, repo, registered })
  const { verifyExtendedEditor } = await import("../../hu-vent-23/ensayo-select-editor.mjs")
  await verifyExtendedEditor({ query, sell, literal, state, bootstrap, repo })
  query(`BEGIN; SET LOCAL ROLE eagle_cash_writer;
    REVOKE EXECUTE ON FUNCTION public.open_cash_shift(bigint), public.close_cash_shift(text,bigint)
    FROM authenticated RESTRICT; COMMIT;`, bootstrap)
  query(`${temporaryAccess} REVOKE EXECUTE ON FUNCTION ${signature} FROM authenticated; ${restoreAccess}`)
  sell("admin", openCash, /42501: permission denied for function/)
  sell("admin", closeBeforeActivation, /42501: permission denied for function/)
  sell("admin", closedRequest, /42501: permission denied for function confirm_sale/)
  assert.equal(query("SELECT to_regnamespace('billing_private') IS NULL"), "t")
} finally {
  if (server && server.exitCode === null) {
    const stopped = run("pg_ctl", ["-D", cluster, "-m", "immediate", "-w", "-t", "10", "stop"])
    assert.equal(stopped.status, 0, stopped.stderr)
  }
  const actual = await realpath(cluster)
  assert.equal(dirname(actual), root)
  assert.ok(basename(actual).startsWith(".pg-hu-vent-02-"))
  await rm(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
}
