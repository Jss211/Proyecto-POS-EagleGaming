import { formatSalesDateTime, formatSalesMoney } from "../sales/sales-model"

const labels = {
  PREPARADO: "Preparado",
  ENVIANDO: "Enviando",
  PENDIENTE: "Pendiente de confirmación",
  ACEPTADO: "Aceptado en DESARROLLO",
  RECHAZADO: "Rechazado en DESARROLLO",
  RESULTADO_INCIERTO: "Resultado incierto",
  EXCEPCION: "Excepción",
  ERROR_SOLICITUD: "Error de solicitud",
} as const

export interface DevelopmentDocumentRow {
  saleId: string
  folio: string
  saleDate: string
  status: keyof typeof labels
  type: "03"
  environment: "DESARROLLO"
  series: string | null
  number: string | null
  totalCents: number
  customer: string | null
}

const action: Partial<Record<DevelopmentDocumentRow["status"], string>> = {
  RESULTADO_INCIERTO: "Conciliar antes de cualquier nuevo intento.",
  ERROR_SOLICITUD: "Revisar la solicitud en el backend.",
  EXCEPCION: "Revisar el resultado en el backend.",
  RECHAZADO: "Revisar el rechazo antes de continuar.",
}

export default function BillingDevelopmentSection({ rows }: { rows?: readonly DevelopmentDocumentRow[] }) {
  return <section aria-labelledby="billing-development-title" className="rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h3 id="billing-development-title" className="font-semibold">Facturación electrónica · DESARROLLO</h3>
        <p className="mt-1 text-xs text-zinc-500">Comprobantes asociados a ventas del POS. Los resultados de DESARROLLO carecen de validez tributaria.</p>
      </div>
      <button type="button" disabled className="min-h-11 rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-500">
        Emitir boleta electrónica
      </button>
    </div>
    {rows === undefined ? <p role="status" className="mt-4 text-sm text-zinc-600">La consulta REAL de comprobantes sigue deshabilitada.</p>
      : rows.length === 0 ? <p role="status" className="mt-4 text-sm text-zinc-600">No hay comprobantes asociados en DESARROLLO.</p>
      : <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-xs">
          <caption className="sr-only">Comprobantes de DESARROLLO</caption>
          <thead className="border-y border-zinc-100 bg-zinc-50"><tr>
            {["Folio", "Cliente", "Tipo", "Serie y correlativo", "Total", "Estado", "Fecha de venta · Lima"]
              .map(label => <th key={label} scope="col" className="p-3">{label}</th>)}
          </tr></thead>
          <tbody className="divide-y divide-zinc-100">{rows.filter(row => row.environment === "DESARROLLO").map(row => <tr key={row.saleId}>
            <th scope="row" className="p-3">{row.folio}</th>
            <td className="p-3">{row.customer ?? "Sin dato asociado"}</td>
            <td className="p-3">Boleta ({row.type})</td>
            <td className="p-3">{row.series && row.number ? `${row.series}-${row.number}` : "—"}</td>
            <td className="p-3">{formatSalesMoney(row.totalCents)}</td>
            <td className="p-3">{labels[row.status]}{action[row.status] && <p className="mt-1 text-zinc-500">{action[row.status]}</p>}</td>
            <td className="p-3">{formatSalesDateTime(row.saleDate)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </section>
}
