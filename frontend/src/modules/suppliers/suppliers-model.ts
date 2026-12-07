export type SupplierStatus = "ACTIVO" | "INACTIVO" | "EN_REVISION"
export type PaymentTerms = "CONTADO" | "CREDITO_15" | "CREDITO_30" | "CREDITO_60"

export interface Supplier {
  id: string
  ruc: string
  legalName: string
  tradeName: string
  categories: string[]
  contactPerson: string
  contactPhone: string
  contactEmail: string
  address: string
  city: string
  paymentTerms: PaymentTerms
  creditLimitSoles: number
  balanceUsedSoles: number
  status: SupplierStatus
  notes?: string
  createdAt: string
  updatedAt: string
}

export const PAYMENT_TERMS_LABELS: Record<PaymentTerms, string> = {
  CONTADO: "Contado inmediato",
  CREDITO_15: "Crédito a 15 días",
  CREDITO_30: "Crédito a 30 días",
  CREDITO_60: "Crédito a 60 días",
}

export const SUPPLIER_STATUS_LABELS: Record<SupplierStatus, { label: string; badgeClass: string }> = {
  ACTIVO: { label: "Activo", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  INACTIVO: { label: "Inactivo", badgeClass: "bg-zinc-100 text-zinc-600 border-zinc-200" },
  EN_REVISION: { label: "En evaluación", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
}

export const HARDWARE_CATEGORIES = [
  "Monitores",
  "Procesadores",
  "Tarjetas gráficas",
  "Memorias RAM",
  "Almacenamiento",
  "Periféricos",
  "Fuentes y Gabinetes",
  "Sillas Gaming",
  "Audio y Streaming",
] as const

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
}

export function validateRuc(ruc: string): { valid: boolean; error?: string } {
  const clean = ruc.trim()
  if (!/^\d{11}$/.test(clean)) {
    return { valid: false, error: "El RUC debe tener exactamente 11 dígitos numéricos." }
  }
  if (!clean.startsWith("10") && !clean.startsWith("20")) {
    return { valid: false, error: "El RUC en Perú debe iniciar con 10 o 20." }
  }
  return { valid: true }
}
