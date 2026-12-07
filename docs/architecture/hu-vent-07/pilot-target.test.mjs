import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { verifyPilotTarget } from "./pilot-target.mjs"

const ref = "syntheticref00000001"
const backup = "backupfixture0000001"
const original = "ixniekgyypunwpsuotbl"
const env = {
  VENT_PILOT_REF: ref, VENT_BACKUP_REF: backup,
  VENT_PILOT_DB_HOST: `db.${ref}.supabase.co`,
  VITE_SUPABASE_URL: `https://${ref}.supabase.co`,
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
}
test("acepta únicamente un destino directo independiente con clave publicable", () => {
  assert.deepEqual(verifyPilotTarget(env), { ref, api: env.VITE_SUPABASE_URL, host: env.VENT_PILOT_DB_HOST, port: 5432 })
  for (const excluded of [original, backup]) {
    assert.throws(() => verifyPilotTarget({ ...env, VENT_PILOT_REF: excluded, VENT_PILOT_DB_HOST: `db.${excluded}.supabase.co`,
      VITE_SUPABASE_URL: `https://${excluded}.supabase.co` }), /PILOT_REF_REJECTED/)
  }
  assert.throws(() => verifyPilotTarget({ ...env, VENT_BACKUP_REF: undefined }), /PILOT_REF_REJECTED/)
  assert.throws(() => verifyPilotTarget({ ...env, VENT_PILOT_DB_HOST: `db.${original}.supabase.co` }), /PILOT_TARGET_MISMATCH/)
  assert.throws(() => verifyPilotTarget({ ...env, VITE_SUPABASE_URL: `https://${backup}.supabase.co` }), /PILOT_TARGET_MISMATCH/)
  assert.throws(() => verifyPilotTarget({ ...env, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_fixture" }), /PILOT_PUBLIC_KEY_REQUIRED/)
  assert.throws(() => verifyPilotTarget({ ...env, VITE_SUPABASE_ANON_KEY: "fixture" }), /PILOT_PUBLIC_KEY_REQUIRED/)
})

const read = path => readFileSync(new URL(path, import.meta.url), "utf8")
test("las cinco firmas publicadas coinciden con el contrato usado por los mocks", () => {
  const caja = read("../hu-vent-05/instalacion-caja.sql")
  const ventas = read("../../../.archivo-local/docs/architecture/hu-vent-02/instalacion-ventas.sql")
  const signature = (sql, name) => sql.match(new RegExp(`CREATE FUNCTION public\\.${name}\\(([^)]*)\\)\\s*RETURNS jsonb`, "i"))?.[1]
    .trim().split(",").map(part => part.trim().replace(/\s+/g, " ")).join(", ")
  assert.equal(signature(caja, "get_active_cash_shift"), "")
  assert.equal(signature(caja, "open_cash_shift"), "p_initial_cents bigint")
  assert.equal(signature(caja, "close_cash_shift"), "p_shift_id text, p_counted_cents bigint")
  assert.equal(signature(caja, "get_sale_request_result"), "p_request_id uuid")
  assert.equal(signature(ventas, "confirm_sale"), "p_request_id uuid, p_items jsonb, p_shift_id text, p_discount_cents bigint, "
    + "p_expected_total_cents bigint, p_amount_paid_cents bigint")
})

test("los transportes de escritura y lectura del piloto conservan los bloqueos", () => {
  const rpc = read("../../../frontend/src/lib/pos-rpc.ts")
  const sale = read("../../../frontend/src/modules/sales/sales-service.ts")
  assert.match(rpc, /posRpcReadsEnabled = false/)
  assert.match(rpc, /posRpcWritesEnabled = false/)
  assert.match(sale, /realCheckoutEnabled = false/)
  assert.doesNotMatch(rpc + sale, /service_role|sb_secret_|VITE_SUPABASE_SERVICE/)
})
