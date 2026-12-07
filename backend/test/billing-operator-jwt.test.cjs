const assert = require("node:assert/strict")
const { generateKeyPairSync } = require("node:crypto")
const test = require("node:test")
const { sign } = require("jsonwebtoken")
const { createBillingOperatorVerifier } = require("../dist/modules/billing/billing-operator-jwt")

const issuer = "https://project.example.invalid/auth/v1"
const subject = "00000000-0000-4000-8000-000000000001"

function fixture(kid) {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" })
  return {
    jwk: { ...publicKey.export({ format: "jwk" }), kid, alg: "ES256", key_ops: ["verify"] },
    token: (options = {}) => sign({ role: "ADMIN" }, privateKey, Object.fromEntries(Object.entries({
      algorithm: "ES256", keyid: kid, issuer, audience: "authenticated", subject, expiresIn: 300, ...options,
    }).filter(([, value]) => value !== undefined))),
  }
}

test("usa el JWKS del emisor configurado sin transmitir el JWT y reutiliza claves", async () => {
  const first = fixture("first")
  let calls = 0
  const verify = createBillingOperatorVerifier(issuer, async (url, init) => {
    calls++
    assert.equal(url, issuer + "/.well-known/jwks.json")
    assert.equal(init.method, "GET")
    assert.equal(init.redirect, "error")
    assert.deepEqual(init.headers, { Accept: "application/json" })
    assert.equal(init.body, undefined)
    return Response.json({ keys: [first.jwk] })
  })
  assert.deepEqual(await Promise.all([verify(first.token()), verify(first.token())]), [subject, subject])
  assert.equal(await verify(first.token()), subject)
  assert.equal(calls, 1)
})

test("rechaza JWT modificados, expirados, de otro proyecto o sin claims obligatorios", async () => {
  const first = fixture("first")
  const outsider = fixture("first")
  let calls = 0
  const verify = createBillingOperatorVerifier(issuer, async () => {
    calls++
    return Response.json({ keys: [first.jwk] })
  })
  const [header, , signature] = first.token().split(".")
  const forgedClaims = Buffer.from(JSON.stringify({ iss: issuer, aud: "authenticated",
    sub: "00000000-0000-4000-8000-000000000002", exp: Math.floor(Date.now() / 1000) + 60 })).toString("base64url")
  for (const token of [first.token({ keyid: undefined }), first.token({ expiresIn: undefined }), first.token({ expiresIn: -1 }),
    first.token({ subject: "not-uuid" }), first.token({ audience: "anon" }),
    first.token({ issuer: "https://different.example.invalid/auth/v1" }),
    sign({}, "synthetic", { algorithm: "HS256", issuer, audience: "authenticated", subject, expiresIn: 60, keyid: "first" })]) {
    assert.equal(await verify(token), undefined)
  }
  assert.equal(calls, 0)
  assert.equal(await verify(`${header}.${forgedClaims}.${signature}`), undefined)
  assert.equal(await verify(outsider.token()), undefined)
  assert.equal(calls, 1)
})

test("renueva claves en rotación y no utiliza claves vencidas si el JWKS falla", async t => {
  let now = 0
  t.mock.method(performance, "now", () => now)
  const first = fixture("first"), second = fixture("second")
  let keys = [first.jwk]
  let calls = 0
  const verify = createBillingOperatorVerifier(issuer, async () => {
    calls++
    return keys ? Response.json({ keys }) : new Response(null, { status: 503 })
  })
  assert.equal(await verify(first.token()), subject)
  keys = [second.jwk]
  now = 5_001
  assert.equal(await verify(second.token()), subject)
  assert.equal(await verify(first.token()), undefined)
  assert.equal(calls, 2)
  keys = undefined
  now += 60_001
  await assert.rejects(verify(second.token()), { code: "JWKS_UNAVAILABLE" })
  assert.equal(await verify(second.token()), undefined)
  assert.equal(calls, 3)
})

test("rechaza JWKS ambiguo y claves incompatibles con ES256", async () => {
  const first = fixture("first")
  const ambiguous = createBillingOperatorVerifier(issuer, async () => Response.json({ keys: [first.jwk, first.jwk] }))
  await assert.rejects(ambiguous(first.token()), { code: "JWKS_UNAVAILABLE" })
  const wrongCurve = createBillingOperatorVerifier(issuer, async () => Response.json({
    keys: [{ ...first.jwk, crv: "P-384" }],
  }))
  assert.equal(await wrongCurve(first.token()), undefined)
})
