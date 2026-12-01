import { useState } from "react"
import { posRpcReadsEnabled, posRpcWritesEnabled } from "../../lib/pos-rpc"
import { formatSalesMoney, parseMoneyCents } from "../sales/sales-model"
import { useOwnCashShift } from "./useOwnCashShift"

const errors = {
  DISABLED: "La operación REAL sigue deshabilitada.",
  NETWORK: "No se pudo confirmar la operación. Consulta el turno antes de continuar.",
  FORBIDDEN: "La sesión no tiene permiso para operar Caja REAL.",
  NOT_OPEN: "El turno propio ya no está abierto.",
  ALREADY_OPEN: "Ya tienes un turno abierto. Consulta su estado.",
  INVALID_AMOUNT: "Ingresa un importe válido en soles.",
  UNVERIFIED: "No se pudo verificar la respuesta de Caja.",
}

export default function RealCashControls({ session }: { session: string }) {
  const turn = useOwnCashShift(session)
  const [cash, setCash] = useState("")
  const { state } = turn
  const opened = state.status === "open"
  const canWrite = posRpcWritesEnabled && !turn.working && (opened || state.status === "missing" || state.status === "closed")
  const amount = parseMoneyCents(cash)
  return <section className="eagle-sales rounded-xl border border-zinc-200 bg-white p-4 space-y-3">
    <h3 className="font-semibold">Caja REAL</h3>
    <p role="status" className="text-sm text-zinc-600">{turn.working ? "Verificando la operación de Caja…" : turn.message}</p>
    {state.status === "open" && <p className="text-sm">Efectivo inicial · {formatSalesMoney(state.shift.initialCents)}</p>}
    {state.status === "closed" && <dl className="grid gap-2 text-sm sm:grid-cols-3">
      <div><dt>Efectivo esperado</dt><dd>{formatSalesMoney(state.shift.expectedCents)}</dd></div>
      <div><dt>Efectivo contado</dt><dd>{formatSalesMoney(state.shift.countedCents)}</dd></div>
      <div><dt>Diferencia</dt><dd>{formatSalesMoney(state.shift.differenceCents)}</dd></div>
    </dl>}
    {turn.operationError && <p role="alert" className="text-sm">{errors[turn.operationError]}</p>}
    <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      if (canWrite && amount !== null && amount <= 9_999_999_999) {
        void (opened ? turn.close(cash) : turn.open(cash)).then(confirmed => { if (confirmed) setCash("") })
      }
    }}>
      <label className="text-sm">
        {opened ? "Efectivo contado (S/)" : "Efectivo inicial (S/)"}
        <input className="sales-input" type="text" inputMode="decimal" autoComplete="off"
          value={cash} disabled={!canWrite} onChange={event => setCash(event.target.value)} />
      </label>
      <button type="submit" className="sales-button sales-button-primary"
        disabled={!canWrite || amount === null || amount > 9_999_999_999}>{opened ? "Cerrar turno REAL" : "Abrir turno REAL"}</button>
      <button type="button" className="sales-button sales-button-secondary"
        disabled={!posRpcReadsEnabled || turn.working || state.status === "loading"}
        onClick={() => void turn.refresh()}>Consultar turno REAL</button>
    </form>
  </section>
}
