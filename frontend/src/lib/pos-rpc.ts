import { supabase } from "@/lib/supabase"
import { sessionIdentity } from "@/lib/session-identity"

type RpcRequest =
  | ["get_active_cash_shift"]
  | ["open_cash_shift", { p_initial_cents: number }]
  | ["close_cash_shift", { p_shift_id: string; p_counted_cents: number }]
  | ["get_sale_request_result", { p_request_id: string }]
  | ["list_pos_sales", { p_folio: string | null; p_from: string | null; p_until: string | null;
      p_cashier_id: string | null; p_status: string | null; p_page: number; p_limit: number }]
  | ["get_pos_sale", { p_sale_id: string }]
  | ["get_pos_sales_indicators", { p_from: string; p_until: string; p_bucket: "day" | "month" | "year" }]
export type PosRpcError = "DISABLED" | "NETWORK" | "FORBIDDEN" | "NOT_OPEN" | "ALREADY_OPEN" | "INVALID_AMOUNT" | "UNVERIFIED"
type RpcResult = { ok: true; data: unknown } | { ok: false; reason: PosRpcError }
export type PosRpc = (...request: RpcRequest) => Promise<RpcResult>

export const posRpcReadsEnabled = false
export const posRpcWritesEnabled = false

export function createPosRpc(expectedSession: string): PosRpc {
  return async (...[name, args]) => {
    const writes = name === "open_cash_shift" || name === "close_cash_shift"
    if (writes ? !posRpcWritesEnabled : !posRpcReadsEnabled) return { ok: false, reason: "DISABLED" }
    const signal = AbortSignal.timeout(10_000)
    try {
      const { data: { session }, error: authError } = await supabase.auth.getSession()
      signal.throwIfAborted()
      if (authError) return { ok: false, reason: authError.name === "AuthRetryableFetchError" ? "NETWORK" : "FORBIDDEN" }
      if (!session || sessionIdentity(session) !== expectedSession) return { ok: false, reason: "FORBIDDEN" }
      const { data, error, status } = await supabase.schema("public").rpc(name, args)
        .setHeader("Authorization", `Bearer ${session.access_token}`).retry(false).abortSignal(signal)
      if (!error && status === 200) return { ok: true, data }
      if (status === 0 || status >= 500) return { ok: false, reason: "NETWORK" }
      if (status === 401 || status === 403 || error?.code === "42501") return { ok: false, reason: "FORBIDDEN" }
      if (error?.code === "23505" && error.message === "CASH_ALREADY_OPEN") return { ok: false, reason: "ALREADY_OPEN" }
      if (error?.code === "22023" && error.message === "CASH_NOT_OPEN") return { ok: false, reason: "NOT_OPEN" }
      if (error?.code === "22023" && ["CASH_INVALID_AMOUNT", "CASH_INVALID_CLOSE"].includes(error.message)) {
        return { ok: false, reason: "INVALID_AMOUNT" }
      }
      return { ok: false, reason: "UNVERIFIED" }
    } catch {
      return { ok: false, reason: "NETWORK" }
    }
  }
}
