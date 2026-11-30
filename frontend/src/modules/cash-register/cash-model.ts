export type CashShiftStatus = "ABIERTA" | "CERRADA"

export type MovementType =
  | "INGRESO_MANUAL"
  | "EGRESO_MANUAL"
  | "VENTA_EFECTIVO"
  | "VENTA_YAPE_PLIN"
  | "VENTA_TARJETA"
  | "DEVOLUCION_EFECTIVO"

export type PaymentMethodKind = "EFECTIVO" | "YAPE" | "PLIN" | "TARJETA" | "TRANSFERENCIA"

export interface DenominationCount {
  b200: number
  b100: number
  b50: number
  b20: number
  b10: number
  c5: number
  c2: number
  c1: number
  c050: number
  c020: number
  c010: number
}

export interface CashMovement {
  id: string
  shiftId: string
  type: MovementType
  paymentMethod: PaymentMethodKind
  referenceCode?: string // ej: Operación Yape 839201 o Voucher Izipay 004821
  amount: number
  category: string
  description: string
  performedBy: string
  createdAt: string
}

export interface ShiftClosingReconciliation {
  countedCash: number
  expectedCash: number
  cashDifference: number
  confirmedYape: number
  expectedYape: number
  confirmedCard: number
  expectedCard: number
  totalRevenue: number
}

export interface CashShift {
  id: string
  shiftNumber: string // ej: TRN-20261130-01
  cashierName: string
  cashierEmail: string
  status: CashShiftStatus
  openedAt: string
  initialAmount: number
  closedAt?: string
  expectedAmount?: number
  countedAmount?: number
  difference?: number
  reconciliation?: ShiftClosingReconciliation
  denominations?: DenominationCount
  notes?: string
}

export const MOVEMENT_META: Record<
  MovementType,
  { label: string; badgeClass: string; isPositive: boolean; iconType: "cash" | "yape" | "card" }
> = {
  INGRESO_MANUAL: {
    label: "Ingreso manual",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    isPositive: true,
    iconType: "cash",
  },
  VENTA_EFECTIVO: {
    label: "Venta Efectivo",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    isPositive: true,
    iconType: "cash",
  },
  VENTA_YAPE_PLIN: {
    label: "Venta Yape / Plin",
    badgeClass: "bg-purple-50 text-purple-700 border-purple-200",
    isPositive: true,
    iconType: "yape",
  },
  VENTA_TARJETA: {
    label: "Venta POS Tarjeta",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
    isPositive: true,
    iconType: "card",
  },
  EGRESO_MANUAL: {
    label: "Egreso / Retiro",
    badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
    isPositive: false,
    iconType: "cash",
  },
  DEVOLUCION_EFECTIVO: {
    label: "Devolución en efectivo",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
    isPositive: false,
    iconType: "cash",
  },
}

export function calculateDenominationsTotal(counts: DenominationCount): number {
  const sum =
    counts.b200 * 200 +
    counts.b100 * 100 +
    counts.b50 * 50 +
    counts.b20 * 20 +
    counts.b10 * 10 +
    counts.c5 * 5 +
    counts.c2 * 2 +
    counts.c1 * 1 +
    counts.c050 * 0.5 +
    counts.c020 * 0.2 +
    counts.c010 * 0.1

  return Math.round(sum * 100) / 100
}

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
}

export function formatDateTime(isoString: string): string {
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
