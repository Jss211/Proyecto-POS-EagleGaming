import { motion, AnimatePresence } from "framer-motion"
import { X, Phone, Mail, MapPin, CreditCard, Tag, FileText } from "lucide-react"
import {
  PAYMENT_TERMS_LABELS,
  SUPPLIER_STATUS_LABELS,
  formatSoles,
  type Supplier,
} from "./suppliers-model"

export default function SupplierDetailModal({
  supplier,
  onClose,
  onEdit,
}: {
  supplier: Supplier | null
  onClose: () => void
  onEdit: (supplier: Supplier) => void
}) {
  if (!supplier) return null

  const availableCredit = Math.max(0, supplier.creditLimitSoles - supplier.balanceUsedSoles)
  const creditUsagePct = supplier.creditLimitSoles > 0
    ? Math.min(100, (supplier.balanceUsedSoles / supplier.creditLimitSoles) * 100)
    : 0

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-xs"
        />

        {/* Modal */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative max-h-[90dvh] w-full max-w-xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl z-10 text-zinc-900"
        >
          {/* Header */}
          <div className="flex items-start justify-between border-b border-zinc-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#ed1450]/10 text-[#ed1450] font-gaming text-lg font-bold border border-rose-100">
                {supplier.tradeName.slice(0, 2).toUpperCase()}
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-gaming text-lg font-bold text-zinc-900">{supplier.tradeName}</h3>
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                      SUPPLIER_STATUS_LABELS[supplier.status].badgeClass
                    }`}
                  >
                    {SUPPLIER_STATUS_LABELS[supplier.status].label}
                  </span>
                </div>
                <p className="text-xs text-zinc-500 font-mono mt-0.5">RUC: {supplier.ruc} · {supplier.legalName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 transition-colors"
            >
              <X size={18} />
            </button>
          </div>

          {/* Información Comercial y Crédito */}
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Línea de crédito comercial</span>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="font-gaming text-2xl font-bold text-zinc-900">{formatSoles(supplier.creditLimitSoles)}</span>
                <span className="text-xs text-zinc-500">
                  Uso: {creditUsagePct.toFixed(0)}% · Disponible: <strong>{formatSoles(availableCredit)}</strong>
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-zinc-200">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-amber-500 transition-all duration-500"
                  style={{ width: `${creditUsagePct}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-zinc-500 flex items-center gap-1.5">
                <CreditCard size={13} className="text-zinc-400" />
                Condición pactada: <strong>{PAYMENT_TERMS_LABELS[supplier.paymentTerms]}</strong>
              </p>
            </div>

            {/* Datos de contacto */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-zinc-100 bg-white p-3.5 shadow-2xs">
                <span className="text-[11px] font-semibold text-zinc-400">Asesor comercial</span>
                <p className="mt-1 text-xs font-semibold text-zinc-900">{supplier.contactPerson || "No asignado"}</p>
                <div className="mt-2 space-y-1 text-xs text-zinc-600">
                  {supplier.contactPhone && (
                    <p className="flex items-center gap-1.5">
                      <Phone size={13} className="text-[#ed1450]" />
                      <a href={`tel:${supplier.contactPhone}`} className="hover:underline">{supplier.contactPhone}</a>
                    </p>
                  )}
                  {supplier.contactEmail && (
                    <p className="flex items-center gap-1.5 truncate">
                      <Mail size={13} className="text-[#ed1450]" />
                      <a href={`mailto:${supplier.contactEmail}`} className="hover:underline truncate">{supplier.contactEmail}</a>
                    </p>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-100 bg-white p-3.5 shadow-2xs">
                <span className="text-[11px] font-semibold text-zinc-400">Ubicación y Almacén</span>
                <p className="mt-1 text-xs font-semibold text-zinc-900">{supplier.city}</p>
                <p className="mt-1 flex items-start gap-1.5 text-xs text-zinc-600">
                  <MapPin size={13} className="shrink-0 mt-0.5 text-zinc-400" />
                  <span className="leading-snug">{supplier.address || "Dirección no especificada"}</span>
                </p>
              </div>
            </div>

            {/* Categorías suministradas */}
            <div className="rounded-xl border border-zinc-100 bg-white p-3.5 shadow-2xs">
              <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
                <Tag size={13} className="text-zinc-400" />
                Líneas de producto y marcas
              </span>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {supplier.categories.map(cat => (
                  <span
                    key={cat}
                    className="inline-flex items-center rounded-lg bg-zinc-100 px-2.5 py-1 text-xs font-medium text-zinc-700"
                  >
                    {cat}
                  </span>
                ))}
              </div>
            </div>

            {/* Notas internas */}
            {supplier.notes && (
              <div className="rounded-xl border border-zinc-100 bg-zinc-50/50 p-3.5">
                <span className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1">
                  <FileText size={13} className="text-zinc-400" />
                  Notas operativas
                </span>
                <p className="mt-1 text-xs text-zinc-600 leading-relaxed">{supplier.notes}</p>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="mt-6 flex items-center justify-between border-t border-zinc-100 pt-4">
            <span className="text-[11px] text-zinc-400">Registrado en directorio de compras</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-200 px-3.5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Cerrar
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onEdit(supplier)
                }}
                className="rounded-xl bg-[#ed1450] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#d01046]"
              >
                Editar proveedor
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
