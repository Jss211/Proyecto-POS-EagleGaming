import type { WarrantyClaim } from "./warranties-model"

const STORAGE_KEY = "eaglegaming-warranties-store-v1"

export const INITIAL_WARRANTIES: WarrantyClaim[] = [
  {
    id: "claim-001",
    ticketCode: "GAR-2026-0041",
    customerName: "Carlos Mendoza Silva",
    customerPhone: "987654321",
    customerDoc: "72819203",
    productName: "Tarjeta de video GeForce RTX 4060 8GB Dual Fan",
    productSerial: "SN-RTX4060-98214",
    purchaseInvoice: "EB01-001920",
    purchaseDate: "2026-08-15",
    issueDescription: "Artefactos y líneas verdes en pantalla al jugar tras 10 minutos de uso intensivo.",
    conditionNotes: "Empaque original completo, sin signos de golpes ni sulfatación.",
    status: "DERIVADO_MARCA",
    brandCenter: "CAS Asus Perú - San Isidro",
    createdAt: "2026-11-20T11:00:00Z",
    updatedAt: "2026-11-25T16:30:00Z",
  },
  {
    id: "claim-002",
    ticketCode: "GAR-2026-0042",
    customerName: "Valeria Rios Paredes",
    customerPhone: "912345678",
    customerDoc: "48291039",
    productName: "Teclado mecánico RGB Switch Red Gamer",
    productSerial: "SN-KB-RED-44019",
    purchaseInvoice: "EB01-002104",
    purchaseDate: "2026-10-02",
    issueDescription: "La tecla espaciadora y la tecla 'D' no registran pulsación periódicamente.",
    conditionNotes: "Sellos de garantía intactos. Leve desgaste estético normal en teclas WASD.",
    status: "EN_REVISION",
    createdAt: "2026-11-28T14:20:00Z",
    updatedAt: "2026-11-29T10:00:00Z",
  },
  {
    id: "claim-003",
    ticketCode: "GAR-2026-0043",
    customerName: "Diego Fernando Huamán",
    customerPhone: "945123987",
    customerDoc: "71029384",
    productName: "Fuente de poder 750W 80 Plus Gold Modular",
    productSerial: "SN-PSU-750G-11029",
    purchaseInvoice: "EF01-000840",
    purchaseDate: "2026-09-10",
    issueDescription: "La PC se apaga repentinamente al entrar en carga alta de GPU.",
    conditionNotes: "Con todos sus cables modulares, caja original y precinto de seguridad OK.",
    status: "APROBADO_CAMBIO",
    resolution: "CAMBIO_NUEVO",
    createdAt: "2026-11-15T09:30:00Z",
    updatedAt: "2026-11-27T18:00:00Z",
  },
  {
    id: "claim-004",
    ticketCode: "GAR-2026-0044",
    customerName: "Renzo Morales Castro",
    customerPhone: "978112233",
    customerDoc: "45091823",
    productName: "Monitor gaming TEROS TE-2417S 23.8\" 144Hz IPS",
    productSerial: "SN-TEROS-144-8849",
    purchaseInvoice: "EB01-002241",
    purchaseDate: "2026-11-05",
    issueDescription: "Pantalla muestra línea vertical brillante roja fija en el lado derecho.",
    conditionNotes: "Sin golpes externos, panel sin rayaduras visibles.",
    status: "INGRESADO",
    createdAt: "2026-11-30T10:15:00Z",
    updatedAt: "2026-11-30T10:15:00Z",
  },
]

export function loadWarrantiesStore(): WarrantyClaim[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_WARRANTIES))
      return INITIAL_WARRANTIES
    }
    return JSON.parse(raw) as WarrantyClaim[]
  } catch {
    return INITIAL_WARRANTIES
  }
}

export function saveWarrantiesStore(claims: WarrantyClaim[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(claims))
  } catch {
    // Memoria
  }
}
