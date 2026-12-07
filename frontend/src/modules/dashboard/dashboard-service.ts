import type { PosRpc } from "@/lib/pos-rpc"
import { validSalesDate } from "../sales/sales-model"
import { bucketLabel, periodBucket, shiftDate, type DashboardView, type DateRange, type Period } from "./dashboard-model"

const paymentLabels: Readonly<Record<string, string>> = {
  EFECTIVO: "Efectivo", TARJETA: "Tarjeta", YAPE: "Yape", PLIN: "Plin", MIXTO: "Mixto",
}
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value)
const amount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0
const text = (value: unknown): value is string => typeof value === "string" && value.length > 0
const day = (value: unknown): value is string => typeof value === "string" && validSalesDate(value)
const method = (value: unknown): value is string => typeof value === "string" && Object.prototype.hasOwnProperty.call(paymentLabels, value)

function indicators(data: unknown, period: Period) {
  if (!object(data) || !amount(data.revenueCents) || !amount(data.transactions) || !amount(data.previousRevenueCents)
    || !amount(data.units) || !amount(data.cancelled) || (data.ticketCents !== null && !amount(data.ticketCents))
    || !Array.isArray(data.buckets) || !Array.isArray(data.topProducts) || data.topProducts.length > 5
    || !Array.isArray(data.payments) || !Array.isArray(data.recent) || data.recent.length > 10) return
  const buckets: DashboardView["buckets"] = []
  for (const entry of data.buckets) {
    if (!object(entry) || !day(entry.start) || !day(entry.end) || entry.start > entry.end || !amount(entry.amountCents)) return
    buckets.push({ day: bucketLabel(period, entry.start), start: entry.start, end: entry.end,
      amountCents: entry.amountCents, amount: entry.amountCents / 100 })
  }
  const topProducts: DashboardView["topProducts"] = []
  for (const entry of data.topProducts) {
    if (!object(entry) || !text(entry.id) || !text(entry.name) || !amount(entry.units) || !amount(entry.revenueCents)) return
    topProducts.push({ id: entry.id, name: entry.name, units: entry.units, revenueCents: entry.revenueCents,
      category: "Catálogo actual" })
  }
  const payments: DashboardView["payments"] = []
  for (const entry of data.payments) {
    if (!object(entry) || !method(entry.method) || !amount(entry.count)) return
    payments.push({ method: paymentLabels[entry.method], count: entry.count })
  }
  const recent: DashboardView["recent"] = []
  for (const entry of data.recent) {
    if (!object(entry) || !text(entry.id) || !text(entry.folio) || !text(entry.cashierId) || !method(entry.method)
      || !amount(entry.totalCents) || !text(entry.createdAt) || !entry.createdAt.endsWith("Z")
      || !Number.isFinite(Date.parse(entry.createdAt))) return
    recent.push({ id: entry.id, folio: entry.folio, actor: entry.cashierId, method: paymentLabels[entry.method],
      totalCents: entry.totalCents, occurredAt: entry.createdAt })
  }
  if (payments.reduce((sum, payment) => sum + payment.count, 0) !== data.transactions
    || buckets.reduce((sum, bucket) => sum + bucket.amountCents, 0) !== data.revenueCents
    || (data.transactions === 0 ? data.ticketCents !== null : data.ticketCents !== Math.round(data.revenueCents / data.transactions))) return
  return {
    revenueCents: data.revenueCents, previousRevenueCents: data.previousRevenueCents, transactions: data.transactions,
    ticketCents: data.ticketCents, units: data.units, cancelled: data.cancelled, buckets, topProducts, payments, recent,
    growth: data.previousRevenueCents ? (data.revenueCents / data.previousRevenueCents - 1) * 100 : null,
    activities: recent.map(sale => ({ id: sale.id, type: "sale" as const, description: sale.folio, occurredAt: sale.occurredAt })),
  }
}

export async function readDashboardIndicators(rpc: PosRpc, range: DateRange, period: Period) {
  const result = await rpc("get_pos_sales_indicators", {
    p_from: range.start, p_until: shiftDate(range.end, 1), p_bucket: periodBucket(period),
  })
  if (!result.ok) return result
  const summary = indicators(result.data, period)
  return summary ? { ok: true as const, value: summary } : { ok: false as const, reason: "UNVERIFIED" as const }
}
