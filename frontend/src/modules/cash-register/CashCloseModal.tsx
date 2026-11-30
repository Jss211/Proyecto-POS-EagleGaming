import { useState, useMemo } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Lock,
  CheckCircle2,
  AlertTriangle,
  Banknote,
  Smartphone,
  CreditCard,
  Sparkles,
} from "lucide-react"
import type { CashMovement, CashShift, DenominationCount, ShiftClosingReconciliation } from "./cash-model"
import { calculateDenominationsTotal, formatSoles } from "./cash-model"

interface CashCloseModalProps {
  isOpen: boolean
  onClose: () => void
  shift: CashShift | null
  movements: CashMovement[]
  onConfirmClose: (
    reconciliation: ShiftClosingReconciliation,
    denominations?: DenominationCount,
    notes?: string,
  ) => void
}

const BILL_CONFIG: { key: keyof DenominationCount; value: number; label: string }[] = [
  { key: "b200", value: 200, label: "S/ 200" },
  { key: "b100", value: 100, label: "S/ 100" },
  { key: "b50", value: 50, label: "S/ 50" },
  { key: "b20", value: 20, label: "S/ 20" },
  { key: "b10", value: 10, label: "S/ 10" },
]

const COIN_CONFIG: { key: keyof DenominationCount; value: number; label: string }[] = [
  { key: "c5", value: 5, label: "S/ 5.00" },
  { key: "c2", value: 2, label: "S/ 2.00" },
  { key: "c1", value: 1, label: "S/ 1.00" },
  { key: "c050", value: 0.5, label: "S/ 0.50" },
  { key: "c020", value: 0.2, label: "S/ 0.20" },
  { key: "c010", value: 0.1, label: "S/ 0.10" },
]

export default function CashCloseModal({
  isOpen,
  onClose,
  shift,
  movements,
  onConfirmClose,
}: CashCloseModalProps) {
  const [denominations, setDenominations] = useState<DenominationCount>({
    b200: 0,
    b100: 0,
    b50: 0,
    b20: 0,
    b10: 0,
    c5: 0,
    c2: 0,
    c1: 0,
    c050: 0,
    c020: 0,
    c010: 0,
  })

  const [yapeConfirmed, setYapeConfirmed] = useState(true)
  const [cardVoucherAmount, setCardVoucherAmount] = useState<number | "">("")
  const [notes, setNotes] = useState("")

  // Cálculos desglosados por canal de cobro
  const {
    cashSales,
    cashIngresos,
    cashEgresos,
    expectedCash,
    yapeSales,
    cardSales,
    yapeMovements,
    totalRevenue,
  } = useMemo(() => {
    if (!shift) {
      return {
        cashSales: 0,
        cashIngresos: 0,
        cashEgresos: 0,
        expectedCash: 0,
        yapeSales: 0,
        cardSales: 0,
        yapeMovements: [],
        totalRevenue: 0,
      }
    }

    const shiftMovs = movements.filter(m => m.shiftId === shift.id)
    let cSales = 0
    let cIngresos = 0
    let cEgresos = 0
    let ySales = 0
    let cdSales = 0
    const yList: CashMovement[] = []

    for (const m of shiftMovs) {
      if (m.type === "VENTA_EFECTIVO") cSales += m.amount
      else if (m.type === "VENTA_YAPE_PLIN") {
        ySales += m.amount
        yList.push(m)
      } else if (m.type === "VENTA_TARJETA") cdSales += m.amount
      else if (m.type === "INGRESO_MANUAL") cIngresos += m.amount
      else if (m.type === "EGRESO_MANUAL" || m.type === "DEVOLUCION_EFECTIVO") cEgresos += m.amount
    }

    const expCash = Math.round((shift.initialAmount + cSales + cIngresos - cEgresos) * 100) / 100
    const totRev = Math.round((cSales + ySales + cdSales) * 100) / 100

    return {
      cashSales: cSales,
      cashIngresos: cIngresos,
      cashEgresos: cEgresos,
      expectedCash: expCash,
      yapeSales: ySales,
      cardSales: cdSales,
      yapeMovements: yList,
      totalRevenue: totRev,
    }
  }, [shift, movements])

  // Total físico contado de billetes y monedas
  const countedCash = useMemo(() => {
    return calculateDenominationsTotal(denominations)
  }, [denominations])

  // Diferencia solo del cajón físico de efectivo
  const cashDifference = Math.round((countedCash - expectedCash) * 100) / 100

  if (!isOpen || !shift) return null

  const handleDenominationChange = (key: keyof DenominationCount, val: number) => {
    setDenominations(prev => ({
      ...prev,
      [key]: Math.max(0, val || 0),
    }))
  }

  // Auto-completar conteo de efectivo rápido
  const handleAutoFill = () => {
    let remainder = expectedCash
    const draft: DenominationCount = {
      b200: 0,
      b100: 0,
      b50: 0,
      b20: 0,
      b10: 0,
      c5: 0,
      c2: 0,
      c1: 0,
      c050: 0,
      c020: 0,
      c010: 0,
    }

    const allDefs = [...BILL_CONFIG, ...COIN_CONFIG]
    for (const item of allDefs) {
      if (remainder >= item.value) {
        const count = Math.floor(remainder / item.value)
        draft[item.key] = count
        remainder = Math.round((remainder - count * item.value) * 100) / 100
      }
    }
    setDenominations(draft)
    setCardVoucherAmount(cardSales)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()

    const reconciliation: ShiftClosingReconciliation = {
      countedCash,
      expectedCash,
      cashDifference,
      confirmedYape: yapeSales,
      expectedYape: yapeSales,
      confirmedCard: cardVoucherAmount === "" ? cardSales : Number(cardVoucherAmount),
      expectedCard: cardSales,
      totalRevenue,
    }

    onConfirmClose(reconciliation, denominations, notes.trim() || undefined)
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
          className="relative w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 bg-zinc-900 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-md">
                <Lock size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Arqueo y Cierre Multicanal</h2>
                <p className="text-xs text-zinc-400">
                  Turno {shift.shiftNumber} · Cuadre de Efectivo, Yape/Plin y POS Tarjeta
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
            {/* Canales de Pago Resumen */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Efectivo Físico */}
              <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-zinc-700">
                    <Banknote size={15} className="text-emerald-600" />
                    Cajón Efectivo
                  </span>
                  <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                    Dinero en mano
                  </span>
                </div>
                <p className="text-lg font-extrabold text-zinc-900 font-mono">
                  {formatSoles(expectedCash)}
                </p>
                <p className="text-[10px] text-zinc-500">
                  Fondo {formatSoles(shift.initialAmount)} + Ventas {formatSoles(cashSales)} + Ingresos {formatSoles(cashIngresos)} - Gastos {formatSoles(cashEgresos)}
                </p>
              </div>

              {/* Yape y Plin */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/50 p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-purple-900">
                    <Smartphone size={15} className="text-purple-600" />
                    Yape / Plin
                  </span>
                  <span className="text-[10px] font-semibold text-purple-700 bg-purple-100/70 px-2 py-0.5 rounded-full border border-purple-200">
                    {yapeMovements.length} cobros en app
                  </span>
                </div>
                <p className="text-lg font-extrabold text-purple-900 font-mono">
                  {formatSoles(yapeSales)}
                </p>
                <p className="text-[10px] text-purple-600/80">
                  Entró directamente al celular de la tienda
                </p>
              </div>

              {/* Tarjetas POS */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-blue-900">
                    <CreditCard size={15} className="text-blue-600" />
                    Tarjetas POS
                  </span>
                  <span className="text-[10px] font-semibold text-blue-700 bg-blue-100/70 px-2 py-0.5 rounded-full border border-blue-200">
                    Izipay / Niubiz
                  </span>
                </div>
                <p className="text-lg font-extrabold text-blue-900 font-mono">
                  {formatSoles(cardSales)}
                </p>
                <p className="text-[10px] text-blue-600/80">
                  Verificar con voucher de cierre de lote
                </p>
              </div>
            </div>

            {/* SECCIÓN 1: Conteo del Cajón de Efectivo */}
            <div className="rounded-xl border border-zinc-200 p-4 space-y-3 bg-white">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-800 flex items-center gap-1.5">
                    <Banknote size={16} className="text-[#ed1450]" />
                    Paso 1: Conteo Físico de Billetes y Monedas
                  </h3>
                  <p className="text-xs text-zinc-500">Solo cuenta el dinero que tienes físicamente en el cajón</p>
                </div>
                <button
                  type="button"
                  onClick={handleAutoFill}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ed1450] hover:text-[#d01046] bg-rose-50 hover:bg-rose-100 px-3 py-1.5 rounded-lg transition-colors"
                >
                  <Sparkles size={14} />
                  Cuadre rápido con lo esperado
                </button>
              </div>

              {/* Grid Billetes */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {BILL_CONFIG.map(item => {
                  const count = denominations[item.key]
                  return (
                    <div key={item.key} className="p-2 bg-zinc-50 border border-zinc-200 rounded-lg text-center">
                      <span className="text-[11px] font-bold text-zinc-700 block">{item.label}</span>
                      <input
                        type="number"
                        min="0"
                        value={count || ""}
                        placeholder="0"
                        onChange={e => handleDenominationChange(item.key, parseInt(e.target.value) || 0)}
                        className="w-full text-center font-bold text-xs bg-white border border-zinc-200 rounded py-1 mt-1 focus:border-[#ed1450] focus:outline-none"
                      />
                    </div>
                  )
                })}
              </div>

              {/* Grid Monedas */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                {COIN_CONFIG.map(item => {
                  const count = denominations[item.key]
                  return (
                    <div key={item.key} className="p-1.5 bg-zinc-50 border border-zinc-200 rounded-lg text-center">
                      <span className="text-[10px] font-semibold text-zinc-600 block">{item.label}</span>
                      <input
                        type="number"
                        min="0"
                        value={count || ""}
                        placeholder="0"
                        onChange={e => handleDenominationChange(item.key, parseInt(e.target.value) || 0)}
                        className="w-full text-center font-bold text-xs bg-white border border-zinc-200 rounded py-0.5 mt-1 focus:border-[#ed1450] focus:outline-none"
                      />
                    </div>
                  )
                })}
              </div>

              {/* Estado de Cuadre del Efectivo */}
              <div className="pt-2 border-t border-zinc-200 flex items-center justify-between">
                <div>
                  <span className="text-xs text-zinc-500">Total Efectivo Físico Contado:</span>
                  <span className="text-base font-extrabold text-zinc-900 font-mono ml-2">
                    {formatSoles(countedCash)}
                  </span>
                </div>
                <div>
                  {cashDifference === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                      <CheckCircle2 size={14} />
                      Cajón Cuadrado (S/ 0.00)
                    </span>
                  ) : cashDifference > 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 bg-blue-50 px-3 py-1 rounded-full border border-blue-200">
                      Sobrante de +{formatSoles(cashDifference)}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ed1450] bg-rose-50 px-3 py-1 rounded-full border border-rose-200">
                      <AlertTriangle size={14} />
                      Faltante de {formatSoles(cashDifference)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* SECCIÓN 2: Verificación de Billeteras Digitales y Tarjetas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Confirmación Yape */}
              <div className="rounded-xl border border-purple-200 bg-purple-50/30 p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <Smartphone size={16} className="text-purple-600" />
                  <h4 className="text-xs font-bold text-purple-950 uppercase tracking-wider">
                    Paso 2: Confirmar Yape / Plin en Celular
                  </h4>
                </div>
                <p className="text-xs text-zinc-600">
                  En el celular de la tienda deben figurar <strong>{yapeMovements.length} cobros</strong> sumando <strong>{formatSoles(yapeSales)}</strong>.
                </p>
                <div className="max-h-24 overflow-y-auto space-y-1 text-[11px] bg-white p-2 rounded-lg border border-purple-100">
                  {yapeMovements.map(m => (
                    <div key={m.id} className="flex justify-between text-zinc-700">
                      <span>{m.description.slice(0, 32)}… ({m.referenceCode})</span>
                      <strong className="text-purple-700 font-mono">+{formatSoles(m.amount)}</strong>
                    </div>
                  ))}
                </div>
                <label className="flex items-center gap-2 pt-1 text-xs font-semibold text-zinc-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={yapeConfirmed}
                    onChange={e => setYapeConfirmed(e.target.checked)}
                    className="rounded text-purple-600 focus:ring-purple-500"
                  />
                  <span>Confirmado y cotejado con la app del celular</span>
                </label>
              </div>

              {/* Confirmación Tarjetas POS */}
              <div className="rounded-xl border border-blue-200 bg-blue-50/30 p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <CreditCard size={16} className="text-blue-600" />
                  <h4 className="text-xs font-bold text-blue-950 uppercase tracking-wider">
                    Paso 3: Cierre de Lote POS (Tarjetas)
                  </h4>
                </div>
                <p className="text-xs text-zinc-600">
                  Ingresa el monto del papelito de &quot;Cierre de Lote&quot; emitido por Izipay/Niubiz:
                </p>
                <div className="relative pt-1">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-zinc-500">
                    S/
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder={cardSales.toFixed(2)}
                    value={cardVoucherAmount}
                    onChange={e => setCardVoucherAmount(e.target.value === "" ? "" : parseFloat(e.target.value))}
                    className="w-full rounded-lg border border-blue-200 bg-white py-1.5 pl-8 pr-3 text-xs font-bold text-zinc-900 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <p className="text-[10px] text-zinc-400">
                  Esperado según ventas POS: {formatSoles(cardSales)}
                </p>
              </div>
            </div>

            {/* Observaciones */}
            <div>
              <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                Observaciones del Arqueo / Cierre
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                placeholder="Ej: Turno conforme. Billetes ordenados para depósito bancario."
                className="w-full rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
              />
            </div>

            {/* Acciones */}
            <div className="flex items-center justify-between pt-3 border-t border-zinc-200">
              <div className="text-xs">
                <span className="text-zinc-500">Ventas Totales del Turno:</span>
                <span className="text-base font-extrabold text-[#ed1450] ml-2 font-mono">
                  {formatSoles(totalRevenue)}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-zinc-300 px-5 py-2.5 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
                >
                  Continuar Turno
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 rounded-xl bg-zinc-900 hover:bg-black px-6 py-2.5 text-xs font-semibold text-white shadow-md transition-all hover:scale-[1.02]"
                >
                  <Lock size={16} />
                  Finalizar y Cerrar Turno
                </button>
              </div>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
