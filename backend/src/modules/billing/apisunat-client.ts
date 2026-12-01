import { z } from "zod"
import { fiscalBodySha256, parseBoletaFileName, prepareBoleta, type BoletaBodyMapper } from "./apisunat-document"
import { apisunatCredentials, type ApisunatConfig } from "./apisunat-config"
export { readApisunatConfig, type ApisunatConfig } from "./apisunat-config"

const origin = "https://back.apisunat.com"
const deadlineMs = 10_000
const documentId = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/)
const acceptance = z.object({ status: z.literal("PENDIENTE"), documentId })
const providerError = z.object({ status: z.literal("ERROR"), error: z.record(z.unknown()) })
const documentStatus = z.object({
  status: z.enum(["PENDIENTE", "ACEPTADO", "RECHAZADO", "EXCEPCION"]),
  production: z.literal(false),
  personaId: z.string(),
  fileName: z.string(),
  type: z.literal("03"),
  faults: z.array(z.unknown()).optional(),
  notes: z.array(z.unknown()).optional(),
})

type Acceptance = z.infer<typeof acceptance>
export type SubmissionOutcome = Acceptance | { status: "UNCERTAIN" | "SUBMISSION_ERROR" }
export type ProviderStatus = z.infer<typeof documentStatus>["status"]
export interface StatusObservation {
  status: ProviderStatus
  documentId?: string
}

export interface SubmissionKey {
  environment: "DESARROLLO" | "PRODUCCIÓN"
  personaId: string
  saleId: string
  fileName: string
}

export interface SubmissionStore {
  reserve(key: SubmissionKey): Promise<boolean>
  finish(key: SubmissionKey, outcome: SubmissionOutcome, httpStatus?: number): Promise<void>
}

export interface ReconciliationStore extends SubmissionStore {
  findUnresolved(key: SubmissionKey): Promise<{ documentId: string | null } | null>
  recordStatus(key: SubmissionKey, observation: StatusObservation): Promise<boolean>
}

export interface FiscalSubmissionStore extends SubmissionStore {
  snapshotOnly: boolean
  readFiscalSnapshot(key: SubmissionKey): Promise<{ body: string; sha256: string } | null>
}

export class ApisunatClientError extends Error {
  constructor(
    readonly code: "INVALID_CONFIG" | "DUPLICATE_SUBMISSION" | "STORE_ERROR"
      | "SUBMISSION_ERROR" | "UNCERTAIN" | "INVALID_DOCUMENT_ID" | "STATUS_ERROR"
      | "FISCAL_SNAPSHOT_REQUIRED" | "FISCAL_SNAPSHOT_INVALID" | "LIVE_TRANSPORT_DISABLED",
    readonly httpStatus?: number,
  ) {
    super(code)
  }
}

export function createApisunatClient({
  config, transport, store, mapBody,
}: {
  config: ApisunatConfig
  transport: typeof fetch
  store: SubmissionStore | ReconciliationStore | FiscalSubmissionStore
  mapBody?: BoletaBodyMapper
}) {
  const resolved = apisunatCredentials.safeParse(config)
  if (!resolved.success) throw new ApisunatClientError("INVALID_CONFIG")
  if (transport === globalThis.fetch) throw new ApisunatClientError("LIVE_TRANSPORT_DISABLED")
  const { environment, personaId, personaToken } = resolved.data

  async function request(path: string, init: RequestInit = {}) {
    const response = await transport(origin + path, {
      ...init, redirect: "error", signal: AbortSignal.timeout(deadlineMs),
    })
    const body: unknown = await response.json().catch(() => undefined)
    return { status: response.status, body }
  }

  function validatedStatus(body: unknown, fileName: string) {
    const result = documentStatus.safeParse(body)
    return result.success && result.data.personaId === personaId && result.data.fileName === fileName
      ? result.data : null
  }

  async function getById(id: string, fileName: string) {
    if (!documentId.safeParse(id).success) throw new ApisunatClientError("INVALID_DOCUMENT_ID")
    const response = await request(`/documents/${id}/getById`, { method: "GET" })
      .catch(() => { throw new ApisunatClientError("STATUS_ERROR") })
    const result = validatedStatus(response.body, fileName)
    if (response.status !== 200 || !result) throw new ApisunatClientError("STATUS_ERROR", response.status)
    return result
  }

  async function submit(key: SubmissionKey, body: string): Promise<Acceptance> {
    const envelope = JSON.stringify({ personaId, personaToken, fileName: key.fileName })
    const json = envelope.slice(0, -1) + ',"documentBody":' + body + "}"
    let reserved: boolean
    try {
      reserved = await store.reserve(key)
    } catch {
      throw new ApisunatClientError("STORE_ERROR")
    }
    if (!reserved) throw new ApisunatClientError("DUPLICATE_SUBMISSION")

    let outcome: SubmissionOutcome = { status: "UNCERTAIN" }
    let httpStatus: number | undefined
    try {
      const response = await request("/personas/v1/sendBill", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: json,
      })
      httpStatus = response.status
      const accepted = acceptance.safeParse(response.body)
      if (httpStatus === 200 && accepted.success && accepted.data.documentId !== personaToken) outcome = accepted.data
      else if (httpStatus === 400 && providerError.safeParse(response.body).success) {
        outcome = { status: "SUBMISSION_ERROR" }
      }
    } catch {
      // Un timeout, una respuesta ilegible o una caída podrían ocurrir después del POST.
    }
    try {
      await store.finish(key, outcome, httpStatus)
    } catch {
      throw new ApisunatClientError("UNCERTAIN", httpStatus)
    }
    if (outcome.status !== "PENDIENTE") throw new ApisunatClientError(outcome.status, httpStatus)
    return outcome
  }

  return {
    // Compatibilidad con el transporte simulado de API-04.
    async submitBoleta(saleSnapshot: unknown, number: unknown): Promise<Acceptance> {
      if ("snapshotOnly" in store && store.snapshotOnly) throw new ApisunatClientError("FISCAL_SNAPSHOT_REQUIRED")
      const { saleId, fileName, documentBody } = prepareBoleta(saleSnapshot, number, mapBody)
      return submit({ environment, personaId, saleId, fileName }, JSON.stringify(documentBody))
    },

    async submitPersistedBoleta(saleId: string, fileName: string): Promise<Acceptance> {
      if (!parseBoletaFileName(fileName)) throw new ApisunatClientError("INVALID_DOCUMENT_ID")
      if (!("readFiscalSnapshot" in store)) throw new ApisunatClientError("FISCAL_SNAPSHOT_REQUIRED")
      const key = { environment, personaId, saleId, fileName }
      const snapshot = await store.readFiscalSnapshot(key).catch(() => { throw new ApisunatClientError("STORE_ERROR") })
      if (!snapshot) throw new ApisunatClientError("FISCAL_SNAPSHOT_REQUIRED")
      try {
        const value: unknown = JSON.parse(snapshot.body)
        if (!value || typeof value !== "object" || Array.isArray(value)
            || fiscalBodySha256(snapshot.body) !== snapshot.sha256
            || snapshot.body.includes(JSON.stringify(personaToken).slice(1, -1))) throw new Error()
      } catch {
        throw new ApisunatClientError("FISCAL_SNAPSHOT_INVALID")
      }
      return submit(key, snapshot.body)
    },

    async getStatus(id: string, fileName: string) {
      const { status, faults, notes } = await getById(id, fileName)
      return { status, faultCount: faults?.length ?? 0, noteCount: notes?.length ?? 0 }
    },

    async reconcile(saleId: string, fileName: string) {
      const number = parseBoletaFileName(fileName)
      if (!number) throw new ApisunatClientError("STATUS_ERROR")
      if (!("findUnresolved" in store)) throw new ApisunatClientError("STORE_ERROR")
      const key = { environment, personaId, saleId, fileName }
      let row
      try {
        row = await store.findUnresolved(key)
      } catch {
        throw new ApisunatClientError("STORE_ERROR")
      }
      if (!row) return null
      let observation: StatusObservation
      if (row.documentId) {
        const { status } = await getById(row.documentId, fileName)
        observation = { status, documentId: row.documentId }
      } else {
        const query = new URLSearchParams({ personaId, personaToken, type: "03",
          serie: number.series, number: number.number, limit: "2" })
        const response = await request(`/documents/getAll?${query}`, { method: "GET" })
          .catch(() => { throw new ApisunatClientError("STATUS_ERROR") })
        if (response.status !== 200 || !Array.isArray(response.body)) {
          throw new ApisunatClientError("STATUS_ERROR", response.status)
        }
        if (response.body.length === 0) return null
        const result = response.body.length === 1 && validatedStatus(response.body[0], fileName)
        if (!result) throw new ApisunatClientError("STATUS_ERROR", response.status)
        // getAll no garantiza documentId en su respuesta documentada.
        observation = { status: result.status }
      }
      try {
        return await store.recordStatus(key, observation) ? observation : null
      } catch {
        throw new ApisunatClientError("STORE_ERROR")
      }
    },
  }
}
