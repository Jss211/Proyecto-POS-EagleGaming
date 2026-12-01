import { checkBillingDeploymentConfig } from "./apisunat-deployment-config"
import { ApisunatConfigError } from "./apisunat-config"
import { NumberingError } from "./apisunat-numbering"
import { createApisunatPreflight, PreflightError } from "./apisunat-preflight"
import { BillingError } from "./apisunat-service"
import { BillingJwksError } from "./billing-operator-jwt"
import { probeBillingIntegration } from "./billing-integration-probe"

async function main(args: string[], env: NodeJS.ProcessEnv) {
  const [command, flag] = args
  if (command === "probe" && flag === "--authorized-test-project" && args.length === 2) {
    return probeBillingIntegration(env)
  }
  const checkOnly = command === "check" && args.length === 1
  const authorizedQuery = command === "last-document" && flag === "--authorized-once" && args.length === 2
  if (!checkOnly && !authorizedQuery) return { configuration: "USAGE_ERROR", exitCode: 1 }

  const config = checkBillingDeploymentConfig(env)
  if (checkOnly || config.configuration !== "VALID_LOCALLY") {
    return { ...config, exitCode: config.configuration === "VALID_LOCALLY" ? 0 : 1 }
  }

  const preflight = createApisunatPreflight(env, {
    issuer: env.BILLING_JWT_ISSUER,
    ruc: env.BILLING_ISSUER_RUC,
  })
  try {
    const result = await preflight.verifyNumbering(env.BILLING_OPERATOR_JWT!, {
      environment: "DESARROLLO",
      personaId: env.APISUNAT_PERSONA_ID,
      ruc: env.BILLING_ISSUER_RUC,
      documentType: "03",
      series: "B001",
      enabled: env.BILLING_B001_VERIFIED === "true",
    }, true)
    return { ...result, exitCode: result.reason === "IN_SYNC" ? 0 : 1 }
  } finally {
    await preflight.close()
  }
}

if (require.main === module) {
  void main(process.argv.slice(2), process.env).then(({ exitCode, ...output }) => {
    process.stdout.write(JSON.stringify(output) + "\n")
    process.exitCode = exitCode
  }).catch((error: unknown) => {
    const reason = error instanceof NumberingError || error instanceof BillingError
      || error instanceof PreflightError || error instanceof ApisunatConfigError || error instanceof BillingJwksError
      ? error.code : "QUERY_FAILED"
    process.stderr.write(JSON.stringify({ reason }) + "\n")
    process.exitCode = 1
  })
}
