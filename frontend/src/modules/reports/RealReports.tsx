import { useEffect, useMemo, useState } from "react"
import { Download, ShieldCheck } from "lucide-react"
import { createPosRpc } from "@/lib/pos-rpc"
import { todayInLima } from "../dashboard/dashboard-dates"
import { createSalesHistoryReader } from "../sales/sales-service"
import { formatSalesDateTime, formatSalesMoney } from "../sales/sales-model"
import { RealSalesRecordDetail } from "../sales/SalesRecordDetail"
import { readSalesReport, salesReportCsv, type SalesReportResult } from "./reports-service"
import type { ReportPeriod } from "./reports-model"

const periods: { id: ReportPeriod; label: string }[] = [
  { id: "HOY", label: "Hoy" }, { id: "SEMANA", label: "Esta semana" }, { id: "MES", label: "Este mes" }, { id: "ANIO", label: "Todo el año" },
]
export const reportMessage = (reason: string) => reason === "NETWORK" ? "No se pudo conectar. Vuelve a intentarlo."
  : reason === "FORBIDDEN" ? "Tu sesión no tiene permiso para consultar estos reportes."
  : reason === "DISABLED" ? "Los reportes REAL siguen deshabilitados."
  : reason === "INVALID_FILTER" ? "Revisa el filtro de cajero."
  : reason === "NOT_FOUND" ? "La venta no existe o no está disponible para tu sesión."
  : "No se pudo verificar la respuesta del servidor."

export default function RealReports({ session }: { session: string }) {
  const rpc = useMemo(() => createPosRpc(session), [session])
  const reader = useMemo(() => createSalesHistoryReader(rpc), [rpc])
  const [period, setPeriod] = useState<ReportPeriod>("MES")
  const [cashierInput, setCashierInput] = useState("")
  const [cashierId, setCashierId] = useState("")
  const [result, setResult] = useState<{ key: string; value: SalesReportResult }>()
  const [saleId, setSaleId] = useState<string>()
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof reader.detail>>>()
  const today = todayInLima()
  const key = JSON.stringify([session, period, today, cashierId])

  useEffect(() => {
    let current = true
    void readSalesReport(rpc, period, today, cashierId).then(value => { if (current) setResult({ key, value }) })
    return () => { current = false }
  }, [rpc, period, today, cashierId, key])
  useEffect(() => {
    if (!saleId) return
    let current = true
    void reader.detail(saleId).then(value => { if (current) setDetail(value) })
    return () => { current = false }
  }, [reader, saleId])

  const report = result?.key === key ? result.value : undefined
  const data = report?.ok ? report.value : undefined
  const paymentTotal = data?.indicators.payments.reduce((sum, payment) => sum + payment.count, 0) ?? 0
  function exportCsv() {
    if (!data) return
    const link = document.createElement("a")
    link.href = URL.createObjectURL(new Blob(["﻿" + salesReportCsv(data, today)], { type: "text/csv;charset=utf-8" }))
    link.download = `reporte_real_${data.range.start}_${data.range.end}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }
  const closeDetail = () => { setSaleId(undefined); setDetail(undefined) }

  return <div className="space-y-6">
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">Reportes de ventas</h1>
        <p className="mt-1 text-sm text-zinc-500">Ventas completadas en horario de Lima, leídas con list_pos_sales y get_pos_sales_indicators.</p>
      </div>
      <button type="button" onClick={exportCsv} disabled={!data}
        className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 disabled:opacity-50">
        <Download size={15} aria-hidden="true" />Exportar CSV
      </button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-3">
      <div role="group" aria-label="Período del informe" className="flex flex-wrap gap-1.5">{periods.map(tab =>
        <button key={tab.id} type="button" aria-pressed={period === tab.id} onClick={() => setPeriod(tab.id)}
          className={`rounded-xl px-4 py-1.5 text-xs font-semibold ${period === tab.id ? "bg-[#ed1450] text-white" : "text-zinc-600 hover:bg-zinc-100"}`}>
          {tab.label}</button>)}
      </div>
      {data && <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-700">
        <ShieldCheck size={15} aria-hidden="true" />
        {data.scope === "ADMIN" ? "ADMIN · todas las cajas" : "CAJERO · solo tus ventas"} · {data.range.start} al {data.range.end}
      </span>}
    </div>
    {data?.scope === "ADMIN" && <form className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault()
      setCashierId(cashierInput.trim())
    }}>
      <label className="sales-field">Filtrar lista por cajero (identificador)
        <input value={cashierInput} maxLength={128} onChange={event => setCashierInput(event.target.value)} className="sales-input mt-1" /></label>
      <button type="submit" className="sales-button sales-button-secondary">Aplicar</button>
      {cashierId && <p className="text-xs text-zinc-500">El filtro aplica a la lista; los indicadores muestran todas las cajas.</p>}
    </form>}

    {!report ? <p role="status">Cargando reporte…</p>
      : !report.ok ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-[#cf1045]">{reportMessage(report.reason)}</p>
      : data && <>
        <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ["Total vendido", formatSalesMoney(data.indicators.revenueCents),
              data.indicators.growth === null ? "Sin período previo comparable" : `${data.indicators.growth >= 0 ? "+" : ""}${data.indicators.growth.toFixed(1)} % vs. período previo`],
            ["Transacciones", String(data.indicators.transactions), `${data.indicators.cancelled} anuladas (excluidas)`],
            ["Ticket promedio", data.indicators.ticketCents === null ? "—" : formatSalesMoney(data.indicators.ticketCents), "Total / transacciones"],
            ["Unidades vendidas", String(data.indicators.units), "Líneas de ventas completadas"],
          ].map(([label, value, note]) => <div key={label} className="rounded-2xl border border-zinc-200 bg-white p-5">
            <dt className="text-xs font-semibold uppercase tracking-wider text-zinc-500">{label}</dt>
            <dd className="mt-3 font-mono text-2xl font-black text-zinc-900">{value}</dd>
            <dd className="mt-1 text-xs text-zinc-500">{note}</dd>
          </div>)}
        </dl>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <h2 className="text-sm font-bold">Operaciones por método de cobro</h2>
            {!paymentTotal ? <p className="mt-3 text-sm text-zinc-500">Sin ventas en el período.</p>
              : <ul className="mt-4 space-y-3">{data.indicators.payments.map(payment => {
                const share = payment.count / paymentTotal * 100
                return <li key={payment.method} className="space-y-1 text-xs">
                  <div className="flex justify-between"><span className="font-semibold">{payment.method}</span>
                    <span>{payment.count} ops. ({share.toFixed(1)} %)</span></div>
                  <div className="h-2.5 rounded-full bg-zinc-100"><div className="h-full rounded-full bg-[#ed1450]" style={{ width: `${share}%` }} /></div>
                </li>
              })}</ul>}
          </section>
          <section className="rounded-2xl border border-zinc-200 bg-white p-6">
            <h2 className="text-sm font-bold">Productos más vendidos</h2>
            {!data.indicators.topProducts.length ? <p className="mt-3 text-sm text-zinc-500">Sin productos vendidos en el período.</p>
              : <ol className="mt-4 space-y-2 text-xs">{data.indicators.topProducts.map((product, index) =>
                <li key={product.id} className="flex justify-between gap-2"><span><strong>{index + 1}.</strong> {product.name}</span>
                  <span className="whitespace-nowrap">{product.units} uds. · {formatSalesMoney(product.revenueCents)}</span></li>)}</ol>}
          </section>
        </div>
        <section className="rounded-2xl border border-zinc-200 bg-white p-6">
          <h2 className="text-sm font-bold">Ventas completadas del período</h2>
          {!data.sales.rows.length ? <p className="mt-3 text-sm text-zinc-500">No hay ventas para este período.</p>
            : <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs">
              <caption className="sr-only">Ventas completadas del período</caption>
              <thead className="border-y border-zinc-100 bg-zinc-50"><tr>
                {["Folio", "Fecha y hora · Lima", "Cajero", "Total", "Detalle"].map(name => <th key={name} scope="col" className="p-3">{name}</th>)}
              </tr></thead>
              <tbody className="divide-y divide-zinc-100">{data.sales.rows.map(row => <tr key={row.id}>
                <th scope="row" className="p-3">{row.folio}</th>
                <td className="p-3"><time dateTime={row.createdAt}>{formatSalesDateTime(row.createdAt)}</time></td>
                <td className="break-all p-3">{row.cashierId}</td>
                <td className="p-3 tabular-nums">{formatSalesMoney(row.totalCents)}</td>
                <td className="p-3"><button type="button" className="sales-button sales-button-secondary"
                  onClick={() => { if (saleId !== row.id) { setDetail(undefined); setSaleId(row.id) } }}>Ver e imprimir</button></td>
              </tr>)}</tbody>
            </table></div>}
          {data.sales.hasMore && <p className="mt-3 text-xs text-zinc-500">Se muestran las primeras 50 ventas. Consulta el historial de Ventas para ver el resto.</p>}
        </section>
      </>}
    {saleId && !detail && <p role="status">Cargando detalle…</p>}
    {detail && !detail.ok && <div><p role="alert">{reportMessage(detail.reason)}</p>
      <button type="button" className="sales-button sales-button-secondary" onClick={closeDetail}>Cerrar aviso</button></div>}
    {detail?.ok && <RealSalesRecordDetail sale={detail.value} onClose={closeDetail} />}
  </div>
}
