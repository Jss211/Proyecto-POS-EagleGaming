import { z } from "zod"
import { ApisunatConfigError, readApisunatConfig } from "./apisunat-config"

const endpoint = "https://back.apisunat.com/personas/lastDocument"
export const boletaSeries = { type: "03", serie: "B001" } as const
const correlativo = z.string().regex(/^(?!00000000)\d{8}$/)
const lastDocumentResponse = z.object({
  personaId: z.string(),
  production: z.literal(false),
  type: z.literal(boletaSeries.type),
  serie: z.literal(boletaSeries.serie),
  lastNumber: correlativo,
  suggestedNumber: correlativo,
}).strict()

export class NumberingError extends Error {
  constructor(readonly code: "LIVE_QUERY_DISABLED" | "LIVE_AUTHORIZATION_REQUIRED" | "INVALID_SERIES" | "SERIES_NOT_VERIFIED"
    | "LAST_DOCUMENT_TIMEOUT" | "LAST_DOCUMENT_AUTH_FAILED" | "LAST_DOCUMENT_HTTP_ERROR"
    | "LAST_DOCUMENT_TRANSPORT_ERROR" | "LAST_DOCUMENT_UNVERIFIED") {
    super(code)
  }
}

export function createLastDocumentQuery(env: NodeJS.ProcessEnv, transport: typeof fetch, timeoutMs = 10_000) {
  const { personaId, personaToken } = readApisunatConfig(env)
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10_000) throw new ApisunatConfigError()

  return async (scope: { type: string; serie: string }) => {
    if (scope.type !== boletaSeries.type || scope.serie !== boletaSeries.serie) {
      throw new NumberingError("INVALID_SERIES")
    }
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new NumberingError("LAST_DOCUMENT_TIMEOUT"))
        controller.abort()
      }, timeoutMs)
    })
    try {
      const read = async () => {
        const response = await Promise.resolve().then(() => transport(endpoint, {
          method: "POST", redirect: "error", signal: controller.signal,
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ personaId, personaToken, ...boletaSeries }),
        })).catch(() => { throw new NumberingError("LAST_DOCUMENT_TRANSPORT_ERROR") })
        if (response.status === 401 || response.status === 403) throw new NumberingError("LAST_DOCUMENT_AUTH_FAILED")
        if (response.status !== 200) throw new NumberingError("LAST_DOCUMENT_HTTP_ERROR")
        const parsed = lastDocumentResponse.safeParse(await response.json().catch(() => undefined))
        if (!parsed.success || parsed.data.personaId !== personaId
            || Number(parsed.data.suggestedNumber) !== Number(parsed.data.lastNumber) + 1
            || [parsed.data.lastNumber, parsed.data.suggestedNumber].includes(personaToken)) {
          throw new NumberingError("LAST_DOCUMENT_UNVERIFIED")
        }
        return { lastNumber: parsed.data.lastNumber, suggestedNumber: parsed.data.suggestedNumber }
      }
      return await Promise.race([deadline, read()])
    } catch (error) {
      if (error instanceof NumberingError) throw new NumberingError(error.code)
      throw new NumberingError("LAST_DOCUMENT_TRANSPORT_ERROR")
    } finally {
      clearTimeout(timer)
    }
  }
}

export interface LocalNumbering {
  lastReserved: number | null
  nextNumber: number | null
  unresolved: boolean
}

export function compareNumbering(remoteLast: number, candidate: number, local: LocalNumbering) {
  if (local.unresolved) return "UNRESOLVED_RESERVATION"
  const localLast = local.lastReserved ?? 0
  if (remoteLast > localLast) return "REMOTE_AHEAD"
  if (remoteLast < localLast) return "LOCAL_AHEAD"
  if (local.nextNumber === null) return "LOCAL_SERIES_MISSING"
  if (local.nextNumber !== candidate) return "COUNTER_MISMATCH"
  return "IN_SYNC"
}
