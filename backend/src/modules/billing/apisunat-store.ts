import { Prisma, type PrismaClient } from "@prisma/client"
import type { ReconciliationStore, StatusObservation, SubmissionKey, SubmissionOutcome } from "./apisunat-client"
import { parseBoletaFileName } from "./apisunat-document"

const exact = (key: SubmissionKey) => Prisma.sql`
  sale_id = ${key.saleId} AND persona_id = ${key.personaId}
  AND environment = ${key.environment} AND file_name = ${key.fileName}`
const unresolved = Prisma.sql`status IN ('PENDIENTE', 'RESULTADO_INCIERTO')`

export function createApisunatStore(db: Pick<PrismaClient, "$queryRaw" | "$transaction">) {
  async function insertPrepared(key: SubmissionKey, connection: Pick<PrismaClient, "$queryRaw"> = db) {
    const number = parseBoletaFileName(key.fileName)
    if (!number) throw new Error("INVALID_DOCUMENT_NUMBER")
    const rows = await connection.$queryRaw<unknown[]>(Prisma.sql`
      INSERT INTO billing_private.apisunat_documents
        (sale_id, persona_id, issuer_ruc, environment, document_type, series, sequence_number)
      VALUES (${key.saleId}, ${key.personaId}, ${number.ruc}, ${key.environment}, '03',
              ${number.series}, ${number.number})
      ON CONFLICT DO NOTHING RETURNING sale_id`)
    return rows.length === 1
  }

  const store = {
    async reserve(key: SubmissionKey): Promise<boolean> {
      // La promesa se resuelve después del COMMIT, antes del POST.
      return db.$transaction(async tx => {
        await insertPrepared(key, tx)
        const rows = await tx.$queryRaw<unknown[]>(Prisma.sql`
          UPDATE billing_private.apisunat_documents
          SET status = 'ENVIANDO', requested_at = clock_timestamp()
          WHERE ${exact(key)} AND status = 'PREPARADO'
          RETURNING sale_id`)
        return rows.length === 1
      }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
    },

    async finish(key: SubmissionKey, outcome: SubmissionOutcome, httpStatus?: number) {
      const pending = outcome.status === "PENDIENTE"
      const status = pending ? "PENDIENTE" : outcome.status === "UNCERTAIN" ? "RESULTADO_INCIERTO" : "ERROR_SOLICITUD"
      const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
        UPDATE billing_private.apisunat_documents
        SET status = ${status}, provider_document_id = ${pending ? outcome.documentId : null},
            error_code = ${pending ? null : outcome.status}, http_status = ${httpStatus ?? null}::smallint,
            responded_at = CASE WHEN ${httpStatus != null} THEN clock_timestamp() END
        WHERE ${exact(key)} AND status = 'ENVIANDO'
        RETURNING sale_id`)
      if (rows.length !== 1) throw new Error("SUBMISSION_STATE_CHANGED")
    },

    async findUnresolved(key: SubmissionKey) {
      const rows = await db.$queryRaw<{ documentId: string | null }[]>(Prisma.sql`
        SELECT provider_document_id AS "documentId"
        FROM billing_private.apisunat_documents
        WHERE ${exact(key)} AND ${unresolved}`)
      return rows[0] ?? null
    },

    async recordStatus(key: SubmissionKey, observation: StatusObservation): Promise<boolean> {
      const providerId = observation.documentId ?? null
      const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
        UPDATE billing_private.apisunat_documents
        SET status = ${observation.status},
            provider_document_id = coalesce(provider_document_id, ${providerId}::text),
            reconciled_at = clock_timestamp(), error_code = NULL
        WHERE ${exact(key)} AND ${unresolved}
          AND provider_document_id IS NOT DISTINCT FROM ${providerId}::text
        RETURNING sale_id`)
      return rows.length === 1
    },

    async markInterrupted(key: SubmissionKey): Promise<boolean> {
      // Un proceso caído conserva la reserva. Tras un margen mayor al timeout
      // de transporte, habilitar solo la conciliación, nunca otro POST.
      const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
        UPDATE billing_private.apisunat_documents
        SET status = 'RESULTADO_INCIERTO', error_code = 'INTERRUPTED'
        WHERE ${exact(key)} AND status = 'ENVIANDO'
          AND requested_at < clock_timestamp() - interval '1 minute'
        RETURNING sale_id`)
      return rows.length === 1
    },
  } satisfies ReconciliationStore & { markInterrupted(key: SubmissionKey): Promise<boolean> }
  return { prepare: (key: SubmissionKey) => insertPrepared(key), ...store }
}
