import { forwardRef } from "react"
import { formatSalesDateTime, formatSalesMoney } from "./sales-model"
import { INTERNAL_A4_NOTICE, type InternalSaleTicket } from "./sales-internal-ticket"
import "../billing/billing-print.css"

// Hoja A4 de una venta REAL ya verificada por prepareInternalSaleTicket. No es un comprobante SUNAT.
export const InternalSaleA4 = forwardRef<HTMLDivElement, { sale: InternalSaleTicket }>(function InternalSaleA4({ sale }, ref) {
  return <div ref={ref} data-internal-sale={sale.id}
    className="billing-a4-paper relative overflow-hidden rounded-xl border border-zinc-200 bg-white p-6 text-zinc-900 sm:p-10">
    <div className="billing-a4-header grid gap-5 text-xs">
      <div>
        <p className="text-lg font-bold">EagleGaming</p>
        <p className="mt-2 font-bold uppercase">{INTERNAL_A4_NOTICE}</p>
      </div>
      <dl className="billing-a4-data rounded-xl border border-zinc-300 p-4" aria-label="Datos de la venta">
        <dt>Folio</dt><dd className="font-bold">{sale.folio}</dd>
        <dt>Fecha · Lima</dt><dd>{formatSalesDateTime(sale.createdAt)}</dd>
        <dt>Cajero</dt><dd>{sale.cashierId}</dd>
        <dt>Pago</dt><dd>{sale.paymentMethod}</dd>
      </dl>
    </div>
    <div className="billing-a4-items mt-6 overflow-x-auto rounded-xl border border-zinc-200">
      <table className="w-full min-w-[560px] text-left text-xs">
        <caption className="sr-only">Productos de la venta {sale.folio}</caption>
        <thead className="bg-zinc-50"><tr>
          {["Cant.", "Producto", "Código", "P. unit.", "Importe"].map(name => <th key={name} scope="col" className="p-3">{name}</th>)}
        </tr></thead>
        <tbody className="divide-y divide-zinc-100">{sale.lines.map(line => <tr key={line.id}>
          <td className="p-3 tabular-nums">{line.quantity}</td>
          <td className="p-3">{line.catalogName ?? "—"}</td>
          <td className="p-3 break-all">{line.productId}</td>
          <td className="p-3 text-right tabular-nums">{formatSalesMoney(line.unitPriceCents)}</td>
          <td className="p-3 text-right tabular-nums">{formatSalesMoney(line.subtotalCents)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    {sale.lines.some(line => line.catalogName) && <p className="mt-2 text-[10px] text-zinc-500">Los nombres corresponden al catálogo actual.</p>}
    <dl className="billing-a4-data billing-a4-summary ml-auto mt-6 max-w-xs text-xs">
      {sale.tax && <>
        <dt>Base imponible</dt><dd className="text-right tabular-nums">{formatSalesMoney(sale.tax.baseCents)}</dd>
        <dt>IGV incluido (18 %)</dt><dd className="text-right tabular-nums">{formatSalesMoney(sale.tax.igvCents)}</dd>
      </>}
      <dt className="font-bold">Total</dt><dd className="text-right text-base font-bold tabular-nums">{formatSalesMoney(sale.totalCents)}</dd>
      {sale.cash && <>
        <dt>Efectivo recibido</dt><dd className="text-right tabular-nums">{formatSalesMoney(sale.amountPaidCents)}</dd>
        <dt>Vuelto</dt><dd className="text-right tabular-nums">{formatSalesMoney(sale.changeCents)}</dd>
      </>}
    </dl>
    <p className="mt-8 border-t border-zinc-200 pt-3 text-center text-[10px] uppercase text-zinc-500">{INTERNAL_A4_NOTICE}</p>
  </div>
})
