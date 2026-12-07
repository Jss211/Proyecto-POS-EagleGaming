import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, ShieldCheck, AlertCircle, QrCode } from "lucide-react"
import type { WarrantyClaim } from "./warranties-model"

interface WarrantyModalProps {
  isOpen: boolean
  onClose: () => void
  onSaveClaim: (claim: Omit<WarrantyClaim, "id" | "ticketCode" | "createdAt" | "updatedAt">) => void
}

export default function WarrantyModal({ isOpen, onClose, onSaveClaim }: WarrantyModalProps) {
  const [customerName, setCustomerName] = useState("")
  const [customerPhone, setCustomerPhone] = useState("")
  const [customerDoc, setCustomerDoc] = useState("")
  const [productName, setProductName] = useState("")
  const [productSerial, setProductSerial] = useState("")
  const [purchaseInvoice, setPurchaseInvoice] = useState("")
  const [purchaseDate, setPurchaseDate] = useState("")
  const [issueDescription, setIssueDescription] = useState("")
  const [conditionNotes, setConditionNotes] = useState("")
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!customerName.trim() || !customerPhone.trim()) {
      setError("Complete el nombre y teléfono de contacto del cliente.")
      return
    }

    if (!productName.trim() || !productSerial.trim()) {
      setError("Indique la descripción y el número de serie (S/N) del producto.")
      return
    }

    if (!issueDescription.trim()) {
      setError("Describa la falla técnica que reporta el cliente.")
      return
    }

    onSaveClaim({
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerDoc: customerDoc.trim(),
      productName: productName.trim(),
      productSerial: productSerial.trim().toUpperCase(),
      purchaseInvoice: purchaseInvoice.trim().toUpperCase(),
      purchaseDate: purchaseDate || new Date().toISOString().slice(0, 10),
      issueDescription: issueDescription.trim(),
      conditionNotes: conditionNotes.trim() || "Sellos de garantía visibles. Sin daños por líquidos.",
      status: "INGRESADO",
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
                <ShieldCheck size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Recepción de Garantía RMA</h2>
                <p className="text-xs text-zinc-400">Ingreso de componente o periférico para evaluación técnica</p>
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
                    placeholder="Ej: Carlos Mendoza"
                    value={customerName}
                    onChange={e => setCustomerName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Teléfono / WhatsApp *</label>
                  <input
                    type="tel"
                    required
                    placeholder="Ej: 987654321"
                    value={customerPhone}
                    onChange={e => setCustomerPhone(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">DNI / RUC</label>
                  <input
                    type="text"
                    placeholder="Ej: 72819203"
                    value={customerDoc}
                    onChange={e => setCustomerDoc(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Boleta/Factura Origen</label>
                  <input
                    type="text"
                    placeholder="Ej: EB01-002194"
                    value={purchaseInvoice}
                    onChange={e => setPurchaseInvoice(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">Fecha de Compra</label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={e => setPurchaseDate(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {/* Datos del Hardware */}
            <div className="bg-zinc-50/70 p-4 rounded-xl border border-zinc-200 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 block">
                Producto y Serie
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                    Descripción del Producto *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej: Tarjeta de Video RTX 4060 8GB"
                    value={productName}
                    onChange={e => setProductName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                    Número de Serie (S/N) *
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      placeholder="SN-XXXXX-XXXX"
                      value={productSerial}
                      onChange={e => setProductSerial(e.target.value)}
                      className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs font-mono font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none uppercase"
                    />
                    <QrCode size={15} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                  Falla Reportada por el Cliente *
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="Ej: El monitor enciende pero a los 10 minutos se apaga la retroiluminación o aparecen líneas verticales."
                  value={issueDescription}
                  onChange={e => setIssueDescription(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 mb-1">
                  Estado Físico y Accesorios al Recibir
                </label>
                <input
                  type="text"
                  placeholder="Ej: Con caja original, sin golpes visibles, sello de tornillo intacto."
                  value={conditionNotes}
                  onChange={e => setConditionNotes(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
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
                <ShieldCheck size={16} />
                Generar Ticket de Garantía
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
