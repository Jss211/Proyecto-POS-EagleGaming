import { useEffect, useId, useRef, useState } from "react"
import { motion } from "framer-motion"
import {
  BarChart3,
  TrendingUp,
  Smartphone,
  CreditCard,
  Banknote,
  PieChart,
  Layers,
} from "lucide-react"
import {
  formatCompactSoles,
  formatSoles,
  type CategoryShareMetric,
  type PaymentChannelShare,
  type RevenueSeriesPoint,
  type TopProductMetric,
} from "./reports-model"

/**
 * Gráfico interactivo de evolución de ventas a ancho completo (Curva/Área o Barras SVG).
 * Usa ResizeObserver para ocupar el 100% del ancho disponible sin márgenes vacíos.
 */
export function RevenueTrendChart({
  series,
  totalRevenue,
  periodLabel,
}: {
  series: RevenueSeriesPoint[]
  totalRevenue: number
  periodLabel: string
}) {
  const gradId = useId()
  const containerRef = useRef<HTMLDivElement>(null)
  const [chartWidth, setChartWidth] = useState(860)
  const [chartType, setChartType] = useState<"area" | "bars">("bars")
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  useEffect(() => {
    const el = containerRef.current
    if (!el) return
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width)
      if (w > 0) setChartWidth(Math.max(460, w))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const svgHeight = 320
  const padLeft = 64
  const padRight = 28
  const padTop = 36
  const padBottom = 40
  const plotW = Math.max(200, chartWidth - padLeft - padRight)
  const plotH = svgHeight - padTop - padBottom

  const maxVal = Math.max(100, ...series.map(p => p.amount))
  const stepUnit = maxVal >= 50000 ? 10000 : maxVal >= 10000 ? 5000 : maxVal >= 2000 ? 1000 : 250
  const niceMax = Math.ceil((maxVal * 1.12) / stepUnit) * stepUnit

  const points = series.map((pt, i) => {
    const x =
      series.length === 1
        ? padLeft + plotW / 2
        : padLeft + (i / (series.length - 1)) * plotW
    const y = padTop + plotH - (pt.amount / niceMax) * plotH
    return { ...pt, x, y }
  })

  const linePath = points
    .map((pt, idx) => {
      if (idx === 0) return `M ${pt.x} ${pt.y}`
      const prev = points[idx - 1]
      const cx = (prev.x + pt.x) / 2
      return `C ${cx} ${prev.y}, ${cx} ${pt.y}, ${pt.x} ${pt.y}`
    })
    .join(" ")

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x} ${padTop + plotH} L ${points[0].x} ${padTop + plotH} Z`
      : ""

  const slotW = plotW / Math.max(1, series.length)
  const barW = Math.min(64, Math.max(22, slotW * 0.56))
  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : null
  const peakPoint = series.reduce(
    (best, cur) => (cur.amount > best.amount ? cur : best),
    series[0] ?? { label: "—", amount: 0, transactions: 0 },
  )

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <TrendingUp size={18} className="text-[#ed1450]" />
            Evolución de Ventas ({periodLabel})
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Total del período: <strong className="text-zinc-900">{formatSoles(totalRevenue)}</strong> · Punto más alto:{" "}
            <strong className="text-[#ed1450]">
              {peakPoint.label} ({formatSoles(peakPoint.amount)})
            </strong>
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
          <button
            type="button"
            onClick={() => setChartType("bars")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
              chartType === "bars" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <BarChart3 size={14} />
            Barras
          </button>
          <button
            type="button"
            onClick={() => setChartType("area")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
              chartType === "area" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <TrendingUp size={14} />
            Curva
          </button>
        </div>
      </div>

      {/* Barra informativa superior */}
      <div className="flex min-h-[38px] items-center justify-between rounded-xl border border-zinc-100 bg-zinc-50/80 px-4 py-2 text-xs">
        {activePoint ? (
          <>
            <span className="font-bold text-zinc-900">
              {activePoint.label} · {activePoint.transactions} {activePoint.transactions === 1 ? "operación" : "operaciones"}
            </span>
            <span className="font-mono text-sm font-extrabold text-[#ed1450]">
              {formatSoles(activePoint.amount)}
            </span>
          </>
        ) : (
          <span className="text-zinc-500">
            Cada barra/punto muestra el importe recaudado arriba. Pasa el cursor para ver el número de operaciones.
          </span>
        )}
      </div>

      <div ref={containerRef} className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartWidth} ${svgHeight}`}
          width="100%"
          height={svgHeight}
          className="block w-full min-w-[460px] select-none overflow-visible"
          role="img"
          aria-label={`Gráfico de evolución de ventas: ${periodLabel}`}
        >
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#ed1450" stopOpacity="0.30" />
              <stop offset="100%" stopColor="#ed1450" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Cuadrícula horizontal */}
          {[0, 0.25, 0.5, 0.75, 1].map(ratio => {
            const val = niceMax * ratio
            const y = padTop + plotH - ratio * plotH
            return (
              <g key={ratio}>
                <line
                  x1={padLeft}
                  x2={chartWidth - padRight}
                  y1={y}
                  y2={y}
                  stroke="#e4e4e7"
                  strokeOpacity={ratio === 0 ? 1 : 0.6}
                  strokeDasharray={ratio > 0 ? "4 4" : undefined}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  fill="#71717a"
                  fontSize="11"
                  fontWeight="600"
                >
                  {val === 0 ? "S/ 0" : formatCompactSoles(val)}
                </text>
              </g>
            )
          })}

          {chartType === "area" ? (
            <>
              <motion.path
                key={`area-${periodLabel}-${chartWidth}`}
                d={areaPath}
                fill={`url(#${gradId})`}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.45 }}
              />

              <motion.path
                key={`line-${periodLabel}-${chartWidth}`}
                d={linePath}
                fill="none"
                stroke="#ed1450"
                strokeWidth="3.5"
                strokeLinecap="round"
                initial={{ pathLength: 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.65, ease: "easeOut" }}
              />

              {activePoint && (
                <line
                  x1={activePoint.x}
                  x2={activePoint.x}
                  y1={padTop}
                  y2={padTop + plotH}
                  stroke="#ed1450"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  opacity="0.45"
                />
              )}

              {points.map((pt, idx) => {
                const isActive = hoveredIdx === idx
                const isPeak = pt.amount === maxVal
                return (
                  <g
                    key={pt.label}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                  >
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={isActive ? 8 : isPeak ? 6 : 5}
                      fill={isActive || isPeak ? "#ed1450" : "#ffffff"}
                      stroke="#ed1450"
                      strokeWidth="2.5"
                      className="transition-all duration-150"
                    />
                    <text
                      x={pt.x}
                      y={pt.y - 12}
                      textAnchor="middle"
                      fill={isActive || isPeak ? "#ed1450" : "#3f3f46"}
                      fontSize="11"
                      fontWeight="700"
                    >
                      {formatCompactSoles(pt.amount)}
                    </text>
                    <rect
                      x={pt.x - slotW / 2}
                      y={padTop}
                      width={slotW}
                      height={plotH + 30}
                      fill="transparent"
                    />
                    <text
                      x={pt.x}
                      y={svgHeight - 10}
                      textAnchor="middle"
                      fill={isActive ? "#18181b" : "#52525b"}
                      fontSize="12"
                      fontWeight={isActive || isPeak ? "700" : "500"}
                    >
                      {pt.label}
                    </text>
                  </g>
                )
              })}
            </>
          ) : (
            series.map((pt, idx) => {
              const barHeight = Math.max(8, (pt.amount / niceMax) * plotH)
              const x = padLeft + idx * slotW + (slotW - barW) / 2
              const y = padTop + plotH - barHeight
              const isPeak = pt.amount === maxVal
              const isActive = hoveredIdx === idx

              return (
                <g
                  key={pt.label}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                >
                  {isActive && (
                    <rect
                      x={padLeft + idx * slotW + 4}
                      y={padTop}
                      width={Math.max(10, slotW - 8)}
                      height={plotH}
                      rx="10"
                      fill="#ed1450"
                      opacity="0.06"
                    />
                  )}

                  <motion.rect
                    key={`bar-${periodLabel}-${pt.label}`}
                    x={x}
                    width={barW}
                    rx="8"
                    fill={isPeak || isActive ? "#ed1450" : "#27272a"}
                    opacity={hoveredIdx === null || isActive ? 1 : 0.45}
                    initial={{ y: padTop + plotH, height: 0 }}
                    animate={{ y, height: barHeight }}
                    transition={{ duration: 0.45, delay: idx * 0.03 }}
                  />

                  {/* Etiqueta con el monto directamente encima de cada barra */}
                  <text
                    x={x + barW / 2}
                    y={Math.max(14, y - 8)}
                    textAnchor="middle"
                    fill={isPeak || isActive ? "#ed1450" : "#3f3f46"}
                    fontSize="11.5"
                    fontWeight="700"
                  >
                    {formatCompactSoles(pt.amount)}
                  </text>

                  <rect
                    x={padLeft + idx * slotW}
                    y={padTop}
                    width={slotW}
                    height={plotH + 30}
                    fill="transparent"
                  />

                  <text
                    x={x + barW / 2}
                    y={svgHeight - 10}
                    textAnchor="middle"
                    fill={isActive ? "#18181b" : "#52525b"}
                    fontSize="12"
                    fontWeight={isActive || isPeak ? "700" : "600"}
                  >
                    {pt.label}
                  </text>
                </g>
              )
            })
          )}
        </svg>
      </div>
    </div>
  )
}

/**
 * Gráfico circular tipo Dona SVG ampliado para distribución por método de pago.
 */
export function PaymentDonutChart({
  channels,
  totalRevenue,
}: {
  channels: PaymentChannelShare[]
  totalRevenue: number
}) {
  const [activeChannel, setActiveChannel] = useState<string | null>(null)
  const radius = 84
  const circumference = 2 * Math.PI * radius
  let cumulativePct = 0

  const selected = channels.find(c => c.channel === activeChannel)
  const digitalShare = Math.round(
    ((channels[0]?.percentage ?? 0) + (channels[1]?.percentage ?? 0)) * 10,
  ) / 10

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <PieChart size={18} className="text-[#ed1450]" />
            Distribución por Método de Cobro
          </h2>
          <p className="text-xs text-zinc-500">Cuánto ingresó por Yape/Plin, Tarjeta y Efectivo</p>
        </div>
        <span className="rounded-full bg-purple-50 border border-purple-200 px-3 py-1 text-xs font-bold text-purple-700">
          {digitalShare}% Digital
        </span>
      </div>

      <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)] md:items-center">
        {/* Gráfico Dona SVG más grande y legible */}
        <div className="relative mx-auto h-56 w-56 shrink-0">
          <svg viewBox="0 0 220 220" className="h-full w-full">
            <circle cx="110" cy="110" r={radius} fill="none" stroke="#f4f4f5" strokeWidth="28" />
            {channels.map(ch => {
              const segLen = (ch.percentage / 100) * circumference
              const startOffset = (cumulativePct / 100) * circumference
              cumulativePct += ch.percentage
              const isHovered = activeChannel === ch.channel

              return (
                <circle
                  key={ch.channel}
                  cx="110"
                  cy="110"
                  r={radius}
                  fill="none"
                  stroke={ch.colorHex}
                  strokeWidth={isHovered ? 33 : 28}
                  strokeDasharray={`${segLen} ${Math.max(0, circumference - segLen)}`}
                  strokeDashoffset={-startOffset}
                  transform="rotate(-90 110 110)"
                  className="cursor-pointer transition-all duration-200"
                  style={{ opacity: activeChannel === null || isHovered ? 1 : 0.4 }}
                  onMouseEnter={() => setActiveChannel(ch.channel)}
                  onMouseLeave={() => setActiveChannel(null)}
                />
              )
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-5 text-center">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              {selected ? selected.channel : "Total Cobrado"}
            </span>
            <span className="mt-1 font-mono text-lg font-black text-zinc-900">
              {selected ? `${selected.percentage}%` : formatCompactSoles(totalRevenue)}
            </span>
            <span className="text-xs font-mono font-semibold text-zinc-500">
              {selected ? formatSoles(selected.amount) : "100% ventas"}
            </span>
          </div>
        </div>

        {/* Leyenda clara y detallada */}
        <div className="space-y-3">
          {channels.map(channel => {
            const isHovered = activeChannel === channel.channel
            const Icon =
              channel.channel === "Yape / Plin"
                ? Smartphone
                : channel.channel === "Tarjetas POS"
                ? CreditCard
                : Banknote

            return (
              <div
                key={channel.channel}
                onMouseEnter={() => setActiveChannel(channel.channel)}
                onMouseLeave={() => setActiveChannel(null)}
                className={`cursor-pointer rounded-xl border p-3.5 transition-all ${
                  isHovered
                    ? "border-rose-300 bg-rose-50/40 shadow-sm"
                    : "border-zinc-200 bg-zinc-50/40 hover:bg-zinc-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-zinc-900">
                    <span
                      className="inline-block h-3 w-3 rounded-full shrink-0"
                      style={{ backgroundColor: channel.colorHex }}
                    />
                    <Icon size={16} style={{ color: channel.colorHex }} />
                    {channel.channel}
                  </span>
                  <span className="rounded-lg bg-white px-2.5 py-0.5 text-xs font-extrabold text-[#ed1450] border border-zinc-200">
                    {channel.percentage}%
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between text-xs text-zinc-500">
                  <span>{channel.count} operaciones registradas</span>
                  <strong className="font-mono text-sm font-bold text-zinc-900">
                    {formatSoles(channel.amount)}
                  </strong>
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/**
 * Gráfico amplio de barras verticales para ingresos por categoría de hardware.
 */
export function CategoryRevenueChart({
  categories,
}: {
  categories: CategoryShareMetric[]
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const maxAmount = Math.max(1, ...categories.map(c => c.amount))

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <Layers size={18} className="text-[#ed1450]" />
            Ventas por Categoría de Hardware
          </h2>
          <p className="text-xs text-zinc-500">Qué líneas de productos generan mayores ingresos en tienda</p>
        </div>
      </div>

      {/* Columnas altas y bien espaciadas */}
      <div className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-5">
        {categories.map((cat, idx) => {
          const heightPct = Math.max(16, Math.round((cat.amount / maxAmount) * 100))
          const isHovered = hoveredIdx === idx
          return (
            <div
              key={cat.category}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
              className="flex flex-col items-center rounded-2xl border border-zinc-200/80 bg-zinc-50/50 p-4 transition-all hover:border-rose-200 hover:bg-rose-50/30"
            >
              <span className="font-mono text-sm font-extrabold text-zinc-900">
                {formatSoles(cat.amount)}
              </span>
              <span className="mt-0.5 rounded-full bg-white px-2 py-0.5 text-[11px] font-bold text-[#ed1450] border border-zinc-200">
                {cat.percentage}% del total
              </span>

              <div className="my-4 flex h-44 w-full items-end justify-center">
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: `${heightPct}%` }}
                  transition={{ duration: 0.6, delay: idx * 0.06 }}
                  style={{ backgroundColor: isHovered ? "#ed1450" : cat.colorHex }}
                  className="w-14 rounded-t-xl shadow-sm transition-colors"
                />
              </div>

              <span className="text-center text-xs font-bold text-zinc-900">
                {cat.category}
              </span>
              <span className="mt-0.5 text-[11px] font-medium text-zinc-500">
                {cat.units} unidades
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

/**
 * Ranking Top Productos con barras amplias y comparativa Ingresos vs Unidades.
 */
export function TopProductsChart({
  products,
}: {
  products: TopProductMetric[]
}) {
  const [metric, setMetric] = useState<"sales" | "units">("sales")
  const maxSales = Math.max(1, ...products.map(p => p.totalSales))
  const maxUnits = Math.max(1, ...products.map(p => p.unitsSold))

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-zinc-900 flex items-center gap-2">
            <BarChart3 size={18} className="text-[#ed1450]" />
            Ranking Top Productos Gaming
          </h2>
          <p className="text-xs text-zinc-500">Comparativa de productos más vendidos del período</p>
        </div>

        <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
          <button
            type="button"
            onClick={() => setMetric("sales")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              metric === "sales" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Ingresos (S/)
          </button>
          <button
            type="button"
            onClick={() => setMetric("units")}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
              metric === "units" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            Unidades
          </button>
        </div>
      </div>

      <div className="space-y-4 pt-1">
        {products.map((prod, idx) => {
          const widthPct =
            metric === "sales"
              ? Math.round((prod.totalSales / maxSales) * 100)
              : Math.round((prod.unitsSold / maxUnits) * 100)

          return (
            <div key={prod.name} className="rounded-xl border border-zinc-100 bg-zinc-50/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-zinc-900 text-xs font-bold text-white">
                    {idx + 1}
                  </span>
                  <div className="min-w-0">
                    <span className="block font-bold text-zinc-900">{prod.name}</span>
                    <span className="text-[11px] text-zinc-500">{prod.category}</span>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <strong className="block font-mono text-sm font-extrabold text-[#ed1450]">
                    {formatSoles(prod.totalSales)}
                  </strong>
                  <span className="text-[11px] font-semibold text-zinc-600">
                    {prod.unitsSold} unidades
                  </span>
                </div>
              </div>
              <div className="h-3.5 w-full overflow-hidden rounded-full bg-zinc-200/70">
                <motion.div
                  key={`${metric}-${prod.name}`}
                  initial={{ width: 0 }}
                  animate={{ width: `${widthPct}%` }}
                  transition={{ duration: 0.65, ease: "easeOut", delay: idx * 0.06 }}
                  className="h-full rounded-full bg-gradient-to-r from-rose-500 to-[#ed1450]"
                />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
