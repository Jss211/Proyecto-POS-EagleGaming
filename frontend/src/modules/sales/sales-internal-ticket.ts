import type { RealSaleDetail } from "./sales-records"

export const INTERNAL_TICKET_NOTICE = "TICKET INTERNO - NO ES COMPROBANTE DE PAGO TRIBUTARIO"
export const INTERNAL_A4_NOTICE = "COMPROBANTE INTERNO - NO ES COMPROBANTE DE PAGO TRIBUTARIO NI SE ENVÍA A SUNAT"
const cents = (value: number) => Number.isSafeInteger(value) && value >= 0 && value <= 9_999_999_999
const supportedMethods = ["EFECTIVO", "TARJETA", "YAPE", "PLIN", "MIXTO"]

export function prepareInternalSaleTicket(sale: RealSaleDetail | null | undefined) {
  if (!sale || sale.status !== "COMPLETADA" || !sale.id.trim() || !sale.folio.trim() || !sale.cashierId.trim()
      || !sale.createdAt.endsWith("Z") || !Number.isFinite(Date.parse(sale.createdAt))
      || !supportedMethods.includes(sale.paymentMethod) || !cents(sale.totalCents)
      || sale.subtotalCents !== sale.totalCents || !sale.lines.length) return null
  const ids = new Set<string>()
  let subtotal = 0
  for (const line of sale.lines) {
    if (!line.id.trim() || !line.productId.trim() || ids.has(line.id)
        || !Number.isSafeInteger(line.quantity) || line.quantity < 1 || line.quantity > 999_999_999
        || !cents(line.unitPriceCents) || !cents(line.subtotalCents)
        || line.quantity * line.unitPriceCents !== line.subtotalCents) return null
    subtotal += line.subtotalCents
    ids.add(line.id)
  }
  if (subtotal !== sale.totalCents) return null
  const cash = sale.paymentMethod === "EFECTIVO"
  if (cash && (!cents(sale.amountPaidCents) || !cents(sale.changeCents)
      || sale.amountPaidCents - sale.totalCents !== sale.changeCents)) return null
  const tax = sale.tax
  return {
    ...sale,
    cash,
    tax: tax?.inclusive && tax.rateBasisPoints === 1800 && cents(tax.baseCents)
      && cents(tax.igvCents) && tax.baseCents + tax.igvCents === sale.totalCents ? tax : null,
  }
}

export type InternalSaleTicket = NonNullable<ReturnType<typeof prepareInternalSaleTicket>>
