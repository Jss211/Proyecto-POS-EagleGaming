import { useMemo, useState } from "react"
import { motion } from "framer-motion"
import { Banknote, ShoppingCart, Package, TriangleAlert, ArrowRight, Users } from "lucide-react"
import Panel, { EmptyDashboardState } from "./DashboardPanel"
import DashboardDateFilter, { type DashboardFilter } from "./DashboardDateFilter"
import { SalesChart, PaymentsChart } from "./DashboardCharts"
import { TopProducts, Profitability, CashStatus, AfterSales, RecentActivity } from "./DashboardSections"
import { demoLowStock } from "./dashboard-demo"
import { formatDateTime, money, periodRange, summarizeDashboard, todayInLima, type DashboardSummary, type DashboardView } from "./dashboard-model"
import { useDashboardIndicators } from "./useDashboardIndicators"

const blank: DashboardView = { revenueCents: 0, units: 0, transactions: 0, previousRevenueCents: 0, growth: null,
  buckets: [], topProducts: [], recent: [], payments: [], activities: [] }

function DashboardContent({
  summary,
  rangeLabel,
  available, demo, ticketCents, cancelled,
}: {
  summary: DashboardView
  rangeLabel: string
  available: boolean
  demo?: DashboardSummary
  ticketCents?: number | null
  cancelled?: number
}) {
  const metrics = [
    {
      label: demo ? "Ventas netas" : "Ventas brutas confirmadas",
      value: available ? money(summary.revenueCents) : "—",
      detail: demo ? "Ingresos netos del período" : "Ventas completadas · sin ajuste por devoluciones",
      icon: Banknote,
      trend: summary.growth !== null ? `${summary.growth >= 0 ? "+" : ""}${summary.growth.toFixed(1)}%` : "Sin base comparable",
    },
    {
      label: "Transacciones",
      value: available ? String(summary.transactions) : "—",
      detail: cancelled === undefined ? "Operaciones en caja" : `${cancelled} anuladas excluidas`,
      icon: ShoppingCart,
      trend: available ? `${summary.transactions} ventas` : "—",
    },
    {
      label: "Productos vendidos",
      value: available ? String(summary.units) : "—",
      detail: "Unidades despachadas",
      icon: Package,
      trend: available ? `${summary.units} uds.` : "—",
    },
    {
      label: demo ? "Clientes atendidos" : "Ticket promedio",
      value: demo ? String(demo.newCustomers) : ticketCents == null ? "—" : money(ticketCents),
      detail: demo ? "Registros en sistema" : "Importe bruto por transacción confirmada",
      icon: Users,
      trend: demo ? "En tienda" : "PEN",
    },
  ]

  const lowStockCount = demo ? demoLowStock.length : "—"
  const lowStockDisplayList = demo ? demoLowStock : []

  return (
    <>
      {/* 4 Tarjetas KPI principales */}
      <section aria-label="Indicadores del período" className="eagle-dashboard-kpis">
        {metrics.map(({ label, value, detail, icon: Icon, trend }, index) => (
          <motion.article
            key={label}
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, delay: index * 0.07 }}
            whileHover={{ y: -3, transition: { duration: 0.2 } }}
            className="eagle-dashboard-card group relative min-w-0 rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs transition-all hover:border-rose-300 hover:shadow-lg hover:shadow-rose-500/5"
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex rounded-xl bg-gradient-to-br from-rose-50 to-rose-100/60 p-3 text-[#ed1450] shadow-xs">
                <Icon size={20} aria-hidden="true" />
              </span>
              <span className="inline-flex items-center rounded-lg bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 border border-zinc-200/60">
                {trend}
              </span>
            </div>
            <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">{label}</h3>
            <p className="mt-1.5 break-words font-gaming text-2xl font-bold tracking-tight text-zinc-900 group-hover:text-[#ed1450] transition-colors sm:text-3xl">
              {value}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-zinc-500">{detail}</p>
          </motion.article>
        ))}
      </section>

      {/* Grilla principal: Ventas + Atención al inventario */}
      <div className="eagle-dashboard-grid">
        <div className="eagle-dashboard-wide">
          <SalesChart summary={summary} rangeLabel={rangeLabel} available={available} />
        </div>

        {/* Tarjeta de Inventario */}
        <motion.section
          whileHover={{ y: -2 }}
          className="eagle-dashboard-card relative flex min-w-0 flex-col overflow-hidden rounded-2xl bg-[#141419] p-6 text-white sm:p-7 shadow-lg border border-white/5"
        >
          {/* Fondo estético gaming */}
          <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#ed1450]/20 blur-2xl" />
          <div aria-hidden="true" className="absolute -left-16 -bottom-16 h-48 w-48 rounded-full bg-rose-600/10 blur-2xl" />

          <div className="relative flex flex-1 flex-col items-start z-10">
            <div className="flex w-full items-center justify-between">
              <span className="rounded-xl border border-rose-400/30 bg-[#ed1450]/20 p-3 text-rose-400 shadow-sm">
                <TriangleAlert size={22} aria-hidden="true" />
              </span>
            </div>

            <h3 className="mt-5 text-lg font-bold font-gaming tracking-wide">Atención al inventario</h3>
            <p className="mt-2 flex items-baseline gap-3">
              <span className="text-5xl font-bold tracking-tight text-white font-gaming">{lowStockCount}</span>
              <span className="text-sm font-medium text-zinc-300">productos con stock crítico</span>
            </p>

            <p className="mt-3 text-xs leading-5 text-zinc-400">
              Monitoreo de existencias mínimas para evitar quiebres de inventario en tienda.
            </p>

            <ul className="my-5 w-full space-y-2 text-xs text-zinc-300 border-t border-b border-white/10 py-3.5">
              {lowStockDisplayList.map((name, i) => (
                <li key={i} className="flex items-center gap-2 truncate">
                  <span className="text-zinc-500 font-mono text-[10px]">—</span>
                  <span className="truncate">{name}</span>
                </li>
              ))}
            </ul>

            <motion.a
              href="#/inventario"
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="mt-auto inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#ed1450] to-rose-600 px-4 py-3 text-sm font-semibold text-white shadow-md shadow-rose-900/30 hover:from-[#d01046] hover:to-rose-700 transition-all"
            >
              Revisar existencias en inventario <ArrowRight size={16} aria-hidden="true" />
            </motion.a>
          </div>
        </motion.section>

        {/* Tabla de transacciones recientes */}
        <div className="eagle-dashboard-wide">
          <Panel title="Transacciones recientes" subtitle="Últimas ventas procesadas en el período seleccionado">
            {summary.recent.length === 0 ? (
              <EmptyDashboardState />
            ) : (
              <div className="min-w-0 w-full overflow-x-auto">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <caption className="sr-only">Transacciones comerciales del período</caption>
                  <thead className="border-y border-zinc-100 bg-zinc-50/70 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    <tr>
                      {[demo ? "Cliente" : "Cajero", "N.º Operación", "Método de pago", "Total", "Fecha y hora"].map(label => (
                        <th key={label} scope="col" className={`px-4 py-3 font-semibold ${label === "Total" ? "text-right" : ""}`}>
                          {label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {summary.recent.slice(0, 5).map(sale => (
                      <tr key={sale.id} className="hover:bg-zinc-50/80 transition-colors">
                        <th scope="row" className="px-4 py-3.5 font-semibold text-zinc-900">
                          {sale.actor}
                        </th>
                        <td className="px-4 py-3.5 text-xs font-medium text-zinc-500">{sale.folio}</td>
                        <td className="px-4 py-3.5 text-xs text-zinc-600">
                          <span className="inline-flex rounded-md bg-zinc-100 px-2 py-0.5 font-medium text-zinc-700">
                            {sale.method}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5 text-right font-bold tabular-nums text-zinc-900 font-gaming">
                          {money(sale.totalCents)}
                        </td>
                        <td className="px-4 py-3.5 text-xs tabular-nums text-zinc-500">
                          <time dateTime={sale.occurredAt}>{formatDateTime(sale.occurredAt)}</time>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <PaymentsChart summary={summary} available={available} />
        <div className="eagle-dashboard-wide">
          <TopProducts products={summary.topProducts} />
        </div>
        <Profitability summary={demo} />
      </div>

      <div className="eagle-dashboard-pair">
        <CashStatus demo={!!demo} />
        <AfterSales demo={!!demo} />
      </div>
      <RecentActivity activities={summary.activities} />
    </>
  )
}

export default function DashboardPage({ session }: { session?: string }) {
  const today = todayInLima()
  const [filter, setFilter] = useState<DashboardFilter>(() => ({ period: "week" }))
  const range = periodRange(filter.period, today)
  const dateFormat = new Intl.DateTimeFormat("es-PE", { dateStyle: "short", timeZone: "UTC" })
  const formatDate = (date: string) => dateFormat.format(new Date(`${date}T12:00:00Z`))
  const rangeLabel = `${formatDate(range.start)} al ${formatDate(range.end)}`
  const demo = useMemo(() => session ? undefined : summarizeDashboard({ start: range.start, end: range.end }, filter.period),
    [session, range.start, range.end, filter.period])
  const result = useDashboardIndicators(session, range, filter.period)
  const real = result?.ok ? result.value : undefined
  const message = !session ? "Datos de demostración."
    : !result ? "Cargando indicadores…" : result.ok ? (result.value.transactions === 0 ? "No hay ventas confirmadas en este período." : undefined)
    : result.reason === "FORBIDDEN" ? "Tu sesión no tiene permiso para consultar estos indicadores."
    : result.reason === "NETWORK" ? "No se pudo conectar para consultar los indicadores."
    : result.reason === "DISABLED" ? "Los indicadores REAL siguen deshabilitados."
    : "No se pudo verificar la respuesta de los indicadores."

  return (
    <div className="space-y-6">
      {/* Encabezado con estética gaming y selector de período */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">Resumen del negocio</h2>
          <p className="mt-1 text-sm text-zinc-500">Métricas comerciales y estado de inventario · EagleGaming POS.</p>
        </div>

        {/* Filtro de período dinámico con pastillas animadas */}
        <DashboardDateFilter filter={filter} onChange={setFilter} />
      </div>

      <div className="rounded-xl border border-zinc-200/80 bg-white px-4 py-2.5 text-xs text-zinc-500 shadow-xs">
        <strong>Período activo:</strong> {rangeLabel} · Hora de Lima.
        {message && <p role={result && !result.ok && result.reason !== "DISABLED" ? "alert" : "status"} className="mt-1">{message}</p>}
      </div>

      <DashboardContent summary={demo ?? real ?? blank} rangeLabel={rangeLabel} available={!!(demo || real)}
        demo={demo} ticketCents={real?.ticketCents} cancelled={real?.cancelled} />

      <footer className="border-t border-zinc-200 pt-4 text-xs leading-5 text-zinc-400">
        EagleGaming POS / ERP · Panel de métricas comerciales e inventario.
      </footer>
    </div>
  )
}
