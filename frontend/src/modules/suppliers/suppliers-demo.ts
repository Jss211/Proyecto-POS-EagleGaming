import type { Supplier } from "./suppliers-model"

const STORAGE_KEY = "eaglegaming-suppliers-store-v1"

export const INITIAL_SUPPLIERS: Supplier[] = [
  {
    id: "sup-001",
    ruc: "20212331377",
    legalName: "GRUPO DELTRON S.A.",
    tradeName: "Deltron",
    categories: ["Monitores", "Procesadores", "Tarjetas gráficas", "Periféricos"],
    contactPerson: "Carlos Mendoza Silva",
    contactPhone: "+51 984 123 456",
    contactEmail: "ventas.hardware@deltron.pe",
    address: "Av. Raúl Rebagliati 170, Urb. Santa Catalina",
    city: "La Victoria, Lima",
    paymentTerms: "CREDITO_30",
    creditLimitSoles: 50000,
    balanceUsedSoles: 14250,
    status: "ACTIVO",
    notes: "Distribuidor oficial de monitores TEROS, placas Asus y memorias Kingston.",
    createdAt: "2026-01-15T10:00:00Z",
    updatedAt: "2026-11-20T14:30:00Z",
  },
  {
    id: "sup-002",
    ruc: "20456123981",
    legalName: "INGRAM MICRO PERU S.A.C.",
    tradeName: "Ingram Micro",
    categories: ["Procesadores", "Tarjetas gráficas", "Almacenamiento"],
    contactPerson: "Mariana Rojas Prado",
    contactPhone: "+51 971 654 321",
    contactEmail: "corporativo@ingrammicro.pe",
    address: "Av. Los Frutales 419, Ate",
    city: "Lima",
    paymentTerms: "CREDITO_30",
    creditLimitSoles: 60000,
    balanceUsedSoles: 8900,
    status: "ACTIVO",
    notes: "Proveedor principal de procesadores Intel y GPUs serie RTX 4000.",
    createdAt: "2026-02-10T09:30:00Z",
    updatedAt: "2026-11-22T11:15:00Z",
  },
  {
    id: "sup-003",
    ruc: "20381928472",
    legalName: "TECH DATA DEL PERU S.A.",
    tradeName: "Tech Data / TD Synnex",
    categories: ["Periféricos", "Audio y Streaming"],
    contactPerson: "Renato Velásquez",
    contactPhone: "+51 992 881 772",
    contactEmail: "canales.peru@tdsynnex.com",
    address: "Av. República de Panamá 3535, San Isidro",
    city: "Lima",
    paymentTerms: "CREDITO_15",
    creditLimitSoles: 30000,
    balanceUsedSoles: 5400,
    status: "ACTIVO",
    notes: "Distribuidor mayorista de periféricos Logitech G y Razer.",
    createdAt: "2026-03-05T12:00:00Z",
    updatedAt: "2026-11-18T16:45:00Z",
  },
  {
    id: "sup-004",
    ruc: "20501928371",
    legalName: "MAXIMA INTERNACIONAL S.A.",
    tradeName: "Máxima Internacional",
    categories: ["Fuentes y Gabinetes", "Periféricos", "Monitores"],
    contactPerson: "Sofía Cáceres Torres",
    contactPhone: "+51 988 334 221",
    contactEmail: "pedidos@maximainternacional.com",
    address: "Jr. Lampa 1137, Cercado de Lima",
    city: "Lima",
    paymentTerms: "CONTADO",
    creditLimitSoles: 15000,
    balanceUsedSoles: 0,
    status: "ACTIVO",
    notes: "Importador de periféricos Redragon, gabinetes gamer y fuentes certificadas 80 Plus.",
    createdAt: "2026-04-12T15:20:00Z",
    updatedAt: "2026-11-25T10:00:00Z",
  },
  {
    id: "sup-005",
    ruc: "20601827491",
    legalName: "COMPUVISION PERU E.I.R.L.",
    tradeName: "Compuvision Import",
    categories: ["Sillas Gaming", "Fuentes y Gabinetes"],
    contactPerson: "Diego Morales Vega",
    contactPhone: "+51 945 221 109",
    contactEmail: "ventas@compuvision.pe",
    address: "Av. Garcilaso de la Vega 1250, C.C. CyberPlaza",
    city: "Lima",
    paymentTerms: "CONTADO",
    creditLimitSoles: 10000,
    balanceUsedSoles: 0,
    status: "EN_REVISION",
    notes: "Evaluando catálogo de sillas ergonómicas Cougar y Corsair.",
    createdAt: "2026-08-01T11:00:00Z",
    updatedAt: "2026-11-15T09:30:00Z",
  },
]

export function loadSuppliersStore(): Supplier[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_SUPPLIERS))
      return INITIAL_SUPPLIERS
    }
    return JSON.parse(raw) as Supplier[]
  } catch {
    return INITIAL_SUPPLIERS
  }
}

export function saveSuppliersStore(suppliers: Supplier[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(suppliers))
  } catch {
    // Memoria local
  }
}
