export type ReportPeriod = "HOY" | "SEMANA" | "MES" | "ANIO"

export interface TopProductMetric {
  name: string
  category: string
  unitsSold: number
  totalSales: number
  percentage: number
}

export interface PaymentChannelShare {
  channel: string
  amount: number
  count: number
  percentage: number
  colorClass: string
}

export interface HourlySalesPoint {
  hourLabel: string
  salesAmount: number
  transactions: number
}

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
}
