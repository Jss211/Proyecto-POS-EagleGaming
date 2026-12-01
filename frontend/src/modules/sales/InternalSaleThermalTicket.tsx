import { forwardRef } from "react"
import { ThermalTicketPaper, TicketRow } from "../billing/ThermalTicketLayout"
import { formatSalesDateTime, formatSalesMoney } from "./sales-model"
import { INTERNAL_TICKET_NOTICE, type InternalSaleTicket } from "./sales-internal-ticket"
import "../billing/billing-print.css"

export const InternalSaleThermalTicket = forwardRef<HTMLDivElement, { ticket: InternalSaleTicket }>(
  function InternalSaleThermalTicket({ ticket }, ref) {
    return <ThermalTicketPaper ref={ref} header={<>
      <p className="font-bold">EagleGaming</p>
      <p className="mt-2 font-bold">{INTERNAL_TICKET_NOTICE}</p>
    </>}>
      <section className="billing-ticket-section billing-ticket-block">
        <p className="billing-ticket-emphasis text-center font-bold">{ticket.folio}</p>
        <dl className="billing-ticket-details">
          <TicketRow label="FECHA · LIMA">{formatSalesDateTime(ticket.createdAt)}</TicketRow>
          <TicketRow label="CAJERO">{ticket.cashierId}</TicketRow>
          <TicketRow label="PAGO">{ticket.paymentMethod}</TicketRow>
        </dl>
      </section>
      <section className="billing-ticket-section">
        <h4 className="billing-ticket-products-heading font-bold">PRODUCTOS</h4>
        {ticket.lines.some(line => line.catalogName) && <p>Los nombres corresponden al catálogo actual.</p>}
        <ul>{ticket.lines.map(line => <li key={line.id} className="billing-ticket-block billing-ticket-item">
          {line.catalogName && <p className="font-semibold">{line.catalogName}</p>}
          <p>{line.productId}</p>
          <dl>
            <TicketRow label="CANTIDAD" numeric>{line.quantity}</TicketRow>
            <TicketRow label="PRECIO UNIT." numeric>{formatSalesMoney(line.unitPriceCents)}</TicketRow>
            <TicketRow label="IMPORTE" numeric>{formatSalesMoney(line.subtotalCents)}</TicketRow>
          </dl>
        </li>)}</ul>
      </section>
      <dl className="billing-ticket-section billing-ticket-block">
        {ticket.tax && <>
          <TicketRow label="BASE IMPONIBLE" numeric>{formatSalesMoney(ticket.tax.baseCents)}</TicketRow>
          <TicketRow label="IGV INCLUIDO (18 %)" numeric>{formatSalesMoney(ticket.tax.igvCents)}</TicketRow>
        </>}
        <TicketRow label="TOTAL" emphasis numeric>{formatSalesMoney(ticket.totalCents)}</TicketRow>
        {ticket.cash && <>
          <TicketRow label="EFECTIVO RECIBIDO" numeric>{formatSalesMoney(ticket.amountPaidCents)}</TicketRow>
          <TicketRow label="VUELTO" numeric>{formatSalesMoney(ticket.changeCents)}</TicketRow>
        </>}
      </dl>
    </ThermalTicketPaper>
  },
)
