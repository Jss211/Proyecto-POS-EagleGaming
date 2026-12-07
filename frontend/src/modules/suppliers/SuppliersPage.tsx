import { useMemo, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Truck,
  Plus,
  Search,
  Building2,
  Phone,
  Mail,
  CreditCard,
  Edit2,
  Eye,
  CheckCircle2,
  Filter,
} from "lucide-react"
import {
  HARDWARE_CATEGORIES,
  PAYMENT_TERMS_LABELS,
  SUPPLIER_STATUS_LABELS,
  formatSoles,
  type Supplier,
} from "./suppliers-model"
import { loadSuppliersStore, saveSuppliersStore } from "./suppliers-demo"
import SupplierModal from "./SupplierModal"
import SupplierDetailModal from "./SupplierDetailModal"

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState<Supplier[]>(loadSuppliersStore)
  const [query, setQuery] = useState("")
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL")
  const [selectedStatus, setSelectedStatus] = useState<string>("ALL")

  const [modalOpen, setModalOpen] = useState(false)
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null)
  const [viewingSupplier, setViewingSupplier] = useState<Supplier | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  // Filtrado reactivo de proveedores
  const filteredSuppliers = useMemo(() => {
    return suppliers.filter(s => {
      const q = query.trim().toLowerCase()
      const matchesQuery =
        !q ||
        s.tradeName.toLowerCase().includes(q) ||
        s.legalName.toLowerCase().includes(q) ||
        s.ruc.includes(q) ||
        s.contactPerson.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q)

      const matchesCategory =
        selectedCategory === "ALL" || s.categories.includes(selectedCategory)

      const matchesStatus = selectedStatus === "ALL" || s.status === selectedStatus

      return matchesQuery && matchesCategory && matchesStatus
    })
  }, [suppliers, query, selectedCategory, selectedStatus])

  // KPIs de Proveedores
  const metrics = useMemo(() => {
    const total = suppliers.length
    const active = suppliers.filter(s => s.status === "ACTIVO").length
    const totalCredit = suppliers.reduce((acc, s) => acc + s.creditLimitSoles, 0)
    const usedCredit = suppliers.reduce((acc, s) => acc + s.balanceUsedSoles, 0)
    return { total, active, totalCredit, usedCredit }
  }, [suppliers])

  const handleSaveSupplier = (data: Omit<Supplier, "id" | "createdAt" | "updatedAt">) => {
    let updated: Supplier[]
    if (editingSupplier) {
      updated = suppliers.map(s =>
        s.id === editingSupplier.id
          ? { ...s, ...data, updatedAt: new Date().toISOString() }
          : s,
      )
      showNotification(`Proveedor "${data.tradeName}" actualizado exitosamente.`)
    } else {
      const newSup: Supplier = {
        ...data,
        id: `sup-${Date.now().toString().slice(-4)}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }
      updated = [newSup, ...suppliers]
      showNotification(`Proveedor "${data.tradeName}" registrado en el directorio.`)
    }
    setSuppliers(updated)
    saveSuppliersStore(updated)
    setEditingSupplier(null)
  }

  return (
    <div className="space-y-6">
      {/* Encabezado y Acción */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900 sm:text-3xl">
            Proveedores
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            Directorio de distribuidores mayoristas, líneas de crédito y contactos comerciales.
          </p>
        </div>

        <motion.button
          whileHover={{ scale: 1.02 }}
          whileTap={{ scale: 0.98 }}
          type="button"
          onClick={() => {
            setEditingSupplier(null)
            setModalOpen(true)
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] px-4 py-2.5 text-xs font-semibold text-white shadow-md shadow-rose-900/20 hover:bg-[#d01046] transition-all"
        >
          <Plus size={16} aria-hidden="true" />
          Nuevo proveedor
        </motion.button>
      </div>

      {/* Aviso de confirmación */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-xs"
          >
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Tarjetas KPI con animaciones y estética gaming */}
      <section aria-label="Métricas de proveedores" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <motion.article
          whileHover={{ y: -2 }}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs transition-all hover:border-rose-300"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-xl bg-rose-50 p-3 text-[#ed1450]">
              <Truck size={20} aria-hidden="true" />
            </span>
            <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-[11px] font-semibold text-zinc-600">
              Directorio
            </span>
          </div>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Total Proveedores</h3>
          <p className="mt-1 font-gaming text-3xl font-bold tracking-tight text-zinc-900">{metrics.total}</p>
          <p className="mt-1.5 text-xs text-zinc-500">{metrics.active} activos en operación</p>
        </motion.article>

        <motion.article
          whileHover={{ y: -2 }}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs transition-all hover:border-rose-300"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-xl bg-emerald-50 p-3 text-emerald-600">
              <Building2 size={20} aria-hidden="true" />
            </span>
            <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
              SUNAT
            </span>
          </div>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Distribuidores activos</h3>
          <p className="mt-1 font-gaming text-3xl font-bold tracking-tight text-zinc-900">{metrics.active}</p>
          <p className="mt-1.5 text-xs text-zinc-500">Mayoristas con RUC verificado</p>
        </motion.article>

        <motion.article
          whileHover={{ y: -2 }}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs transition-all hover:border-rose-300"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-xl bg-blue-50 p-3 text-blue-600">
              <CreditCard size={20} aria-hidden="true" />
            </span>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700 border border-blue-200">
              Línea global
            </span>
          </div>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Crédito total disponible</h3>
          <p className="mt-1 font-gaming text-2xl font-bold tracking-tight text-zinc-900">
            {formatSoles(metrics.totalCredit - metrics.usedCredit)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">Línea aprobada: {formatSoles(metrics.totalCredit)}</p>
        </motion.article>

        <motion.article
          whileHover={{ y: -2 }}
          className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xs transition-all hover:border-rose-300"
        >
          <div className="flex items-center justify-between">
            <span className="rounded-xl bg-amber-50 p-3 text-amber-600">
              <CreditCard size={20} aria-hidden="true" />
            </span>
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 border border-amber-200">
              Por pagar
            </span>
          </div>
          <h3 className="mt-4 text-xs font-semibold uppercase tracking-wider text-zinc-500">Crédito en uso</h3>
          <p className="mt-1 font-gaming text-2xl font-bold tracking-tight text-zinc-900">
            {formatSoles(metrics.usedCredit)}
          </p>
          <p className="mt-1.5 text-xs text-zinc-500">Facturas a 15 y 30 días</p>
        </motion.article>
      </section>

      {/* Controles de búsqueda y filtros */}
      <div className="space-y-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-2xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Campo de búsqueda */}
          <div className="relative min-w-[260px] flex-1">
            <Search size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              placeholder="Buscar por RUC, razón social, nombre comercial o contacto..."
              value={query}
              onChange={e => setQuery(e.target.value)}
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/50 pl-10 pr-4 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#ed1450] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
            />
          </div>

          {/* Filtro por estado */}
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-zinc-400 font-medium">Estado:</span>
            <select
              value={selectedStatus}
              onChange={e => setSelectedStatus(e.target.value)}
              className="rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 focus:border-[#ed1450] focus:outline-none"
            >
              <option value="ALL">Todos los estados</option>
              <option value="ACTIVO">Activos</option>
              <option value="EN_REVISION">En evaluación</option>
              <option value="INACTIVO">Inactivos</option>
            </select>
          </div>
        </div>

        {/* Filtro de categorías (Pills) */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-zinc-100 pt-3">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mr-1 flex items-center gap-1">
            <Filter size={12} />
            Categoría:
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory("ALL")}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
              selectedCategory === "ALL"
                ? "bg-zinc-900 text-white"
                : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
            }`}
          >
            Todas ({suppliers.length})
          </button>
          {HARDWARE_CATEGORIES.map(cat => {
            const count = suppliers.filter(s => s.categories.includes(cat)).length
            if (count === 0) return null
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                  selectedCategory === cat
                    ? "bg-[#ed1450] text-white shadow-xs"
                    : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
                }`}
              >
                {cat} ({count})
              </button>
            )
          })}
        </div>
      </div>

      {/* Tabla de Proveedores */}
      <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xs">
        {filteredSuppliers.length === 0 ? (
          <div className="p-12 text-center">
            <Building2 size={36} className="mx-auto text-zinc-300" />
            <h4 className="mt-3 text-sm font-semibold text-zinc-800">No se encontraron proveedores</h4>
            <p className="mt-1 text-xs text-zinc-500">Prueba ajustando los términos de búsqueda o filtros.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="border-b border-zinc-100 bg-zinc-50/70 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3.5">Distribuidor / RUC</th>
                  <th className="px-4 py-3.5">Contacto comercial</th>
                  <th className="px-4 py-3.5">Líneas de producto</th>
                  <th className="px-4 py-3.5">Condición de pago</th>
                  <th className="px-4 py-3.5">Estado</th>
                  <th className="px-5 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs">
                {filteredSuppliers.map(sup => (
                  <tr key={sup.id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="px-5 py-4">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 font-gaming text-xs font-bold text-zinc-800 border border-zinc-200">
                          {sup.tradeName.slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <p className="font-semibold text-zinc-900">{sup.tradeName}</p>
                          <p className="font-mono text-[11px] text-zinc-400 mt-0.5">RUC: {sup.ruc}</p>
                          <p className="text-[11px] text-zinc-500 truncate max-w-[220px]">{sup.legalName}</p>
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-medium text-zinc-800">{sup.contactPerson || "No especificado"}</p>
                      <div className="mt-1 space-y-0.5 text-[11px] text-zinc-500">
                        {sup.contactPhone && (
                          <p className="flex items-center gap-1">
                            <Phone size={11} className="text-[#ed1450]" />
                            <span>{sup.contactPhone}</span>
                          </p>
                        )}
                        {sup.contactEmail && (
                          <p className="flex items-center gap-1 truncate max-w-[190px]">
                            <Mail size={11} className="text-[#ed1450]" />
                            <span className="truncate">{sup.contactEmail}</span>
                          </p>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex flex-wrap gap-1 max-w-[220px]">
                        {sup.categories.slice(0, 3).map(cat => (
                          <span
                            key={cat}
                            className="inline-block rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-medium text-zinc-700"
                          >
                            {cat}
                          </span>
                        ))}
                        {sup.categories.length > 3 && (
                          <span className="inline-block rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-500">
                            +{sup.categories.length - 3}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-medium text-zinc-800">{PAYMENT_TERMS_LABELS[sup.paymentTerms]}</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">
                        Línea: {formatSoles(sup.creditLimitSoles)}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                          SUPPLIER_STATUS_LABELS[sup.status].badgeClass
                        }`}
                      >
                        {SUPPLIER_STATUS_LABELS[sup.status].label}
                      </span>
                    </td>

                    <td className="px-5 py-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => setViewingSupplier(sup)}
                          title="Ver ficha completa"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 transition-colors"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSupplier(sup)
                            setModalOpen(true)
                          }}
                          title="Editar proveedor"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 text-zinc-600 hover:border-rose-200 hover:bg-rose-50 hover:text-[#ed1450] transition-colors"
                        >
                          <Edit2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modales */}
      <SupplierModal
        open={modalOpen}
        supplier={editingSupplier}
        onClose={() => {
          setModalOpen(false)
          setEditingSupplier(null)
        }}
        onSave={handleSaveSupplier}
      />

      <SupplierDetailModal
        supplier={viewingSupplier}
        onClose={() => setViewingSupplier(null)}
        onEdit={sup => {
          setEditingSupplier(sup)
          setModalOpen(true)
        }}
      />
    </div>
  )
}
