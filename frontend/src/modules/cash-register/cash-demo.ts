import type { CashMovement, CashShift, DenominationCount, ShiftClosingReconciliation } from "./cash-model"

const ACTIVE_SHIFT_KEY = "eaglegaming-active-cash-shift-v1"
const MOVEMENTS_KEY = "eaglegaming-cash-movements-v1"
const HISTORY_KEY = "eaglegaming-cash-history-v1"

// Turno inicial por defecto para hoy
const DEFAULT_INITIAL_SHIFT: CashShift = {
  id: "shift-today-01",
  shiftNumber: `TRN-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-01`,
  cashierName: "Jordan Rojas",
  cashierEmail: "jordanpmrojasbazan@gmail.com",
  status: "ABIERTA",
  openedAt: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString(),
  initialAmount: 300.0,
  notes: "Apertura de turno matutino. Fondo de caja para cambio en billetes y monedas.",
}

// Movimientos de muestra con multicanal de pago
const DEFAULT_MOVEMENTS: CashMovement[] = [
  {
    id: "mov-001",
    shiftId: "shift-today-01",
    type: "VENTA_EFECTIVO",
    paymentMethod: "EFECTIVO",
    amount: 180.0,
    category: "Venta en tienda",
    description: "Boleta EB01-00249 · Mouse Gamer Óptico 8000 DPI",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 3.5 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "mov-002",
    shiftId: "shift-today-01",
    type: "VENTA_YAPE_PLIN",
    paymentMethod: "YAPE",
    referenceCode: "OP: 938210",
    amount: 320.0,
    category: "Venta Yape",
    description: "Boleta EB01-00250 · Teclado Mecánico RGB Switch Red",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 2.8 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "mov-003",
    shiftId: "shift-today-01",
    type: "EGRESO_MANUAL",
    paymentMethod: "EFECTIVO",
    amount: 25.0,
    category: "Servicio de Delivery",
    description: "Pago en efectivo a courier Shalom por despacho local",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 2.5 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "mov-004",
    shiftId: "shift-today-01",
    type: "VENTA_TARJETA",
    paymentMethod: "TARJETA",
    referenceCode: "VOUCHER: 004812",
    amount: 650.0,
    category: "Venta Tarjeta POS",
    description: "Factura EF01-00112 · Monitor Gaming TEROS 144Hz",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 1.8 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "mov-005",
    shiftId: "shift-today-01",
    type: "VENTA_YAPE_PLIN",
    paymentMethod: "PLIN",
    referenceCode: "OP: 119203",
    amount: 85.0,
    category: "Venta Plin",
    description: "Boleta EB01-00251 · Mouse Pad Gamer XXL Antideslizante",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 1 * 60 * 60 * 1000).toISOString(),
  },
  {
    id: "mov-006",
    shiftId: "shift-today-01",
    type: "INGRESO_MANUAL",
    paymentMethod: "EFECTIVO",
    amount: 100.0,
    category: "Fondo de Sencillo",
    description: "Ingreso de monedas y billetes chicos para dar vuelto",
    performedBy: "Jordan Rojas",
    createdAt: new Date(Date.now() - 40 * 60 * 1000).toISOString(),
  },
]

// Historial previo
const DEFAULT_HISTORY: CashShift[] = [
  {
    id: "shift-prev-02",
    shiftNumber: "TRN-20261129-01",
    cashierName: "Jordan Rojas",
    cashierEmail: "jordanpmrojasbazan@gmail.com",
    status: "CERRADA",
    openedAt: "2026-11-29T08:30:00Z",
    initialAmount: 300.0,
    closedAt: "2026-11-29T20:00:00Z",
    expectedAmount: 555.0,
    countedAmount: 555.0,
    difference: 0.0,
    notes: "Cierre de turno domingo. Efectivo cuadrado y Yape verificado con el teléfono.",
    reconciliation: {
      countedCash: 555.0,
      expectedCash: 555.0,
      cashDifference: 0.0,
      confirmedYape: 890.0,
      expectedYape: 890.0,
      confirmedCard: 1200.0,
      expectedCard: 1200.0,
      totalRevenue: 2645.0,
    },
  },
]

export function loadActiveShift(): CashShift | null {
  try {
    const raw = localStorage.getItem(ACTIVE_SHIFT_KEY)
    if (!raw) {
      localStorage.setItem(ACTIVE_SHIFT_KEY, JSON.stringify(DEFAULT_INITIAL_SHIFT))
      return DEFAULT_INITIAL_SHIFT
    }
    return JSON.parse(raw) as CashShift | null
  } catch {
    return DEFAULT_INITIAL_SHIFT
  }
}

export function saveActiveShift(shift: CashShift | null): void {
  try {
    if (!shift) {
      localStorage.removeItem(ACTIVE_SHIFT_KEY)
    } else {
      localStorage.setItem(ACTIVE_SHIFT_KEY, JSON.stringify(shift))
    }
  } catch {
    // Memoria
  }
}

export function loadMovements(): CashMovement[] {
  try {
    const raw = localStorage.getItem(MOVEMENTS_KEY)
    if (!raw) {
      localStorage.setItem(MOVEMENTS_KEY, JSON.stringify(DEFAULT_MOVEMENTS))
      return DEFAULT_MOVEMENTS
    }
    return JSON.parse(raw) as CashMovement[]
  } catch {
    return DEFAULT_MOVEMENTS
  }
}

export function saveMovements(movements: CashMovement[]): void {
  try {
    localStorage.setItem(MOVEMENTS_KEY, JSON.stringify(movements))
  } catch {
    // Memoria
  }
}

export function loadShiftHistory(): CashShift[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY)
    if (!raw) {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(DEFAULT_HISTORY))
      return DEFAULT_HISTORY
    }
    return JSON.parse(raw) as CashShift[]
  } catch {
    return DEFAULT_HISTORY
  }
}

export function saveShiftHistory(history: CashShift[]): void {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(history))
  } catch {
    // Memoria
  }
}

export function openNewShift(
  cashierName: string,
  cashierEmail: string,
  initialAmount: number,
  notes?: string,
): CashShift {
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "")
  const newShift: CashShift = {
    id: `shift-${Date.now()}`,
    shiftNumber: `TRN-${dateStr}-${Math.floor(10 + Math.random() * 90)}`,
    cashierName,
    cashierEmail,
    status: "ABIERTA",
    openedAt: new Date().toISOString(),
    initialAmount,
    notes,
  }
  saveActiveShift(newShift)
  return newShift
}

export function addCashMovement(
  movement: Omit<CashMovement, "id" | "createdAt">,
): CashMovement {
  const newMov: CashMovement = {
    ...movement,
    id: `mov-${Date.now().toString().slice(-4)}`,
    createdAt: new Date().toISOString(),
  }
  const current = loadMovements()
  const updated = [newMov, ...current]
  saveMovements(updated)
  return newMov
}

export function closeShift(
  activeShift: CashShift,
  reconciliation: ShiftClosingReconciliation,
  denominations?: DenominationCount,
  notes?: string,
): CashShift {
  const closedShift: CashShift = {
    ...activeShift,
    status: "CERRADA",
    closedAt: new Date().toISOString(),
    expectedAmount: reconciliation.expectedCash,
    countedAmount: reconciliation.countedCash,
    difference: reconciliation.cashDifference,
    reconciliation,
    denominations,
    notes: notes?.trim() || activeShift.notes,
  }

  // Guardar en historial
  const history = loadShiftHistory()
  saveShiftHistory([closedShift, ...history])

  // Limpiar turno activo
  saveActiveShift(null)

  return closedShift
}
