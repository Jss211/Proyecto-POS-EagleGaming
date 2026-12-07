import { supabase, supabaseUrl } from "@/lib/supabase"
import { sessionIdentity } from "@/lib/session-identity"
import { createPosRpc, type PosRpc, type PosRpcError } from "../../lib/pos-rpc"
import { createRealSaleCheckout, SaleNotSentError, type ConfirmSaleTransport } from "./sales-confirmation"
import { createSaleAttemptJournal } from "./sales-attempt-journal"
import type { OpenShift } from "../cash-register/cash-shifts"
import { validSalesDate, type CartSummary } from "./sales-model"
import type { RealHistoryFilters, RealSaleDetail, RealSaleRow } from "./sales-records"

// VENT-03 prepara el transporte. Habilitarlo requiere validar el despliegue de la RPC.
export const realCheckoutEnabled = false

export function createSupabaseSaleCheckout(expectedSession: string, ownShift: () => OpenShift | null) {
  const cashierId = expectedSession.split(":")[0]
  const checkout = createRealSaleCheckout(createSupabaseSaleTransport(expectedSession), {
    journal: createSaleAttemptJournal(new URL(supabaseUrl).origin, cashierId),
    lookup: createPosRpc(expectedSession),
  })
  return Object.assign(checkout, {
    prepareOwnSale: (summary: CartSummary, cash: string) => checkout.prepare(summary, cash, ownShift(), cashierId),
  })
}

export function createSupabaseSaleTransport(expectedSession: string): ConfirmSaleTransport {
  return async (attempt, signal) => {
    if (!realCheckoutEnabled) throw new SaleNotSentError("CHECKOUT_DISABLED")
    const { data: { session }, error } = await supabase.auth.getSession()
    signal.throwIfAborted()
    if (error || !session || session.user.id !== attempt.cashierId || sessionIdentity(session) !== expectedSession) {
      throw new SaleNotSentError("SALE_FORBIDDEN")
    }
    return await supabase.schema("public").rpc("confirm_sale", attempt.request)
      .setHeader("Authorization", `Bearer ${session.access_token}`)
      .retry(false)
      .abortSignal(signal)
  }
}

// Contrato que usa el Dashboard para sus lecturas existentes.
export interface SupabaseSaleItem {
  id: string
  saleId: string
  productId: string
  quantity: number
  unitPrice: number
  subtotal: number
}
export interface SupabaseSaleRecord {
  id: string
  folio: string
  cashierId: string
  shiftId?: string | null
  total: number
  amountPaid: number
  change: number
  paymentMethod: string
  status: string
  createdAt: string
  items?: SupabaseSaleItem[]
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0
const amount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value)
const unverified = { ok: false, reason: "UNVERIFIED" } as const
type HistoryResult<T> = { ok: true; value: T } | { ok: false; reason: PosRpcError | "INVALID_FILTER" | "NOT_FOUND" }
type HistoryPage = { canFilterCashier: boolean; hasMore: boolean; rows: RealSaleRow[] }

function saleRow(value: unknown): value is RealSaleRow {
  return object(value) && text(value.id) && text(value.folio) && text(value.cashierId)
    && (value.status === "COMPLETADA" || value.status === "ANULADA")
    && text(value.createdAt) && value.createdAt.endsWith("Z") && Number.isFinite(Date.parse(value.createdAt))
    && amount(value.totalCents)
}

function parseSaleDetail(value: unknown): RealSaleDetail | undefined {
  if (!object(value) || !saleRow(value) || !text(value.paymentMethod) || !amount(value.amountPaidCents)
      || !amount(value.changeCents) || (value.subtotalCents !== null && !amount(value.subtotalCents))
      || !Array.isArray(value.lines)) return
  const lines: RealSaleDetail["lines"] = []
  for (const line of value.lines) {
    if (!object(line) || !text(line.id) || !text(line.productId)
        || (line.catalogName !== null && typeof line.catalogName !== "string")
        || !amount(line.quantity) || line.quantity <= 0 || !amount(line.unitPriceCents) || !amount(line.subtotalCents)) return
    lines.push({ id: line.id, productId: line.productId, catalogName: line.catalogName,
      quantity: line.quantity, unitPriceCents: line.unitPriceCents, subtotalCents: line.subtotalCents })
  }
  if ((lines.length ? lines.reduce((sum, line) => sum + line.subtotalCents, 0) : null) !== value.subtotalCents) return
  const tax = value.tax
  const verifiedTax = object(tax) && tax.inclusive === true && tax.rateBasisPoints === 1800
    && amount(tax.baseCents) && tax.baseCents >= 0 && amount(tax.igvCents) && tax.igvCents >= 0
    && tax.baseCents + tax.igvCents === value.totalCents && value.subtotalCents === value.totalCents
    ? { inclusive: true as const, rateBasisPoints: tax.rateBasisPoints, baseCents: tax.baseCents, igvCents: tax.igvCents } : null
  return { id: value.id, folio: value.folio, cashierId: value.cashierId, createdAt: value.createdAt,
    status: value.status, totalCents: value.totalCents, paymentMethod: value.paymentMethod,
    amountPaidCents: value.amountPaidCents, changeCents: value.changeCents, subtotalCents: value.subtotalCents,
    lines, tax: verifiedTax }
}

export function validHistoryFilters(filters: RealHistoryFilters) {
  return filters.folio.trim().length <= 128 && filters.cashierId.trim().length <= 128
    && (!filters.from || validSalesDate(filters.from)) && (!filters.until || validSalesDate(filters.until))
    && (!filters.from || !filters.until || filters.from < filters.until)
}

export function createSalesHistoryReader(rpc: PosRpc) {
  return {
    async list(filters: RealHistoryFilters, page: number, limit = 8): Promise<HistoryResult<HistoryPage>> {
      if (!validHistoryFilters(filters) || !Number.isInteger(page) || page < 1 || page > 10_000
          || !Number.isInteger(limit) || limit < 1 || limit > 50) return { ok: false, reason: "INVALID_FILTER" }
      const response = await rpc("list_pos_sales", {
        p_folio: filters.folio.trim() || null, p_from: filters.from || null, p_until: filters.until || null,
        p_cashier_id: filters.cashierId.trim() || null, p_status: filters.status || null, p_page: page, p_limit: limit,
      })
      if (!response.ok) return response
      const data = response.data
      if (!object(data) || typeof data.hasMore !== "boolean" || typeof data.canFilterCashier !== "boolean"
          || !Array.isArray(data.rows) || data.rows.length > limit || !data.rows.every(saleRow)) return unverified
      return { ok: true, value: { canFilterCashier: data.canFilterCashier, hasMore: data.hasMore, rows: data.rows } }
    },
    async detail(id: string): Promise<HistoryResult<RealSaleDetail>> {
      if (!text(id) || id.length > 128) return { ok: false, reason: "INVALID_FILTER" }
      const response = await rpc("get_pos_sale", { p_sale_id: id })
      if (!response.ok) return response
      if (response.data === null) return { ok: false, reason: "NOT_FOUND" }
      const sale = parseSaleDetail(response.data)
      return sale?.id === id ? { ok: true, value: sale } : unverified
    },
  }
}
