import { Prisma, type PrismaClient } from "@prisma/client"
import type { FiscalSubmissionStore, ReconciliationStore, StatusObservation, SubmissionKey, SubmissionOutcome } from "./apisunat-client"
import { parseBoletaFileName } from "./apisunat-document"

const exact = (key: SubmissionKey) => Prisma.sql`
  sale_id = ${key.saleId} AND persona_id = ${key.personaId}
  AND environment = ${key.environment} AND file_name = ${key.fileName}`
const unresolved = Prisma.sql`status IN ('PENDIENTE', 'RESULTADO_INCIERTO')`
type DocumentStatus = "PREPARADO" | "ENVIANDO" | "PENDIENTE" | "ACEPTADO" | "RECHAZADO"
  | "RESULTADO_INCIERTO" | "EXCEPCION" | "ERROR_SOLICITUD"

interface AssociatedDocument {
  saleId: string
  folio: string
  saleStatus: string
  saleDate: Date
  totalCents: number
  status: DocumentStatus
  series: string
  number: string
  requestedAt: Date | null
  documentId: string | null
}

export function createApisunatReservationStore(db: Pick<PrismaClient, "$queryRaw">) {
  return {
    async readBuyer(saleId: string) {
      const [row] = await db.$queryRaw<{ buyer: unknown }[]>`
        SELECT buyer FROM billing_private.apisunat_sale_buyers WHERE sale_id = ${saleId}`
      return row?.buyer
    },

    async saveFiscalSnapshot(saleId: string, snapshot: {
      body: string; sha256: string; issuer: string; buyer: string; issuedAt: string
    }) {
      await db.$queryRaw`
        INSERT INTO billing_private.apisunat_fiscal_snapshots (sale_id, document_body, body_sha256, issuer, buyer, issued_at)
        VALUES (${saleId}, ${snapshot.body}, ${snapshot.sha256}, ${snapshot.issuer}::jsonb,
          ${snapshot.buyer}::jsonb, ${snapshot.issuedAt}::timestamptz)
        RETURNING sale_id`
    },

    listAssociated(personaId: string, ruc: string, saleId?: string) {
      return db.$queryRaw<AssociatedDocument[]>(Prisma.sql`
        SELECT s.id AS "saleId", s.folio, s.status::text AS "saleStatus", s."createdAt" AS "saleDate",
          (s.total * 100)::float8 AS "totalCents", d.status, split_part(d.file_name, '-', 3) AS series,
          split_part(d.file_name, '-', 4) AS number, d.requested_at AS "requestedAt",
          d.provider_document_id AS "documentId"
        FROM billing_private.apisunat_documents d JOIN public.sales s ON s.id = d.sale_id
        WHERE d.environment = 'DESARROLLO' AND d.persona_id = ${personaId}
          AND starts_with(d.file_name, ${`${ruc}-03-`})
          ${saleId === undefined ? Prisma.empty : Prisma.sql`AND d.sale_id = ${saleId}`}
        ORDER BY s."createdAt" DESC, s.id DESC LIMIT 50`)
    },
    async prepare(key: SubmissionKey) {
      const number = parseBoletaFileName(key.fileName)
      if (!number) throw new Error("INVALID_DOCUMENT_NUMBER")
      const rows = await db.$queryRaw<unknown[]>(Prisma.sql`
        INSERT INTO billing_private.apisunat_documents
          (sale_id, persona_id, issuer_ruc, environment, document_type, series, sequence_number)
        VALUES (${key.saleId}, ${key.personaId}, ${number.ruc}, ${key.environment}, '03',
                ${number.series}, ${number.number})
        ON CONFLICT DO NOTHING RETURNING sale_id`)
      return rows.length === 1
    },

    async findUnresolved(key: SubmissionKey) {
      const rows = await db.$queryRaw<{ documentId: string | null }[]>(Prisma.sql`
        SELECT provider_document_id AS "documentId"
        FROM billing_private.apisunat_documents
        WHERE ${exact(key)} AND ${unresolved}`)
      return rows[0] ?? null
    },
  }
}

export function createApisunatStore(db: Pick<PrismaClient, "$queryRaw" | "$transaction">, options?: { preparedOnly: boolean }) {
  const store = {
    ...createApisunatReservationStore(db),
    snapshotOnly: true,
    async readFiscalSnapshot(key: SubmissionKey) {
      const [row] = await db.$queryRaw<{ body: string; sha256: string }[]>(Prisma.sql`
        SELECT document_body AS body, body_sha256 AS sha256 FROM billing_private.apisunat_fiscal_snapshots
        WHERE sale_id = (
          SELECT sale_id FROM billing_private.apisunat_documents WHERE ${exact(key)}
        )`)
      return row ?? null
    },
    async reserve(key: SubmissionKey): Promise<boolean> {
      // La promesa se resuelve después del COMMIT, antes del POST.
      return db.$transaction(async tx => {
        if (!options?.preparedOnly) await createApisunatReservationStore(tx).prepare(key)
        const rows = await tx.$queryRaw<unknown[]>(Prisma.sql`
          UPDATE billing_private.apisunat_documents
          SET status = 'ENVIANDO', requested_at = clock_timestamp()
          WHERE ${exact(key)} AND status = 'PREPARADO'
          ${options?.preparedOnly ? Prisma.sql`AND EXISTS (
            SELECT FROM billing_private.apisunat_fiscal_snapshots snap
            WHERE snap.sale_id = apisunat_documents.sale_id
          )` : Prisma.empty}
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
  } satisfies FiscalSubmissionStore & ReconciliationStore & { markInterrupted(key: SubmissionKey): Promise<boolean> }
  return store
}
