import { PrismaClient } from "@prisma/client"
import { ApisunatConfigError } from "./apisunat-config"
import { readDatabaseUrl } from "./apisunat-deployment-config"
import { PreflightError } from "./apisunat-preflight"
import { createBillingAuthorization } from "./apisunat-service"
import { createBillingOperatorVerifier } from "./billing-operator-jwt"

export function readBillingProbeTarget(env: NodeJS.ProcessEnv) {
  const ref = env.BILLING_TEST_PROJECT_REF
  const url = readDatabaseUrl(env)
  if (!ref || !/^[a-z0-9]{20}$/.test(ref) || !url) throw new ApisunatConfigError()
  const issuer = `https://${ref}.supabase.co/auth/v1`
  const db = new URL(url)
  const direct = db.hostname === `db.${ref}.supabase.co` && db.username === "eagle_billing_worker"
  const pooled = /^aws-\d+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(db.hostname)
    && db.username === `eagle_billing_worker.${ref}`
  const tls = db.searchParams.getAll("sslmode").join(",") === "require"
    && db.searchParams.getAll("sslaccept").join(",") === "strict"
  if (env.BILLING_JWT_ISSUER !== issuer || (!direct && !pooled) || db.port !== "5432" || !tls
      || db.searchParams.has("host")) throw new ApisunatConfigError()
  return { url, issuer }
}

export async function probeBillingIntegration(env: NodeJS.ProcessEnv) {
  const { url, issuer } = readBillingProbeTarget(env)
  const verify = createBillingOperatorVerifier(issuer)
  const actor = env.BILLING_OPERATOR_JWT && await verify(env.BILLING_OPERATOR_JWT)
  if (!actor) throw new PreflightError("UNAUTHENTICATED")

  const db = new PrismaClient({ datasourceUrl: url, log: [], errorFormat: "minimal" })
  try {
    await createBillingAuthorization(db)(actor, async tx => {
      await tx.$queryRaw`SELECT file_name, status FROM billing_private.apisunat_documents WHERE false`
      await tx.$queryRaw`SELECT next_number FROM billing_private.apisunat_dev_series WHERE false`
      await tx.$queryRaw`SELECT receipt FROM sales_private.requests WHERE false`
    })
    return { configuration: "AUTHORIZATION_VERIFIED", exitCode: 0 }
  } finally {
    await db.$disconnect()
  }
}
