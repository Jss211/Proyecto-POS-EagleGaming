export type PurchaseStatus = "RECIBIDA" | "PENDIENTE" | "EN_TRANSITO" | "ANULADA"
export type PurchaseDocType = "FACTURA" | "GUIA_REMISION" | "NOTA_INGRESO"
export type PurchasePaymentTerm = "CONTADO" | "CREDITO_15" | "CREDITO_30" | "CREDITO_60"

export interface PurchaseItem {
  id: string
  productId?: string
  name: string
  barcode?: string
  quantity: number
  unitCost: number
  subtotal: number
}

export interface PurchaseOrder {
  id: string
  code: string // ej: OC-2026-0045
  supplierId: string
  supplierName: string
  supplierRuc: string
  invoiceNumber: string // ej: F001-001245
  docType: PurchaseDocType
  status: PurchaseStatus
  paymentTerm: PurchasePaymentTerm
  items: PurchaseItem[]
  subtotal: number
  igv: number
  total: number
  orderedAt: string
  receivedAt?: string
  notes?: string
}

export const PURCHASE_STATUS_META: Record<
  PurchaseStatus,
  { label: string; badgeClass: string }
> = {
  RECIBIDA: {
    label: "Recibida en almacén",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  EN_TRANSITO: {
    label: "En tránsito / Despachada",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  PENDIENTE: {
    label: "Pendiente de entrega",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
  ANULADA: {
    label: "Anulada",
    badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200",
  },
}

export const PURCHASE_DOC_LABELS: Record<PurchaseDocType, string> = {
  FACTURA: "Factura electrónica",
  GUIA_REMISION: "Guía de remisión",
  NOTA_INGRESO: "Nota de ingreso interno",
}

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
}

export function formatDate(isoString: string): string {
  return new Intl.DateTimeFormat("es-PE", {
    timeZone: "America/Lima",
    dateStyle: "short",
    timeStyle: "short",
  }).format(new Date(isoString))
}
