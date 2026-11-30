export type ServiceStatus =
  | "POR_REVISAR"
  | "EN_DIAGNOSTICO"
  | "ESPERANDO_REPUESTO"
  | "EN_REPARACION"
  | "LISTO_ENTREGA"
  | "ENTREGADO"

export type DeviceType =
  | "PC_GAMER"
  | "LAPTOP"
  | "CONSOLA"
  | "COMPONENTE"
  | "PERIFERICO"

export interface TechOrder {
  id: string
  code: string // ej: ST-2026-0105
  customerName: string
  customerPhone: string
  customerDoc?: string
  deviceType: DeviceType
  brandModel: string // ej: PC Custom Ryzen 7 5700X + RTX 3070
  serialNumber?: string
  accessories: string // cables, antenas, estuche
  customerIssue: string // lo que pide o reporta el cliente
  techDiagnosis?: string // lo que determina el técnico
  costEstimate: number
  advancePayment: number
  assignedTechnician: string
  status: ServiceStatus
  createdAt: string
  updatedAt: string
  deliveredAt?: string
}

export const SERVICE_STATUS_META: Record<
  ServiceStatus,
  { label: string; badgeClass: string; columnColor: string }
> = {
  POR_REVISAR: {
    label: "Por revisar",
    badgeClass: "bg-zinc-100 text-zinc-700 border-zinc-200",
    columnColor: "border-zinc-300",
  },
  EN_DIAGNOSTICO: {
    label: "En diagnóstico",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    columnColor: "border-blue-400",
  },
  ESPERANDO_REPUESTO: {
    label: "Esperando repuesto",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    columnColor: "border-amber-400",
  },
  EN_REPARACION: {
    label: "En reparación / ensamble",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    columnColor: "border-purple-400",
  },
  LISTO_ENTREGA: {
    label: "Listo para entrega",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    columnColor: "border-emerald-400",
  },
  ENTREGADO: {
    label: "Entregado a cliente",
    badgeClass: "bg-zinc-100 text-zinc-500 border-zinc-200",
    columnColor: "border-zinc-200",
  },
}

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  PC_GAMER: "PC Gamer / Ensamble",
  LAPTOP: "Laptop Gaming",
  CONSOLA: "Consola de Videojuegos",
  COMPONENTE: "Componente (Placa/GPU/Fuente)",
  PERIFERICO: "Periférico (Teclado/Mouse/Audio)",
}

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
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
