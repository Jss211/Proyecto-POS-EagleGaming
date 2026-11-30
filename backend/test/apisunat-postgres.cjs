const assert = require("node:assert/strict")
const { spawn, spawnSync } = require("node:child_process")
const { mkdtemp, readFile, realpath, rm } = require("node:fs/promises")
const { createServer } = require("node:net")
const { basename, dirname, join, resolve } = require("node:path")
const { setTimeout: delay } = require("node:timers/promises")
const { PrismaClient } = require("@prisma/client")
const { createApisunatStore } = require("../dist/modules/billing/apisunat-store")
const { createApisunatClient } = require("../dist/modules/billing/apisunat-client")

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
async function main() {
  assert.ok(process.argv[2], "Indica el directorio bin de PostgreSQL 17")
  const bin = name => join(resolve(process.argv[2]), name + (process.platform === "win32" ? ".exe" : ""))
  const run = (name, args, input) => {
    const result = spawnSync(bin(name), args, { env, input, encoding: "utf8", timeout: 25000, windowsHide: true })
    assert.ifError(result.error)
    assert.equal(result.status, 0, result.stderr)
    return result.stdout.trim()
  }
  assert.match(run("postgres", ["--version"]), /PostgreSQL\) 17\./)
  const probe = createServer()
  const port = await new Promise((done, fail) => {
    probe.once("error", fail)
    probe.listen(0, "127.0.0.1", () => done(probe.address().port))
  })
  await new Promise((done, fail) => probe.close(error => error ? fail(error) : done()))
  const root = await realpath(__dirname)
  const cluster = await mkdtemp(join(root, ".pg-api04-"))
  const clients = []
  let server
  const db = user => {
    const client = new PrismaClient({
      datasourceUrl: `postgresql://${user}@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=2`,
    })
    clients.push(client)
    return client
  }
  const sql = (input) => run("psql", ["-X", "-w", "-qAt", "-h", "127.0.0.1", "-p", String(port),
    "-U", "fixture_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], input)
  try {
    run("initdb", ["-D", cluster, "-U", "fixture_admin", "--no-locale", "-E", "UTF8", "-A", "trust"])
    server = spawn(bin("postgres"), ["-D", cluster, "-h", "127.0.0.1", "-p", String(port),
      "-c", "statement_timeout=12000"], { env, windowsHide: true, stdio: "ignore" })
    let ready = false
    for (let i = 0; i < 80 && !ready; i++) {
      ready = spawnSync(bin("pg_isready"), ["-q", "-h", "127.0.0.1", "-p", String(port)], { env }).status === 0
      if (!ready) await delay(100)
    }
    assert.ok(ready, "No inició el clúster local")
    const ids = Array.from({ length: 7 }, (_, i) => `00000000-0000-4000-8000-${String(i + 1).padStart(12, "0")}`)
    sql(`CREATE ROLE anon LOGIN; CREATE ROLE authenticated LOGIN;
      CREATE ROLE authenticator; CREATE ROLE service_role; CREATE ROLE billing_fixture LOGIN;
      CREATE TABLE public.sales (id text PRIMARY KEY, total numeric(10,2) NOT NULL);
      INSERT INTO public.sales VALUES ${ids.map(id => `('${id}',11.80)`).join(",")};`)
    const salesBefore = sql("SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sales s;")
    sql(await readFile(join(root, "../prisma/migrations/20261130000100_apisunat_documents/migration.sql"), "utf8"))
    assert.equal(sql("SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sales s;"), salesBefore)
    for (const user of ["anon", "authenticated"]) {
      await assert.rejects(db(user).$queryRaw`SELECT sale_id FROM billing_private.apisunat_documents`,
        error => error.meta?.code === "42501")
    }
    sql(`GRANT USAGE ON SCHEMA billing_private TO billing_fixture;
      GRANT SELECT ON billing_private.apisunat_documents TO billing_fixture;
      GRANT INSERT (sale_id,persona_id,issuer_ruc,environment,document_type,series,sequence_number),
            UPDATE (status,provider_document_id,error_code,http_status,requested_at,responded_at,reconciled_at)
      ON billing_private.apisunat_documents TO billing_fixture;
      CREATE POLICY fixture_billing ON billing_private.apisunat_documents TO billing_fixture USING (true) WITH CHECK (true);`)

    const admin = db("fixture_admin")
    const worker = db("billing_fixture")
    const peer = createApisunatStore(db("billing_fixture"))
    const store = createApisunatStore(worker)
    const key = (index, correlated = index + 1, environment = "DESARROLLO") => ({
      saleId: ids[index], personaId: "synthetic-company", environment,
      fileName: `20000000001-03-B042-${String(correlated).padStart(8, "0")}`,
    })
    const first = key(0)
    assert.equal(await store.prepare(first), true)
    let race
    await admin.$transaction(async tx => {
      await tx.$queryRaw`SELECT sale_id FROM billing_private.apisunat_documents WHERE sale_id = ${first.saleId} FOR UPDATE`
      race = Promise.all([store.reserve(first), peer.reserve(first)])
      // Adjuntar el rechazo incluso si falla la observación del bloqueo.
      race.catch(() => {})
      let blocked = false
      for (let i = 0; i < 50 && !blocked; i++) {
        const [row] = await tx.$queryRaw`SELECT EXISTS (SELECT FROM pg_stat_activity
          WHERE usename = 'billing_fixture' AND wait_event_type = 'Lock') AS blocked`
        blocked = row.blocked
        if (!blocked) await delay(40)
      }
      assert.ok(blocked, "La reserva debía esperar el bloqueo de fila")
    })
    assert.deepEqual((await race).sort(), [false, true])
    const sameNumber = await Promise.all([store.reserve(key(1, 22)), peer.reserve(key(2, 22))])
    assert.deepEqual(sameNumber.sort(), [false, true])
    assert.equal(await store.reserve(key(0, 1, "PRODUCCIÓN")), false)
    assert.equal(await store.reserve(key(3, 1, "PRODUCCIÓN")), true)
    await store.finish(first, { status: "PENDIENTE", documentId: "fixture-doc" }, 200)
    assert.equal(await store.recordStatus(first, { status: "ACEPTADO", documentId: "fixture-doc" }), true)
    assert.equal(await store.recordStatus(first, { status: "RECHAZADO", documentId: "fixture-doc" }), false)
    await assert.rejects(worker.$executeRaw`UPDATE billing_private.apisunat_documents SET status = 'ENVIANDO'
      WHERE sale_id = ${first.saleId}`, error => error.meta?.code === "23514")
    await assert.rejects(worker.$executeRaw`DELETE FROM billing_private.apisunat_documents WHERE sale_id = ${first.saleId}`,
      error => error.meta?.code === "42501")
    await assert.rejects(admin.$executeRaw`DELETE FROM public.sales WHERE id = ${first.saleId}`,
      error => error.meta?.code === "23503")
    console.log("OK · ACL, FK, historial intacto, bloqueo de fila, correlativos y aislamiento entre ambientes")

    const uncertain = key(4)
    const snapshot = { id: uncertain.saleId, folio: "POS-SYNTHETIC", createdAt: "2026-01-01T12:00:00Z",
      paymentMethod: "EFECTIVO", discountCents: 0, subtotalCents: 1180, totalCents: 1180,
      amountPaidCents: 1180, changeCents: 0, tax: { inclusive: true, rateBasisPoints: 1800, baseCents: 1000, igvCents: 180 },
      items: [{ saleItemId: ids[6], productId: "synthetic", quantity: 1, unitPriceCents: 1180, subtotalCents: 1180 }] }
    let posts = 0
    const client = createApisunatClient({
      config: { environment: "DESARROLLO", personaId: uncertain.personaId, personaToken: "fixture" },
      mapBody: () => ({ fixture: true }), store,
      transport: async (url, request) => {
        if (request.method === "POST") {
          posts++
          const [row] = await admin.$queryRaw`SELECT status FROM billing_private.apisunat_documents WHERE sale_id = ${uncertain.saleId}`
          assert.equal(row.status, "ENVIANDO")
          throw new DOMException("timeout simulado", "TimeoutError")
        }
        assert.equal(new URL(url).pathname, "/documents/getAll")
        return Response.json([{ production: false, personaId: uncertain.personaId,
          fileName: uncertain.fileName, type: "03", status: "RECHAZADO" }])
      },
    })
    const number = { ruc: "20000000001", series: "B042", number: "00000005" }
    await assert.rejects(client.submitBoleta(snapshot, number), { code: "UNCERTAIN" })
    await assert.rejects(client.submitBoleta(snapshot, number), { code: "DUPLICATE_SUBMISSION" })
    assert.deepEqual(await client.reconcile(uncertain.saleId, uncertain.fileName), { status: "RECHAZADO" })
    assert.equal(posts, 1)
    const interrupted = key(5)
    // Envejecer la reserva al crear la fixture, sin esperar un minuto ni alterar una fecha existente.
    await admin.$executeRaw`INSERT INTO billing_private.apisunat_documents
      (sale_id, persona_id, issuer_ruc, environment, document_type, series, sequence_number, prepared_at)
      VALUES (${interrupted.saleId}, ${interrupted.personaId}, '20000000001', 'DESARROLLO', '03', 'B042',
        '00000006', clock_timestamp() - interval '3 minutes')`
    await admin.$executeRaw`UPDATE billing_private.apisunat_documents SET status = 'ENVIANDO',
      requested_at = clock_timestamp() - interval '2 minutes' WHERE sale_id = ${interrupted.saleId}`
    assert.equal(await store.markInterrupted(interrupted), true)
    assert.equal(await peer.reserve(interrupted), false)
    await assert.rejects(store.finish(interrupted, { status: "PENDIENTE", documentId: "late" }, 200))
    const [row] = await admin.$queryRaw`SELECT status, error_code FROM billing_private.apisunat_documents WHERE sale_id = ${interrupted.saleId}`
    assert.deepEqual(row, { status: "RESULTADO_INCIERTO", error_code: "INTERRUPTED" })

    const disconnected = key(6)
    assert.equal(await store.prepare(disconnected), true)
    let terminated = false
    await assert.rejects(admin.$transaction(async tx => {
      const [session] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`
      await tx.$executeRaw`UPDATE billing_private.apisunat_documents SET status = 'ENVIANDO',
        requested_at = clock_timestamp() WHERE sale_id = ${disconnected.saleId}`
      assert.match(String(session.pid), /^\d+$/)
      terminated = sql(`SELECT pg_terminate_backend(${session.pid}, 5000);`) === "t"
      await tx.$queryRaw`SELECT 1`
    }))
    assert.ok(terminated, "El servidor debía terminar la conexión antes del COMMIT")
    const [rolledBack] = await worker.$queryRaw`SELECT status, requested_at FROM billing_private.apisunat_documents
      WHERE sale_id = ${disconnected.saleId}`
    assert.deepEqual(rolledBack, { status: "PREPARADO", requested_at: null })
    assert.equal(await store.reserve(disconnected), true)
    assert.equal(sql("SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sales s;"), salesBefore)
    console.log("OK · Timeout, conciliación, reserva tras caída y rollback de una conexión terminada")
  } finally {
    await Promise.all(clients.map(client => client.$disconnect()))
    if (server && server.exitCode === null) run("pg_ctl", ["-D", cluster, "-m", "fast", "-w", "-t", "10", "stop"])
    const actual = await realpath(cluster)
    assert.equal(dirname(actual), root)
    assert.ok(basename(actual).startsWith(".pg-api04-"))
    await rm(actual, { recursive: true, force: true, maxRetries: 5, retryDelay: 250 })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
