import { cashPayment, type CartSummary } from "./sales-model"
import { isOwnOpenShift } from "../cash-register/cash-shifts"
import type { PosRpc } from "../../lib/pos-rpc"

const maxCents = 9_999_999_999
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const cents = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= maxCents
const identifier = (value: string) => value.trim().length > 0 && value.length <= 128 && !/[\u0000-\u001f]/.test(value)

type Line = Readonly<{ productId: string; quantity: number; expectedUnitPriceCents: number }>
export type ConfirmSaleRequest = Readonly<{
  p_request_id: string
  p_items: readonly Line[]
  p_shift_id: string
  p_discount_cents: 0
  p_expected_total_cents: number
  p_amount_paid_cents: number
}>
export type Attempt = Readonly<{ cashierId: string; request: ConfirmSaleRequest }>
export interface AttemptJournal {
  read(): Promise<Attempt | undefined>
  save(attempt: Attempt): Promise<void>
  clear(requestId: string): Promise<void>
}
type Shift = { id: string; cashierId: string; status: string }
type Rejection = "SHIFT_NOT_OPEN" | "INVALID_CART" | "INSUFFICIENT_PAYMENT" | "INSUFFICIENT_STOCK"
  | "PRICE_CHANGED" | "PRODUCT_UNAVAILABLE" | "SALE_FORBIDDEN" | "CHECKOUT_DISABLED"
type Uncertain = "RESULT_UNKNOWN" | "REQUEST_CONFLICT" | "TIMEOUT" | Rejection
type Receipt = Readonly<{
  id: string; folio: string; createdAt: string; totalCents: number; amountPaidCents: number; changeCents: number
}>
export type CheckoutState =
  | { status: "idle" }
  | { status: "checking" | "recovery-unavailable" }
  | { status: "recovery-blocked"; attempt: Attempt; reason?: "INCIERTO" | "INEXISTENTE" | "NETWORK" | "UNVERIFIED" | "DISABLED" | "FORBIDDEN" }
  | { status: "reconciling"; attempt: Attempt }
  | { status: "prepared" | "loading"; attempt: Attempt }
  | { status: "rejected"; reason: Rejection; attempt?: Attempt }
  | { status: "uncertain"; reason: Uncertain; attempt: Attempt }
  | { status: "confirmed"; receipt: Receipt; attempt: Attempt }

export type ConfirmSaleTransport = (attempt: Attempt, signal: AbortSignal) => Promise<{
  data: unknown; error: { code?: string; message: string } | null; status: number
}>

export class SaleNotSentError extends Error {
  constructor(readonly reason: "SALE_FORBIDDEN" | "CHECKOUT_DISABLED") { super(reason) }
}

function rejection(code: string | undefined, message: string): Rejection | undefined {
  if (code === "42501" || code === "PGRST301" || code === "PGRST303") return "SALE_FORBIDDEN"
  if (code === "22003" && message === "TOTAL_OUT_OF_RANGE") return "INVALID_CART"
  if (code !== "22023") return undefined
  switch (message) {
    case "SHIFT_NOT_OPEN": return "SHIFT_NOT_OPEN"
    case "INSUFFICIENT_STOCK": return "INSUFFICIENT_STOCK"
    case "PRICE_CHANGED": case "TOTAL_CHANGED": return "PRICE_CHANGED"
    case "PRODUCT_INACTIVE": case "PRODUCT_NOT_FOUND": case "INVALID_PRODUCT_PRICE": return "PRODUCT_UNAVAILABLE"
    case "INSUFFICIENT_PAYMENT": return "INSUFFICIENT_PAYMENT"
    case "INVALID_SALE_REQUEST": case "INVALID_SALE_ITEMS": case "INVALID_SALE_LINE": case "DUPLICATE_PRODUCT":
      return "INVALID_CART"
  }
}

function confirmedReceipt(data: unknown, request: ConfirmSaleRequest): Receipt | undefined {
  if (!data || typeof data !== "object") return
  const r = data as Record<string, unknown>
  const { p_expected_total_cents: totalCents, p_amount_paid_cents: amountPaidCents } = request
  if (!cents(totalCents) || !cents(amountPaidCents) || amountPaidCents < totalCents) return
  const changeCents = amountPaidCents - totalCents
  if (typeof r.id !== "string" || !uuid.test(r.id) || r.folio !== `POS-${r.id}`
      || typeof r.createdAt !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(r.createdAt)
      || !Number.isFinite(Date.parse(r.createdAt)) || r.paymentMethod !== "EFECTIVO" || r.discountCents !== 0
      || r.totalCents !== totalCents || r.subtotalCents !== totalCents
      || r.amountPaidCents !== amountPaidCents || r.changeCents !== changeCents
      || !Array.isArray(r.items) || r.items.length !== request.p_items.length) return
  if (!r.tax || typeof r.tax !== "object") return
  const tax = r.tax as Record<string, unknown>
  const base = Number((BigInt(totalCents) * 100n + 59n) / 118n)
  if (tax.inclusive !== true || tax.rateBasisPoints !== 1800 || tax.baseCents !== base || tax.igvCents !== totalCents - base) return
  const expected = new Map(request.p_items.map(line => [line.productId, line]))
  const itemIds = new Set<string>()
  for (const item of r.items) {
    const line = item && expected.get(item.productId)
    if (!line || typeof item.saleItemId !== "string" || !uuid.test(item.saleItemId) || itemIds.has(item.saleItemId)
        || item.quantity !== line.quantity || item.unitPriceCents !== line.expectedUnitPriceCents
        || item.subtotalCents !== line.quantity * line.expectedUnitPriceCents) return
    itemIds.add(item.saleItemId)
    expected.delete(item.productId)
  }
  return Object.freeze({ id: r.id, folio: r.folio, createdAt: r.createdAt, totalCents, amountPaidCents, changeCents })
}

export function createRealSaleCheckout(
  transport: ConfirmSaleTransport, { timeoutMs = 10_000, nextId = () => crypto.randomUUID(), journal, lookup }:
    { timeoutMs?: number; nextId?: () => string; journal?: AttemptJournal; lookup?: PosRpc } = {},
) {
  let state: CheckoutState = { status: journal ? "checking" : "idle" }
  const recovery = journal?.read().then(attempt => {
    state = attempt ? { status: "recovery-blocked", attempt } : { status: "idle" }
  }).catch(() => { state = { status: "recovery-unavailable" } })

  return {
    get state() { return state },
    async recover() { await recovery; return state },
    async acknowledgeConfirmed() {
      if (state.status === "confirmed") {
        await journal?.clear(state.attempt.request.p_request_id)
        state = { status: "idle" }
      }
      return state
    },
    async reconcile(): Promise<CheckoutState> {
      if ((state.status !== "recovery-blocked" && state.status !== "uncertain") || !lookup) return state
      const { attempt } = state
      state = { status: "reconciling", attempt }
      const blocked = (reason: Extract<CheckoutState, { status: "recovery-blocked" }>["reason"]): CheckoutState =>
        state = { status: "recovery-blocked", attempt, reason }
      try {
        if (!uuid.test(attempt.request.p_request_id)) return blocked("UNVERIFIED")
        const result = await lookup("get_sale_request_result", { p_request_id: attempt.request.p_request_id })
        if (!result.ok) {
          return blocked(result.reason === "NETWORK" || result.reason === "FORBIDDEN" || result.reason === "DISABLED"
            ? result.reason : "UNVERIFIED")
        }
        if (!result.data || typeof result.data !== "object") return blocked("UNVERIFIED")
        const envelope = result.data as Record<string, unknown>
        if (envelope.retryAllowed !== false) return blocked("UNVERIFIED")
        if (envelope.status === "INCIERTO" || envelope.status === "INEXISTENTE") return blocked(envelope.status)
        const receipt = envelope.status === "CONFIRMADO" ? confirmedReceipt(envelope.receipt, attempt.request) : undefined
        if (!receipt) return blocked("UNVERIFIED")
        await journal?.clear(attempt.request.p_request_id)
        return state = { status: "confirmed", attempt, receipt }
      } catch {
        return blocked("NETWORK")
      }
    },
    prepare(summary: CartSummary, received: string, shift: Shift | null, cashierId: string): CheckoutState {
      if (state.status !== "idle" && state.status !== "rejected") return state
      if (!uuid.test(cashierId)) return state = { status: "rejected", reason: "SALE_FORBIDDEN" }
      if (!shift || !isOwnOpenShift(shift, cashierId) || !identifier(shift.id)) {
        return state = { status: "rejected", reason: "SHIFT_NOT_OPEN" }
      }
      const items = summary.lines.map(line => Object.freeze({
        productId: line.id, quantity: line.quantity, expectedUnitPriceCents: line.priceCents,
      }))
      const total = items.reduce((sum, line) => sum + line.quantity * line.expectedUnitPriceCents, 0)
      if (summary.cartError || summary.discountError || summary.discountCents !== 0
          || items.length < 1 || items.length > 100 || new Set(items.map(line => line.productId)).size !== items.length
          || items.some(line => !identifier(line.productId) || !cents(line.expectedUnitPriceCents)
            || !Number.isInteger(line.quantity) || line.quantity < 1 || line.quantity > 999_999_999)
          || !cents(total) || total !== summary.totalCents || total !== summary.subtotalCents) {
        return state = { status: "rejected", reason: "INVALID_CART" }
      }
      const cash = cashPayment(received, total)
      if (cash.receivedCents === null || cash.error || !cents(cash.receivedCents)) {
        return state = { status: "rejected", reason: "INSUFFICIENT_PAYMENT" }
      }
      const requestId = nextId()
      if (!uuid.test(requestId)) return state = { status: "rejected", reason: "INVALID_CART" }
      const request = Object.freeze({ p_request_id: requestId, p_items: Object.freeze(items), p_shift_id: shift.id,
        p_discount_cents: 0 as const, p_expected_total_cents: total, p_amount_paid_cents: cash.receivedCents })
      return state = { status: "prepared", attempt: Object.freeze({ cashierId, request }) }
    },
    async submit(): Promise<CheckoutState> {
      if (state.status !== "prepared") return state
      const { attempt } = state
      state = { status: "loading", attempt }
      if (journal) {
        try {
          await journal.save(attempt)
        } catch {
          return state = { status: "recovery-unavailable" }
        }
      }
      const controller = new AbortController()
      let timer: ReturnType<typeof setTimeout> | undefined
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("TIMEOUT"))
          controller.abort()
        }, timeoutMs)
      })
      const uncertain = (reason: Uncertain): CheckoutState => state = { status: "uncertain", reason, attempt }
      const rejected = async (reason: Rejection): Promise<CheckoutState> => {
        await journal?.clear(attempt.request.p_request_id)
        return state = { status: "rejected", reason, attempt }
      }
      try {
        const { data, error, status: httpStatus } = await Promise.race([deadline, transport(attempt, controller.signal)])
        if (error) {
          if (httpStatus >= 400 && httpStatus < 500) {
            const reason = rejection(error.code, error.message)
            if (reason) return await rejected(reason)
            if (error.code === "22023" && error.message === "REQUEST_CONFLICT") return uncertain("REQUEST_CONFLICT")
          }
          return uncertain("RESULT_UNKNOWN")
        }
        const receipt = httpStatus === 200 ? confirmedReceipt(data, attempt.request) : undefined
        if (!receipt) return uncertain("RESULT_UNKNOWN")
        return state = { status: "confirmed", attempt, receipt }
      } catch (error) {
        if (error instanceof SaleNotSentError) {
          try { return await rejected(error.reason) } catch { return uncertain("RESULT_UNKNOWN") }
        }
        return uncertain(controller.signal.aborted ? "TIMEOUT" : "RESULT_UNKNOWN")
      } finally {
        clearTimeout(timer)
      }
    },
  }
}

// Solo una confirmación de este envío puede limpiar el carrito visible.
export async function completePreparedSale(
  checkout: Pick<ReturnType<typeof createRealSaleCheckout>, "state" | "submit">,
  publish: (state: CheckoutState) => void,
  clearCart: () => void,
) {
  if (checkout.state.status !== "prepared") return
  const pending = checkout.submit()
  publish(checkout.state)
  const result = await pending
  if (result.status === "confirmed") clearCart()
  publish(result)
  return result
}
