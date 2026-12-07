import { useState, useMemo } from "react"
import { motion } from "framer-motion"
import {
  TrendingUp,
  Download,
  Printer,
  ShoppingBag,
  Sparkles,
  ArrowUpRight,
  Flame,
} from "lucide-react"
import {
  formatSoles,
  type CategoryShareMetric,
  type PaymentChannelShare,
  type ReportPeriod,
  type RevenueSeriesPoint,
  type TopProductMetric,
} from "./reports-model"
import {
  CategoryRevenueChart,
  PaymentDonutChart,
  RevenueTrendChart,
  TopProductsChart,
} from "./ReportsCharts"

const PERIOD_LABELS: Record<ReportPeriod, string> = {
  HOY: "Hoy por horas",
  SEMANA: "Esta semana",
  MES: "Este mes",
  ANIO: "Todo el año",
}

import { posRpcReadsEnabled } from "@/lib/pos-rpc"
import RealReports from "./RealReports"

// REAL solo con la bandera de lecturas y una sesión verificada; en otro caso, datos DEMO.
export default function ReportsPage({ session }: { session?: string }) {
  return posRpcReadsEnabled && session ? <RealReports session={session} /> : <DemoReportsPage />
}

function DemoReportsPage() {
  const [period, setPeriod] = useState<ReportPeriod>("MES")

  const data = useMemo(() => {
    if (period === "HOY") {
      return {
        totalRevenue: 3450.0,
        transactions: 14,
        avgTicket: 246.42,
        grossMargin: 29.4,
        growthLabel: "+8.5% vs. ayer",
        series: [
          { label: "10am", amount: 320, transactions: 2 },
          { label: "12pm", amount: 680, transactions: 3 },
          { label: "2pm", amount: 490, transactions: 2 },
          { label: "4pm", amount: 890, transactions: 3 },
          { label: "6pm", amount: 720, transactions: 2 },
          { label: "8pm", amount: 350, transactions: 2 },
        ] as RevenueSeriesPoint[],
        channels: [
          { channel: "Yape / Plin", amount: 1650.0, count: 8, percentage: 47.8, colorHex: "#9333ea", colorClass: "bg-purple-600" },
          { channel: "Tarjetas POS", amount: 1250.0, count: 4, percentage: 36.2, colorHex: "#2563eb", colorClass: "bg-blue-600" },
          { channel: "Efectivo", amount: 550.0, count: 2, percentage: 16.0, colorHex: "#10b981", colorClass: "bg-emerald-600" },
        ] as PaymentChannelShare[],
        categories: [
          { category: "Monitores", amount: 1180, units: 3, percentage: 34, colorHex: "#18181b" },
          { category: "Periféricos", amount: 950, units: 7, percentage: 28, colorHex: "#3f3f46" },
          { category: "Almacenamiento", amount: 620, units: 2, percentage: 18, colorHex: "#52525b" },
          { category: "Audio", amount: 420, units: 1, percentage: 12, colorHex: "#71717a" },
          { category: "Accesorios", amount: 280, units: 1, percentage: 8, colorHex: "#a1a1aa" },
        ] as CategoryShareMetric[],
        topProducts: [
          { name: "Teclado mecánico RGB Switch Red", shortName: "Teclado RGB", category: "Periféricos", unitsSold: 5, totalSales: 950.0, percentage: 85 },
          { name: "Monitor gaming TEROS TE-2417S 144Hz", shortName: "Monitor TEROS", category: "Monitores", unitsSold: 2, totalSales: 980.0, percentage: 88 },
          { name: "Mouse gamer óptico 8000 DPI", shortName: "Mouse 8000 DPI", category: "Periféricos", unitsSold: 4, totalSales: 480.0, percentage: 65 },
        ] as TopProductMetric[],
      }
    }

    if (period === "SEMANA") {
      return {
        totalRevenue: 21510.0,
        transactions: 78,
        avgTicket: 275.76,
        grossMargin: 28.2,
        growthLabel: "+11.4% vs. semana previa",
        series: [
          { label: "Lun", amount: 2450, transactions: 9 },
          { label: "Mar", amount: 3120, transactions: 11 },
          { label: "Mié", amount: 2890, transactions: 10 },
          { label: "Jue", amount: 3640, transactions: 13 },
          { label: "Vie", amount: 4280, transactions: 15 },
          { label: "Sáb", amount: 3750, transactions: 14 },
          { label: "Dom", amount: 1380, transactions: 6 },
        ] as RevenueSeriesPoint[],
        channels: [
          { channel: "Yape / Plin", amount: 9850.0, count: 42, percentage: 45.8, colorHex: "#9333ea", colorClass: "bg-purple-600" },
          { channel: "Tarjetas POS", amount: 7600.0, count: 24, percentage: 35.3, colorHex: "#2563eb", colorClass: "bg-blue-600" },
          { channel: "Efectivo", amount: 4060.0, count: 12, percentage: 18.9, colorHex: "#10b981", colorClass: "bg-emerald-600" },
        ] as PaymentChannelShare[],
        categories: [
          { category: "Monitores", amount: 6880, units: 14, percentage: 32, colorHex: "#18181b" },
          { category: "Periféricos", amount: 5420, units: 33, percentage: 25, colorHex: "#3f3f46" },
          { category: "Componentes", amount: 4580, units: 9, percentage: 21, colorHex: "#52525b" },
          { category: "PC Completa", amount: 2830, units: 2, percentage: 13, colorHex: "#71717a" },
          { category: "Audio", amount: 1800, units: 10, percentage: 9, colorHex: "#a1a1aa" },
        ] as CategoryShareMetric[],
        topProducts: [
          { name: "Monitor gaming TEROS TE-2417S 144Hz", shortName: "Monitor TEROS", category: "Monitores", unitsSold: 12, totalSales: 5880.0, percentage: 95 },
          { name: "Tarjeta de video RTX 4060 8GB", shortName: "RTX 4060", category: "Componentes", unitsSold: 2, totalSales: 3580.0, percentage: 70 },
          { name: "Teclado mecánico RGB Switch Red", shortName: "Teclado RGB", category: "Periféricos", unitsSold: 18, totalSales: 3420.0, percentage: 82 },
          { name: "Mouse gamer óptico 8000 DPI", shortName: "Mouse 8000 DPI", category: "Periféricos", unitsSold: 15, totalSales: 1800.0, percentage: 60 },
          { name: "Headset gamer 7.1 Surround USB", shortName: "Headset 7.1", category: "Audio", unitsSold: 10, totalSales: 1800.0, percentage: 48 },
        ] as TopProductMetric[],
      }
    }

    if (period === "ANIO") {
      return {
        totalRevenue: 942500.0,
        transactions: 3420,
        avgTicket: 275.58,
        grossMargin: 29.1,
        growthLabel: "+22.6% vs. año anterior",
        series: [
          { label: "Ene", amount: 64200, transactions: 230 },
          { label: "Feb", amount: 68900, transactions: 248 },
          { label: "Mar", amount: 74500, transactions: 270 },
          { label: "Abr", amount: 71200, transactions: 256 },
          { label: "May", amount: 79400, transactions: 288 },
          { label: "Jun", amount: 83100, transactions: 302 },
          { label: "Jul", amount: 91800, transactions: 334 },
          { label: "Ago", amount: 77600, transactions: 281 },
          { label: "Sep", amount: 76300, transactions: 278 },
          { label: "Oct", amount: 82900, transactions: 301 },
          { label: "Nov", amount: 84920, transactions: 312 },
          { label: "Dic", amount: 87680, transactions: 320 },
        ] as RevenueSeriesPoint[],
        channels: [
          { channel: "Yape / Plin", amount: 452400.0, count: 1812, percentage: 48.0, colorHex: "#9333ea", colorClass: "bg-purple-600" },
          { channel: "Tarjetas POS", amount: 329875.0, count: 1094, percentage: 35.0, colorHex: "#2563eb", colorClass: "bg-blue-600" },
          { channel: "Efectivo", amount: 160225.0, count: 514, percentage: 17.0, colorHex: "#10b981", colorClass: "bg-emerald-600" },
        ] as PaymentChannelShare[],
        categories: [
          { category: "PC Completa", amount: 310400, units: 150, percentage: 33, colorHex: "#18181b" },
          { category: "Monitores", amount: 216700, units: 420, percentage: 23, colorHex: "#3f3f46" },
          { category: "Componentes", amount: 198200, units: 390, percentage: 21, colorHex: "#52525b" },
          { category: "Periféricos", amount: 141200, units: 940, percentage: 15, colorHex: "#71717a" },
          { category: "Audio", amount: 76000, units: 410, percentage: 8, colorHex: "#a1a1aa" },
        ] as CategoryShareMetric[],
        topProducts: [
          { name: "Monitor gaming TEROS TE-2417S 144Hz", shortName: "Monitor TEROS", category: "Monitores", unitsSold: 412, totalSales: 198600.0, percentage: 98 },
          { name: "Tarjeta de video RTX 4060 8GB", shortName: "RTX 4060", category: "Componentes", unitsSold: 84, totalSales: 149520.0, percentage: 82 },
          { name: "Teclado mecánico RGB Switch Red", shortName: "Teclado RGB", category: "Periféricos", unitsSold: 580, totalSales: 110200.0, percentage: 70 },
          { name: "Headset gamer 7.1 Surround USB", shortName: "Headset 7.1", category: "Audio", unitsSold: 430, totalSales: 77400.0, percentage: 56 },
          { name: "Mouse gamer óptico 8000 DPI", shortName: "Mouse 8000 DPI", category: "Periféricos", unitsSold: 510, totalSales: 61200.0, percentage: 49 },
        ] as TopProductMetric[],
      }
    }

    // Período MES (por defecto)
    return {
      totalRevenue: 84920.0,
      transactions: 312,
      avgTicket: 272.17,
      grossMargin: 28.8,
      growthLabel: "+14.2% vs. mes previo",
      series: [
        { label: "Sem 1", amount: 18400, transactions: 68 },
        { label: "Sem 2", amount: 21950, transactions: 81 },
        { label: "Sem 3", amount: 19820, transactions: 74 },
        { label: "Sem 4", amount: 24750, transactions: 89 },
      ] as RevenueSeriesPoint[],
      channels: [
        { channel: "Yape / Plin", amount: 39900.0, count: 165, percentage: 47.0, colorHex: "#9333ea", colorClass: "bg-purple-600" },
        { channel: "Tarjetas POS", amount: 28870.0, count: 98, percentage: 34.0, colorHex: "#2563eb", colorClass: "bg-blue-600" },
        { channel: "Efectivo", amount: 16150.0, count: 49, percentage: 19.0, colorHex: "#10b981", colorClass: "bg-emerald-600" },
      ] as PaymentChannelShare[],
      categories: [
        { category: "Monitores", amount: 26400, units: 52, percentage: 31, colorHex: "#18181b" },
        { category: "Componentes", amount: 21200, units: 39, percentage: 25, colorHex: "#3f3f46" },
        { category: "Periféricos", amount: 17800, units: 118, percentage: 21, colorHex: "#52525b" },
        { category: "PC Completa", amount: 11960, units: 7, percentage: 14, colorHex: "#71717a" },
        { category: "Audio", amount: 7560, units: 42, percentage: 9, colorHex: "#a1a1aa" },
      ] as CategoryShareMetric[],
      topProducts: [
        { name: "Monitor gaming TEROS TE-2417S 144Hz", shortName: "Monitor TEROS", category: "Monitores", unitsSold: 38, totalSales: 18620.0, percentage: 98 },
        { name: "Tarjeta de video RTX 4060 8GB", shortName: "RTX 4060", category: "Componentes", unitsSold: 7, totalSales: 12530.0, percentage: 76 },
        { name: "Teclado mecánico RGB Switch Red", shortName: "Teclado RGB", category: "Periféricos", unitsSold: 54, totalSales: 10260.0, percentage: 84 },
        { name: "Headset gamer 7.1 Surround USB", shortName: "Headset 7.1", category: "Audio", unitsSold: 42, totalSales: 7560.0, percentage: 62 },
        { name: "Mouse gamer óptico 8000 DPI", shortName: "Mouse 8000 DPI", category: "Periféricos", unitsSold: 46, totalSales: 5520.0, percentage: 55 },
      ] as TopProductMetric[],
    }
  }, [period])

  const handleExportCSV = () => {
    const rows = [
      ["Reporte de Rendimiento - EagleGaming Store"],
      ["Periodo", PERIOD_LABELS[period]],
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
            Gráficos interactivos de facturación, medios de cobro (Yape, Tarjeta y Efectivo) y rotación de hardware.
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

      {/* Selector de Período */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white p-3 shadow-sm">
        <span className="text-xs font-bold text-zinc-700 uppercase tracking-wider pl-2">
          Período del Informe:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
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
                className={`relative rounded-xl px-4 py-1.5 text-xs font-semibold transition-colors ${
                  active ? "text-white" : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="reportPeriodPill"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute inset-0 rounded-xl bg-[#ed1450] shadow-md shadow-rose-500/20"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* KPIs Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
            <ArrowUpRight size={14} /> {data.growthLabel}
          </div>
        </div>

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

      {/* Gráfico principal: Evolución temporal (Curva / Barras) */}
      <RevenueTrendChart
        series={data.series}
        totalRevenue={data.totalRevenue}
        periodLabel={PERIOD_LABELS[period]}
      />

      {/* Gráficos medios: Dona de Métodos de Cobro + Top Productos */}
      <div className="grid grid-cols-1 gap-6 2xl:grid-cols-2">
        <PaymentDonutChart channels={data.channels} totalRevenue={data.totalRevenue} />
        <TopProductsChart products={data.topProducts} />
      </div>

      {/* Gráfico inferior: Barras por Categoría de Hardware */}
      <CategoryRevenueChart categories={data.categories} />
    </div>
  )
}
