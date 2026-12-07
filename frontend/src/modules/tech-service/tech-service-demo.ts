import type { TechOrder } from "./tech-service-model"

const STORAGE_KEY = "eaglegaming-tech-orders-store-v1"

export const INITIAL_TECH_ORDERS: TechOrder[] = [
  {
    id: "tech-001",
    code: "ST-2026-0101",
    customerName: "Giancarlo Vásquez",
    customerPhone: "987112244",
    customerDoc: "71283910",
    deviceType: "PC_GAMER",
    brandModel: "PC Custom Gamer Ryzen 7 5700X + RTX 3070ti",
    serialNumber: "PCG-VASQ-2026",
    accessories: "Gabinete con cable de poder, sin periféricos",
    customerIssue: "Mantenimiento preventivo completo, cambio de pasta térmica Arctic MX-4 y limpieza profunda de radiador de refrigeración líquida.",
    techDiagnosis: "Pasta térmica reseca. Temperaturas en reposo de 68°C. Ventiladores delanteros llenos de polvo.",
    costEstimate: 120.0,
    advancePayment: 50.0,
    assignedTechnician: "Jordan Rojas",
    status: "EN_REPARACION",
    createdAt: "2026-11-28T10:30:00Z",
    updatedAt: "2026-11-29T16:00:00Z",
  },
  {
    id: "tech-002",
    code: "ST-2026-0102",
    customerName: "Luciana Farfán Soto",
    customerPhone: "956334411",
    customerDoc: "46102938",
    deviceType: "LAPTOP",
    brandModel: "Laptop ASUS TUF Gaming F15 Core i7 12va RTX 3050",
    serialNumber: "SN-ASUS-TUF-9921",
    accessories: "Cargador original ASUS 180W en mochila",
    customerIssue: "No da imagen por la pantalla interna; conectando por cable HDMI al televisor sí da video.",
    techDiagnosis: "Cable flex eDP de pantalla desajustado tras caída menor. Se procedió a ajuste y testeo.",
    costEstimate: 150.0,
    advancePayment: 150.0,
    assignedTechnician: "Jordan Rojas",
    status: "LISTO_ENTREGA",
    createdAt: "2026-11-27T15:00:00Z",
    updatedAt: "2026-11-30T11:00:00Z",
  },
  {
    id: "tech-003",
    code: "ST-2026-0103",
    customerName: "Rodrigo Cárdenas",
    customerPhone: "934887766",
    customerDoc: "70918234",
    deviceType: "PC_GAMER",
    brandModel: "Ensamble Gamer Nuevo (Componentes comprados en EagleGaming)",
    accessories: "Cajas de todos los componentes y boleta de compra",
    customerIssue: "Armado profesional con cable management prolijo, instalación de Windows 11 Pro, drivers y BIOS update.",
    techDiagnosis: "Ensamble completado con éxito, pruebas de estrés de CPU y GPU a 62°C estables.",
    costEstimate: 80.0,
    advancePayment: 80.0,
    assignedTechnician: "Jordan Rojas",
    status: "LISTO_ENTREGA",
    createdAt: "2026-11-29T09:15:00Z",
    updatedAt: "2026-11-29T18:30:00Z",
  },
  {
    id: "tech-004",
    code: "ST-2026-0104",
    customerName: "Esteban Paz Barreto",
    customerPhone: "921445566",
    customerDoc: "44910283",
    deviceType: "PERIFERICO",
    brandModel: "Teclado Mecánico Custom 60% Switches Gateron Yellow",
    accessories: "Cable USB tipo C mallado",
    customerIssue: "Tres switches no responden y se requiere desoldar y cambiar por nuevos.",
    techDiagnosis: "Se requiere traer 3 switches de repuesto de proveedor.",
    costEstimate: 45.0,
    advancePayment: 20.0,
    assignedTechnician: "Jordan Rojas",
    status: "ESPERANDO_REPUESTO",
    createdAt: "2026-11-30T09:00:00Z",
    updatedAt: "2026-11-30T10:00:00Z",
  },
]

export function loadTechOrdersStore(): TechOrder[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(INITIAL_TECH_ORDERS))
      return INITIAL_TECH_ORDERS
    }
    return JSON.parse(raw) as TechOrder[]
  } catch {
    return INITIAL_TECH_ORDERS
  }
}

export function saveTechOrdersStore(orders: TechOrder[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(orders))
  } catch {
    // Memoria
  }
}
