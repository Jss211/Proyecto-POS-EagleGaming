const assert = require("node:assert/strict")
const { generateKeyPairSync } = require("node:crypto")
const { sign } = require("jsonwebtoken")
const { spawn, spawnSync } = require("node:child_process")
const { mkdtemp, readFile, realpath, rm, writeFile } = require("node:fs/promises")
const { createServer } = require("node:net")
const { basename, dirname, join, resolve } = require("node:path")
const { setTimeout: delay } = require("node:timers/promises")
const { PrismaClient } = require("@prisma/client")
const { createApisunatStore } = require("../dist/modules/billing/apisunat-store")
const { createApisunatClient } = require("../dist/modules/billing/apisunat-client")
const { createApisunatDevelopmentService } = require("../dist/modules/billing/apisunat-service")
const { createBoletaBodyMapper } = require("../dist/modules/billing/apisunat-boleta")
const { createApisunatPreflight } = require("../dist/modules/billing/apisunat-preflight")

const billingLogin = "eagle_billing_worker"
const syntheticPassword = "fixture:S/17@billing"

async function verifyApi05(sql, db, root, dbUrl, verifyLogin) {
  const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`
  const profiles = [id(101), id(102), id(103)]
  sql(`
    CREATE TABLE public.profiles (id text PRIMARY KEY, role text, email text);
    ALTER TABLE public.sales ADD COLUMN "cashierId" text, ADD COLUMN folio text, ADD COLUMN status text,
      ADD COLUMN "createdAt" timestamp(3), ADD COLUMN "paymentMethod" text,
      ADD COLUMN "amountPaid" numeric(10,2), ADD COLUMN change numeric(10,2);
    CREATE TABLE public.sale_items (id text PRIMARY KEY, "saleId" text REFERENCES public.sales,
      "productId" text, quantity integer, "unitPrice" numeric(10,2), subtotal numeric(10,2));
    CREATE SCHEMA sales_private;
    REVOKE ALL ON SCHEMA sales_private FROM PUBLIC;
    CREATE TABLE sales_private.requests (cashier_id text, receipt jsonb, payload jsonb);
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
    ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
    ALTER TABLE sales_private.requests ENABLE ROW LEVEL SECURITY;
    INSERT INTO public.profiles VALUES ('${profiles[0]}','ADMIN','fixture'),
      ('${profiles[1]}','CAJERO','fixture'), ('${profiles[2]}','SUPERVISOR','fixture');`)
  sql(await readFile(join(root, "../prisma/migrations/20261201000100_apisunat_development_role/migration.sql"), "utf8"))
  const ruc = "20000000001", series = "B123", personaId = "fixture-dev", personaToken = "fixture-token"
  sql(`SET password_encryption = 'scram-sha-256';
    CREATE ROLE ${billingLogin} LOGIN PASSWORD '${syntheticPassword}';
    GRANT eagle_billing_dev TO ${billingLogin} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;
    CREATE ROLE api08_overprivileged LOGIN IN ROLE eagle_billing_dev, pg_read_all_data;
    INSERT INTO billing_private.apisunat_dev_series VALUES ('${ruc}', '${series}', 42), ('${ruc}', 'B001', 42);`)
  const fixtures = new Map()
  for (const n of [201, 202, 203, 204, 205, 206, 207, 208, 209, 210, 211, 212, 213, 214, 215, 216]) {
    const small = n === 205
    const items = Array.from({ length: small ? 2 : 1 }, (_, i) => ({
      saleItemId: id(n * 10 + i), productId: "fixture", quantity: small ? 2 : 1,
      unitPriceCents: small ? 1 : 59000, subtotalCents: small ? 2 : 59000,
    }))
    const totalCents = small ? 4 : 59000
    const snapshot = { id: id(n), folio: `FIXTURE-${n}`, createdAt: "2026-01-01T15:00:00.000Z",
      paymentMethod: "EFECTIVO", discountCents: 0, subtotalCents: totalCents, totalCents,
      amountPaidCents: totalCents, changeCents: 0, items,
      tax: { inclusive: true, rateBasisPoints: 1800, baseCents: small ? 3 : 50000, igvCents: small ? 1 : 9000 },
    }
    fixtures.set(n, snapshot)
    sql(`INSERT INTO public.sales VALUES ('${snapshot.id}', ${totalCents / 100}, '${profiles[1]}',
      '${snapshot.folio}', '${n === 202 ? "ANULADA" : "COMPLETADA"}', '2026-01-01 15:00:00',
      'EFECTIVO', ${totalCents / 100}, 0);
      ${items.map(item => `INSERT INTO public.sale_items VALUES ('${item.saleItemId}', '${snapshot.id}',
        'fixture', ${item.quantity}, ${item.unitPriceCents / 100}, ${(item.subtotalCents + (n === 204 ? 1 : 0)) / 100});`).join("")}
      ${n === 203 ? "" : `INSERT INTO sales_private.requests VALUES
        ('${profiles[1]}', '${JSON.stringify(snapshot)}', '{"private":true}');`}`)
  }
  const saleState = () => sql(`
    SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM public.sales s;
    SELECT jsonb_agg(to_jsonb(i) ORDER BY id) FROM public.sale_items i;
    SELECT jsonb_agg(receipt ORDER BY receipt ->> 'id') FROM sales_private.requests;`)
  const originalSales = saleState()
  const worker = db(billingLogin)
  const historical = createApisunatStore(worker)
  const historyKey = { environment: "DESARROLLO", personaId, saleId: id(209), fileName: `${ruc}-03-B001-00000041` }
  assert.equal(await historical.reserve(historyKey), true)
  await historical.finish(historyKey, { status: "PENDIENTE", documentId: "historical-fixture" }, 200)
  await historical.recordStatus(historyKey, { status: "ACEPTADO", documentId: "historical-fixture" })
  sql(await readFile(join(root, "../prisma/migrations/20261201000200_apisunat_fiscal_snapshots/migration.sql"), "utf8"))
  await verifyLogin()
  await assert.rejects(worker.$executeRaw`SET ROLE eagle_billing_dev`, error => error.meta?.code === "42501")
  const env = { APISUNAT_ENVIRONMENT: "DESARROLLO", APISUNAT_PERSONA_ID: personaId, APISUNAT_PERSONA_TOKEN: personaToken }
  const service = createApisunatDevelopmentService(worker, env, { ruc, series })
  await assert.rejects(createApisunatDevelopmentService(db("api08_overprivileged"), env, { ruc, series })
    .inspectNumbering(profiles[0]), { code: "STORE_ERROR" })
  sql("ALTER TABLE public.sale_items DISABLE ROW LEVEL SECURITY")
  await assert.rejects(service.inspectNumbering(profiles[0]), { code: "STORE_ERROR" })
  sql("ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY")
  const fiscal = { issuedAt: "2026-01-02T01:02:03Z",
    issuer: { ruc, legalName: "EAGLE GAMING E.I.R.L.", address: "Dirección de prueba", establishmentCode: "0001" },
    customer: { kind: "anonymous", identificationRequested: false },
    products: [{ productId: "fixture", code: "TEST", description: "Artículo de prueba", unit: "NIU", taxAffectation: "10" }],
  }
  const deny = error => error.meta?.code === "42501"
  for (const role of ["anon", "authenticated"]) {
    const client = db(role)
    await assert.rejects(client.$queryRaw`SELECT sale_id FROM billing_private.apisunat_documents`, deny)
    await assert.rejects(client.$queryRaw`SELECT next_number FROM billing_private.apisunat_dev_series`, deny)
    await assert.rejects(client.$queryRaw`SELECT receipt FROM sales_private.requests`, deny)
  }
  await assert.rejects(worker.$queryRaw`SELECT email FROM public.profiles`, deny)
  await assert.rejects(worker.$queryRaw`SELECT payload FROM sales_private.requests`, deny)
  await assert.rejects(worker.$executeRaw`UPDATE public.sales SET total = 0`, deny)
  await assert.rejects(worker.$executeRaw`DELETE FROM public.sale_items`, deny)
  await assert.rejects(worker.$executeRaw`DELETE FROM billing_private.apisunat_documents`, deny)
  await assert.rejects(worker.$executeRaw`INSERT INTO billing_private.apisunat_dev_series VALUES ('20000000001','B999',1)`, deny)
  await assert.rejects(worker.$executeRaw`UPDATE billing_private.apisunat_dev_series SET next_number = 1`,
    error => error.meta?.code === "23514")
  await assert.rejects(worker.$executeRaw`INSERT INTO billing_private.apisunat_documents
    (sale_id,persona_id,issuer_ruc,environment,document_type,series,sequence_number)
    VALUES (${id(201)},${personaId},${ruc},'PRODUCCIÓN','03',${series},'00000042')`, deny)
  assert.equal((await worker.$queryRaw`SELECT sale_id FROM billing_private.apisunat_documents
    WHERE environment = 'PRODUCCIÓN'`).length, 0)
  await assert.rejects(createApisunatDevelopmentService(db("fixture_admin"), env, { ruc, series })
    .prepare(profiles[0], id(201), fiscal), { code: "STORE_ERROR" })
  await assert.rejects(service.prepare(profiles[1], id(201), fiscal), { code: "FORBIDDEN" })
  for (const [n, code] of [[299, "SALE_NOT_FOUND"], [202, "SALE_NOT_CONFIRMED"], [203, "SALE_NOT_CONFIRMED"],
    [204, "SALE_DATA_MISMATCH"], [205, "TAX_ROUNDING_MISMATCH"]]) {
    await assert.rejects(service.prepare(profiles[0], id(n), fiscal), { code })
  }
  await assert.rejects(service.prepare(profiles[0], id(201), {}), { code: "INVALID_FISCAL_DATA" })
  const buyer = { kind: "dni", number: "12345678", name: "Comprador original", address: "Domicilio sintético" }
  await assert.rejects(service.prepare(profiles[0], id(213), { ...fiscal, customer: buyer }), { code: "BUYER_NOT_VERIFIED" })
  sql(`INSERT INTO billing_private.apisunat_sale_buyers VALUES
    ('${id(201)}', '${JSON.stringify(buyer)}'), ('${id(214)}', '{"kind":"dni","number":"12345678"}'),
    ('${id(216)}', '{"kind":"anonymous","identificationRequested":false}');`)
  await assert.rejects(service.prepare(profiles[0], id(214), fiscal), { code: "INVALID_FISCAL_DATA" })
  await assert.rejects(service.prepare(profiles[0], id(216), { ...fiscal, customer: buyer }), { code: "BUYER_NOT_VERIFIED" })
  await assert.rejects(service.prepare(profiles[0], id(216), { ...fiscal,
    products: [{ ...fiscal.products[0], description: personaToken }] }), { code: "INVALID_FISCAL_DATA" })
  for (const user of ["anon", "authenticated"]) {
    await assert.rejects(db(user).$queryRaw`SELECT document_body FROM billing_private.apisunat_fiscal_snapshots`, deny)
    await assert.rejects(db(user).$queryRaw`SELECT buyer FROM billing_private.apisunat_sale_buyers`, deny)
  }
  await assert.rejects(worker.$executeRaw`UPDATE billing_private.apisunat_sale_buyers SET buyer = '{}'::jsonb`, deny)
  await assert.rejects(worker.$queryRaw`SELECT buyer FROM billing_private.apisunat_fiscal_snapshots`, deny)
  sql(`CREATE FUNCTION billing_private.fail_snapshot_fixture() RETURNS trigger LANGUAGE plpgsql AS
    $$ BEGIN RAISE EXCEPTION 'snapshot fixture failure'; END; $$;
    CREATE TRIGGER fail_snapshot_fixture BEFORE INSERT ON billing_private.apisunat_fiscal_snapshots
    FOR EACH ROW WHEN (NEW.sale_id = '${id(215)}') EXECUTE FUNCTION billing_private.fail_snapshot_fixture();`)
  await assert.rejects(service.prepare(profiles[0], id(215), fiscal), { code: "STORE_ERROR" })
  assert.equal(sql("SELECT next_number FROM billing_private.apisunat_dev_series WHERE series = 'B123'"), "42")
  assert.equal(sql(`SELECT count(*) FROM billing_private.apisunat_documents WHERE sale_id = '${id(215)}'`), "0")
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
  const issuer = "https://identity.example.invalid/auth/v1"
  const token = (sub, options = {}) => sign({ role: "ADMIN" }, privateKey,
    { algorithm: "ES256", keyid: "fixture-key", issuer, audience: "authenticated", expiresIn: 60, subject: sub, ...options })
  const adminToken = token(profiles[0]), supervisorToken = token(profiles[2])
  const setup = { issuer, ruc }
  const settings = { ...env, BILLING_DATABASE_URL: dbUrl(billingLogin) }
  assert.throws(() => createApisunatPreflight(env, setup), { code: "INVALID_CONFIG" })
  assert.throws(() => createApisunatPreflight({ ...settings, APISUNAT_PERSONA_TOKEN: undefined }, setup),
    { code: "INVALID_CONFIG" })
  let observedLast = 41
  let numberingCalls = 0
  let preparationLoads = 0
  const preflight = createApisunatPreflight(settings, setup, async () => {
    numberingCalls++
    return Response.json({ personaId, production: false, type: "03", serie: "B001",
      lastNumber: String(observedLast).padStart(8, "0"), suggestedNumber: String(observedLast + 1).padStart(8, "0") })
  }, async () => Response.json({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "fixture-key", alg: "ES256" }] }),
  async sale => {
    preparationLoads++
    assert.deepEqual(sale, fixtures.get(Number(sale.id.slice(-3))))
    return { fiscalData: fiscal, evidence: { environment: "DESARROLLO", personaId, ruc,
      documentType: "03", series: "B001", enabled: true, lastNumber: String(observedLast).padStart(8, "0") } }
  })
  try {
    const proof = { environment: "DESARROLLO", personaId, ruc, documentType: "03", series: "B001",
      enabled: true, lastNumber: "00000041" }
    for (const invalid of ["invalid", token(profiles[0], { audience: "other" }), token(profiles[0], { expiresIn: -1 }),
      token(profiles[0], { issuer: "https://other.example.invalid" })]) {
      await assert.rejects(preflight.prepareFirst(invalid, id(201), fiscal, proof), { code: "UNAUTHENTICATED" })
    }
    await assert.rejects(preflight.prepareFirst(token(profiles[1]), id(201), fiscal, proof), { code: "FORBIDDEN" })
    await assert.rejects(preflight.requestEmission(token(profiles[1]), id(201)), { code: "FORBIDDEN" })
    await assert.rejects(preflight.listEmissionStatus(token(profiles[1])), { code: "FORBIDDEN" })
    for (const [n, code] of [[299, "SALE_NOT_FOUND"], [202, "SALE_NOT_CONFIRMED"], [204, "SALE_DATA_MISMATCH"],
      [209, "DUPLICATE_SUBMISSION"]]) {
      await assert.rejects(preflight.requestEmission(adminToken, id(n)), { code })
    }
    assert.equal(preparationLoads, 0)
    assert.deepEqual(await preflight.listEmissionStatus(adminToken, id(299)), [])
    for (const bad of [undefined, { ...proof, enabled: false }, { ...proof, personaId: "other" },
      { ...proof, environment: "PRODUCCIÓN" }, { ...proof, series }, { ...proof, lastNumber: "00000000" }]) {
      await assert.rejects(preflight.prepareFirst(adminToken, id(201), fiscal, bad), { code: "SERIES_NOT_VERIFIED" })
    }
    const offline = createApisunatPreflight(settings, setup)
    try {
      await assert.rejects(offline.verifyNumbering(adminToken, proof), { code: "LIVE_QUERY_DISABLED" })
    } finally {
      await offline.close()
    }
    await assert.rejects(preflight.verifyNumbering(token(profiles[1]), proof), { code: "FORBIDDEN" })
    await assert.rejects(preflight.verifyNumbering(adminToken, { ...proof, enabled: false }), { code: "SERIES_NOT_VERIFIED" })
    assert.equal(numberingCalls, 0)
    for (const [observed, reason] of [[42, "REMOTE_AHEAD"], [40, "LOCAL_AHEAD"], [41, "IN_SYNC"]]) {
      observedLast = observed
      assert.equal((await preflight.verifyNumbering(adminToken, proof)).reason, reason)
    }
    assert.equal(sql("SELECT next_number FROM billing_private.apisunat_dev_series WHERE series = 'B001'"), "42")
    for (const [lastNumber, code] of [["VERIFIED_EMPTY", "LOCAL_AHEAD"], ["00000040", "LOCAL_AHEAD"], ["00000042", "REMOTE_AHEAD"]]) {
      await assert.rejects(preflight.prepareFirst(adminToken, id(201), fiscal, { ...proof, lastNumber }),
        { code })
    }
    await assert.rejects(preflight.prepareFirst(adminToken, id(201),
      { ...fiscal, issuer: { ...fiscal.issuer, legalName: "Otra empresa" } }, proof), { code: "INVALID_FISCAL_DATA" })
    const beforePreparation = numberingCalls
    const race = await Promise.allSettled([preflight.requestEmission(adminToken, id(201)),
      preflight.requestEmission(supervisorToken, id(201))])
    assert.equal(numberingCalls, beforePreparation)
    const [draft] = race.filter(result => result.status === "fulfilled").map(result => result.value)
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1)
    assert.equal(race.find(result => result.status === "rejected").reason.code, "DUPLICATE_SUBMISSION")
    assert.equal(draft.status, "PREPARADO")
    const admin = db("fixture_admin")
    const [snapshot] = await admin.$queryRaw`SELECT document_body AS body, body_sha256 AS hash, buyer, issuer, issued_at
      FROM billing_private.apisunat_fiscal_snapshots WHERE sale_id = ${id(201)}`
    assert.deepEqual(JSON.parse(snapshot.body), draft.documentBody)
    assert.deepEqual(snapshot.buyer, { kind: buyer.kind, number: buyer.number, name: buyer.name })
    assert.equal(snapshot.issuer.ruc, ruc)
    assert.match(snapshot.hash, /^[a-f0-9]{64}$/)
    await assert.rejects(worker.$executeRaw`UPDATE billing_private.apisunat_fiscal_snapshots SET document_body = '{}'`, deny)
    for (const mutation of [
      () => admin.$executeRaw`UPDATE billing_private.apisunat_fiscal_snapshots SET document_body = '{}'`,
      () => admin.$executeRaw`DELETE FROM billing_private.apisunat_fiscal_snapshots`,
      () => admin.$executeRaw`TRUNCATE billing_private.apisunat_fiscal_snapshots`,
    ]) await assert.rejects(mutation, error => error.meta?.code === "23514")
    await admin.$executeRaw`UPDATE billing_private.apisunat_sale_buyers SET buyer = '{"kind":"dni","number":"87654321","name":"Comprador actualizado"}'
      WHERE sale_id = ${id(201)}`
    fiscal.products[0].description = "Catálogo actualizado después de reservar"
    const [reserved] = await preflight.listEmissionStatus(adminToken, id(201))
    assert.equal(reserved.status, "PREPARADO")
    assert.equal(reserved.totalCents, 59000)
    assert.equal(reserved.customer, null)
    assert.equal(draft.fileName, `${ruc}-03-B001-00000042`)
    assert.equal(draft.documentBody["cbc:InvoiceTypeCode"]._text, "03")
    assert.equal(draft.documentBody["cbc:DocumentCurrencyCode"]._text, "PEN")
    assert.equal(draft.documentBody["cac:LegalMonetaryTotal"]["cbc:PayableAmount"]._text, 590)
    assert.equal(draft.documentBody["cac:LegalMonetaryTotal"]["cbc:LineExtensionAmount"]._text, 500)
    assert.equal(draft.documentBody["cac:TaxTotal"]["cbc:TaxAmount"]._text, 90)
    const [line] = draft.documentBody["cac:InvoiceLine"]
    assert.deepEqual(line["cbc:InvoicedQuantity"], { _attributes: { unitCode: "NIU" }, _text: 1 })
    assert.equal(line["cac:TaxTotal"]["cac:TaxSubtotal"][0]["cac:TaxCategory"]["cbc:Percent"]._text, 18)
    assert.equal(draft.documentBody["cbc:IssueTime"]._text, "20:02:03")
    await assert.rejects(preflight.prepareFirst(adminToken, id(206), fiscal, proof), { code: "UNRESOLVED_RESERVATION" })
    assert.equal((await preflight.verifyNumbering(adminToken, proof)).reason, "UNRESOLVED_RESERVATION")
    assert.equal(await preflight.findForReconciliation(adminToken, draft.saleId, draft.fileName), null)

    const store = createApisunatStore(worker, { preparedOnly: true })
    const withoutBody = { ...historyKey, saleId: id(213), fileName: `${ruc}-03-B999-00000001` }
    assert.equal(await historical.prepare(withoutBody), true)
    assert.equal(await store.reserve(withoutBody), false)
    await assert.rejects(historical.reserve(withoutBody), error => error.meta?.code === "23514")
    assert.equal(await store.reserve({ environment: "DESARROLLO", personaId, saleId: id(206),
      fileName: `${ruc}-03-B001-00000043` }), false)
    for (const [n, final] of [[201, "ACEPTADO"], [206, "RECHAZADO"], [207, "PENDIENTE"], [208, "RESULTADO_INCIERTO"],
      [210, "ERROR_SOLICITUD"], [211, "EXCEPCION"]]) {
      const b001 = n === 201 || n === 208
      const prepared = n === 201 ? draft : b001
        ? await preflight.requestEmission(adminToken, id(n))
        : await service.prepare(profiles[2], id(n), fiscal)
      const fileName = prepared.fileName
      const documentId = `synthetic-${n}`
      let submissions = 0
      const client = createApisunatClient({
        config: { environment: env.APISUNAT_ENVIRONMENT, personaId, personaToken },
        store,
        async transport(_url, init) {
          if (init.method === "POST") {
            submissions++
            assert.deepEqual(JSON.parse(init.body).documentBody, prepared.documentBody)
            if (n === 201) assert.ok(init.body.endsWith(`"documentBody":${snapshot.body}}`))
            if (n === 208) throw new DOMException("Synthetic timeout", "TimeoutError")
            if (n === 210) return Response.json({ status: "ERROR", error: { detail: personaToken } }, { status: 400 })
            return Response.json({ status: "PENDIENTE", documentId })
          }
          return Response.json({ status: final, production: false, personaId, fileName, type: "03" })
        },
      })
      const submit = () => client.submitPersistedBoleta(id(n), fileName)
      const find = () => b001
        ? preflight.findForReconciliation(adminToken, id(n), fileName)
        : service.findForReconciliation(profiles[0], id(n), fileName)
      if (n === 208) {
        await assert.rejects(submit(), { code: "UNCERTAIN" })
        assert.deepEqual(await find(), { documentId: null })
        assert.equal((await preflight.verifyNumbering(adminToken, proof)).reason, "UNRESOLVED_RESERVATION")
      } else if (n === 210) {
        await assert.rejects(submit(), { code: "SUBMISSION_ERROR", message: "SUBMISSION_ERROR" })
      } else {
        assert.deepEqual(await submit(), { status: "PENDIENTE", documentId })
        const [pending] = await preflight.listEmissionStatus(adminToken, id(n))
        assert.equal(pending.status, "PENDIENTE")
        assert.equal(pending.documentId, documentId)
        assert.deepEqual(await find(), { documentId })
        if (b001) {
          assert.equal((await preflight.verifyNumbering(adminToken, proof)).reason, "UNRESOLVED_RESERVATION")
        }
        assert.deepEqual(await client.reconcile(id(n), fileName), { status: final, documentId })
        if (b001) {
          observedLast = 42
          assert.equal((await preflight.verifyNumbering(adminToken, proof)).reason, "IN_SYNC")
        }
      }
      await assert.rejects(submit(), { code: "DUPLICATE_SUBMISSION" })
      assert.equal(submissions, 1)
      assert.deepEqual(await worker.$queryRaw`SELECT status FROM billing_private.apisunat_documents
        WHERE sale_id = ${id(n)}`, [{ status: final }])
      const [entry] = await preflight.listEmissionStatus(adminToken, id(n))
      assert.equal(entry.status, final)
      assert.equal(entry.documentId, n === 208 || n === 210 ? null : documentId)
      assert.ok(!JSON.stringify(entry).includes(personaToken))
    }
    const sending = await service.prepare(profiles[0], id(212), fiscal)
    assert.equal(await store.reserve({ environment: "DESARROLLO", personaId, saleId: id(212), fileName: sending.fileName }), true)
    assert.equal((await preflight.listEmissionStatus(adminToken, id(212)))[0].status, "ENVIANDO")
    assert.equal(sql("SELECT string_agg(next_number::text, ',' ORDER BY series) FROM billing_private.apisunat_dev_series"),
      "44,47")
    assert.equal(saleState(), originalSales)
    console.log("OK · VENT-13: snapshot inmutable, comprador privado, rollback y envío simulado del cuerpo persistido")
  } finally {
    await preflight.close()
  }
}

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
async function main() {
  assert.ok(process.argv[2], "Indica el directorio bin de PostgreSQL 17")
  const bin = name => join(resolve(process.argv[2]), name + (process.platform === "win32" ? ".exe" : ""))
  const run = (name, args, input, commandEnv = env) => {
    const result = spawnSync(bin(name), args, { env: commandEnv, input, encoding: "utf8", timeout: 25000, windowsHide: true })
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
  const dbUrl = user => {
    const credentials = user === billingLogin ? `${user}:${encodeURIComponent(syntheticPassword)}` : user
    return `postgresql://${credentials}@127.0.0.1:${port}/postgres?sslmode=disable&connection_limit=2`
  }
  const db = user => {
    const client = new PrismaClient({
      datasourceUrl: dbUrl(user),
    })
    clients.push(client)
    return client
  }
  const sql = (input) => run("psql", ["-X", "-w", "-qAt", "-h", "127.0.0.1", "-p", String(port),
    "-U", "fixture_admin", "-d", "postgres", "-v", "ON_ERROR_STOP=1"], input)
  try {
    run("initdb", ["-D", cluster, "-U", "fixture_admin", "--no-locale", "-E", "UTF8", "-A", "trust"])
    const hba = join(cluster, "pg_hba.conf")
    const originalHba = await readFile(hba, "utf8")
    await writeFile(hba, `host all ${billingLogin} 127.0.0.1/32 scram-sha-256\n${originalHba}`)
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
      mapBody: () => ({ fixture: true }),
      store: { reserve: store.reserve, finish: store.finish, findUnresolved: store.findUnresolved, recordStatus: store.recordStatus },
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
    await verifyApi05(sql, db, root, dbUrl, async () => {
      const args = ["-X", "-w", "-qAt", "-h", "127.0.0.1", "-p", String(port), "-U", billingLogin,
        "-d", "postgres", "-v", "ON_ERROR_STOP=1"]
      const denied = spawnSync(bin("psql"), args, { env: { ...env, PGPASSWORD: "wrong-fixture-password" },
        input: "SELECT 1;", encoding: "utf8", timeout: 5000, windowsHide: true })
      assert.ifError(denied.error)
      assert.equal(denied.status, 2)
      assert.match(denied.stderr, /password authentication failed/i)
      const verification = await readFile(join(root, "../prisma/operations/billing/verify-login.sql"), "utf8")
      const result = run("psql", args, verification, { ...env, PGPASSWORD: syntheticPassword })
      assert.deepEqual(result.split(/\r?\n/), ["t|t|t", "t|t|t"])
    })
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
