export type WarrantyStatus =
  | "INGRESADO"
  | "EN_REVISION"
  | "DERIVADO_MARCA"
  | "APROBADO_CAMBIO"
  | "RECHAZADO"

export type WarrantyResolution =
  | "CAMBIO_NUEVO"
  | "REPARADO"
  | "NOTA_CREDITO"
  | "RECHAZADO_MAL_USO"

export interface WarrantyClaim {
  id: string
  ticketCode: string // ej: GAR-2026-0041
  customerName: string
  customerPhone: string
  customerDoc: string
  productName: string
  productSerial: string // S/N único
  purchaseInvoice: string // Comprobante de origen
  purchaseDate: string
  issueDescription: string
  conditionNotes: string
  status: WarrantyStatus
  resolution?: WarrantyResolution
  brandCenter?: string
  createdAt: string
  updatedAt: string
}

export const WARRANTY_STATUS_META: Record<
  WarrantyStatus,
  { label: string; badgeClass: string; step: number }
> = {
  INGRESADO: {
    label: "Recepcionado en tienda",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    step: 1,
  },
  EN_REVISION: {
    label: "En diagnóstico técnico",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    step: 2,
  },
  DERIVADO_MARCA: {
    label: "En trámite con marca/RMA",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    step: 3,
  },
  APROBADO_CAMBIO: {
    label: "Garantía aprobada (Listo)",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    step: 4,
  },
  RECHAZADO: {
    label: "Garantía rechazada",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    step: 0,
  },
}

export const RESOLUTION_LABELS: Record<WarrantyResolution, string> = {
  CAMBIO_NUEVO: "Reemplazo por producto nuevo en caja",
  REPARADO: "Equipo reparado por fabricante",
  NOTA_CREDITO: "Emisión de Nota de Crédito / Saldo a favor",
  RECHAZADO_MAL_USO: "Rechazado por daño físico, humedad o sobretensión",
}

export function formatDate(isoString: string): string {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      timeZone: "America/Lima",
      dateStyle: "short",
      timeStyle: "short",
    }).format(new Date(isoString))
  } catch {
    return isoString
  }
}
