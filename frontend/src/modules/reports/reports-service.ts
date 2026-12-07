import type { PosRpc } from "@/lib/pos-rpc"
import { readDashboardIndicators } from "../dashboard/dashboard-service"
import { shiftDate, shiftMonth, type DateRange, type Period } from "../dashboard/dashboard-model"
import { createSalesHistoryReader } from "../sales/sales-service"
import type { RealSaleRow } from "../sales/sales-records"
import type { ReportPeriod } from "./reports-model"

export const REPORT_SALES_LIMIT = 50

// Rango Lima inclusivo y agrupación que se envían a get_pos_sales_indicators.
export function reportRange(period: ReportPeriod, today: string): { range: DateRange; bucket: Period } {
  if (period === "HOY") return { range: { start: today, end: today }, bucket: "today" }
  if (period === "SEMANA") {
    const weekday = new Date(`${today}T12:00:00Z`).getUTCDay()
    const start = shiftDate(today, -((weekday + 6) % 7))
    return { range: { start, end: shiftDate(start, 6) }, bucket: "week" }
  }
  if (period === "MES") {
    const start = `${today.slice(0, 7)}-01`
    return { range: { start, end: shiftDate(shiftMonth(start, 1), -1) }, bucket: "last30" }
  }
  return { range: { start: `${today.slice(0, 4)}-01-01`, end: `${today.slice(0, 4)}-12-31` }, bucket: "month" }
}

type Indicators = Extract<Awaited<ReturnType<typeof readDashboardIndicators>>, { ok: true }>["value"]
export interface SalesReport {
  range: DateRange
  // El alcance lo decide el servidor: list_pos_sales solo habilita el filtro de cajero para ADMIN.
  scope: "ADMIN" | "CAJERO"
  indicators: Indicators
  sales: { rows: RealSaleRow[]; hasMore: boolean }
}
export type SalesReportResult = { ok: true; value: SalesReport }
  | { ok: false; reason: "DISABLED" | "NETWORK" | "FORBIDDEN" | "UNVERIFIED" | "INVALID_FILTER" }

export async function readSalesReport(rpc: PosRpc, period: ReportPeriod, today: string,
  cashierId = ""): Promise<SalesReportResult> {
  const { range, bucket } = reportRange(period, today)
  const indicators = await readDashboardIndicators(rpc, range, bucket)
  if (!indicators.ok) return { ok: false, reason: indicators.reason === "DISABLED" || indicators.reason === "NETWORK"
    || indicators.reason === "FORBIDDEN" ? indicators.reason : "UNVERIFIED" }
  const list = await createSalesHistoryReader(rpc).list({ folio: "", from: range.start, until: shiftDate(range.end, 1),
    cashierId, status: "COMPLETADA" }, 1, REPORT_SALES_LIMIT)
  if (!list.ok) return { ok: false, reason: list.reason === "NOT_FOUND" || list.reason === "NOT_OPEN"
    || list.reason === "ALREADY_OPEN" || list.reason === "INVALID_AMOUNT" ? "UNVERIFIED" : list.reason }
  if (!list.value.canFilterCashier && cashierId.trim()) return { ok: false, reason: "FORBIDDEN" }
  // Con la lista completa y sin filtro de cajero, ambas RPC deben describir las mismas ventas.
  const rows = list.value.rows
  if (!cashierId.trim() && !list.value.hasMore && (rows.length !== indicators.value.transactions
    || rows.reduce((sum, row) => sum + row.totalCents, 0) !== indicators.value.revenueCents)) {
    return { ok: false, reason: "UNVERIFIED" }
  }
  return { ok: true, value: { range, scope: list.value.canFilterCashier ? "ADMIN" : "CAJERO",
    indicators: indicators.value, sales: { rows, hasMore: list.value.hasMore } } }
}

// CSV con comillas y neutralización de fórmulas para abrirlo en Excel sin ejecutar contenido.
export function toCsv(rows: readonly (readonly (string | number)[])[]) {
  const cell = (value: string | number) => {
    const text = typeof value === "number" ? String(value) : /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
    return /[",\n\r;]/.test(text) || text !== String(value) ? `"${text.replace(/"/g, '""')}"` : text
  }
  return rows.map(row => row.map(cell).join(",")).join("\n")
}

export function salesReportCsv(report: SalesReport, generatedOn: string) {
  const { indicators: data } = report
  const total = data.payments.reduce((sum, payment) => sum + payment.count, 0)
  return toCsv([
    ["Reporte de ventas REAL - EagleGaming"],
    ["Alcance", report.scope === "ADMIN" ? "Todas las cajas" : "Solo ventas propias"],
    ["Desde (Lima)", report.range.start], ["Hasta (Lima)", report.range.end], ["Generado", generatedOn],
    [],
    ["Total vendido (PEN)", (data.revenueCents / 100).toFixed(2)],
    ["Transacciones", data.transactions],
    ["Ticket promedio (PEN)", data.ticketCents === null ? "" : (data.ticketCents / 100).toFixed(2)],
    ["Unidades", data.units], ["Anuladas", data.cancelled],
    [],
    ["Método de pago", "Operaciones", "Porcentaje"],
    ...data.payments.map(payment => [payment.method, payment.count,
      total ? `${(payment.count / total * 100).toFixed(1)}%` : "0%"]),
    [],
    ["Producto", "Unidades", "Total (PEN)"],
    ...data.topProducts.map(product => [product.name, product.units, (product.revenueCents / 100).toFixed(2)]),
    [],
    ["Folio", "Fecha (UTC)", "Cajero", "Total (PEN)"],
    ...report.sales.rows.map(row => [row.folio, row.createdAt, row.cashierId, (row.totalCents / 100).toFixed(2)]),
  ])
}
