import { useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Wallet,
  Plus,
  Lock,
  Coins,
  ArrowDownRight,
  ArrowUpRight,
  Search,
  CheckCircle2,
  Clock,
  History,
  User,
  Smartphone,
  CreditCard,
  Banknote,
} from "lucide-react"
import {
  MOVEMENT_META,
  formatDateTime,
  formatSoles,
  type CashMovement,
  type CashShift,
  type DenominationCount,
  type ShiftClosingReconciliation,
} from "./cash-model"
import {
  addCashMovement,
  closeShift,
  loadActiveShift,
  loadMovements,
  loadShiftHistory,
  openNewShift,
} from "./cash-demo"
import CashOpenModal from "./CashOpenModal"
import CashMovementModal from "./CashMovementModal"
import CashCloseModal from "./CashCloseModal"
import RealCashControls from "./RealCashControls"

export default function CashRegisterPage({ cashierEmail = "jordanpmrojasbazan@gmail.com", sessionIdentity }:
  { cashierEmail?: string; sessionIdentity?: string }) {
  const [activeShift, setActiveShift] = useState<CashShift | null>(loadActiveShift)
  const [movements, setMovements] = useState<CashMovement[]>(loadMovements)
  const [shiftHistory, setShiftHistory] = useState<CashShift[]>(loadShiftHistory)

  const [activeTab, setActiveTab] = useState<"MOVEMENTS" | "HISTORY">("MOVEMENTS")
  const [movementFilter, setMovementFilter] = useState<string>("ALL")
  const [query, setQuery] = useState("")

  // Modales
  const [isOpenModalOpen, setIsOpenModalOpen] = useState(false)
  const [isMovementModalOpen, setIsMovementModalOpen] = useState(false)
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  // Filtrado de movimientos del turno activo
  const filteredMovements = useMemo(() => {
    if (!activeShift) return []
    return movements
      .filter(m => m.shiftId === activeShift.id)
      .filter(m => {
        const q = query.trim().toLowerCase()
        const matchesQuery =
          !q ||
          m.description.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          (m.referenceCode && m.referenceCode.toLowerCase().includes(q)) ||
          m.performedBy.toLowerCase().includes(q)

        const matchesFilter =
          movementFilter === "ALL" ||
          (movementFilter === "EFECTIVO" && m.paymentMethod === "EFECTIVO") ||
          (movementFilter === "YAPE" && (m.paymentMethod === "YAPE" || m.paymentMethod === "PLIN")) ||
          (movementFilter === "TARJETA" && m.paymentMethod === "TARJETA")

        return matchesQuery && matchesFilter
      })
  }, [movements, activeShift, query, movementFilter])

  // KPIs del turno activo desglosados por canal
  const metrics = useMemo(() => {
    if (!activeShift) {
      return {
        initial: 0,
        cashSales: 0,
        yapeSales: 0,
        cardSales: 0,
        cashIngresos: 0,
        cashEgresos: 0,
        currentCashInDrawer: 0,
        totalRevenue: 0,
      }
    }

    const shiftMovements = movements.filter(m => m.shiftId === activeShift.id)
    let cSales = 0
    let ySales = 0
    let cdSales = 0
    let cIngresos = 0
    let cEgresos = 0

    for (const m of shiftMovements) {
      if (m.type === "VENTA_EFECTIVO") cSales += m.amount
      else if (m.type === "VENTA_YAPE_PLIN") ySales += m.amount
      else if (m.type === "VENTA_TARJETA") cdSales += m.amount
      else if (m.type === "INGRESO_MANUAL") cIngresos += m.amount
      else if (m.type === "EGRESO_MANUAL" || m.type === "DEVOLUCION_EFECTIVO") cEgresos += m.amount
    }

    const currentCashInDrawer = Math.round((activeShift.initialAmount + cSales + cIngresos - cEgresos) * 100) / 100
    const totalRevenue = Math.round((cSales + ySales + cdSales) * 100) / 100

    return {
      initial: activeShift.initialAmount,
      cashSales: cSales,
      yapeSales: ySales,
      cardSales: cdSales,
      cashIngresos: cIngresos,
      cashEgresos: cEgresos,
      currentCashInDrawer,
      totalRevenue,
    }
  }, [activeShift, movements])

  // Manejadores
  const handleOpenShift = (cashierName: string, initialAmount: number, notes?: string) => {
    const newShift = openNewShift(cashierName, cashierEmail, initialAmount, notes)
    setActiveShift(newShift)
    showNotification(`Turno ${newShift.shiftNumber} abierto exitosamente con ${formatSoles(initialAmount)} de fondo.`)
  }

  const handleSaveMovement = (data: Omit<CashMovement, "id" | "createdAt">) => {
    const newMov = addCashMovement(data)
    setMovements(prev => [newMov, ...prev])
    showNotification(`Movimiento de ${formatSoles(data.amount)} registrado en el turno.`)
  }

  const handleConfirmClose = (
    reconciliation: ShiftClosingReconciliation,
    denominations?: DenominationCount,
    notes?: string,
  ) => {
    if (!activeShift) return
    const closed = closeShift(activeShift, reconciliation, denominations, notes)
    setActiveShift(null)
    setShiftHistory(loadShiftHistory())
    showNotification(`Turno ${closed.shiftNumber} cerrado exitosamente. Arqueo completado.`)
  }

  return (
    <div className="space-y-6">
      {/* Alerta de notificación flotante */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 shadow-sm"
          >
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {sessionIdentity && <RealCashControls session={sessionIdentity} />}
      <p className="text-sm text-zinc-600">Caja DEMO · Los turnos y movimientos se guardan en este navegador.</p>
      {/* Banner de Estado del Turno de Caja */}
      {activeShift ? (
        <div className="rounded-2xl border border-zinc-200 bg-zinc-900 text-white p-6 shadow-md">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <div className="flex items-center gap-3">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-lg shadow-rose-500/20">
                  <Wallet size={24} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="text-xl font-bold font-gaming text-white">
                      Turno Activo: {activeShift.shiftNumber}
                    </h1>
                    <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      Caja Abierta
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-zinc-400">
                    <span className="flex items-center gap-1.5">
                      <User size={14} className="text-[#ed1450]" />
                      Cajero: <strong className="text-zinc-200">{activeShift.cashierName}</strong>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <Clock size={14} className="text-[#ed1450]" />
                      Apertura: {formatDateTime(activeShift.openedAt)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Acciones de Caja */}
            <div className="flex items-center gap-3">
              <button
                onClick={() => setIsMovementModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 px-4 py-2.5 text-xs font-semibold text-white border border-zinc-700 transition-all hover:scale-[1.02]"
              >
                <Plus size={16} className="text-[#ed1450]" />
                Registrar Movimiento Extra
              </button>
              <button
                onClick={() => setIsCloseModalOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
              >
                <Lock size={16} />
                Cerrar Caja (Arqueo)
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-zinc-300 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-50 text-[#ed1450] mb-4">
            <Lock size={28} />
          </div>
          <h2 className="text-xl font-bold font-gaming text-zinc-900">No hay turno de caja abierto</h2>
          <p className="mt-1.5 text-sm text-zinc-500 max-w-md mx-auto">
            Inicie un nuevo turno registrando el fondo inicial de sencillo para habilitar el cobro y control de efectivo.
          </p>
          <button
            onClick={() => setIsOpenModalOpen(true)}
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
          >
            <Coins size={18} />
            Abrir Turno de Caja
          </button>
        </div>
      )}

      {/* KPI Cards Multicanal */}
      {activeShift && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Efectivo en Cajón Físico */}
          <div className="rounded-2xl border-2 border-emerald-500/30 bg-emerald-50/20 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                Efectivo en Cajón (Mano)
              </span>
              <Banknote size={16} className="text-emerald-600" />
            </div>
            <p className="mt-2 text-2xl font-black tracking-tight text-zinc-900 font-mono">
              {formatSoles(metrics.currentCashInDrawer)}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Fondo {formatSoles(metrics.initial)} + Ventas {formatSoles(metrics.cashSales)}
            </p>
          </div>

          {/* Yape y Plin */}
          <div className="rounded-2xl border border-purple-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-purple-800">
                Billeteras (Yape / Plin)
              </span>
              <Smartphone size={16} className="text-purple-600" />
            </div>
            <p className="mt-2 text-2xl font-black tracking-tight text-purple-700 font-mono">
              {formatSoles(metrics.yapeSales)}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Cobrado directo en app móvil
            </p>
          </div>

          {/* Tarjetas POS */}
          <div className="rounded-2xl border border-blue-200 bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-blue-800">
                Tarjetas (POS)
              </span>
              <CreditCard size={16} className="text-blue-600" />
            </div>
            <p className="mt-2 text-2xl font-black tracking-tight text-blue-700 font-mono">
              {formatSoles(metrics.cardSales)}
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-500">
              Vouchers Izipay / Niubiz
            </p>
          </div>

          {/* Total Ventas Turno */}
          <div className="rounded-2xl border-2 border-[#ed1450]/20 bg-rose-50/40 p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#ed1450]">
                Ventas Totales del Turno
              </span>
              <Coins size={16} className="text-[#ed1450]" />
            </div>
            <p className="mt-2 text-2xl font-black tracking-tight text-zinc-900 font-mono">
              {formatSoles(metrics.totalRevenue)}
            </p>
            <p className="mt-0.5 text-[11px] text-[#ed1450]/80 font-medium">
              Efectivo + Yape + Tarjetas
            </p>
          </div>
        </div>
      )}

      {/* Pestañas de Vista */}
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
        <button
          onClick={() => setActiveTab("MOVEMENTS")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === "MOVEMENTS"
              ? "bg-zinc-900 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <Coins size={15} />
          Movimientos del Turno Actual
        </button>
        <button
          onClick={() => setActiveTab("HISTORY")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
            activeTab === "HISTORY"
              ? "bg-zinc-900 text-white shadow-sm"
              : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
          }`}
        >
          <History size={15} />
          Historial de Cierres ({shiftHistory.length})
        </button>
      </div>

      {/* Contenido Pestaña 1: Movimientos */}
      {activeTab === "MOVEMENTS" && (
        <div className="space-y-4">
          {/* Filtros */}
          <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5 shadow-sm md:flex-row md:items-center md:justify-between">
            <div className="relative flex-1">
              <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                placeholder="Buscar por detalle, categoría, número de operación o voucher..."
                value={query}
                onChange={e => setQuery(e.target.value)}
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2 pl-10 pr-4 text-xs text-zinc-800 placeholder-zinc-400 focus:border-[#ed1450] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
              />
            </div>

            <div className="flex items-center gap-1.5 overflow-x-auto">
              {[
                { id: "ALL", label: "Todos los medios" },
                { id: "EFECTIVO", label: "Efectivo" },
                { id: "YAPE", label: "Yape / Plin" },
                { id: "TARJETA", label: "Tarjetas POS" },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setMovementFilter(tab.id)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                    movementFilter === tab.id
                      ? "bg-zinc-900 text-white shadow-sm"
                      : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Tabla de Movimientos */}
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="py-3 px-4">Canal / Método</th>
                    <th className="py-3 px-4">Detalle de la Operación</th>
                    <th className="py-3 px-4">Referencia</th>
                    <th className="py-3 px-4">Hora</th>
                    <th className="py-3 px-4">Cajero</th>
                    <th className="py-3 px-4 text-right">Monto</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {!activeShift || filteredMovements.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-zinc-400">
                        <Coins size={32} className="mx-auto mb-2 text-zinc-300" />
                        <p className="font-semibold text-zinc-600">
                          {!activeShift
                            ? "No hay un turno abierto para listar movimientos."
                            : "No se encontraron movimientos registrados con este filtro."}
                        </p>
                      </td>
                    </tr>
                  ) : (
                    filteredMovements.map(m => {
                      const meta = MOVEMENT_META[m.type]
                      return (
                        <tr key={m.id} className="hover:bg-zinc-50 transition-colors">
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}
                            >
                              {meta.iconType === "yape" ? (
                                <Smartphone size={12} />
                              ) : meta.iconType === "card" ? (
                                <CreditCard size={12} />
                              ) : meta.isPositive ? (
                                <ArrowDownRight size={12} />
                              ) : (
                                <ArrowUpRight size={12} />
                              )}
                              {meta.label}
                            </span>
                          </td>
                          <td className="py-3 px-4 font-medium text-zinc-800">{m.description}</td>
                          <td className="py-3 px-4 text-zinc-500 font-mono text-[11px]">
                            {m.referenceCode || "—"}
                          </td>
                          <td className="py-3 px-4 text-zinc-500 font-mono text-[11px]">
                            {formatDateTime(m.createdAt)}
                          </td>
                          <td className="py-3 px-4 text-zinc-600">{m.performedBy}</td>
                          <td
                            className={`py-3 px-4 text-right font-bold text-xs ${
                              meta.isPositive ? "text-zinc-900" : "text-rose-600"
                            }`}
                          >
                            {meta.isPositive ? "+" : "-"}
                            {formatSoles(m.amount)}
                          </td>
                        </tr>
                      )
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Contenido Pestaña 2: Historial de Cierres de Turno */}
      {activeTab === "HISTORY" && (
        <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="py-3 px-4">Turno</th>
                  <th className="py-3 px-4">Cajero</th>
                  <th className="py-3 px-4">Cierre</th>
                  <th className="py-3 px-4 text-right">Efectivo Físico</th>
                  <th className="py-3 px-4 text-right">Yape / Plin</th>
                  <th className="py-3 px-4 text-right">Tarjetas POS</th>
                  <th className="py-3 px-4 text-right">Venta Total</th>
                  <th className="py-3 px-4 text-center">Estado Cajón</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {shiftHistory.map(shift => {
                  const diff = shift.difference ?? 0
                  const rec = shift.reconciliation
                  return (
                    <tr key={shift.id} className="hover:bg-zinc-50 transition-colors">
                      <td className="py-3.5 px-4 font-mono font-bold text-zinc-900">
                        {shift.shiftNumber}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-zinc-800">
                        {shift.cashierName}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500 text-[11px]">
                        {shift.closedAt ? formatDateTime(shift.closedAt) : "—"}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-bold text-zinc-900">
                        {formatSoles(shift.countedAmount ?? shift.expectedAmount ?? 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-purple-700 font-semibold">
                        {formatSoles(rec?.confirmedYape ?? 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-blue-700 font-semibold">
                        {formatSoles(rec?.confirmedCard ?? 0)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-[#ed1450] font-mono">
                        {formatSoles(rec?.totalRevenue ?? (shift.countedAmount ?? 0))}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        {diff === 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 size={12} />
                            Cuadrado
                          </span>
                        ) : diff > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                            +{formatSoles(diff)}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-[#ed1450] border border-rose-200">
                            {formatSoles(diff)}
                          </span>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modales */}
      <CashOpenModal
        isOpen={isOpenModalOpen}
        onClose={() => setIsOpenModalOpen(false)}
        onConfirmOpen={handleOpenShift}
        defaultCashierName={activeShift?.cashierName || "Jordan Rojas"}
      />

      {activeShift && (
        <CashMovementModal
          isOpen={isMovementModalOpen}
          onClose={() => setIsMovementModalOpen(false)}
          shiftId={activeShift.id}
          cashierName={activeShift.cashierName}
          onSaveMovement={handleSaveMovement}
        />
      )}

      {activeShift && (
        <CashCloseModal
          isOpen={isCloseModalOpen}
          onClose={() => setIsCloseModalOpen(false)}
          shift={activeShift}
          movements={movements}
          onConfirmClose={handleConfirmClose}
        />
      )}
    </div>
  )
}
