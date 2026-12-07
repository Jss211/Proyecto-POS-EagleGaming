import { useEffect, useState } from "react"
import { createPosRpc, posRpcReadsEnabled } from "@/lib/pos-rpc"
import { readDashboardIndicators } from "./dashboard-service"
import type { DateRange, Period } from "./dashboard-model"

export function useDashboardIndicators(session: string | undefined, { start, end }: DateRange, period: Period) {
  const key = JSON.stringify([session, start, end, period])
  const [response, setResponse] = useState<{ key: string; value: Awaited<ReturnType<typeof readDashboardIndicators>> }>()
  useEffect(() => {
    if (!session || !posRpcReadsEnabled) return
    let current = true
    void readDashboardIndicators(createPosRpc(session), { start, end }, period)
      .then(value => { if (current) setResponse({ key, value }) })
    return () => { current = false }
  }, [session, start, end, period, key])
  if (!session || !posRpcReadsEnabled) return { ok: false, reason: "DISABLED" } as const
  return response?.key === key ? response.value : undefined
}
