import { useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Wrench,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Eye,
  AlertCircle,
  CheckCheck,
} from "lucide-react"
import {
  SERVICE_STATUS_META,
  DEVICE_TYPE_LABELS,
  formatDate,
  formatSoles,
  type ServiceStatus,
  type TechOrder,
} from "./tech-service-model"
import { loadTechOrdersStore, saveTechOrdersStore } from "./tech-service-demo"
import TechOrderModal from "./TechOrderModal"
import TechOrderDetailModal from "./TechOrderDetailModal"

export default function TechServicePage() {
  const [orders, setOrders] = useState<TechOrder[]>(loadTechOrdersStore)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("ALL")

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<TechOrder | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  // Filtrado reactivo
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const q = query.trim().toLowerCase()
      const matchesQuery =
        !q ||
        o.code.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q) ||
        o.brandModel.toLowerCase().includes(q) ||
        (o.serialNumber && o.serialNumber.toLowerCase().includes(q))

      const matchesStatus = statusFilter === "ALL" || o.status === statusFilter

      return matchesQuery && matchesStatus
    })
  }, [orders, query, statusFilter])

  // KPIs
  const metrics = useMemo(() => {
    const active = orders.filter(o => o.status !== "ENTREGADO").length
    const inRepair = orders.filter(o => o.status === "EN_REPARACION").length
    const waitingPart = orders.filter(o => o.status === "ESPERANDO_REPUESTO").length
    const ready = orders.filter(o => o.status === "LISTO_ENTREGA").length

    return { active, inRepair, waitingPart, ready }
  }, [orders])

  // Crear nueva orden
  const handleSaveOrder = (data: Omit<TechOrder, "id" | "code" | "createdAt" | "updatedAt">) => {
    const code = `ST-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
    const newOrder: TechOrder = {
      ...data,
      id: `tech-${Date.now().toString().slice(-4)}`,
      code,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const updated = [newOrder, ...orders]
    setOrders(updated)
    saveTechOrdersStore(updated)
    showNotification(`Orden de taller ${code} creada exitosamente.`)
  }

  // Actualizar estado y diagnóstico
  const handleUpdateStatus = (id: string, newStatus: ServiceStatus, diagnosis?: string) => {
    const updated = orders.map(o => {
      if (o.id !== id) return o
      return {
        ...o,
        status: newStatus,
        techDiagnosis: diagnosis !== undefined ? diagnosis : o.techDiagnosis,
        updatedAt: new Date().toISOString(),
        deliveredAt: newStatus === "ENTREGADO" ? new Date().toISOString() : o.deliveredAt,
      }
    })
    setOrders(updated)
    saveTechOrdersStore(updated)

    if (selectedOrder && selectedOrder.id === id) {
      setSelectedOrder({
        ...selectedOrder,
        status: newStatus,
        techDiagnosis: diagnosis !== undefined ? diagnosis : selectedOrder.techDiagnosis,
        updatedAt: new Date().toISOString(),
      })
    }

    showNotification(`Estado de la orden actualizado a: ${SERVICE_STATUS_META[newStatus].label}`)
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">
              Servicio Técnico y Taller Gamer
            </h1>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-[#ed1450] border border-rose-200">
              Mantenimiento & Ensamble
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Control de equipos en taller, armado de PCs a medida, cambio de pasta térmica, reparación y entrega.
          </p>
        </div>

        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ed1450] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 hover:bg-[#d01046] transition-all hover:scale-[1.02]"
        >
          <Plus size={18} />
          Nueva Orden de Taller
        </button>
      </div>

      {/* Alerta flotante */}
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

      {/* Tarjetas KPI */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Activos en taller */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Equipos en Taller
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Clock size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">{metrics.active}</p>
          <p className="mt-1 text-xs text-zinc-500">PCs y laptops en proceso de trabajo</p>
        </div>

        {/* En Reparación */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              En Reparación / Ensamble
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Wrench size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">{metrics.inRepair}</p>
          <p className="mt-1 text-xs text-zinc-500">En banco de trabajo con técnico</p>
        </div>

        {/* Esperando Repuesto */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Esperando Repuesto
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <AlertCircle size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-amber-600">{metrics.waitingPart}</p>
          <p className="mt-1 text-xs text-zinc-500">Pieza solicitada para continuar</p>
        </div>

        {/* Listos para Entrega */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Listos para Recojo
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCheck size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-emerald-600">{metrics.ready}</p>
          <p className="mt-1 text-xs text-zinc-500">Avisar a cliente para recojo y cobro</p>
        </div>
      </div>

      {/* Buscador y Filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            placeholder="Buscar por código ST, cliente, WhatsApp, modelo de PC o laptop..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2.5 pl-10 pr-4 text-xs text-zinc-800 placeholder-zinc-400 focus:border-[#ed1450] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "ALL", label: "Todos" },
            { id: "EN_REPARACION", label: "En Reparación" },
            { id: "ESPERANDO_REPUESTO", label: "Repuestos" },
            { id: "LISTO_ENTREGA", label: "Listos" },
            { id: "ENTREGADO", label: "Entregados" },
          ].map(tab => (
            <button
              key={tab.id}
              onClick={() => setStatusFilter(tab.id)}
              className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                statusFilter === tab.id
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tabla de Órdenes de Taller */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-3 px-4">Orden</th>
                <th className="py-3 px-4">Dispositivo</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4">Presupuesto</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4">Ingreso</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-400">
                    <Wrench size={36} className="mx-auto mb-2 text-zinc-300" />
                    <p className="font-semibold text-zinc-600">No hay órdenes de servicio técnico</p>
                    <p className="text-xs text-zinc-400">Cree una nueva orden de taller para recepcionar un equipo</p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map(order => {
                  const meta = SERVICE_STATUS_META[order.status]
                  const pending = Math.max(0, order.costEstimate - order.advancePayment)
                  return (
                    <motion.tr
                      key={order.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="hover:bg-zinc-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-zinc-900">
                        {order.code}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-zinc-900">{order.brandModel}</div>
                        <div className="text-[11px] text-zinc-400">
                          {DEVICE_TYPE_LABELS[order.deviceType]}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-zinc-900">{order.customerName}</div>
                        <div className="text-[11px] text-zinc-400">{order.customerPhone}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-zinc-900 font-mono">
                          {formatSoles(order.costEstimate)}
                        </div>
                        {pending > 0 ? (
                          <div className="text-[10px] text-[#ed1450] font-semibold">
                            Resta: {formatSoles(pending)}
                          </div>
                        ) : (
                          <div className="text-[10px] text-emerald-600 font-semibold">
                            Pagado 100%
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500 text-[11px]">
                        {formatDate(order.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => setSelectedOrder(order)}
                          className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
                          title="Ver detalle y actualizar orden"
                        >
                          <Eye size={16} />
                        </button>
                      </td>
                    </motion.tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modales */}
      <TechOrderModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSaveOrder={handleSaveOrder}
      />

      <TechOrderDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  )
}
