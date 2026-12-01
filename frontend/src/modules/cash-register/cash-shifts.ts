import { parseMoneyCents } from "../sales/sales-model"
import type { PosRpc, PosRpcError } from "../../lib/pos-rpc"

export type OpenShift = Readonly<{ id: string; cashierId: string; status: "ABIERTO"; openedAt: string; initialCents: number }>
type ShiftIdentity = { id: string; cashierId: string; status: string }
export type ClosedShift = Readonly<{ id: string; cashierId: string; status: "CERRADO"; closedAt: string;
  expectedCents: number; countedCents: number; differenceCents: number }>
type ShiftError = PosRpcError
type Outcome<T> = { ok: true; value: T } | { ok: false; reason: ShiftError }

export interface CashShiftGateway {
  active(): Promise<Outcome<readonly OpenShift[]>>
  open(initialCents: number): Promise<Outcome<OpenShift>>
  close(id: string, countedCents: number): Promise<Outcome<ClosedShift>>
}

const cashierUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i
const validCash = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 9_999_999_999
const date = (value: string) => typeof value === "string" && value.endsWith("Z") && Number.isFinite(Date.parse(value))

const unverified = { ok: false, reason: "UNVERIFIED" } as const

function hasShiftFields(value: unknown): value is ShiftIdentity {
  return !!value && typeof value === "object" && "id" in value && typeof value.id === "string"
    && "cashierId" in value && typeof value.cashierId === "string" && "status" in value && typeof value.status === "string"
}

export function createRpcCashShiftGateway(rpc: PosRpc): CashShiftGateway {
  return {
    async active() {
      const result = await rpc("get_active_cash_shift")
      if (!result.ok) return result
      if (result.data === null) return { ok: true, value: [] }
      return hasShiftFields(result.data) && result.data.status === "ABIERTO"
        ? { ok: true, value: [result.data as OpenShift] } : unverified
    },
    async open(initialCents) {
      const result = await rpc("open_cash_shift", { p_initial_cents: initialCents })
      if (!result.ok) return result
      return hasShiftFields(result.data) && result.data.status === "ABIERTO"
        ? { ok: true, value: result.data as OpenShift } : unverified
    },
    async close(id, countedCents) {
      const result = await rpc("close_cash_shift", { p_shift_id: id, p_counted_cents: countedCents })
      if (!result.ok) return result
      return hasShiftFields(result.data) && result.data.status === "CERRADO"
        ? { ok: true, value: result.data as ClosedShift } : unverified
    },
  }
}

export function isOwnOpenShift(shift: ShiftIdentity | null, cashierId: string): boolean {
  return !!shift && cashierUuid.test(cashierId) && shift.cashierId === cashierId
    && shift.status === "ABIERTO" && typeof shift.id === "string" && shift.id.trim().length > 0 && shift.id.length <= 128
}

export function createCashShiftFlow(cashierId: string, gateway: CashShiftGateway) {
  const failure = (reason: ShiftError) => ({ ok: false, reason } as const)
  const verified = (shift: OpenShift) => isOwnOpenShift(shift, cashierId) && date(shift.openedAt) && validCash(shift.initialCents)
  async function checked<T>(work: () => Promise<Outcome<T>>): Promise<Outcome<T>> {
    if (!cashierUuid.test(cashierId)) return failure("FORBIDDEN")
    try { return await work() } catch { return failure("UNVERIFIED") }
  }
  return {
    active: () => checked<OpenShift>(async () => {
      const result = await gateway.active()
      if (!result.ok) return result
      if (result.value.length === 0) return failure("NOT_OPEN")
      return result.value.length === 1 && verified(result.value[0])
        ? { ok: true, value: result.value[0] } : failure("UNVERIFIED")
    }),
    open: (cash: string) => checked<OpenShift>(async () => {
      const amount = parseMoneyCents(cash)
      if (amount === null || !validCash(amount)) return failure("INVALID_AMOUNT")
      const result = await gateway.open(amount)
      if (!result.ok) return result
      return verified(result.value) && result.value.initialCents === amount ? result : failure("UNVERIFIED")
    }),
    close: (shift: OpenShift, cash: string) => checked<ClosedShift>(async () => {
      if (!verified(shift)) return failure("NOT_OPEN")
      const amount = parseMoneyCents(cash)
      if (amount === null || !validCash(amount)) return failure("INVALID_AMOUNT")
      const result = await gateway.close(shift.id, amount)
      if (!result.ok) return result
      const value = result.value
      return value.cashierId === cashierId && value.id === shift.id && value.status === "CERRADO"
        && date(value.closedAt) && Date.parse(value.closedAt) >= Date.parse(shift.openedAt)
        && value.countedCents === amount && validCash(value.expectedCents)
        && value.differenceCents === amount - value.expectedCents ? result : failure("UNVERIFIED")
    }),
  }
}
