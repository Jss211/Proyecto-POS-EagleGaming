const assert = require("node:assert/strict")
const test = require("node:test")
const { canonicalFiscalJson, fiscalBodySha256, prepareBoleta } = require("../dist/modules/billing/apisunat-document")
const { createApisunatClient, readApisunatConfig } = require("../dist/modules/billing/apisunat-client")
const { createBoletaBodyMapper } = require("../dist/modules/billing/apisunat-boleta")

const sale = {
  id: "00000000-0000-4000-8000-000000000001",
  folio: "POS-SYNTHETIC", createdAt: "2026-01-01T15:00:00.000Z",
  paymentMethod: "EFECTIVO", discountCents: 0, subtotalCents: 1180,
  totalCents: 1180, amountPaidCents: 1200, changeCents: 20,
  tax: { inclusive: true, rateBasisPoints: 1800, baseCents: 1000, igvCents: 180 },
  items: [{
    saleItemId: "00000000-0000-4000-8000-000000000002", productId: "synthetic",
    quantity: 2, unitPriceCents: 590, subtotalCents: 1180,
  }],
}
const number = { ruc: "20000000000", series: "B001", number: "00000001" }
const fileName = "20000000000-03-B001-00000001"
const config = { environment: "DESARROLLO", personaId: "fixture-company", personaToken: "fixture-token" }
// Objeto para probar el sobre; no representa un cuerpo fiscal APISUNAT.
const mapBody = confirmed => ({ fixtureTotal: confirmed.totalCents })

test("la serialización fiscal conserva el orden de arrays y es estable ante el orden de las propiedades", () => {
  const first = canonicalFiscalJson({ total: 1180, items: [{ z: "á", a: 2 }, { a: 1 }] })
  const second = canonicalFiscalJson({ items: [{ a: 2, z: "á" }, { a: 1 }], total: 1180 })
  assert.equal(first, '{"items":[{"a":2,"z":"á"},{"a":1}],"total":1180}')
  assert.equal(fiscalBodySha256(first), fiscalBodySha256(second))
  assert.notEqual(fiscalBodySha256(first), fiscalBodySha256(canonicalFiscalJson({
    items: [{ a: 1 }, { a: 2, z: "á" }], total: 1180,
  })))
})

test("el envío persistido rechaza ausencia, hash incorrecto y transporte real", async () => {
  const blocked = async () => assert.fail("No debe utilizar el transporte")
  const store = { snapshotOnly: true, reserve: blocked, finish: blocked, readFiscalSnapshot: async () => null }
  assert.throws(() => createApisunatClient({ config, store, transport: globalThis.fetch }),
    { code: "LIVE_TRANSPORT_DISABLED" })
  const client = createApisunatClient({ config, store, transport: blocked })
  await assert.rejects(client.submitBoleta(sale, number), { code: "FISCAL_SNAPSHOT_REQUIRED" })
  await assert.rejects(client.submitPersistedBoleta(sale.id, fileName), { code: "FISCAL_SNAPSHOT_REQUIRED" })
  store.readFiscalSnapshot = async () => ({ body: '{"total":1180}', sha256: "invalid" })
  await assert.rejects(client.submitPersistedBoleta(sale.id, fileName), { code: "FISCAL_SNAPSHOT_INVALID" })
})

const fiscalNumber = { ruc: "20000000001", series: "B123", number: "00000042" }
const fiscal = {
  issuedAt: "2026-01-02T01:02:03Z",
  issuer: { ruc: fiscalNumber.ruc, legalName: "Comercio sintético", address: "Dirección de prueba 42", establishmentCode: "0001" },
  customer: { kind: "anonymous", identificationRequested: false },
  products: [{ productId: "synthetic", code: "TEST-42", description: "Artículo sintético", unit: "NIU", taxAffectation: "10" }],
}
const mapFiscal = (snapshot = sale, context = fiscal, num = fiscalNumber) =>
  prepareBoleta(snapshot, num, createBoletaBodyMapper(context))

test("mapea la jerarquía UBL con valores de la venta, atributos y hora de Lima", () => {
  const { fileName, documentBody: body } = mapFiscal()
  assert.equal(fileName, "20000000001-03-B123-00000042")
  assert.deepEqual(body["cbc:InvoiceTypeCode"], { _text: "03", _attributes: { listID: "0101" } })
  assert.equal(body["cbc:ID"]._text, "B123-00000042")
  assert.equal(body["cbc:IssueDate"]._text, "2026-01-01")
  assert.equal(body["cbc:IssueTime"]._text, "20:02:03")
  assert.equal(body["cbc:Note"][0]._text, "ONCE CON 80/100 SOLES")
  const supplier = body["cac:AccountingSupplierParty"]["cac:Party"]
  assert.equal(supplier["cac:PartyIdentification"]["cbc:ID"]._text, fiscalNumber.ruc)
  const customer = body["cac:AccountingCustomerParty"]["cac:Party"]
  assert.deepEqual(customer["cac:PartyIdentification"]["cbc:ID"], { _text: "00000000", _attributes: { schemeID: "1" } })
  const [line] = body["cac:InvoiceLine"]
  assert.deepEqual(line["cbc:InvoicedQuantity"], { _text: 2, _attributes: { unitCode: "NIU" } })
  assert.equal(line["cac:Price"]["cbc:PriceAmount"]._text, 5)
  assert.equal(line["cac:PricingReference"]["cac:AlternativeConditionPrice"]["cbc:PriceAmount"]._text, 5.9)
  assert.equal(line["cac:Item"]["cac:SellersItemIdentification"]["cbc:ID"]._text, "TEST-42")
  assert.equal(body["cac:TaxTotal"]["cbc:TaxAmount"]._text, 1.8)
  assert.equal(body["cac:LegalMonetaryTotal"]["cbc:PayableAmount"]._text, 11.8)
})

test("mapea varias líneas y bloquea diferencias de redondeo con la instantánea", () => {
  const second = { ...sale.items[0], saleItemId: "00000000-0000-4000-8000-000000000003", productId: "second" }
  const context = { ...fiscal, products: [...fiscal.products, { ...fiscal.products[0], productId: "second", code: "SECOND" }] }
  const snapshot = { ...sale, subtotalCents: 2360, totalCents: 2360, amountPaidCents: 2380,
    items: [...sale.items, second], tax: { ...sale.tax, baseCents: 2000, igvCents: 360 } }
  const body = mapFiscal(snapshot, context).documentBody
  assert.deepEqual(body["cac:InvoiceLine"].map(line => line["cbc:ID"]._text), [1, 2])
  assert.equal(body["cac:LegalMonetaryTotal"]["cbc:LineExtensionAmount"]._text, 20)
  const mismatch = { ...snapshot, subtotalCents: 4, totalCents: 4, amountPaidCents: 4, changeCents: 0,
    tax: { ...sale.tax, baseCents: 3, igvCents: 1 },
    items: snapshot.items.map(item => ({ ...item, unitPriceCents: 1, subtotalCents: 2 })) }
  assert.throws(() => mapFiscal(mismatch, context), { code: "TAX_ROUNDING_MISMATCH" })
})

test("conserva importes pequeños cuando la línea y la cabecera coinciden", () => {
  const snapshot = { ...sale, subtotalCents: 2, totalCents: 2, amountPaidCents: 2, changeCents: 0,
    items: [{ ...sale.items[0], unitPriceCents: 1, subtotalCents: 2 }],
    tax: { ...sale.tax, baseCents: 2, igvCents: 0 } }
  const body = mapFiscal(snapshot).documentBody
  assert.equal(body["cac:LegalMonetaryTotal"]["cbc:PayableAmount"]._text, 0.02)
  assert.equal(body["cac:TaxTotal"]["cbc:TaxAmount"]._text, 0)
})

test("exige datos fiscales reales y comprador identificado cuando corresponde", () => {
  for (const context of [
    { ...fiscal, issuer: { ...fiscal.issuer, ruc: "20000000000" } },
    { ...fiscal, issuedAt: "2025-01-01T00:00:00Z" },
    { ...fiscal, customer: { kind: "anonymous", identificationRequested: true } },
    { ...fiscal, products: [{ ...fiscal.products[0], productId: "missing" }] },
    { ...fiscal, products: [{ ...fiscal.products[0], taxAffectation: "20" }] },
  ]) assert.throws(() => mapFiscal(sale, context), { code: "INVALID_FISCAL_DATA" })
  assert.throws(() => mapFiscal(sale, fiscal, { ...fiscalNumber, number: "00000000" }), { code: "INVALID_NUMBER" })
  const higher = { ...sale, subtotalCents: 70800, totalCents: 70800, amountPaidCents: 70800, changeCents: 0,
    tax: { ...sale.tax, baseCents: 60000, igvCents: 10800 },
    items: [{ ...sale.items[0], quantity: 1, unitPriceCents: 70800, subtotalCents: 70800 }] }
  assert.throws(() => mapFiscal(higher), { code: "INVALID_FISCAL_DATA" })
  const identified = mapFiscal(higher, { ...fiscal, customer: { kind: "dni", number: "12340000", name: "Comprador sintético" } })
  assert.equal(identified.documentBody["cac:AccountingCustomerParty"]["cac:Party"]["cac:PartyIdentification"]["cbc:ID"]._text, "12340000")
})

function fixture(transport, mapper = mapBody) {
  const reservations = []
  const outcomes = []
  const client = createApisunatClient({
    config, transport, mapBody: mapper,
    store: {
      async reserve(key) {
        if (reservations.some(old => old.saleId === key.saleId || old.fileName === key.fileName)) return false
        reservations.push(key)
        return true
      },
      async finish(key, outcome) { outcomes.push({ key, outcome }) },
    },
  })
  return { client, outcomes, reservations }
}

test("valida venta y numeración; exige un mapeador fiscal y un objeto serializable", () => {
  assert.throws(() => prepareBoleta(sale, number), { code: "BODY_NOT_READY" })
  assert.throws(() => prepareBoleta({ ...sale, totalCents: 1200 }, number, mapBody), { code: "INVALID_SALE" })
  assert.throws(() => prepareBoleta({ ...sale, tax: { ...sale.tax, igvCents: 178 } }, number, mapBody),
    { code: "INVALID_SALE" })
  assert.throws(() => prepareBoleta(sale, { ...number, series: "F001" }, mapBody), { code: "INVALID_NUMBER" })
  assert.throws(() => prepareBoleta(sale, number, () => ({})), { code: "INVALID_BODY" })
  assert.throws(() => prepareBoleta(sale, number, () => ({ unsupported: 1n })), { code: "INVALID_BODY" })
  assert.deepEqual(prepareBoleta(sale, number, mapBody), {
    saleId: sale.id, fileName, documentBody: { fixtureTotal: 1180 },
  })
})

test("el POST usa el sobre documentado y reserva por venta y archivo antes de enviar", async () => {
  let calls = 0
  const { client, reservations, outcomes } = fixture(async (url, request) => {
    calls++
    assert.equal(reservations.length, 1)
    assert.equal(url, "https://back.apisunat.com/personas/v1/sendBill")
    assert.equal(request.method, "POST")
    assert.equal(request.redirect, "error")
    assert.equal(request.headers["Content-Type"], "application/json")
    assert.deepEqual(JSON.parse(request.body), {
      personaId: config.personaId, personaToken: config.personaToken, fileName,
      documentBody: { fixtureTotal: 1180 },
    })
    return Response.json({ status: "PENDIENTE", documentId: "fixture-doc" })
  })
  const send = client.submitBoleta(sale, number)
  await assert.rejects(client.submitBoleta(sale, { ...number, number: "00000002" }),
    { code: "DUPLICATE_SUBMISSION" })
  await assert.rejects(client.submitBoleta({ ...sale, id: "00000000-0000-4000-8000-000000000003" }, number),
    { code: "DUPLICATE_SUBMISSION" })
  assert.deepEqual(await send, { status: "PENDIENTE", documentId: "fixture-doc" })
  assert.equal(calls, 1)
  assert.equal(outcomes[0].outcome.documentId, "fixture-doc")
  assert.doesNotMatch(JSON.stringify({ reservations, outcomes }), /fixture-token/)
})

test("ante error, timeout o respuesta ilegible conserva la reserva y evita reenvíos", async () => {
  for (const [transport, code] of [
    [async () => Response.json({ status: "ERROR", error: { detail: config.personaToken } }, { status: 400 }), "SUBMISSION_ERROR"],
    [async () => { throw new Error(config.personaToken) }, "UNCERTAIN"],
    [async () => new Response("bad response", { status: 200 }), "UNCERTAIN"],
  ]) {
    const { client, outcomes } = fixture(transport)
    await assert.rejects(client.submitBoleta(sale, number), error => error.message === code)
    await assert.rejects(client.submitBoleta(sale, number), { code: "DUPLICATE_SUBMISSION" })
    assert.equal(outcomes[0].outcome.status, code)
  }
})

test("consulta estado con getById y comprueba empresa, archivo y ambiente", async () => {
  let production = false
  const { client } = fixture(async (url, request) => {
    assert.equal(url, "https://back.apisunat.com/documents/fixture-doc/getById")
    assert.equal(request.method, "GET")
    assert.equal(request.body, undefined)
    return Response.json({ production, personaId: config.personaId, fileName, type: "03", status: "ACEPTADO", notes: [{}] })
  })
  assert.deepEqual(await client.getStatus("fixture-doc", fileName), { status: "ACEPTADO", faultCount: 0, noteCount: 1 })
  await assert.rejects(client.getStatus("../fixture-doc", fileName), { code: "INVALID_DOCUMENT_ID" })
  await assert.rejects(client.getStatus("fixture-doc", "other-file"), { code: "STATUS_ERROR" })
  production = true
  await assert.rejects(client.getStatus("fixture-doc", fileName), { code: "STATUS_ERROR" })
})

test("solo admite configuración de desarrollo y nunca envía sin validador fiscal", async () => {
  const env = {
    APISUNAT_ENVIRONMENT: "DESARROLLO", APISUNAT_PERSONA_ID: config.personaId,
    APISUNAT_PERSONA_TOKEN: config.personaToken,
  }
  assert.deepEqual(readApisunatConfig(env), config)
  assert.throws(() => readApisunatConfig({ ...env, APISUNAT_ENVIRONMENT: "PRODUCCIÓN" }), { code: "INVALID_CONFIG" })
  assert.throws(() => readApisunatConfig({}), { code: "INVALID_CONFIG" })
  assert.throws(() => readApisunatConfig({ ...env, APISUNAT_PERSONA_TOKEN: undefined }), { code: "INVALID_CONFIG" })
  for (const invalid of ["", "  ", " fixture-token", "fixture-token\n", "fixture token"]) {
    assert.throws(() => readApisunatConfig({ ...env, APISUNAT_PERSONA_TOKEN: invalid }),
      error => error.code === "INVALID_CONFIG" && error.message === "INVALID_CONFIG" && !error.cause)
  }
  let calls = 0
  const client = createApisunatClient({
    config, transport: async () => { calls++; throw new Error("unexpected") },
    store: { async reserve() { calls++; return true }, async finish() {} },
  })
  await assert.rejects(client.submitBoleta(sale, number), { code: "BODY_NOT_READY" })
  assert.equal(calls, 0)
})

test("concilia timeout por serie y correlativo sin repetir POST ni aceptar coincidencias ambiguas", async () => {
  let state = "PREPARADO"
  let matches = []
  let postCount = 0
  const client = createApisunatClient({
    config, mapBody,
    transport: async (input, request) => {
      if (request.method === "POST") {
        postCount++
        throw new DOMException("synthetic deadline", "TimeoutError")
      }
      const url = new URL(input)
      assert.equal(url.pathname, "/documents/getAll")
      assert.equal(url.searchParams.get("personaId"), config.personaId)
      assert.equal(url.searchParams.get("personaToken"), config.personaToken)
      assert.equal(url.searchParams.get("type"), "03")
      assert.equal(url.searchParams.get("serie"), "B001")
      assert.equal(url.searchParams.get("number"), "00000001")
      return Response.json(matches)
    },
    store: {
      async reserve() {
        if (state !== "PREPARADO") return false
        state = "ENVIANDO"
        return true
      },
      async finish(key, outcome) {
        assert.equal(outcome.status, "UNCERTAIN")
        state = "RESULTADO_INCIERTO"
      },
      async findUnresolved() {
        return ["RESULTADO_INCIERTO", "PENDIENTE"].includes(state) ? { documentId: null } : null
      },
      async recordStatus(key, observation) { state = observation.status; return true },
    },
  })
  await assert.rejects(client.submitBoleta(sale, number), { code: "UNCERTAIN" })
  await assert.rejects(client.submitBoleta(sale, number), { code: "DUPLICATE_SUBMISSION" })
  assert.equal(await client.reconcile(sale.id, fileName), null)
  assert.equal(state, "RESULTADO_INCIERTO")
  const observed = { production: false, personaId: config.personaId, fileName, type: "03", status: "PENDIENTE" }
  for (const invalid of [[observed, observed], [{ ...observed, production: true }]]) {
    matches = invalid
    await assert.rejects(client.reconcile(sale.id, fileName), { code: "STATUS_ERROR" })
    assert.equal(state, "RESULTADO_INCIERTO")
  }
  matches = [observed]
  assert.deepEqual(await client.reconcile(sale.id, fileName), { status: "PENDIENTE" })
  matches = [{ ...observed, status: "RECHAZADO" }]
  assert.deepEqual(await client.reconcile(sale.id, fileName), { status: "RECHAZADO" })
  assert.equal(postCount, 1)
})

test("concilia por documentId y registra ACEPTADO solo con confirmación coincidente", async () => {
  const updates = []
  let file = "incorrect-file"
  const client = createApisunatClient({
    config, mapBody,
    transport: async input => {
      assert.equal(input, "https://back.apisunat.com/documents/fixture-doc/getById")
      return Response.json({ production: false, status: "ACEPTADO", type: "03", personaId: config.personaId, fileName: file })
    },
    store: {
      async reserve() { throw new Error("unexpected") },
      async finish() { throw new Error("unexpected") },
      async findUnresolved() { return { documentId: "fixture-doc" } },
      async recordStatus(key, observation) { updates.push(observation); return true },
    },
  })
  await assert.rejects(client.reconcile(sale.id, fileName), { code: "STATUS_ERROR" })
  assert.deepEqual(updates, [])
  file = fileName
  assert.deepEqual(await client.reconcile(sale.id, fileName), { status: "ACEPTADO", documentId: "fixture-doc" })
  assert.equal(updates.length, 1)
})
