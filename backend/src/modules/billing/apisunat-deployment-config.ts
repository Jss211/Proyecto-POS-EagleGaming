import { z } from "zod"
import { apisunatCredentials, ApisunatConfigError } from "./apisunat-config"
import { billingIssuerSchema, readUnverifiedOperatorKid } from "./billing-operator-jwt"

const rucSchema = z.string().regex(/^\d{11}$/)
const fields = {
  environment: "APISUNAT_ENVIRONMENT",
  personaId: "APISUNAT_PERSONA_ID",
  personaToken: "APISUNAT_PERSONA_TOKEN",
} as const
type Issue = { variable: string; reason: "MISSING" | "INVALID" }

function issue(variable: string, value: unknown): Issue {
  return { variable, reason: value === undefined || value === "" ? "MISSING" : "INVALID" }
}

export function readDatabaseUrl(env: NodeJS.ProcessEnv) {
  const url = env.BILLING_DATABASE_URL
  if (!url || url !== url.trim() || url === env.DATABASE_URL) return undefined
  try {
    const target = new URL(url)
    if (["postgresql:", "postgres:"].includes(target.protocol) && target.hostname && target.username
        && target.pathname.length > 1 && !target.hash && !target.searchParams.has("options")) return url
  } catch {
    return undefined
  }
}

export function readBillingConnection(env: NodeJS.ProcessEnv, setup: unknown) {
  const input = z.object({ issuer: billingIssuerSchema, ruc: rucSchema }).safeParse(setup)
  const url = readDatabaseUrl(env)
  if (!input.success || !url) throw new ApisunatConfigError()
  return { url, ...input.data }
}

export function checkBillingDeploymentConfig(env: NodeJS.ProcessEnv) {
  const issues: Issue[] = []
  for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
    const variable = fields[name]
    if (!apisunatCredentials.shape[name].safeParse(env[variable]).success) issues.push(issue(variable, env[variable]))
  }
  const issuer = billingIssuerSchema.safeParse(env.BILLING_JWT_ISSUER)
  if (!readDatabaseUrl(env)) issues.push(issue("BILLING_DATABASE_URL", env.BILLING_DATABASE_URL))
  if (!issuer.success) issues.push(issue("BILLING_JWT_ISSUER", env.BILLING_JWT_ISSUER))
  if (!rucSchema.safeParse(env.BILLING_ISSUER_RUC).success) issues.push(issue("BILLING_ISSUER_RUC", env.BILLING_ISSUER_RUC))
  const token = env.BILLING_OPERATOR_JWT
  if (!token || (issuer.success && !readUnverifiedOperatorKid(token, issuer.data))) {
    issues.push(issue("BILLING_OPERATOR_JWT", token))
  }
  return { configuration: issues.length === 0 ? "VALID_LOCALLY" : "INVALID", issues,
    operatorTokenSignature: "UNVERIFIED", apisunatCredentials: "UNVERIFIED", databaseAccess: "UNVERIFIED",
    operatorProfile: "UNVERIFIED", series: "UNVERIFIED" } as const
}
