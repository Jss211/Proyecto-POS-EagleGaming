const assert = require("node:assert/strict")
const { spawnSync } = require("node:child_process")
const { generateKeyPairSync } = require("node:crypto")
const { resolve } = require("node:path")
const test = require("node:test")
const { sign } = require("jsonwebtoken")
const { checkBillingDeploymentConfig } = require("../dist/modules/billing/apisunat-deployment-config")
const { readBillingProbeTarget } = require("../dist/modules/billing/billing-integration-probe")

const { privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
const issuer = "https://fixture.example.invalid/auth/v1"
const jwt = options => sign({}, privateKey, {
  algorithm: "ES256", keyid: "fixture-key", issuer, audience: "authenticated", expiresIn: 300,
  subject: "00000000-0000-4000-8000-000000000001", ...options,
})
const settings = {
  APISUNAT_ENVIRONMENT: "DESARROLLO",
  APISUNAT_PERSONA_ID: "fixture-persona",
  APISUNAT_PERSONA_TOKEN: "fixture-persona-token",
  BILLING_DATABASE_URL: "postgresql://fixture:fixture-db-secret@fixture.example.invalid/db",
  BILLING_JWT_ISSUER: issuer,
  BILLING_ISSUER_RUC: "20000000001",
  BILLING_OPERATOR_JWT: jwt(),
  BILLING_B001_VERIFIED: "true",
}

test("diagnóstico local valida la configuración sin afirmar acceso, serie ni credenciales verificados", () => {
  assert.deepEqual(checkBillingDeploymentConfig(settings), {
    configuration: "VALID_LOCALLY", issues: [], operatorTokenSignature: "UNVERIFIED", apisunatCredentials: "UNVERIFIED",
    databaseAccess: "UNVERIFIED", operatorProfile: "UNVERIFIED", series: "UNVERIFIED",
  })
  assert.equal(checkBillingDeploymentConfig({}).issues.length, 7)
})

test("diagnóstico detecta variables ausentes, ambiente inválido, DSN reutilizado y JWT inválido", () => {
  const result = checkBillingDeploymentConfig({ ...settings, APISUNAT_ENVIRONMENT: "PRODUCCIÓN",
    APISUNAT_PERSONA_TOKEN: undefined, DATABASE_URL: settings.BILLING_DATABASE_URL,
    BILLING_OPERATOR_JWT: jwt({ audience: "wrong" }) })
  assert.deepEqual(result.issues, [
    { variable: "APISUNAT_ENVIRONMENT", reason: "INVALID" },
    { variable: "APISUNAT_PERSONA_TOKEN", reason: "MISSING" },
    { variable: "BILLING_DATABASE_URL", reason: "INVALID" },
    { variable: "BILLING_OPERATOR_JWT", reason: "INVALID" },
  ])
  for (const options of [{ expiresIn: -1 }, { issuer: "https://other.example.invalid" }]) {
    assert.equal(checkBillingDeploymentConfig({ ...settings, BILLING_OPERATOR_JWT: jwt(options) }).configuration, "INVALID")
  }
  assert.equal(checkBillingDeploymentConfig({ ...settings, BILLING_JWT_ISSUER: issuer + "/extra" }).configuration, "INVALID")
})

test("CLI emite solo diagnóstico sanitizado y conserva el bloqueo de la consulta autorizada", () => {
  const script = resolve(__dirname, "../dist/modules/billing/apisunat-operator.js")
  for (const [args, env, exit, expected] of [
    [["check"], settings, 0, "VALID_LOCALLY"],
    [["check"], {}, 1, "MISSING"],
    [["last-document"], settings, 1, "USAGE_ERROR"],
    [["probe"], settings, 1, "USAGE_ERROR"],
    [["probe", "--authorized-test-project"], settings, 1, "INVALID_CONFIG"],
    [["last-document", "--authorized-once"], { ...settings, BILLING_B001_VERIFIED: "false" }, 1, "SERIES_NOT_VERIFIED"],
    [["last-document", "--authorized-once"], settings, 1, "LIVE_QUERY_DISABLED"],
  ]) {
    const run = spawnSync(process.execPath, [script, ...args], { env, encoding: "utf8", timeout: 5000 })
    assert.ifError(run.error)
    assert.equal(run.status, exit)
    const output = run.stdout + run.stderr
    assert.match(output, new RegExp(expected))
    for (const secret of [settings.APISUNAT_PERSONA_TOKEN, "fixture-db-secret", settings.BILLING_OPERATOR_JWT]) {
      assert.ok(!output.includes(secret))
    }
  }
})

test("probe fija el mismo proyecto de pruebas en JWT y PostgreSQL, login limitado y TLS estricto", () => {
  const ref = "syntheticref00000001"
  const issuer = `https://${ref}.supabase.co/auth/v1`
  const direct = `postgresql://eagle_billing_worker@db.${ref}.supabase.co:5432/postgres?sslmode=require&sslaccept=strict`
  const paired = { BILLING_TEST_PROJECT_REF: ref, BILLING_JWT_ISSUER: issuer, BILLING_DATABASE_URL: direct }
  assert.deepEqual(readBillingProbeTarget(paired), { issuer, url: direct })
  const pooled = direct.replace(`eagle_billing_worker@db.${ref}.supabase.co`,
    `eagle_billing_worker.${ref}@aws-0-test.pooler.supabase.com`)
  assert.deepEqual(readBillingProbeTarget({ ...paired, BILLING_DATABASE_URL: pooled }), { issuer, url: pooled })
  for (const env of [
    { ...paired, BILLING_JWT_ISSUER: issuer.replace(ref, "foreign") },
    ...[direct.replace(ref, "foreign"), direct.replace("eagle_billing_worker", "postgres"),
      pooled.replace(ref, "foreign"), pooled.replace(":5432", ":6543"), direct + "&host=elsewhere",
      direct.replace("sslaccept=strict", "sslaccept=accept_invalid_certs")].map(url => ({ ...paired, BILLING_DATABASE_URL: url })),
  ]) assert.throws(() => readBillingProbeTarget(env), { code: "INVALID_CONFIG" })
})
