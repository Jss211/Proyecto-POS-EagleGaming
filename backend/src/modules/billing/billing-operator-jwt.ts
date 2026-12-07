import { createPublicKey, type KeyObject } from "node:crypto"
import { decode, verify } from "jsonwebtoken"
import { z } from "zod"

const kidSchema = z.string().min(1).max(256).regex(/^[\x21-\x7e]+$/)
const claimsSchema = z.object({
  sub: z.string().uuid(), exp: z.number().int(), iss: z.string(), aud: z.literal("authenticated"),
})
const jwksSchema = z.object({ keys: z.array(z.object({ kid: kidSchema }).passthrough()).max(64) })
const verifiedKeySchema = z.object({
  kty: z.literal("EC"), crv: z.literal("P-256"), alg: z.literal("ES256"),
  x: z.string().regex(/^[A-Za-z0-9_-]{43}$/), y: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  use: z.literal("sig").optional(), key_ops: z.tuple([z.literal("verify")]).optional(), d: z.never().optional(),
})

export const billingIssuerSchema = z.string().refine(value => {
  try {
    const issuer = new URL(value)
    return issuer.protocol === "https:" && value === `${issuer.origin}/auth/v1`
  } catch {
    return false
  }
})

// Un resultado positivo aquí solo indica que el JWT puede intentar verificarse.
export function readUnverifiedOperatorKid(token: unknown, issuer: string) {
  if (typeof token !== "string" || token.length > 16_384 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return undefined
  try {
    const jwt = decode(token, { complete: true })
    if (!jwt || jwt.header.alg !== "ES256" || "crit" in jwt.header) return undefined
    const kid = kidSchema.safeParse(jwt.header.kid)
    const claims = claimsSchema.safeParse(jwt.payload)
    if (kid.success && claims.success && claims.data.iss === issuer && claims.data.exp > Date.now() / 1000) {
      return kid.data
    }
  } catch {
    return undefined
  }
}

export class BillingJwksError extends Error {
  readonly code = "JWKS_UNAVAILABLE"
  constructor() { super("JWKS_UNAVAILABLE") }
}

export function createBillingOperatorVerifier(issuer: string, transport: typeof fetch = fetch) {
  const endpoint = `${billingIssuerSchema.parse(issuer)}/.well-known/jwks.json`
  let cache: { keys: Map<string, KeyObject>; expiresAt: number } | undefined
  let inFlight: Promise<void> | undefined
  let nextRefresh = 0

  async function refresh() {
    if (inFlight) return inFlight
    if (performance.now() < nextRefresh) return
    nextRefresh = performance.now() + 5_000
    inFlight = (async () => {
      try {
        const response = await transport(endpoint, {
          method: "GET", redirect: "error", signal: AbortSignal.timeout(3_000), headers: { Accept: "application/json" },
        })
        if (response.status !== 200) throw new BillingJwksError()
        const { keys } = jwksSchema.parse(await response.json())
        const seen = new Set<string>()
        const publicKeys = new Map<string, KeyObject>()
        for (const jwk of keys) {
          if (seen.has(jwk.kid)) throw new BillingJwksError()
          seen.add(jwk.kid)
          const parsed = verifiedKeySchema.safeParse(jwk)
          if (parsed.success) publicKeys.set(jwk.kid, createPublicKey({ key: parsed.data, format: "jwk" }))
        }
        cache = { keys: publicKeys, expiresAt: performance.now() + 60_000 }
      } catch {
        throw new BillingJwksError()
      }
    })()
    try {
      await inFlight
    } finally {
      inFlight = undefined
    }
  }

  return async (token: string) => {
    const kid = readUnverifiedOperatorKid(token, issuer)
    if (!kid) return undefined
    const cachedKey = () => cache && cache.expiresAt > performance.now() ? cache.keys.get(kid) : undefined
    let key = cachedKey()
    if (!key) {
      await refresh()
      key = cachedKey()
    }
    if (!key) return undefined
    try {
      return claimsSchema.parse(verify(token, key, {
        algorithms: ["ES256"], issuer, audience: "authenticated",
      })).sub
    } catch {
      return undefined
    }
  }
}
