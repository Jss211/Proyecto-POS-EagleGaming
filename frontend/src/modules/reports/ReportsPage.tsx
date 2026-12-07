import { useState, useMemo } from "react"
import { motion } from "framer-motion"
import {
  TrendingUp,
  CreditCard,
  Smartphone,
  Banknote,
  Download,
  Printer,
  ShoppingBag,
  Sparkles,
  ArrowUpRight,
  Flame,
} from "lucide-react"
import {
  formatSoles,
  type PaymentChannelShare,
  type ReportPeriod,
  type TopProductMetric,
} from "./reports-model"

import { posRpcReadsEnabled } from "@/lib/pos-rpc"
import RealReports from "./RealReports"

// REAL solo con la bandera de lecturas y una sesión verificada; en otro caso, datos DEMO.
export default function ReportsPage({ session }: { session?: string }) {
  return posRpcReadsEnabled && session ? <RealReports session={session} /> : <DemoReportsPage />
}

function DemoReportsPage() {
  const [period, setPeriod] = useState<ReportPeriod>("MES")

  // Datos analíticos reactivos según período
  const data = useMemo(() => {
    if (period === "HOY") {
      return {
        totalRevenue: 3450.0,
        transactions: 14,
        avgTicket: 246.42,
        grossMargin: 29.4,
        channels: [
          { channel: "Yape / Plin", amount: 1650.0, count: 8, percentage: 47.8, colorClass: "bg-purple-600" },
          { channel: "Tarjetas POS", amount: 1250.0, count: 4, percentage: 36.2, colorClass: "bg-blue-600" },
          { channel: "Efectivo", amount: 550.0, count: 2, percentage: 16.0, colorClass: "bg-emerald-600" },
        ] as PaymentChannelShare[],
        topProducts: [
          { name: "Teclado mecánico RGB Switch Red", category: "Periféricos", unitsSold: 5, totalSales: 950.0, percentage: 85 },
          { name: "Mouse gamer óptico 8000 DPI", category: "Periféricos", unitsSold: 4, totalSales: 480.0, percentage: 65 },
          { name: "Monitor gaming TEROS TE-2417S 144Hz", category: "Monitores", unitsSold: 2, totalSales: 980.0, percentage: 50 },
        ] as TopProductMetric[],
      }
    }

    if (period === "SEMANA") {
      return {
        totalRevenue: 21510.0,
        transactions: 78,
        avgTicket: 275.76,
        grossMargin: 28.2,
        channels: [
          { channel: "Yape / Plin", amount: 9850.0, count: 42, percentage: 45.8, colorClass: "bg-purple-600" },
          { channel: "Tarjetas POS", amount: 7600.0, count: 24, percentage: 35.3, colorClass: "bg-blue-600" },
          { channel: "Efectivo", amount: 4060.0, count: 12, percentage: 18.9, colorClass: "bg-emerald-600" },
        ] as PaymentChannelShare[],
        topProducts: [
          { name: "Monitor gaming TEROS TE-2417S 144Hz", category: "Monitores", unitsSold: 12, totalSales: 5880.0, percentage: 95 },
          { name: "Teclado mecánico RGB Switch Red", category: "Periféricos", unitsSold: 18, totalSales: 3420.0, percentage: 82 },
          { name: "Tarjeta de video RTX 4060 8GB", category: "Componentes", unitsSold: 2, totalSales: 3580.0, percentage: 70 },
          { name: "Mouse gamer óptico 8000 DPI", category: "Periféricos", unitsSold: 15, totalSales: 1800.0, percentage: 60 },
          { name: "Headset gamer 7.1 Surround USB", category: "Audio", unitsSold: 10, totalSales: 1800.0, percentage: 48 },
        ] as TopProductMetric[],
      }
    }

    // Período MES (por defecto)
    return {
      totalRevenue: 84920.0,
      transactions: 312,
      avgTicket: 272.17,
      grossMargin: 28.8,
      channels: [
        { channel: "Yape / Plin", amount: 39900.0, count: 165, percentage: 47.0, colorClass: "bg-purple-600" },
        { channel: "Tarjetas POS", amount: 28870.0, count: 98, percentage: 34.0, colorClass: "bg-blue-600" },
        { channel: "Efectivo", amount: 16150.0, count: 49, percentage: 19.0, colorClass: "bg-emerald-600" },
      ] as PaymentChannelShare[],
      topProducts: [
        { name: "Monitor gaming TEROS TE-2417S 144Hz", category: "Monitores", unitsSold: 38, totalSales: 18620.0, percentage: 98 },
        { name: "Teclado mecánico RGB Switch Red", category: "Periféricos", unitsSold: 54, totalSales: 10260.0, percentage: 84 },
        { name: "Tarjeta de video RTX 4060 8GB", category: "Componentes", unitsSold: 7, totalSales: 12530.0, percentage: 76 },
        { name: "Headset gamer 7.1 Surround USB", category: "Audio", unitsSold: 42, totalSales: 7560.0, percentage: 62 },
        { name: "Mouse gamer óptico 8000 DPI", category: "Periféricos", unitsSold: 46, totalSales: 5520.0, percentage: 55 },
      ] as TopProductMetric[],
    }
  }, [period])

  // Exportar reporte a formato CSV real para Excel
  const handleExportCSV = () => {
    const rows = [
      ["Reporte de Rendimiento - EagleGaming Store"],
      ["Periodo", period],
      ["Fecha de Exportacion", new Date().toLocaleDateString("es-PE")],
      [],
      ["METRICAS GENERALES"],
      ["Total Facturado", data.totalRevenue],
      ["Transacciones", data.transactions],
      ["Ticket Promedio", data.avgTicket],
      ["Margen Bruto Estimado (%)", `${data.grossMargin}%`],
      [],
      ["CANAL DE PAGO", "MONTO RECAUDADO (PEN)", "OPERACIONES", "PORCENTAJE"],
      ...data.channels.map(c => [c.channel, c.amount, c.count, `${c.percentage}%`]),
      [],
      ["RANKING TOP PRODUCTOS", "CATEGORIA", "UNIDADES VENDIDAS", "TOTAL VENTAS (PEN)"],
      ...data.topProducts.map(p => [p.name, p.category, p.unitsSold, p.totalSales]),
    ]

    const csvContent = "data:text/csv;charset=utf-8," + rows.map(e => e.join(",")).join("\n")
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement("a")
    link.setAttribute("href", encodedUri)
    link.setAttribute("download", `reporte_eaglegaming_${period.toLowerCase()}_${Date.now()}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y Acciones */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">
              Reportes e Inteligencia Comercial
            </h1>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-[#ed1450] border border-rose-200">
              Analíticas DEMO
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Métricas de facturación, canales de cobro (Yape vs Tarjeta vs Efectivo) y rotación de productos gaming.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportCSV}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 shadow-sm hover:bg-zinc-50 transition-all hover:scale-[1.02]"
          >
            <Download size={15} />
            Exportar Excel (CSV)
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 hover:bg-black px-4 py-2 text-xs font-semibold text-white shadow transition-all"
          >
            <Printer size={15} />
            Imprimir Reporte
          </button>
        </div>
      </div>

      {/* Selector de Período con Animación */}
      <div className="flex items-center justify-between rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm">
        <span className="text-xs font-bold text-zinc-700 uppercase tracking-wider pl-2">
          Período del Informe:
        </span>
        <div className="flex items-center gap-1.5">
          {[
            { id: "HOY", label: "Hoy" },
            { id: "SEMANA", label: "Esta Semana" },
            { id: "MES", label: "Este Mes" },
            { id: "ANIO", label: "Todo el Año" },
          ].map(tab => {
            const active = period === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setPeriod(tab.id as ReportPeriod)}
                className={`relative rounded-xl px-4 py-1.5 text-xs font-semibold transition-all ${
                  active ? "text-white bg-[#ed1450] shadow-md shadow-rose-500/20" : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* KPIs Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Facturado */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Total Facturado
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#ed1450]">
              <TrendingUp size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900 font-mono">
            {formatSoles(data.totalRevenue)}
          </p>
          <div className="mt-1 flex items-center gap-1 text-xs text-emerald-600 font-semibold">
            <ArrowUpRight size={14} /> +14.2% vs. período previo
          </div>
        </div>

        {/* Transacciones */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Transacciones Concretadas
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <ShoppingBag size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900 font-mono">
            {data.transactions}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Operaciones en caja y POS</p>
        </div>

        {/* Ticket Promedio */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Ticket Promedio
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Sparkles size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900 font-mono">
            {formatSoles(data.avgTicket)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Gasto promedio por cliente</p>
        </div>

        {/* Margen Bruto */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Margen Bruto Estimado
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Flame size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-emerald-600 font-mono">
            {data.grossMargin}%
          </p>
          <p className="mt-1 text-xs text-zinc-500">Rentabilidad sobre costo de hardware</p>
        </div>
      </div>

      {/* Gráficos Visuales de Análisis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico 1: Desglose por Medio de Pago (Yape vs Tarjeta vs Efectivo) */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900">Distribución por Método de Cobro</h2>
              <p className="text-xs text-zinc-500">Participación real de dinero digital y físico</p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 text-purple-700 font-semibold">
                <Smartphone size={14} /> Yape {data.channels[0].percentage}%
              </span>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            {data.channels.map(channel => (
              <div key={channel.channel} className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-zinc-800 flex items-center gap-1.5">
                    {channel.channel === "Yape / Plin" ? (
                      <Smartphone size={14} className="text-purple-600" />
                    ) : channel.channel === "Tarjetas POS" ? (
                      <CreditCard size={14} className="text-blue-600" />
                    ) : (
                      <Banknote size={14} className="text-emerald-600" />
                    )}
                    {channel.channel}
                  </span>
                  <div className="space-x-2">
                    <span className="text-zinc-500">{channel.count} ops.</span>
                    <strong className="text-zinc-900 font-mono">{formatSoles(channel.amount)}</strong>
                    <span className="text-xs font-bold text-[#ed1450]">({channel.percentage}%)</span>
                  </div>
                </div>
                {/* Barra de progreso animada */}
                <div className="h-3 w-full bg-zinc-100 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${channel.percentage}%` }}
                    transition={{ duration: 0.8, ease: "easeOut" }}
                    className={`h-full ${channel.colorClass} rounded-full`}
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-zinc-100 text-xs text-zinc-500 bg-zinc-50/60 p-3 rounded-xl">
            💡 <strong>Dato clave:</strong> El <strong>{data.channels[0].percentage + data.channels[1].percentage}%</strong> de tus ventas se cobran de manera 100% digital (Yape y POS), reduciendo el riesgo de manejar efectivo en tienda.
          </div>
        </div>

        {/* Gráfico 2: Ranking Top 5 Productos Gaming */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-zinc-900">Top Productos Más Vendidos</h2>
              <p className="text-xs text-zinc-500">Periféricos y componentes con mayor rotación</p>
            </div>
            <span className="text-xs font-bold text-zinc-400 uppercase">Ranking</span>
          </div>

          <div className="space-y-3 pt-2">
            {data.topProducts.map((prod, idx) => (
              <div key={prod.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-zinc-900 text-[10px] font-bold text-white">
                      {idx + 1}
                    </span>
                    <span className="font-semibold text-zinc-800">{prod.name}</span>
                  </div>
                  <div className="space-x-2 text-right">
                    <span className="text-zinc-500 font-medium">{prod.unitsSold} uds.</span>
                    <strong className="text-zinc-900 font-mono">{formatSoles(prod.totalSales)}</strong>
                  </div>
                </div>
                <div className="h-2.5 w-full bg-zinc-100 rounded-full overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${prod.percentage}%` }}
                    transition={{ duration: 0.8, ease: "easeOut", delay: idx * 0.1 }}
                    className="h-full bg-gradient-to-r from-rose-500 to-[#ed1450] rounded-full"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
