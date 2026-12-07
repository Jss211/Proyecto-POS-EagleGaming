import type { PurchaseOrder } from "./purchases-model"

const STORAGE_KEY = "eaglegaming-purchases-store-v1"

export const INITIAL_PURCHASES: PurchaseOrder[] = [
  {
    id: "po-001",
    code: "OC-2026-0042",
    supplierId: "sup-001",
    supplierName: "Deltron",
    supplierRuc: "20212331377",
    invoiceNumber: "F001-008921",
    docType: "FACTURA",
    status: "RECIBIDA",
    paymentTerm: "CREDITO_30",
    items: [
      {
        id: "item-1",
        productId: "prod-teros",
        name: "Monitor gaming TEROS TE-2417S 23.8\" 144Hz IPS",
        barcode: "0782752508286",
        quantity: 10,
        unitCost: 340.0,
        subtotal: 3400.0,
      },
      {
        id: "item-2",
        name: "Placa Madre ASUS Prime B550M-A WiFi",
        barcode: "4718017835123",
        quantity: 5,
        unitCost: 410.0,
        subtotal: 2050.0,
      },
    ],
    subtotal: 4618.64,
    igv: 831.36,
    total: 5450.0,
    orderedAt: "2026-11-20T10:30:00Z",
    receivedAt: "2026-11-22T15:00:00Z",
    notes: "Ingreso verificado en almacén central. Productos registrados con número de serie.",
  },
  {
    id: "po-002",
    code: "OC-2026-0043",
    supplierId: "sup-002",
    supplierName: "Ingram Micro",
    supplierRuc: "20456123981",
    invoiceNumber: "F004-001245",
    docType: "FACTURA",
    status: "RECIBIDA",
    paymentTerm: "CREDITO_30",
    items: [
      {
        id: "item-3",
        productId: "prod-gpu",
        name: "Tarjeta de video GeForce RTX 4060 8GB Dual Fan",
        quantity: 4,
        unitCost: 1490.0,
        subtotal: 5960.0,
      },
      {
        id: "item-4",
        name: "Memoria RAM Kingston Fury Beast 16GB DDR4 3200MHz",
        quantity: 12,
        unitCost: 135.0,
        subtotal: 1620.0,
      },
    ],
    subtotal: 6423.73,
    igv: 1156.27,
    total: 7580.0,
    orderedAt: "2026-11-24T09:15:00Z",
    receivedAt: "2026-11-25T11:45:00Z",
    notes: "Garantía de 3 años directo con fabricante.",
  },
  {
    id: "po-003",
    code: "OC-2026-0044",
    supplierId: "sup-004",
    supplierName: "Máxima Internacional",
    supplierRuc: "20501928371",
    invoiceNumber: "F002-005112",
    docType: "FACTURA",
    status: "EN_TRANSITO",
    paymentTerm: "CONTADO",
    items: [
      {
        id: "item-5",
        name: "Teclado mecánico RGB Switch Red Gamer",
        quantity: 15,
        unitCost: 165.0,
        subtotal: 2475.0,
      },
      {
        id: "item-6",
        name: "Mouse gamer óptico 8000 DPI con pesas",
        quantity: 20,
        unitCost: 75.0,
        subtotal: 1500.0,
      },
    ],
    subtotal: 3368.64,
    igv: 606.36,
    total: 3975.0,
    orderedAt: "2026-11-28T14:00:00Z",
    notes: "En despacho por transporte Shalom. Llegada estimada mañana por la mañana.",
  },
  {
    id: "po-004",
    code: "OC-2026-0045",
    supplierId: "sup-003",
    supplierName: "Tech Data / TD Synnex",
    supplierRuc: "20381928472",
    invoiceNumber: "F010-003940",
    docType: "FACTURA",
    status: "PENDIENTE",
    paymentTerm: "CREDITO_15",
    items: [
      {
        id: "item-7",
        name: "Headset gamer USB 7.1 Surround con micrófono cancelador",
        quantity: 10,
        unitCost: 120.0,
        subtotal: 1200.0,
      },
    ],
    subtotal: 1016.95,
    igv: 183.05,
    total: 1200.0,
    orderedAt: "2026-11-29T16:30:00Z",
    notes: "Esperando confirmación de stock en almacén de San Isidro.",
  },
]

export function loadPurchasesStore(): PurchaseOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_PURCHASES))
      return INITIAL_PURCHASES
    }
    return JSON.parse(raw) as PurchaseOrder[]
  } catch {
    return INITIAL_PURCHASES
  }
}

export function savePurchasesStore(purchases: PurchaseOrder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(purchases))
  } catch {
    // Memoria
  }
}
