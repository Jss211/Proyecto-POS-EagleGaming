import { createHash } from "node:crypto"
import { z } from "zod"

export function canonicalFiscalJson(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonicalFiscalJson).join(",") + "]"
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>
    return "{" + Object.keys(object).sort().map(key => JSON.stringify(key) + ":" + canonicalFiscalJson(object[key])).join(",") + "}"
  }
  const serialized = JSON.stringify(value)
  if (serialized === undefined) throw new ApisunatPreparationError("INVALID_BODY")
  return serialized
}

export const fiscalBodySha256 = (body: string) => createHash("sha256").update(body, "utf8").digest("hex")

const cents = z.number().int().min(0).max(9_999_999_999)
export const roundIgvBaseCents = (gross: bigint) => (gross * 100n + 59n) / 118n
const confirmedSaleSchema = z.object({
  id: z.string().uuid(),
  folio: z.string().min(1),
  createdAt: z.string().datetime(),
  paymentMethod: z.literal("EFECTIVO"),
  discountCents: z.literal(0),
  subtotalCents: cents,
  totalCents: cents,
  amountPaidCents: cents,
  changeCents: cents,
  tax: z.object({
    inclusive: z.literal(true), rateBasisPoints: z.literal(1800),
    baseCents: cents, igvCents: cents,
  }),
  items: z.array(z.object({
    saleItemId: z.string().uuid(),
    productId: z.string().min(1),
    quantity: z.number().int().min(1).max(999_999_999),
    unitPriceCents: cents,
    subtotalCents: cents,
  })).min(1).max(100),
}).refine(sale => {
  if (new Set(sale.items.map(item => item.saleItemId)).size !== sale.items.length) return false
  let gross = 0n
  for (const item of sale.items) {
    const lineTotal = BigInt(item.quantity) * BigInt(item.unitPriceCents)
    if (lineTotal !== BigInt(item.subtotalCents)) return false
    gross += lineTotal
  }
  const taxBase = roundIgvBaseCents(gross)
  return gross === BigInt(sale.totalCents) && sale.subtotalCents === sale.totalCents
    && sale.amountPaidCents - sale.totalCents === sale.changeCents
    && taxBase === BigInt(sale.tax.baseCents) && gross - taxBase === BigInt(sale.tax.igvCents)
})

const boletaNumberSchema = z.object({
  ruc: z.string().regex(/^\d{11}$/),
  series: z.string().regex(/^B[A-Z0-9]{3}$/),
  number: z.string().regex(/^(?!00000000)\d{8}$/),
})

export type ConfirmedSale = z.infer<typeof confirmedSaleSchema>
export type BoletaNumber = z.infer<typeof boletaNumberSchema>

export function readConfirmedSale(snapshot: unknown): ConfirmedSale {
  const sale = confirmedSaleSchema.safeParse(snapshot)
  if (!sale.success) throw new ApisunatPreparationError("INVALID_SALE")
  return sale.data
}

export function parseBoletaFileName(fileName: string): BoletaNumber | null {
  const match = /^(\d{11})-03-(B[A-Z0-9]{3})-((?!00000000)\d{8})$/.exec(fileName)
  return match ? { ruc: match[1], series: match[2], number: match[3] } : null
}

// La venta debe venir de la instantánea persistida.
export type BoletaBodyMapper = (sale: ConfirmedSale, number: BoletaNumber) => Record<string, unknown>

export class ApisunatPreparationError extends Error {
  constructor(readonly code: "INVALID_SALE" | "INVALID_NUMBER" | "BODY_NOT_READY" | "INVALID_BODY"
    | "INVALID_FISCAL_DATA" | "TAX_ROUNDING_MISMATCH" | "BUYER_NOT_VERIFIED") {
    super(code)
  }
}

export function prepareBoleta(saleSnapshot: unknown, fiscalNumber: unknown, mapBody?: BoletaBodyMapper) {
  const sale = readConfirmedSale(saleSnapshot)
  const number = boletaNumberSchema.safeParse(fiscalNumber)
  if (!number.success) throw new ApisunatPreparationError("INVALID_NUMBER")
  if (!mapBody) throw new ApisunatPreparationError("BODY_NOT_READY")

  let documentBody: unknown
  try {
    documentBody = JSON.parse(JSON.stringify(mapBody(sale, number.data)))
  } catch (error) {
    if (error instanceof ApisunatPreparationError) throw error
    throw new ApisunatPreparationError("INVALID_BODY")
  }
  if (!documentBody || typeof documentBody !== "object" || Array.isArray(documentBody)
      || Object.keys(documentBody).length === 0) {
    throw new ApisunatPreparationError("INVALID_BODY")
  }
  const { ruc, series, number: sequence } = number.data
  return {
    saleId: sale.id,
    fileName: `${ruc}-03-${series}-${sequence}`,
    documentBody: documentBody as Record<string, unknown>,
  }
}
