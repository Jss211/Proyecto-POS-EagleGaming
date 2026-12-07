const assert = require("node:assert/strict")
const test = require("node:test")
const { createApisunatStore } = require("../dist/modules/billing/apisunat-store")

const key = { saleId: "sale-a", personaId: "company-a", environment: "DESARROLLO", fileName: "20000000001-03-B001-00000001" }

// Simula el resultado de cada sentencia parametrizada. La migración local no se ejecuta.
function fixture() {
  const rows = new Map()
  const db = {
    async $transaction(action, options) {
      assert.equal(options.isolationLevel, "ReadCommitted")
      return action(db)
    },
    async $queryRaw(query) {
      const sql = query.text
      const v = query.values
      if (sql.includes("INSERT INTO")) {
        assert.match(sql, /ON CONFLICT DO NOTHING/)
        const [saleId, personaId, ruc, environment, series, sequence] = v
        const fileName = `${ruc}-03-${series}-${sequence}`
        if (rows.has(saleId) || [...rows.values()].some(row => row.fileName === fileName && row.environment === environment)) return []
        rows.set(saleId, { saleId, personaId, environment, fileName, status: "PREPARADO", documentId: null })
        return [{ sale_id: saleId }]
      }
      const index = sql.includes("responded_at") ? 5 : sql.includes("reconciled_at") ? 2 : 0
      const [saleId, personaId, environment, fileName] = v.slice(index)
      const row = rows.get(saleId)
      if (!row || row.personaId !== personaId || row.environment !== environment || row.fileName !== fileName) return []
      if (sql.includes("SET status = 'ENVIANDO'")) {
        assert.match(sql, /AND status = 'PREPARADO'/)
        if (row.status !== "PREPARADO") return []
        row.status = "ENVIANDO"
      } else if (sql.includes("responded_at")) {
        assert.match(sql, /AND status = 'ENVIANDO'/)
        if (row.status !== "ENVIANDO") return []
        ;[row.status, row.documentId, row.errorCode, row.httpStatus] = v
      } else if (sql.includes("error_code = 'INTERRUPTED'")) {
        assert.match(sql, /interval '1 minute'/)
        if (row.status !== "ENVIANDO" || !row.expired) return []
        row.status = "RESULTADO_INCIERTO"
      } else {
        assert.match(sql, /status IN \('PENDIENTE', 'RESULTADO_INCIERTO'\)/)
        if (!["PENDIENTE", "RESULTADO_INCIERTO"].includes(row.status)) return []
        if (sql.includes("SELECT provider_document_id")) return [{ documentId: row.documentId }]
        assert.match(sql, /provider_document_id IS NOT DISTINCT FROM/)
        if (row.documentId !== v.at(-1)) return []
        row.status = v[0]
      }
      return [{ sale_id: saleId }]
    },
  }
  return { rows, store: createApisunatStore(db) }
}

test("una reserva gana; venta, correlativo y ambiente conservan su identidad", async () => {
  const { store, rows } = fixture()
  assert.equal(await store.prepare(key), true)
  assert.equal(rows.get(key.saleId).status, "PREPARADO")
  assert.deepEqual((await Promise.all([store.reserve(key), store.reserve(key)])).sort(), [false, true])
  assert.equal(await store.reserve({ ...key, personaId: "new-token-owner", saleId: "sale-b" }), false)
  assert.equal(await store.reserve({ ...key, environment: "PRODUCCIÓN" }), false)
  assert.equal(await store.reserve({ ...key, environment: "PRODUCCIÓN", saleId: "sale-b" }), true)
  await store.finish(key, { status: "PENDIENTE", documentId: "doc-fixture" }, 200)
  assert.deepEqual(await store.findUnresolved(key), { documentId: "doc-fixture" })
  assert.equal(await store.reserve(key), false)
  assert.equal(await store.recordStatus(key, { status: "ACEPTADO", documentId: "wrong" }), false)
  assert.equal(await store.recordStatus(key, { status: "ACEPTADO", documentId: "doc-fixture" }), true)
  assert.equal(await store.recordStatus(key, { status: "PENDIENTE", documentId: "doc-fixture" }), false)
})

test("un envío interrumpido o incierto conserva la reserva", async () => {
  const { store, rows } = fixture()
  assert.equal(await store.reserve(key), true)
  assert.equal(await store.markInterrupted(key), false)
  rows.get(key.saleId).expired = true
  assert.equal(await store.markInterrupted(key), true)
  assert.equal(await store.reserve(key), false)
  await assert.rejects(store.finish(key, { status: "PENDIENTE", documentId: "doc-fixture" }, 200),
    /SUBMISSION_STATE_CHANGED/)
  assert.deepEqual(await store.findUnresolved(key), { documentId: null })
  assert.equal(await store.recordStatus(key, { status: "RECHAZADO" }), true)
  assert.equal(await store.findUnresolved(key), null)
})
