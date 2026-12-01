import { useEffect, useMemo, useRef, useState } from "react"
import { createPosRpc, posRpcReadsEnabled, posRpcWritesEnabled, type PosRpcError } from "../../lib/pos-rpc"
import { createCashShiftFlow, createRpcCashShiftGateway, type ClosedShift, type OpenShift } from "./cash-shifts"

type State = { status: "loading" | "missing" | "disabled" }
  | { status: "open"; shift: OpenShift }
  | { status: "closed"; shift: ClosedShift }
  | { status: "error"; reason: PosRpcError }

export function useOwnCashShift(session?: string) {
  const [state, setState] = useState<State>({ status: session ? "loading" : "disabled" })
  const [working, setWorking] = useState(false)
  const [operationError, setOperationError] = useState<PosRpcError>()
  const pending = useRef(false)
  const flow = useMemo(() => session
    ? createCashShiftFlow(session.split(":")[0], createRpcCashShiftGateway(createPosRpc(session)))
    : undefined, [session])
  function acceptActive(result: Awaited<ReturnType<NonNullable<typeof flow>["active"]>>) {
    if (result.ok) setState({ status: "open", shift: result.value })
    else if (result.reason === "NOT_OPEN") setState({ status: "missing" })
    else if (result.reason === "DISABLED") setState({ status: "disabled" })
    else setState({ status: "error", reason: result.reason })
  }
  useEffect(() => {
    if (!flow) return
    let current = true
    void flow.active().then(result => {
      if (current) acceptActive(result)
    })
    return () => { current = false }
  }, [flow])

  async function refresh() {
    if (!flow || !posRpcReadsEnabled || pending.current || state.status === "loading") return
    pending.current = true
    setState({ status: "loading" })
    setOperationError(undefined)
    try { acceptActive(await flow.active()) } finally { pending.current = false }
  }

  async function change(kind: "open" | "close", cash: string) {
    if (!flow || !posRpcWritesEnabled || pending.current || state.status === "loading") return
    if (kind === "close" && state.status !== "open") return
    pending.current = true
    setWorking(true)
    setOperationError(undefined)
    try {
      const result = kind === "close" && state.status === "open"
        ? await flow.close(state.shift, cash) : await flow.open(cash)
      if (!result.ok) {
        setOperationError(result.reason)
        if (result.reason === "NETWORK" || result.reason === "UNVERIFIED" || result.reason === "NOT_OPEN") {
          setState({ status: "error", reason: result.reason })
        }
      } else if (result.value.status === "ABIERTO") setState({ status: "open", shift: result.value })
      else setState({ status: "closed", shift: result.value })
      return result.ok
    } finally {
      pending.current = false
      setWorking(false)
    }
  }

  const message = !session ? "Inicia sesión para verificar tu turno REAL."
    : state.status === "open" ? `Turno REAL abierto a tu nombre · ${state.shift.id}`
    : state.status === "closed" ? `Turno REAL cerrado · ${state.shift.id}`
    : state.status === "loading" ? "Verificando el turno REAL…"
    : state.status === "missing" ? "No hay un turno REAL abierto a tu nombre."
    : state.status === "disabled" ? "La consulta del turno REAL sigue deshabilitada."
    : state.status === "error" && state.reason === "NETWORK" ? "No se pudo conectar para verificar el turno REAL."
    : "No se pudo verificar un turno REAL propio."
  return { state, message, working, operationError, refresh,
    open: (cash: string) => change("open", cash), close: (cash: string) => change("close", cash) }
}
