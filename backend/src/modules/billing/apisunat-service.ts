import { Prisma, type PrismaClient } from "@prisma/client"
import { z } from "zod"
import { prepareBoletaFiscalContext } from "./apisunat-boleta"
import { ApisunatConfigError, readApisunatConfig } from "./apisunat-config"
import { ApisunatPreparationError, canonicalFiscalJson, fiscalBodySha256, parseBoletaFileName, prepareBoleta, readConfirmedSale } from "./apisunat-document"
import { createApisunatReservationStore } from "./apisunat-store"
import { boletaSeries, compareNumbering, type LocalNumbering } from "./apisunat-numbering"

const uuid = z.string().uuid()
const seriesConfig = z.object({ ruc: z.string().regex(/^\d{11}$/), series: z.string().regex(/^B[A-Z0-9]{3}$/) })

export class BillingError extends Error {
  constructor(readonly code: "FORBIDDEN" | "SALE_NOT_FOUND" | "SALE_NOT_CONFIRMED" | "INVALID_SALE"
    | "SALE_DATA_MISMATCH" | "DUPLICATE_SUBMISSION" | "SERIES_UNAVAILABLE" | "RESERVATION_CONFLICT"
    | "INVALID_NUMBER" | "STORE_ERROR" | "SERIES_OUT_OF_SYNC" | "SERIES_EVIDENCE_REQUIRED"
    | Exclude<ReturnType<typeof compareNumbering>, "IN_SYNC">) {
    super(code)
  }
}

export function createBillingAuthorization(db: Pick<PrismaClient, "$transaction">) {
  return async function authorized<T>(
    verifiedActorId: string,
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    if (!uuid.safeParse(verifiedActorId).success) throw new BillingError("FORBIDDEN")
    for (let attempt = 0; ; attempt++) {
      try {
        return await db.$transaction(async tx => {
          const [session] = await tx.$queryRaw<{ allowed: boolean }[]>`
            SELECT pg_has_role(current_user, 'eagle_billing_dev', 'USAGE')
              AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
              AND NOT EXISTS (
                SELECT FROM pg_catalog.pg_roles elevated
                WHERE elevated.rolname IN ('anon', 'authenticated', 'authenticator', 'service_role',
                  'pg_read_all_data', 'pg_write_all_data', 'pg_read_server_files', 'pg_write_server_files',
                  'pg_execute_server_program')
                AND pg_has_role(current_user, elevated.oid, 'MEMBER')
              )
              AND row_security_active('billing_private.apisunat_documents')
              AND row_security_active('billing_private.apisunat_dev_series')
              AND row_security_active('billing_private.apisunat_sale_buyers')
              AND row_security_active('billing_private.apisunat_fiscal_snapshots')
              AND row_security_active('sales_private.requests')
              AND row_security_active('public.profiles')
              AND row_security_active('public.sales')
              AND row_security_active('public.sale_items') AS allowed
            FROM pg_catalog.pg_roles WHERE rolname = current_user`
          if (!session?.allowed) throw new BillingError("STORE_ERROR")
          const [profile] = await tx.$queryRaw<{ id: string }[]>`
            SELECT id FROM public.profiles WHERE id = ${verifiedActorId} AND role IN ('ADMIN', 'SUPERVISOR')`
          if (!profile) throw new BillingError("FORBIDDEN")
          return work(tx)
        }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
      } catch (error) {
        if (error instanceof BillingError || error instanceof ApisunatPreparationError) throw error
        if (attempt < 2 && error instanceof Prisma.PrismaClientKnownRequestError
            && (error.code === "P2034" || error.meta?.code === "40001")) continue
        throw new BillingError("STORE_ERROR")
      }
    }
  }
}

interface SaleRow {
  status: string
  cashierId: string
  folio: string
  createdAt: Date
  paymentMethod: string
  totalCents: number
  amountPaidCents: number
  changeCents: number
}

// verifiedActorId debe proceder de una identidad autenticada por el backend.
// fiscalData y fiscalSeries proceden de registros internos autorizados.
// Este servicio no instancia el cliente HTTP ni lo acepta como dependencia.
export function createApisunatDevelopmentService(
  db: Pick<PrismaClient, "$transaction">,
  env: NodeJS.ProcessEnv,
  fiscalSeries: unknown,
) {
  const { environment, personaId, personaToken } = readApisunatConfig(env)
  const series = seriesConfig.safeParse(fiscalSeries)
  if (!series.success) throw new ApisunatConfigError()
  const { ruc, series: prefix } = series.data

  async function readNumbering(tx: Prisma.TransactionClient): Promise<LocalNumbering> {
    const [local] = await tx.$queryRaw<LocalNumbering[]>`
      SELECT (
        SELECT next_number FROM billing_private.apisunat_dev_series
        WHERE issuer_ruc = ${ruc} AND series = ${prefix}
      ) AS "nextNumber",
      max(right(file_name, 8)::integer) AS "lastReserved",
      coalesce(bool_or(status IN ('PREPARADO', 'ENVIANDO', 'PENDIENTE', 'RESULTADO_INCIERTO', 'EXCEPCION')), false) AS unresolved
      FROM billing_private.apisunat_documents
      WHERE environment = ${environment} AND starts_with(file_name, ${`${ruc}-03-${prefix}-`})`
    return local
  }

  async function readSaleForPreparation(tx: Prisma.TransactionClient, saleId: string) {
    if (!uuid.safeParse(saleId).success) throw new BillingError("INVALID_SALE")
    const [row] = await tx.$queryRaw<SaleRow[]>`
      SELECT status::text, "cashierId", folio, "createdAt", "paymentMethod"::text,
        (total * 100)::float8 AS "totalCents", ("amountPaid" * 100)::float8 AS "amountPaidCents",
        (change * 100)::float8 AS "changeCents"
      FROM public.sales WHERE id = ${saleId}`
    if (!row) throw new BillingError("SALE_NOT_FOUND")
    if (row.status !== "COMPLETADA") throw new BillingError("SALE_NOT_CONFIRMED")
    const [existing] = await tx.$queryRaw<unknown[]>`
      SELECT sale_id FROM billing_private.apisunat_documents WHERE sale_id = ${saleId}`
    if (existing) throw new BillingError("DUPLICATE_SUBMISSION")
    const receipts = await tx.$queryRaw<{ receipt: unknown }[]>`
      SELECT receipt FROM sales_private.requests
      WHERE cashier_id = ${row.cashierId} AND receipt IS NOT NULL AND receipt ->> 'id' = ${saleId}
      LIMIT 2`
    if (receipts.length !== 1) throw new BillingError("SALE_NOT_CONFIRMED")
    const sale = readConfirmedSale(receipts[0].receipt)
    const items = await tx.$queryRaw<typeof sale.items>`
      SELECT id AS "saleItemId", "productId", quantity,
        ("unitPrice" * 100)::float8 AS "unitPriceCents", (subtotal * 100)::float8 AS "subtotalCents"
      FROM public.sale_items WHERE "saleId" = ${saleId} LIMIT 101`
    const byId = new Map(items.map(item => [item.saleItemId, item]))
    if (sale.id !== saleId || row.folio !== sale.folio || +row.createdAt !== Date.parse(sale.createdAt)
        || row.paymentMethod !== sale.paymentMethod || row.totalCents !== sale.totalCents
        || row.amountPaidCents !== sale.amountPaidCents || row.changeCents !== sale.changeCents
        || items.length !== sale.items.length || sale.items.some(item => {
          const persisted = byId.get(item.saleItemId)
          return !persisted || persisted.productId !== item.productId || persisted.quantity !== item.quantity
            || persisted.unitPriceCents !== item.unitPriceCents || persisted.subtotalCents !== item.subtotalCents
        })) throw new BillingError("SALE_DATA_MISMATCH")
    return sale
  }

  const authorized = createBillingAuthorization(db)

  return {
    async listEmissionStatus(verifiedActorId: string, saleId?: string) {
      return authorized(verifiedActorId, async tx => {
        if (saleId !== undefined && !uuid.safeParse(saleId).success) throw new BillingError("INVALID_SALE")
        const rows = await createApisunatReservationStore(tx).listAssociated(personaId, ruc, saleId)
        return rows.map(row => ({
          ...row, type: "03" as const, environment, customer: null,
          documentId: row.documentId === personaToken ? null : row.documentId,
          saleDate: row.saleDate.toISOString(), requestedAt: row.requestedAt?.toISOString() ?? null,
        }))
      })
    },
    async inspectSaleForPreparation(verifiedActorId: string, saleId: string) {
      return authorized(verifiedActorId, tx => readSaleForPreparation(tx, saleId))
    },

    async inspectNumbering(verifiedActorId: string) {
      return authorized(verifiedActorId, readNumbering)
    },

    async prepare(verifiedActorId: string, saleId: string, fiscalData: unknown, expectedNextNumber?: number) {
      return authorized(verifiedActorId, async tx => {
        const sale = await readSaleForPreparation(tx, saleId)
        const store = createApisunatReservationStore(tx)
        const storedBuyer = await store.readBuyer(saleId)
        const context = fiscalData && typeof fiscalData === "object" ? fiscalData as Record<string, unknown> : {}
        const fallback = context.customer
        const requestedBuyer = fallback && typeof fallback === "object" ? fallback as Record<string, unknown> : undefined
        const needsIdentification = requestedBuyer?.kind === "dni" || requestedBuyer?.kind === "ruc"
          || requestedBuyer?.identificationRequested === true
        if ((storedBuyer === undefined && fallback !== undefined && requestedBuyer?.kind !== "anonymous")
            || (needsIdentification && storedBuyer && typeof storedBuyer === "object"
              && "kind" in storedBuyer && storedBuyer.kind === "anonymous")) {
          throw new ApisunatPreparationError("BUYER_NOT_VERIFIED")
        }
        const fiscal = prepareBoletaFiscalContext({ ...context, customer: storedBuyer ?? fallback })
        if (prefix === boletaSeries.serie && expectedNextNumber === undefined) {
          throw new BillingError("SERIES_EVIDENCE_REQUIRED")
        }
        if (expectedNextNumber !== undefined) {
          const decision = compareNumbering(expectedNextNumber - 1, expectedNextNumber, await readNumbering(tx))
          if (decision !== "IN_SYNC") throw new BillingError(decision)
        }
        const [allocated] = await tx.$queryRaw<{ number: number }[]>`
          UPDATE billing_private.apisunat_dev_series SET next_number = next_number + 1
          WHERE issuer_ruc = ${ruc} AND series = ${prefix} AND next_number < 100000000
            AND (${expectedNextNumber ?? null}::integer IS NULL OR next_number = ${expectedNextNumber ?? null}::integer)
          RETURNING next_number - 1 AS number`
        if (!allocated) throw new BillingError(expectedNextNumber === undefined ? "SERIES_UNAVAILABLE" : "SERIES_OUT_OF_SYNC")
        const draft = prepareBoleta(sale, {
          ruc, series: prefix, number: String(allocated.number).padStart(8, "0"),
        }, fiscal.mapBody)
        const body = canonicalFiscalJson(draft.documentBody)
        const issuer = canonicalFiscalJson(fiscal.issuer)
        const buyer = canonicalFiscalJson(fiscal.buyer)
        const encodedToken = JSON.stringify(personaToken).slice(1, -1)
        if ([body, issuer, buyer].some(value => value.includes(encodedToken))) {
          throw new ApisunatPreparationError("INVALID_FISCAL_DATA")
        }
        // Comparte la transacción con la asignación y mantiene PREPARADO.
        if (!await store.prepare({ environment, personaId, saleId, fileName: draft.fileName })) {
          throw new BillingError("RESERVATION_CONFLICT")
        }
        await store.saveFiscalSnapshot(saleId, { body, sha256: fiscalBodySha256(body), issuer, buyer, issuedAt: fiscal.issuedAt })
        return { status: "PREPARADO" as const, ...draft }
      })
    },

    async findForReconciliation(verifiedActorId: string, saleId: string, fileName: string) {
      return authorized(verifiedActorId, async tx => {
        const number = parseBoletaFileName(fileName)
        if (!number || number.ruc !== ruc || number.series !== prefix) throw new BillingError("INVALID_NUMBER")
        if (!uuid.safeParse(saleId).success) throw new BillingError("INVALID_SALE")
        return createApisunatReservationStore(tx).findUnresolved({ environment, personaId, saleId, fileName })
      })
    },
  }
}
