import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Wallet, AlertCircle, Coins } from "lucide-react"

interface CashOpenModalProps {
  isOpen: boolean
  onClose: () => void
  onConfirmOpen: (cashierName: string, initialAmount: number, notes?: string) => void
  defaultCashierName?: string
}

export default function CashOpenModal({
  isOpen,
  onClose,
  onConfirmOpen,
  defaultCashierName = "Jordan Rojas",
}: CashOpenModalProps) {
  const [cashierName, setCashierName] = useState(defaultCashierName)
  const [initialAmount, setInitialAmount] = useState<number>(300.0)
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)

  if (!isOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    if (!cashierName.trim()) {
      setError("Indique el nombre del cajero responsable del turno.")
      return
    }

    if (initialAmount < 0) {
      setError("El fondo inicial de caja no puede ser un valor negativo.")
      return
    }

    onConfirmOpen(cashierName.trim(), Number(initialAmount), notes.trim() || undefined)
    onClose()
  }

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
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-md">
                <Wallet size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Apertura de Turno de Caja</h2>
                <p className="text-xs text-zinc-400">Iniciar jornada comercial y asignar fondo de cambio</p>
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

            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Cajero Responsable *
              </label>
              <input
                type="text"
                value={cashierName}
                onChange={e => setCashierName(e.target.value)}
                placeholder="Nombre y apellido del cajero"
                className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                required
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Fondo Inicial en Soles (Sencillo de apertura) *
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-zinc-500 text-sm">
                  S/
                </span>
                <input
                  type="number"
                  step="0.10"
                  min="0"
                  value={initialAmount}
                  onChange={e => setInitialAmount(parseFloat(e.target.value) || 0)}
                  placeholder="300.00"
                  className="w-full rounded-xl border border-zinc-300 bg-white py-2.5 pl-10 pr-4 text-base font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                  required
                />
              </div>
              <p className="mt-1 text-xs text-zinc-400">
                Efectivo en billetes y monedas con el que se arranca el cajón para vueltos.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Notas u Observaciones de Apertura
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ej: Turno mañana, cajón de dinero revisado y limpio."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
              />
            </div>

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
                className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
              >
                <Coins size={18} />
                Confirmar Apertura
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
