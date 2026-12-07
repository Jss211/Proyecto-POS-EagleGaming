import { useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ShoppingBag,
  Plus,
  Search,
  CheckCircle2,
  Clock,
  Truck,
  Eye,
  PackageCheck,
} from "lucide-react"
import {
  PURCHASE_DOC_LABELS,
  PURCHASE_STATUS_META,
  formatDate,
  formatSoles,
  type PurchaseOrder,
  type PurchaseStatus,
} from "./purchases-model"
import { loadPurchasesStore, savePurchasesStore } from "./purchases-demo"
import PurchaseCreateModal from "./PurchaseCreateModal"
import PurchaseDetailModal from "./PurchaseDetailModal"

export default function PurchasesPage() {
  const [orders, setOrders] = useState<PurchaseOrder[]>(loadPurchasesStore)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("ALL")

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [selectedOrder, setSelectedOrder] = useState<PurchaseOrder | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  // Filtrado reactivo de órdenes
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const q = query.trim().toLowerCase()
      const matchesQuery =
        !q ||
        o.code.toLowerCase().includes(q) ||
        o.supplierName.toLowerCase().includes(q) ||
        o.supplierRuc.includes(q) ||
        o.invoiceNumber.toLowerCase().includes(q) ||
        o.items.some(item => item.name.toLowerCase().includes(q))

      const matchesStatus = statusFilter === "ALL" || o.status === statusFilter

      return matchesQuery && matchesStatus
    })
  }, [orders, query, statusFilter])

  // KPIs
  const metrics = useMemo(() => {
    const totalSpent = orders
      .filter(o => o.status !== "ANULADA")
      .reduce((acc, o) => acc + o.total, 0)
    const received = orders.filter(o => o.status === "RECIBIDA").length
    const inTransit = orders.filter(o => o.status === "EN_TRANSITO").length
    const pending = orders.filter(o => o.status === "PENDIENTE").length

    return { totalSpent, received, inTransit, pending }
  }, [orders])

  // Registrar nueva orden
  const handleCreateOrder = (data: Omit<PurchaseOrder, "id" | "orderedAt">) => {
    const newOrder: PurchaseOrder = {
      ...data,
      id: `po-${Date.now().toString().slice(-4)}`,
      orderedAt: new Date().toISOString(),
    }
    const updated = [newOrder, ...orders]
    setOrders(updated)
    savePurchasesStore(updated)
    showNotification(`Orden ${newOrder.code} registrada e ingresada al almacén con éxito.`)
  }

  // Confirmar recepción en almacén
  const handleMarkReceived = (orderId: string) => {
    const updated = orders.map(o => {
      if (o.id !== orderId) return o
      return {
        ...o,
        status: "RECIBIDA" as PurchaseStatus,
        receivedAt: new Date().toISOString(),
      }
    })
    setOrders(updated)
    savePurchasesStore(updated)
    showNotification("Mercadería marcada como recibida en el almacén de EagleGaming.")
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y Acción */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">
              Compras y Abastecimiento
            </h1>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-[#ed1450] border border-rose-200">
              Inventario & Hardware
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Control de órdenes de compra a mayoristas peruanos, facturas de proveedores y recepción de mercadería.
          </p>
        </div>

        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ed1450] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 hover:bg-[#d01046] transition-all hover:scale-[1.02]"
        >
          <Plus size={18} />
          Nueva Compra Mayorista
        </button>
      </div>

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

      {/* KPIs Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {/* Total Invertido */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Total en Compras
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-[#ed1450]">
              <ShoppingBag size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">
            {formatSoles(metrics.totalSpent)}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Adquisiciones registradas en el sistema</p>
        </div>

        {/* Órdenes Recibidas */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Recibidas en Almacén
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <PackageCheck size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">
            {metrics.received}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Stock cargado y disponible para la venta</p>
        </div>

        {/* En Tránsito */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              En Tránsito / Despacho
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Truck size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">
            {metrics.inTransit}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Enviadas por proveedores en transporte</p>
        </div>

        {/* Pendientes */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Por Confirmar
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Clock size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">
            {metrics.pending}
          </p>
          <p className="mt-1 text-xs text-zinc-500">Cotizaciones u órdenes pendientes</p>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        {/* Buscador */}
        <div className="relative flex-1">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400"
          />
          <input
            type="text"
            placeholder="Buscar por código de orden, proveedor, RUC, factura o producto..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2.5 pl-10 pr-4 text-xs text-zinc-800 placeholder-zinc-400 focus:border-[#ed1450] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#ed1450] transition-colors"
          />
        </div>

        {/* Pestañas de estado */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {[
            { id: "ALL", label: "Todas" },
            { id: "RECIBIDA", label: "Recibidas" },
            { id: "EN_TRANSITO", label: "En Tránsito" },
            { id: "PENDIENTE", label: "Pendientes" },
          ].map(tab => {
            const active = statusFilter === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setStatusFilter(tab.id)}
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition-all ${
                  active
                    ? "bg-zinc-900 text-white shadow-sm"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Tabla de Órdenes */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-3 px-4">Orden</th>
                <th className="py-3 px-4">Proveedor</th>
                <th className="py-3 px-4">Comprobante</th>
                <th className="py-3 px-4 text-center">Ítems</th>
                <th className="py-3 px-4 text-right">Total</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4">Fecha</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredOrders.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-zinc-400">
                    <ShoppingBag size={36} className="mx-auto mb-2 text-zinc-300" />
                    <p className="font-semibold text-zinc-600">No se encontraron órdenes de compra</p>
                    <p className="text-xs text-zinc-400">Pruebe ajustando los filtros de búsqueda</p>
                  </td>
                </tr>
              ) : (
                filteredOrders.map(order => {
                  const statusMeta = PURCHASE_STATUS_META[order.status]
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
                        <div className="font-semibold text-zinc-900">{order.supplierName}</div>
                        <div className="text-[11px] text-zinc-400 font-mono">
                          RUC {order.supplierRuc}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span className="font-mono font-medium text-zinc-800">
                          {order.invoiceNumber}
                        </span>
                        <div className="text-[10px] text-zinc-400">
                          {PURCHASE_DOC_LABELS[order.docType]}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-center font-semibold text-zinc-700">
                        {order.items.length} prod.
                      </td>
                      <td className="py-3.5 px-4 text-right font-bold text-zinc-900">
                        {formatSoles(order.total)}
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${statusMeta.badgeClass}`}
                        >
                          {statusMeta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500 text-[11px]">
                        {formatDate(order.orderedAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {order.status !== "RECIBIDA" && (
                            <button
                              onClick={() => handleMarkReceived(order.id)}
                              className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 transition-colors"
                              title="Marcar como recibida en almacén"
                            >
                              <CheckCircle2 size={16} />
                            </button>
                          )}
                          <button
                            onClick={() => setSelectedOrder(order)}
                            className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
                            title="Ver detalle completo"
                          >
                            <Eye size={16} />
                          </button>
                        </div>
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
      <PurchaseCreateModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSave={handleCreateOrder}
      />

      <PurchaseDetailModal
        order={selectedOrder}
        onClose={() => setSelectedOrder(null)}
        onMarkReceived={handleMarkReceived}
      />
    </div>
  )
}
