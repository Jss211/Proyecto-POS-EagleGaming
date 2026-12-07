export interface StoreSettings {
  tradeName: string
  legalName: string
  ruc: string
  phone: string
  email: string
  address: string
  ticketFooter: string
  paperWidth: "80mm" | "58mm"
  autoCutPaper: boolean
  openDrawerOnSale: boolean
  lowStockThreshold: number
  soundAlerts: boolean
}

export const DEFAULT_SETTINGS: StoreSettings = {
  tradeName: "EagleGaming Store",
  legalName: "EAGLE GAMING PERU S.A.C.",
  ruc: "20608192831",
  phone: "987 654 321",
  email: "ventas@eaglegaming.pe",
  address: "Av. Garcilaso de la Vega 1358, Galería Compuplaza Int. 204, Lima",
  ticketFooter: "¡Gracias por armar tu setup con EagleGaming! Garantía de 1 año con tu comprobante.",
  paperWidth: "80mm",
  autoCutPaper: true,
  openDrawerOnSale: true,
  lowStockThreshold: 3,
  soundAlerts: true,
}
