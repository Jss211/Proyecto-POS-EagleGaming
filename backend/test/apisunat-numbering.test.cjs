const assert = require("node:assert/strict")
const test = require("node:test")
const { boletaSeries, compareNumbering, createLastDocumentQuery } = require("../dist/modules/billing/apisunat-numbering")

const env = { APISUNAT_ENVIRONMENT: "DESARROLLO", APISUNAT_PERSONA_ID: "fixture-persona", APISUNAT_PERSONA_TOKEN: "fixture-token" }
const fixture = { personaId: env.APISUNAT_PERSONA_ID, production: false, ...boletaSeries,
  lastNumber: "00000041", suggestedNumber: "00000042" }

test("lastDocument envía un único POST y devuelve solo los correlativos verificados", async () => {
  let calls = 0
  const query = createLastDocumentQuery(env, async (url, request) => {
    calls++
    assert.equal(url, "https://back.apisunat.com/personas/lastDocument")
    assert.equal(request.method, "POST")
    assert.equal(request.redirect, "error")
    assert.ok(request.signal instanceof AbortSignal)
    assert.deepEqual(JSON.parse(request.body), { personaId: fixture.personaId,
      personaToken: env.APISUNAT_PERSONA_TOKEN, ...boletaSeries })
    return Response.json(fixture)
  })
  assert.deepEqual(await query(boletaSeries), { lastNumber: "00000041", suggestedNumber: "00000042" })
  assert.equal(calls, 1)
})

test("bloquea cuerpos vacíos, inesperados, de otra identidad o con correlativos incompatibles", async () => {
  for (const response of [new Response(), new Response("malformed"), Response.json(null), Response.json({}),
    Response.json([]), Response.json({ ...fixture, production: true }),
    Response.json({ ...fixture, type: "01" }), Response.json({ ...fixture, serie: "B002" }),
    Response.json({ ...fixture, personaId: "other" }), Response.json({ ...fixture, lastNumber: "00000000" }),
    Response.json({ ...fixture, lastNumber: 41 }), Response.json({ ...fixture, suggestedNumber: "00000043" }),
    Response.json({ ...fixture, error: env.APISUNAT_PERSONA_TOKEN })]) {
    const query = createLastDocumentQuery(env, async () => response)
    await assert.rejects(query(boletaSeries), { code: "LAST_DOCUMENT_UNVERIFIED" })
  }
})

test("sanea fallos HTTP y del transporte, y corta un transporte que ignora la cancelación", async () => {
  for (const [status, code] of [[401, "LAST_DOCUMENT_AUTH_FAILED"], [403, "LAST_DOCUMENT_AUTH_FAILED"],
    [400, "LAST_DOCUMENT_HTTP_ERROR"], [503, "LAST_DOCUMENT_HTTP_ERROR"]]) {
    const query = createLastDocumentQuery(env, async () => Response.json({ secret: env.APISUNAT_PERSONA_TOKEN }, { status }))
    await assert.rejects(query(boletaSeries), { code, message: code })
  }
  const failing = createLastDocumentQuery(env, async () => { throw new Error(env.APISUNAT_PERSONA_TOKEN) })
  await assert.rejects(failing(boletaSeries), { code: "LAST_DOCUMENT_TRANSPORT_ERROR", message: "LAST_DOCUMENT_TRANSPORT_ERROR" })
  let signal
  const slow = createLastDocumentQuery(env, async (_url, request) => {
    signal = request.signal
    return new Promise(() => {})
  }, 10)
  await assert.rejects(slow(boletaSeries), { code: "LAST_DOCUMENT_TIMEOUT" })
  assert.equal(signal.aborted, true)
})

test("rechaza otras series, token ausente y PRODUCCIÓN antes de invocar el transporte", async () => {
  const unused = async () => assert.fail("El transporte no debe ejecutarse")
  for (const variables of [{ ...env, APISUNAT_PERSONA_TOKEN: undefined }, { ...env, APISUNAT_ENVIRONMENT: "PRODUCCIÓN" }]) {
    assert.throws(() => createLastDocumentQuery(variables, unused), { code: "INVALID_CONFIG" })
  }
  const query = createLastDocumentQuery(env, unused)
  await assert.rejects(query({ ...boletaSeries, serie: "B002" }), { code: "INVALID_SERIES" })
  await assert.rejects(query({ ...boletaSeries, type: "01" }), { code: "INVALID_SERIES" })
})

test("el diagnóstico no da por resuelta una reserva pendiente o incierta", () => {
  const local = { lastReserved: 41, nextNumber: 42, unresolved: false }
  assert.equal(compareNumbering(41, 42, local), "IN_SYNC")
  assert.equal(compareNumbering(42, 43, local), "REMOTE_AHEAD")
  assert.equal(compareNumbering(40, 41, local), "LOCAL_AHEAD")
  assert.equal(compareNumbering(42, 43, { ...local, unresolved: true }), "UNRESOLVED_RESERVATION")
  assert.equal(compareNumbering(41, 42, { ...local, nextNumber: null }), "LOCAL_SERIES_MISSING")
  assert.equal(compareNumbering(41, 42, { ...local, nextNumber: 43 }), "COUNTER_MISMATCH")
})
