import type { CompanyDetails } from "@/lib/company"
import { useRef, useState } from "react"
import { useBrowserTicketPrint } from "../billing/useBrowserTicketPrint"
import { useBrowserA4Print } from "../billing/useBrowserA4Print"
import SalesDialog from "./SalesDialog"
import { CartTotals } from "./SalesCart"
import { formatSalesDateTime, formatSalesMoney } from "./sales-model"
import { quoteStatus, type DemoQuote, type DemoSale, type RealSaleDetail, type RecordLine } from "./sales-records"
import { prepareInternalSaleTicket } from "./sales-internal-ticket"
import { InternalSaleThermalTicket } from "./InternalSaleThermalTicket"
import { InternalSaleA4 } from "./InternalSaleA4"

export function SalesRecordLines({ lines }: { lines: RecordLine[] }) {
  return <ul className="divide-y divide-zinc-100">{lines.map(line => <li key={line.productId} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm"><div className="min-w-0"><p className="break-words font-medium">{line.name}</p><p className="mt-1 text-xs text-zinc-500">{line.sku} · {line.quantity} × {formatSalesMoney(line.unitPriceCents)}</p></div><p className="font-semibold tabular-nums">{formatSalesMoney(line.quantity * line.unitPriceCents)}</p></li>)}</ul>
}

export default function SalesRecordDetail({ record, onClose, company }: { company?: CompanyDetails; record: DemoSale | DemoQuote; onClose: () => void }) {
  const isSale = "paymentMethod" in record
  return <SalesDialog title={record.number} onClose={onClose} footer={<button type="button" onClick={onClose} className="sales-button sales-button-secondary">Cerrar detalle</button>}>
    <p className="rounded-xl bg-rose-50 p-3 text-xs leading-6 text-[#cf1045]">{isSale ? "Venta de demostración registrada localmente. No es una transacción real ni un comprobante fiscal." : "Cotización de demostración. No reserva stock ni registra una venta."}</p>
    {!isSale && company && (
      <div className="mt-4 break-words text-xs leading-5 text-zinc-600">
        <p className="font-semibold">{company.tradeName}</p>
        <p>{company.businessName}</p>
        <p>RUC DEMO {company.ruc}</p>
        <p>{company.address}</p>
        {company.phone.trim() && <p>Tel. {company.phone}</p>}
        <p>{company.ticketFooter}</p>
      </div>
    )}
    <dl className="my-5 grid gap-4 text-sm sm:grid-cols-2"><div><dt className="text-xs text-zinc-500">Creación · Lima</dt><dd className="mt-1">{formatSalesDateTime(record.createdAt)}</dd></div><div><dt className="text-xs text-zinc-500">Cliente de demostración</dt><dd className="mt-1 break-words">{record.client}</dd></div><div><dt className="text-xs text-zinc-500">Estado</dt><dd className="mt-1">{isSale ? record.status : quoteStatus(record)}</dd></div>{isSale ? <div><dt className="text-xs text-zinc-500">Método de pago DEMO</dt><dd className="mt-1">{record.paymentMethod}</dd></div> : <><div><dt className="text-xs text-zinc-500">Vencimiento · Lima</dt><dd className="mt-1">{record.expiresOn}</dd></div><div><dt className="text-xs text-zinc-500">Última edición</dt><dd className="mt-1">{formatSalesDateTime(record.updatedAt)}</dd></div></>}</dl>
    <h4 className="text-sm font-semibold">Productos y precios guardados</h4><SalesRecordLines lines={record.lines} /><div className="mt-4"><CartTotals summary={record} /></div>
    {isSale && record.paymentMethod === "Efectivo" && <dl className="mt-5 space-y-3 rounded-xl bg-zinc-50 p-4 text-sm"><div className="flex justify-between gap-2"><dt>Monto recibido DEMO</dt><dd className="font-semibold">{formatSalesMoney(record.receivedCents ?? 0)}</dd></div><div className="flex justify-between gap-2"><dt>Vuelto DEMO</dt><dd className="font-semibold">{formatSalesMoney(record.changeCents ?? 0)}</dd></div></dl>}
    {!isSale && <><h4 className="mt-5 text-sm font-semibold">Observaciones de demostración</h4><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-zinc-500">{record.notes || "Sin observaciones."}</p></>}
    <p className="mt-4 break-all text-[11px] text-zinc-400">Identificador local: {record.id}</p>
  </SalesDialog>
}

export function RealSalesRecordDetail({ sale, onClose }: { sale: RealSaleDetail; onClose: () => void }) {
  const ticket = prepareInternalSaleTicket(sale)
  const paper = useRef<HTMLDivElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const printJob = useBrowserTicketPrint(sale.id)
  const a4Print = useBrowserA4Print(sale.id)
  const [printOpened, setPrintOpened] = useState(false)
  const printing = printJob.busy || a4Print.busy
  return <SalesDialog demo={false} title={sale.folio} onClose={onClose} footer={<>
    {ticket && <button type="button" className="sales-button sales-button-primary" disabled={printing}
      onClick={() => { void printJob.print(paper.current).then(opened => { if (opened) setPrintOpened(true) }) }}>
      {printJob.busy ? "Preparando impresión…" : printOpened ? "Reimprimir ticket interno" : "Imprimir ticket interno"}
    </button>}
    {ticket && <button type="button" className="sales-button sales-button-secondary" disabled={printing}
      onClick={() => a4Print.print(sheet.current)}>
      {a4Print.busy ? "Cuadro de impresión abierto…" : "Imprimir A4 interno"}
    </button>}
    <button type="button" className="sales-button sales-button-secondary" onClick={onClose}>Cerrar detalle</button>
  </>}>
    <dl className="mb-5 grid gap-3 text-sm sm:grid-cols-2">
      <div><dt className="text-zinc-500">Fecha y hora · Lima</dt><dd>{formatSalesDateTime(sale.createdAt)}</dd></div>
      <div><dt className="text-zinc-500">Cajero</dt><dd className="break-all">{sale.cashierId}</dd></div>
      <div><dt className="text-zinc-500">Estado</dt><dd>{sale.status}</dd></div>
      <div><dt className="text-zinc-500">Método de pago</dt><dd>{sale.paymentMethod}</dd></div>
    </dl>
    {ticket ? <details className="mt-5 rounded-xl border border-zinc-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Vista previa del ticket interno · 80 mm</summary>
      <div className="mx-auto mt-3 w-[80mm] max-w-full"><InternalSaleThermalTicket ref={paper} ticket={ticket} /></div>
    </details> : <p className="mt-4 text-xs text-zinc-500">El ticket requiere una venta completada con datos consistentes.</p>}
    {ticket && <details className="mt-3 rounded-xl border border-zinc-200 p-3">
      <summary className="cursor-pointer text-sm font-semibold">Vista previa del comprobante interno · A4</summary>
      <div className="mt-3 overflow-x-auto"><InternalSaleA4 ref={sheet} sale={ticket} /></div>
    </details>}
    {printJob.notice && <p role="status" className="mt-3 text-xs text-zinc-600">{printJob.notice}</p>}
    {a4Print.notice && <p role="status" className="mt-3 text-xs text-zinc-600">{a4Print.notice}</p>}
    <h4 className="text-sm font-semibold">Productos vendidos</h4>
    {sale.lines.length === 0 && <p className="text-sm text-zinc-500">No hay líneas guardadas para esta venta.</p>}
    <ul className="divide-y divide-zinc-100">{sale.lines.map(line => <li key={line.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
      <div><strong>{line.catalogName || line.productId}</strong><p className="break-all text-xs text-zinc-500">
        {line.catalogName && `${line.productId} · `}{line.quantity} × {formatSalesMoney(line.unitPriceCents)}
      </p></div><span>{formatSalesMoney(line.subtotalCents)}</span>
    </li>)}</ul>
    {sale.lines.some(line => line.catalogName) && <p className="text-xs text-zinc-500">Los nombres provienen del catálogo actual.</p>}
    <dl className="mt-4 grid gap-2 rounded-xl bg-zinc-50 p-4 text-sm">
      <div><dt>Subtotal de líneas</dt><dd>{sale.subtotalCents === null ? "No disponible" : formatSalesMoney(sale.subtotalCents)}</dd></div>
      {sale.tax && <div><dt>Base imponible</dt><dd>{formatSalesMoney(sale.tax.baseCents)}</dd></div>}
      <div><dt>IGV incluido</dt><dd>{sale.tax ? formatSalesMoney(sale.tax.igvCents) : "Sin desglose fiscal confirmado"}</dd></div>
      <div><dt>Total</dt><dd>{formatSalesMoney(sale.totalCents)}</dd></div>
      {sale.paymentMethod === "EFECTIVO" && <>
        <div><dt>Efectivo recibido</dt><dd>{formatSalesMoney(sale.amountPaidCents)}</dd></div>
        <div><dt>Vuelto</dt><dd>{formatSalesMoney(sale.changeCents)}</dd></div>
      </>}
    </dl>
  </SalesDialog>
}
