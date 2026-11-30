import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, ArrowDownRight, ArrowUpRight, AlertCircle, CheckCircle2 } from "lucide-react"
import type { CashMovement, MovementType } from "./cash-model"

interface CashMovementModalProps {
  isOpen: boolean
  onClose: () => void
  shiftId: string
  cashierName: string
  onSaveMovement: (movement: Omit<CashMovement, "id" | "createdAt">) => void
}

const INGRESO_CATEGORIES = [
  "Aporte de Sencillo / Cambio",
  "Aporte de Capital / Caja Chica",
  "Ajuste Contable",
  "Otro Ingreso",
]

const EGRESO_CATEGORIES = [
  "Servicio de Delivery / Courier",
  "Compra Menor de Insumos / Limpieza",
  "Almuerzo / Refrigerio de Personal",
  "Gasto de Movilidad / Wilson",
  "Retiro para Depósito Bancario",
  "Otro Egreso",
]

export default function CashMovementModal({
  isOpen,
  onClose,
  shiftId,
  cashierName,
  onSaveMovement,
}: CashMovementModalProps) {
  const [type, setType] = useState<MovementType>("INGRESO_MANUAL")
  const [category, setCategory] = useState(INGRESO_CATEGORIES[0])
  const [amount, setAmount] = useState<number | "">("")
  const [description, setDescription] = useState("")
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleTypeChange = (newType: MovementType) => {
    setType(newType)
    setCategory(newType === "INGRESO_MANUAL" ? INGRESO_CATEGORIES[0] : EGRESO_CATEGORIES[0])
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const numAmount = Number(amount)
    if (!numAmount || numAmount <= 0) {
      setError("Ingrese un importe numérico mayor a S/ 0.00")
      return
    }

    if (!description.trim()) {
      setError("Indique el motivo o detalle del movimiento.")
      return
    }

    onSaveMovement({
      shiftId,
      type,
      paymentMethod: "EFECTIVO",
      amount: numAmount,
      category,
      description: description.trim(),
      performedBy: cashierName,
    })

    onClose()
  }

  const isIngreso = type === "INGRESO_MANUAL"

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        {/* Modal Window */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: "spring", damping: 25, stiffness: 300 }}
          className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 bg-zinc-900 text-white">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-md transition-colors ${
                  isIngreso ? "bg-emerald-600" : "bg-[#ed1450]"
                }`}
              >
                {isIngreso ? <ArrowDownRight size={22} /> : <ArrowUpRight size={22} />}
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Movimiento de Caja</h2>
                <p className="text-xs text-zinc-400">Registrar entrada o salida extraordinaria de efectivo</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Form Content */}
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-[#ed1450]">
                <AlertCircle size={18} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Selector de Tipo (Ingreso vs Egreso) */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleTypeChange("INGRESO_MANUAL")}
                className={`flex items-center justify-center gap-2 rounded-xl border p-3 font-semibold text-xs transition-all ${
                  isIngreso
                    ? "border-emerald-500 bg-emerald-50 text-emerald-800 shadow-sm"
                    : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <ArrowDownRight size={18} className={isIngreso ? "text-emerald-600" : "text-zinc-400"} />
                Ingreso de Dinero (+)
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("EGRESO_MANUAL")}
                className={`flex items-center justify-center gap-2 rounded-xl border p-3 font-semibold text-xs transition-all ${
                  !isIngreso
                    ? "border-[#ed1450] bg-rose-50 text-[#ed1450] shadow-sm"
                    : "border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <ArrowUpRight size={18} className={!isIngreso ? "text-[#ed1450]" : "text-zinc-400"} />
                Egreso / Salida (-)
              </button>
            </div>

            {/* Categoría */}
            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Categoría del Movimiento *
              </label>
              <select
                value={category}
                onChange={e => setCategory(e.target.value)}
                className="w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
              >
                {(isIngreso ? INGRESO_CATEGORIES : EGRESO_CATEGORIES).map(cat => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {/* Importe */}
            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Importe en Soles *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-zinc-500 text-sm">
                  S/
                </span>
                <input
                  type="number"
                  step="0.10"
                  min="0.10"
                  value={amount}
                  onChange={e => setAmount(e.target.value === "" ? "" : parseFloat(e.target.value))}
                  placeholder="0.00"
                  className="w-full rounded-xl border border-zinc-300 bg-white py-2.5 pl-10 pr-4 text-base font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                  required
                />
              </div>
            </div>

            {/* Concepto / Descripción */}
            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Motivo / Justificación *
              </label>
              <textarea
                rows={2}
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={
                  isIngreso
                    ? "Ej: Monedas de S/ 2 y S/ 5 para abastecer cambio de caja."
                    : "Ej: Pago de envío urgente a cliente con motorizado Shalom."
                }
                className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                required
              />
            </div>

            {/* Acciones */}
            <div className="flex items-center justify-end gap-3 pt-3 border-t border-zinc-200">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-300 px-5 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className={`inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm font-semibold text-white shadow-md transition-all hover:scale-[1.02] ${
                  isIngreso
                    ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20"
                    : "bg-[#ed1450] hover:bg-[#d01046] shadow-rose-500/20"
                }`}
              >
                <CheckCircle2 size={18} />
                Guardar Movimiento
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
