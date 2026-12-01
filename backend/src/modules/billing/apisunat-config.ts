import { z } from "zod"

const opaqueValue = z.string().min(1).max(4096).regex(/^[\x21-\x7e]+$/)
export const apisunatCredentials = z.object({
  environment: z.literal("DESARROLLO"),
  personaId: opaqueValue,
  personaToken: opaqueValue,
})

export type ApisunatConfig = z.infer<typeof apisunatCredentials>

export class ApisunatConfigError extends Error {
  readonly code = "INVALID_CONFIG"

  constructor() { super("INVALID_CONFIG") }
}

export function parseApisunatConfig(input: unknown): ApisunatConfig {
  const result = apisunatCredentials.safeParse(input)
  if (!result.success) throw new ApisunatConfigError()
  return result.data
}

export function readApisunatConfig(env: NodeJS.ProcessEnv): ApisunatConfig {
  return parseApisunatConfig({
    environment: env.APISUNAT_ENVIRONMENT,
    personaId: env.APISUNAT_PERSONA_ID,
    personaToken: env.APISUNAT_PERSONA_TOKEN,
  })
}
