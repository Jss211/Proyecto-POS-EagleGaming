import { useState, type FormEvent } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Building2, Check, AlertCircle } from "lucide-react"
import {
  HARDWARE_CATEGORIES,
  PAYMENT_TERMS_LABELS,
  validateRuc,
  type PaymentTerms,
  type Supplier,
  type SupplierStatus,
} from "./suppliers-model"

export default function SupplierModal({
  open,
  supplier,
  onClose,
  onSave,
}: {
  open: boolean
  supplier?: Supplier | null
  onClose: () => void
  onSave: (data: Omit<Supplier, "id" | "createdAt" | "updatedAt">) => void
}) {
  const [ruc, setRuc] = useState(supplier?.ruc ?? "")
  const [legalName, setLegalName] = useState(supplier?.legalName ?? "")
  const [tradeName, setTradeName] = useState(supplier?.tradeName ?? "")
  const [contactPerson, setContactPerson] = useState(supplier?.contactPerson ?? "")
  const [contactPhone, setContactPhone] = useState(supplier?.contactPhone ?? "")
  const [contactEmail, setContactEmail] = useState(supplier?.contactEmail ?? "")
  const [address, setAddress] = useState(supplier?.address ?? "")
  const [city, setCity] = useState(supplier?.city ?? "Lima")
  const [paymentTerms, setPaymentTerms] = useState<PaymentTerms>(supplier?.paymentTerms ?? "CONTADO")
  const [creditLimitSoles, setCreditLimitSoles] = useState(String(supplier?.creditLimitSoles ?? 10000))
  const [status, setStatus] = useState<SupplierStatus>(supplier?.status ?? "ACTIVO")
  const [notes, setNotes] = useState(supplier?.notes ?? "")
  const [selectedCategories, setSelectedCategories] = useState<string[]>(supplier?.categories ?? ["Componentes"])
  const [error, setError] = useState<string | null>(null)

  const toggleCategory = (cat: string) => {
    setSelectedCategories(prev =>
      prev.includes(cat) ? prev.filter(c => c !== cat) : [...prev, cat],
    )
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    setError(null)

    const rucValidation = validateRuc(ruc)
    if (!rucValidation.valid) {
      setError(rucValidation.error || "RUC no válido.")
      return
    }

    if (!legalName.trim()) {
      setError("Ingresa la razón social del proveedor.")
      return
    }

    if (!contactPhone.trim() && !contactEmail.trim()) {
      setError("Ingresa al menos un medio de contacto (teléfono o correo).")
      return
    }

    if (selectedCategories.length === 0) {
      setError("Selecciona al menos una categoría de productos que suministra.")
      return
    }

    onSave({
      ruc: ruc.trim(),
      legalName: legalName.trim().toUpperCase(),
      tradeName: tradeName.trim() || legalName.trim(),
      contactPerson: contactPerson.trim(),
      contactPhone: contactPhone.trim(),
      contactEmail: contactEmail.trim().toLowerCase(),
      address: address.trim(),
      city: city.trim(),
      paymentTerms,
      creditLimitSoles: Math.max(0, Number(creditLimitSoles) || 0),
      balanceUsedSoles: supplier?.balanceUsedSoles ?? 0,
      status,
      notes: notes.trim(),
      categories: selectedCategories,
    })
    onClose()
  }

  if (!open) return null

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

        {/* Modal Container */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          className="relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-6 shadow-2xl z-10 text-zinc-900"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-100 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-rose-50 text-[#ed1450] border border-rose-100">
                <Building2 size={20} aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-gaming text-lg font-bold">
                  {supplier ? "Editar Proveedor" : "Nuevo Proveedor de Hardware"}
                </h3>
                <p className="text-xs text-zinc-500">
                  {supplier ? "Actualiza los datos comerciales y de contacto" : "Registra un nuevo distribuidor o importador mayorista"}
                </p>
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

          {error && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800">
              <AlertCircle size={16} className="shrink-0 text-[#ed1450]" />
              <span>{error}</span>
            </div>
          )}

          {/* Formulario */}
          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-zinc-700">RUC (11 dígitos) *</label>
                <input
                  type="text"
                  maxLength={11}
                  required
                  placeholder="Ej: 20212331377"
                  value={ruc}
                  onChange={e => setRuc(e.target.value.replace(/\D/g, ""))}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Nombre comercial *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Deltron"
                  value={tradeName}
                  onChange={e => setTradeName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700">Razón social (SUNAT) *</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: GRUPO DELTRON S.A."
                  value={legalName}
                  onChange={e => setLegalName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm uppercase focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Asesor de ventas / Contacto</label>
                <input
                  type="text"
                  placeholder="Ej: Carlos Mendoza"
                  value={contactPerson}
                  onChange={e => setContactPerson(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Teléfono / WhatsApp</label>
                <input
                  type="text"
                  placeholder="Ej: +51 984 123 456"
                  value={contactPhone}
                  onChange={e => setContactPhone(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Correo electrónico</label>
                <input
                  type="email"
                  placeholder="Ej: ventas@proveedor.pe"
                  value={contactEmail}
                  onChange={e => setContactEmail(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Ciudad / Sede</label>
                <input
                  type="text"
                  placeholder="Ej: Lima"
                  value={city}
                  onChange={e => setCity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700">Dirección de almacén / oficinas</label>
                <input
                  type="text"
                  placeholder="Ej: Av. Raúl Rebagliati 170, La Victoria"
                  value={address}
                  onChange={e => setAddress(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Condición de pago</label>
                <select
                  value={paymentTerms}
                  onChange={e => setPaymentTerms(e.target.value as PaymentTerms)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                >
                  {Object.entries(PAYMENT_TERMS_LABELS).map(([key, label]) => (
                    <option key={key} value={key}>{label}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Línea de crédito aprobada (S/)</label>
                <input
                  type="number"
                  min="0"
                  step="500"
                  value={creditLimitSoles}
                  onChange={e => setCreditLimitSoles(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">Estado operativo</label>
                <select
                  value={status}
                  onChange={e => setStatus(e.target.value as SupplierStatus)}
                  className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-sm focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                >
                  <option value="ACTIVO">Activo (Habilitado)</option>
                  <option value="INACTIVO">Inactivo</option>
                </select>
              </div>
            </div>

            {/* Categorías que surte */}
            <div className="border-t border-zinc-100 pt-3">
              <label className="block text-xs font-semibold text-zinc-700 mb-2">Categorías que suministra:</label>
              <div className="flex flex-wrap gap-1.5">
                {HARDWARE_CATEGORIES.map(cat => {
                  const active = selectedCategories.includes(cat)
                  return (
                    <button
                      type="button"
                      key={cat}
                      onClick={() => toggleCategory(cat)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-all ${
                        active
                          ? "bg-[#ed1450] text-white shadow-xs"
                          : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200/70"
                      }`}
                    >
                      {active && <Check size={12} />}
                      {cat}
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700">Notas / Marcas exclusivas</label>
              <textarea
                rows={2}
                placeholder="Ej: Distribuidor oficial de Asus, MSI y Teros en Perú..."
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
              />
            </div>

            <div className="flex items-center justify-end gap-3 border-t border-zinc-100 pt-4">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Cancelar
              </button>
              <motion.button
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                type="submit"
                className="rounded-xl bg-[#ed1450] px-5 py-2.5 text-xs font-semibold text-white shadow-md shadow-rose-900/20 hover:bg-[#d01046]"
              >
                {supplier ? "Guardar cambios" : "Registrar proveedor"}
              </motion.button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
