import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Wrench, AlertCircle } from "lucide-react"
import type { DeviceType, TechOrder } from "./tech-service-model"
import { DEVICE_TYPE_LABELS } from "./tech-service-model"

interface TechOrderModalProps {
  isOpen: boolean
  onClose: () => void
  onSaveOrder: (order: Omit<TechOrder, "id" | "code" | "createdAt" | "updatedAt">) => void
  defaultTechnician?: string
}

export default function TechOrderModal({
  isOpen,
  onClose,
  onSaveOrder,
  defaultTechnician = "Jordan Rojas",
}: TechOrderModalProps) {
  const [customerName, setCustomerName] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [customerDoc, setCustomerDoc] = useState("")
  const [deviceType, setDeviceType] = useState<DeviceType>("PC_GAMER")
  const [brandModel, setBrandModel] = useState("")
  const [serialNumber, setSerialNumber] = useState("")
  const [accessories, setAccessories] = useState("")
  const [customerIssue, setCustomerIssue] = useState("")
  const [costEstimate, setCostEstimate] = useState<number | "">(80)
  const [advancePayment, setAdvancePayment] = useState<number | "">(0)
  const [assignedTechnician, setAssignedTechnician] = useState(defaultTechnician)
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!customerName.trim() || !customerPhone.trim()) {
      setError("Complete el nombre y teléfono del cliente.")
      return
    }

    if (!brandModel.trim()) {
      setError("Indique la marca y modelo o características del equipo.")
      return
    }

    if (!customerIssue.trim()) {
      setError("Describa el trabajo solicitado o la falla del equipo.")
      return
    }

    onSaveOrder({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerDoc: customerDoc.trim() || undefined,
      deviceType,
      brandModel: brandModel.trim(),
      serialNumber: serialNumber.trim() || undefined,
      accessories: accessories.trim() || "Solo equipo, sin accesorios",
      customerIssue: customerIssue.trim(),
      costEstimate: Number(costEstimate) || 0,
      advancePayment: Number(advancePayment) || 0,
      assignedTechnician: assignedTechnician.trim(),
      status: "POR_REVISAR",
    })

    onClose()
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className="relative w-full max-w-2xl max-h-[92vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 bg-zinc-900 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-md">
                <Wrench size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Nueva Orden de Servicio Técnico</h2>
                <p className="text-xs text-zinc-400">Recepción de PC gamer, laptop o periférico para taller</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-[#ed1450]">
                <AlertCircle size={18} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Datos del Cliente */}
            <div className="bg-zinc-50/70 p-4 rounded-xl border border-zinc-200 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                Datos del Cliente
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Giancarlo Vásquez"
                    value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">WhatsApp / Teléfono *</label>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: 987112244"
                    value={customerPhone}
                    onChange={e => setCustomerPhone(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">DNI / Documento</label>
                  <input
                    type="text"
                    placeholder="Ej: 71283910"
                    value={customerDoc}
                    onChange={e => setCustomerDoc(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Técnico Asignado</label>
                  <input
                    type="text"
                    value={assignedTechnician}
                    onChange={e => setAssignedTechnician(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Datos del Equipo */}
            <div className="bg-zinc-50/70 p-4 rounded-xl border border-zinc-200 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                Equipo / Dispositivo
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Tipo de Dispositivo</label>
                  <select
                    value={deviceType}
                    onChange={e => setDeviceType(e.target.value as DeviceType)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  >
                    {Object.entries(DEVICE_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Modelo / Especificaciones *</label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: PC Custom Ryzen 5 5600X + RTX 3060"
                    value={brandModel}
                    onChange={e => setBrandModel(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Accesorios Dejados</label>
                  <input
                    type="text"
                    placeholder="Ej: Cable de poder, cargador original, antena WiFi"
                    value={accessories}
                    onChange={e => setAccessories(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Número de Serie (Opcional)</label>
                  <input
                    type="text"
                    placeholder="S/N del equipo o placa"
                    value={serialNumber}
                    onChange={e => setSerialNumber(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                  Trabajo Solicitado / Síntomas *
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Ej: Mantenimiento térmico, cambio de pasta térmica por calentamiento en juegos y formateo limpio."
                  value={customerIssue}
                  onChange={e => setCustomerIssue(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              {/* Costos */}
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-zinc-200">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Presupuesto Estimado (S/)</label>
                  <input
                    type="number"
                    step="5"
                    min="0"
                    value={costEstimate}
                    onChange={e => setCostEstimate(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Adelanto Recibido (S/)</label>
                  <input
                    type="number"
                    step="5"
                    min="0"
                    value={advancePayment}
                    onChange={e => setAdvancePayment(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-bold text-emerald-700 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Acciones */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-200">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-300 px-5 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-6 py-2 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
              >
                <Wrench size={16} />
                Crear Orden de Taller
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
