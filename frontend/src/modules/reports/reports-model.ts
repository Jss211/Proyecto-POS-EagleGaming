export type ReportPeriod = "HOY" | "SEMANA" | "MES" | "ANIO"

export interface TopProductMetric {
  name: string
  shortName: string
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
  colorHex: string
  colorClass: string
}

export interface RevenueSeriesPoint {
  label: string
  amount: number
  transactions: number
}

export interface CategoryShareMetric {
  category: string
  amount: number
  units: number
  percentage: number
  colorHex: string
}

export function formatSoles(amount: number): string {
  return new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" }).format(amount)
}

export function formatCompactSoles(amount: number): string {
  if (amount >= 1000) {
    const k = amount / 1000
    return `S/ ${Number.isInteger(k) ? k : k.toFixed(1)}k`
  }
  return `S/ ${amount}`
}
