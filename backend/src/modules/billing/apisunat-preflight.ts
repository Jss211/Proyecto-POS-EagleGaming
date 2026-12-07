import { PrismaClient } from "@prisma/client"
import { z } from "zod"
import { ApisunatConfigError, readApisunatConfig } from "./apisunat-config"
import { readBillingConnection } from "./apisunat-deployment-config"
import { createBillingOperatorVerifier } from "./billing-operator-jwt"
import { ApisunatPreparationError, type ConfirmedSale } from "./apisunat-document"
import { createApisunatDevelopmentService } from "./apisunat-service"
import { boletaSeries, compareNumbering, createLastDocumentQuery, NumberingError } from "./apisunat-numbering"

// Habilitar solo tras verificar el contrato de DESARROLLO y autorizar la consulta.
const liveLastDocumentValidated = false

// Evidencia normalizada por un operador autorizado. No es el contrato HTTP de lastDocument.
const numberingEvidence = z.object({
  environment: z.literal("DESARROLLO"),
  personaId: z.string(),
  ruc: z.string(),
  documentType: z.literal("03"),
  series: z.literal("B001"),
  enabled: z.literal(true),
  lastNumber: z.union([z.literal("VERIFIED_EMPTY"), z.string().regex(/^(?!00000000)\d{8}$/)]),
})

const fiscalIssuer = z.object({
  issuer: z.object({ ruc: z.string(), legalName: z.string().trim() }),
})

export class PreflightError extends Error {
  constructor(readonly code: "UNAUTHENTICATED" | "SERIES_NOT_VERIFIED" | "SERIES_EXHAUSTED"
    | "PREPARATION_INPUT_UNAVAILABLE") { super(code) }
}

// Composición interna. La URL y la clave pertenecen a configuración del backend.
export function createApisunatPreflight(
  env: NodeJS.ProcessEnv, trustedSetup: unknown, simulateLastDocument?: typeof fetch, jwksTransport?: typeof fetch,
  loadPreparation?: (sale: ConfirmedSale) => Promise<{ fiscalData: unknown; evidence: unknown }>,
) {
  const { personaId } = readApisunatConfig(env)
  const { issuer, ruc, url } = readBillingConnection(env, trustedSetup)
  const verifyOperator = createBillingOperatorVerifier(issuer, jwksTransport)
  let db: PrismaClient
  try {
    db = new PrismaClient({ datasourceUrl: url, log: [], errorFormat: "minimal" })
  } catch {
    throw new ApisunatConfigError()
  }
  const service = createApisunatDevelopmentService(db, env, { ruc, series: "B001" })

  async function authenticate(accessToken: string): Promise<string> {
    const actor = await verifyOperator(accessToken)
    if (!actor) throw new PreflightError("UNAUTHENTICATED")
    return actor
  }

  async function prepareForActor(actor: string, saleId: string, fiscalData: unknown, evidence: unknown) {
    const series = numberingEvidence.safeParse(evidence)
    if (!series.success || series.data.ruc !== ruc || series.data.personaId !== personaId) {
      throw new PreflightError("SERIES_NOT_VERIFIED")
    }
    const last = series.data.lastNumber === "VERIFIED_EMPTY" ? 0 : Number(series.data.lastNumber)
    if (last === 99_999_999) throw new PreflightError("SERIES_EXHAUSTED")
    const data = fiscalIssuer.safeParse(fiscalData)
    if (!data.success || data.data.issuer.ruc !== ruc
        || data.data.issuer.legalName.toUpperCase() !== "EAGLE GAMING E.I.R.L.") {
      throw new ApisunatPreparationError("INVALID_FISCAL_DATA")
    }
    return service.prepare(actor, saleId, fiscalData, last + 1)
  }

  return {
    async requestEmission(accessToken: string, saleId: string) {
      const actor = await authenticate(accessToken)
      const sale = await service.inspectSaleForPreparation(actor, saleId)
      if (!loadPreparation) throw new PreflightError("PREPARATION_INPUT_UNAVAILABLE")
      let input
      try {
        input = await loadPreparation(sale)
        if (!input || typeof input !== "object") throw new Error()
      } catch {
        throw new PreflightError("PREPARATION_INPUT_UNAVAILABLE")
      }
      // La reserva vuelve a validar venta, perfil y duplicados en su transacción.
      return prepareForActor(actor, saleId, input.fiscalData, input.evidence)
    },

    async listEmissionStatus(accessToken: string, saleId?: string) {
      return service.listEmissionStatus(await authenticate(accessToken), saleId)
    },

    async verifyNumbering(accessToken: string, enabledSeries: unknown, authorizeLive = false) {
      const enabled = numberingEvidence.omit({ lastNumber: true }).safeParse(enabledSeries)
      if (!enabled.success || enabled.data.ruc !== ruc || enabled.data.personaId !== personaId) {
        throw new NumberingError("SERIES_NOT_VERIFIED")
      }
      if (!liveLastDocumentValidated && (!simulateLastDocument || simulateLastDocument === globalThis.fetch)) {
        throw new NumberingError("LIVE_QUERY_DISABLED")
      }
      if ((!simulateLastDocument || simulateLastDocument === globalThis.fetch) && !authorizeLive) {
        throw new NumberingError("LIVE_AUTHORIZATION_REQUIRED")
      }
      const actor = await authenticate(accessToken)
      await service.inspectNumbering(actor)
      const query = createLastDocumentQuery(env, simulateLastDocument ?? fetch)
      const remote = await query(boletaSeries)
      const local = await service.inspectNumbering(actor)
      return {
        reason: compareNumbering(Number(remote.lastNumber), Number(remote.suggestedNumber), local),
        lastRemote: remote.lastNumber,
        lastReserved: local.lastReserved === null ? null : String(local.lastReserved).padStart(8, "0"),
        candidate: remote.suggestedNumber,
      }
    },

    // fiscalData y evidence se obtienen del backend, no del cuerpo de una solicitud pública.
    async prepareFirst(accessToken: string, saleId: string, fiscalData: unknown, evidence: unknown) {
      return prepareForActor(await authenticate(accessToken), saleId, fiscalData, evidence)
    },
    async findForReconciliation(accessToken: string, saleId: string, fileName: string) {
      return service.findForReconciliation(await authenticate(accessToken), saleId, fileName)
    },
    async close() {
      await db.$disconnect()
    },
  }
}
