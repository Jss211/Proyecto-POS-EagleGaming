import { useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  ShieldCheck,
  Plus,
  Search,
  Clock,
  Eye,
  CheckCircle2,
  Wrench,
  Building2,
  Sparkles,
} from "lucide-react"
import {
  WARRANTY_STATUS_META,
  formatDate,
  type WarrantyClaim,
  type WarrantyStatus,
} from "./warranties-model"
import { loadWarrantiesStore, saveWarrantiesStore } from "./warranties-demo"
import WarrantyModal from "./WarrantyModal"
import WarrantyDetailModal from "./WarrantyDetailModal"

export default function WarrantiesPage() {
  const [claims, setClaims] = useState<WarrantyClaim[]>(loadWarrantiesStore)
  const [query, setQuery] = useState("")
  const [statusFilter, setStatusFilter] = useState<string>("ALL")

  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [selectedClaim, setSelectedClaim] = useState<WarrantyClaim | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  // Filtrado reactivo
  const filteredClaims = useMemo(() => {
    return claims.filter(c => {
      const q = query.trim().toLowerCase()
      const matchesQuery =
        !q ||
        c.ticketCode.toLowerCase().includes(q) ||
        c.productName.toLowerCase().includes(q) ||
        c.productSerial.toLowerCase().includes(q) ||
        c.customerName.toLowerCase().includes(q) ||
        c.customerPhone.includes(q) ||
        c.purchaseInvoice.toLowerCase().includes(q)

      const matchesStatus = statusFilter === "ALL" || c.status === statusFilter

      return matchesQuery && matchesStatus
    })
  }, [claims, query, statusFilter])

  // KPIs
  const metrics = useMemo(() => {
    const total = claims.length
    const active = claims.filter(c => c.status !== "APROBADO_CAMBIO" && c.status !== "RECHAZADO").length
    const inReview = claims.filter(c => c.status === "EN_REVISION").length
    const inBrand = claims.filter(c => c.status === "DERIVADO_MARCA").length
    const resolved = claims.filter(c => c.status === "APROBADO_CAMBIO").length

    return { total, active, inReview, inBrand, resolved }
  }, [claims])

  // Guardar nuevo reclamo
  const handleSaveClaim = (data: Omit<WarrantyClaim, "id" | "ticketCode" | "createdAt" | "updatedAt">) => {
    const code = `GAR-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`
    const newClaim: WarrantyClaim = {
      ...data,
      id: `claim-${Date.now().toString().slice(-4)}`,
      ticketCode: code,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }
    const updated = [newClaim, ...claims]
    setClaims(updated)
    saveWarrantiesStore(updated)
    showNotification(`Ticket de garantía ${code} registrado exitosamente.`)
  }

  // Actualizar estado del reclamo
  const handleUpdateStatus = (id: string, newStatus: WarrantyStatus) => {
    const updated = claims.map(c => {
      if (c.id !== id) return c
      return {
        ...c,
        status: newStatus,
        updatedAt: new Date().toISOString(),
      }
    })
    setClaims(updated)
    saveWarrantiesStore(updated)

    if (selectedClaim && selectedClaim.id === id) {
      setSelectedClaim({ ...selectedClaim, status: newStatus, updatedAt: new Date().toISOString() })
    }

    showNotification(`Estado de garantía actualizado a: ${WARRANTY_STATUS_META[newStatus].label}`)
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">
              Garantías y Devoluciones RMA
            </h1>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-[#ed1450] border border-rose-200">
              Soporte de Marca & Hardware
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Control de números de serie (S/N), fallas técnicas de fábrica y trámites de reposición con las marcas.
          </p>
        </div>

        <button
          onClick={() => setCreateModalOpen(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#ed1450] px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 hover:bg-[#d01046] transition-all hover:scale-[1.02]"
        >
          <Plus size={18} />
          Nuevo Reclamo de Garantía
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
        {/* Activos */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Reclamos Activos
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Clock size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">{metrics.active}</p>
          <p className="mt-1 text-xs text-zinc-500">Equipos en proceso de evaluación</p>
        </div>

        {/* En Diagnóstico */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              En Diagnóstico
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Wrench size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">{metrics.inReview}</p>
          <p className="mt-1 text-xs text-zinc-500">Pruebas en banco técnico</p>
        </div>

        {/* En Marca / RMA */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Derivado a Marca
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600">
              <Building2 size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-zinc-900">{metrics.inBrand}</p>
          <p className="mt-1 text-xs text-zinc-500">En centro de servicio oficial</p>
        </div>

        {/* Resueltos / Aprobados */}
        <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
              Garantías Aprobadas
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Sparkles size={18} />
            </div>
          </div>
          <p className="mt-3 text-2xl font-black tracking-tight text-emerald-600">{metrics.resolved}</p>
          <p className="mt-1 text-xs text-zinc-500">Productos cambiados o resueltos</p>
        </div>
      </div>

      {/* Buscador y Filtros */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            placeholder="Buscar por Número de Serie (S/N), cliente, ticket GAR, producto o boleta..."
            value={query}
            onChange={e => setQuery(e.target.value)}
            className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 py-2.5 pl-10 pr-4 text-xs text-zinc-800 placeholder-zinc-400 focus:border-[#ed1450] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            { id: "ALL", label: "Todos" },
            { id: "INGRESADO", label: "Ingresados" },
            { id: "EN_REVISION", label: "En Revisión" },
            { id: "DERIVADO_MARCA", label: "En Marca" },
            { id: "APROBADO_CAMBIO", label: "Aprobados" },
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

      {/* Tabla de Garantías */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="py-3 px-4">Ticket</th>
                <th className="py-3 px-4">Hardware / Periférico</th>
                <th className="py-3 px-4">Número de Serie (S/N)</th>
                <th className="py-3 px-4">Cliente</th>
                <th className="py-3 px-4 text-center">Estado</th>
                <th className="py-3 px-4">Fecha Ingreso</th>
                <th className="py-3 px-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200">
              {filteredClaims.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-zinc-400">
                    <ShieldCheck size={36} className="mx-auto mb-2 text-zinc-300" />
                    <p className="font-semibold text-zinc-600">No se encontraron tickets de garantía</p>
                    <p className="text-xs text-zinc-400">Pruebe buscando por otro número de serie o cliente</p>
                  </td>
                </tr>
              ) : (
                filteredClaims.map(claim => {
                  const meta = WARRANTY_STATUS_META[claim.status]
                  return (
                    <motion.tr
                      key={claim.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="hover:bg-zinc-50/80 transition-colors"
                    >
                      <td className="py-3.5 px-4 font-mono font-bold text-zinc-900">
                        {claim.ticketCode}
                      </td>
                      <td className="py-3.5 px-4 font-semibold text-zinc-800">
                        {claim.productName}
                        <div className="text-[11px] text-zinc-400 font-normal">
                          Comprobante {claim.purchaseInvoice}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 font-mono font-bold text-zinc-700">
                        <span className="bg-zinc-100 px-2 py-0.5 rounded border border-zinc-200">
                          {claim.productSerial}
                        </span>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-zinc-900">{claim.customerName}</div>
                        <div className="text-[11px] text-zinc-400">{claim.customerPhone}</div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${meta.badgeClass}`}>
                          {meta.label}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-zinc-500 text-[11px]">
                        {formatDate(claim.createdAt)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          onClick={() => setSelectedClaim(claim)}
                          className="rounded-lg p-1.5 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
                          title="Ver detalle del expediente"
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
      <WarrantyModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onSaveClaim={handleSaveClaim}
      />

      <WarrantyDetailModal
        claim={selectedClaim}
        onClose={() => setSelectedClaim(null)}
        onUpdateStatus={handleUpdateStatus}
      />
    </div>
  )
}
