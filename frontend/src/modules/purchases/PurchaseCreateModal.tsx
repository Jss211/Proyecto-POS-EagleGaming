import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, Plus, Trash2, ShoppingBag, Receipt, AlertCircle } from "lucide-react"
import type { PurchaseDocType, PurchaseItem, PurchaseOrder, PurchasePaymentTerm } from "./purchases-model"
import { formatSoles } from "./purchases-model"
import { loadSuppliersStore } from "../suppliers/suppliers-demo"

interface PurchaseCreateModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (order: Omit<PurchaseOrder, "id" | "orderedAt">) => void
}

interface DraftItem {
  id: string
  name: string
  barcode: string
  quantity: number
  unitCost: number
}

export default function PurchaseCreateModal({ isOpen, onClose, onSave }: PurchaseCreateModalProps) {
  const suppliers = loadSuppliersStore().filter(s => s.status === "ACTIVO")

  const [selectedSupplierId, setSelectedSupplierId] = useState(suppliers[0]?.id ?? "")
  const [docType, setDocType] = useState<PurchaseDocType>("FACTURA")
  const [invoiceNumber, setInvoiceNumber] = useState("")
  const [paymentTerm, setPaymentTerm] = useState<PurchasePaymentTerm>("CREDITO_30")
  const [notes, setNotes] = useState("")
  const [error, setError] = useState<string | null>(null)

  const [items, setItems] = useState<DraftItem[]>([
    {
      id: "item-init",
      name: "",
      barcode: "",
      quantity: 1,
      unitCost: 0,
    },
  ])

  if (!isOpen) return null

  const handleAddItem = () => {
    setItems(prev => [
      ...prev,
      {
        id: `draft-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        name: "",
        barcode: "",
        quantity: 1,
        unitCost: 0,
      },
    ])
  }

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) {
      setError("La orden debe contener al menos 1 producto.")
      return
    }
    setItems(prev => prev.filter(i => i.id !== id))
  }

  const handleItemChange = (id: string, field: keyof DraftItem, value: string | number) => {
    setItems(prev =>
      prev.map(i => {
        if (i.id !== id) return i
        return { ...i, [field]: value }
      }),
    )
  }

  // Cálculos financieros
  const totalAmount = items.reduce((acc, i) => acc + (Number(i.quantity) || 0) * (Number(i.unitCost) || 0), 0)
  const subtotalAmount = Math.round((totalAmount / 1.18) * 100) / 100
  const igvAmount = Math.round((totalAmount - subtotalAmount) * 100) / 100

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const supplier = suppliers.find(s => s.id === selectedSupplierId)
    if (!supplier) {
      setError("Por favor seleccione un proveedor válido del catálogo.")
      return
    }

    if (!invoiceNumber.trim()) {
      setError("Ingrese el número de comprobante o guía de remisión.")
      return
    }

    const hasInvalidItem = items.some(i => !i.name.trim() || i.quantity <= 0 || i.unitCost <= 0)
    if (hasInvalidItem) {
      setError("Todos los productos deben tener nombre, cantidad mayor a 0 y costo unitario mayor a 0.")
      return
    }

    const orderItems: PurchaseItem[] = items.map(i => ({
      id: i.id,
      name: i.name.trim(),
      barcode: i.barcode.trim() || undefined,
      quantity: Number(i.quantity),
      unitCost: Number(i.unitCost),
      subtotal: Number(i.quantity) * Number(i.unitCost),
    }))

    const orderCode = `OC-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`

    onSave({
      code: orderCode,
      supplierId: supplier.id,
      supplierName: supplier.tradeName,
      supplierRuc: supplier.ruc,
      invoiceNumber: invoiceNumber.trim().toUpperCase(),
      docType,
      status: "RECIBIDA",
      paymentTerm,
      items: orderItems,
      subtotal: subtotalAmount,
      igv: igvAmount,
      total: totalAmount,
      receivedAt: new Date().toISOString(),
      notes: notes.trim() || undefined,
    })

    onClose()
  }

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
        {/* Backdrop animado */}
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
          className="relative w-full max-w-4xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 bg-zinc-900 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-md">
                <ShoppingBag size={20} />
              </div>
              <div>
                <h2 className="text-lg font-bold font-gaming text-white">Nueva Orden de Compra</h2>
                <p className="text-xs text-zinc-400">Registrar adquisición de inventario y actualizar existencias</p>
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
          <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
            {error && (
              <div className="flex items-center gap-2 rounded-xl bg-rose-50 border border-rose-200 p-3 text-sm text-[#ed1450]">
                <AlertCircle size={18} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* Cabecera de compra */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-zinc-50/70 p-4 rounded-xl border border-zinc-200">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Proveedor Mayorista *
                </label>
                <select
                  value={selectedSupplierId}
                  onChange={e => setSelectedSupplierId(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                  required
                >
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.tradeName} (RUC: {s.ruc})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Tipo de Comprobante
                </label>
                <select
                  value={docType}
                  onChange={e => setDocType(e.target.value as PurchaseDocType)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                >
                  <option value="FACTURA">Factura Electrónica</option>
                  <option value="GUIA_REMISION">Guía de Remisión Remitente</option>
                  <option value="NOTA_INGRESO">Nota de Ingreso de Almacén</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  N° Comprobante / Serie *
                </label>
                <input
                  type="text"
                  placeholder="Ej: F001-001245"
                  value={invoiceNumber}
                  onChange={e => setInvoiceNumber(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Condición de Pago
                </label>
                <select
                  value={paymentTerm}
                  onChange={e => setPaymentTerm(e.target.value as PurchasePaymentTerm)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                >
                  <option value="CONTADO">Contado / Pago Inmediato</option>
                  <option value="CREDITO_15">Crédito 15 días</option>
                  <option value="CREDITO_30">Crédito 30 días</option>
                  <option value="CREDITO_60">Crédito 60 días</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Notas de Recepción / Observaciones
                </label>
                <input
                  type="text"
                  placeholder="Ej: Verificado estado de empaque y sellos de fábrica"
                  value={notes}
                  onChange={e => setNotes(e.target.value)}
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#ed1450] focus:outline-none focus:ring-1 focus:ring-[#ed1450]"
                />
              </div>
            </div>

            {/* Listado de ítems */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-zinc-900 flex items-center gap-2">
                    <Receipt size={16} className="text-[#ed1450]" />
                    Detalle de Productos a Ingresar
                  </h3>
                  <p className="text-xs text-zinc-500">Agregue los artículos adquiridos al por mayor con su costo unitario</p>
                </div>
                <button
                  type="button"
                  onClick={handleAddItem}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 px-3 py-1.5 text-xs font-semibold text-zinc-800 transition-colors"
                >
                  <Plus size={14} className="text-[#ed1450]" />
                  Añadir Producto
                </button>
              </div>

              <div className="space-y-2">
                {items.map((item, idx) => {
                  const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitCost) || 0)
                  return (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="grid grid-cols-12 gap-2 p-3 bg-white border border-zinc-200 rounded-xl items-center hover:border-zinc-300 transition-all shadow-sm"
                    >
                      <div className="col-span-12 sm:col-span-5">
                        <label className="block text-[10px] font-semibold text-zinc-500 uppercase mb-0.5">
                          Descripción del producto #{idx + 1}
                        </label>
                        <input
                          type="text"
                          placeholder="Ej: Teclado Mecánico RGB Switch Red"
                          value={item.name}
                          onChange={e => handleItemChange(item.id, "name", e.target.value)}
                          className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                          required
                        />
                      </div>

                      <div className="col-span-6 sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-zinc-500 uppercase mb-0.5">
                          Código / Barras
                        </label>
                        <input
                          type="text"
                          placeholder="Opcional"
                          value={item.barcode}
                          onChange={e => handleItemChange(item.id, "barcode", e.target.value)}
                          className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none font-mono"
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-1">
                        <label className="block text-[10px] font-semibold text-zinc-500 uppercase mb-0.5">
                          Cant.
                        </label>
                        <input
                          type="number"
                          min="1"
                          value={item.quantity}
                          onChange={e => handleItemChange(item.id, "quantity", Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-full rounded-lg border border-zinc-200 px-2 py-1.5 text-xs text-center font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                          required
                        />
                      </div>

                      <div className="col-span-3 sm:col-span-2">
                        <label className="block text-[10px] font-semibold text-zinc-500 uppercase mb-0.5">
                          Costo Unit. (S/)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={item.unitCost}
                          onChange={e => handleItemChange(item.id, "unitCost", parseFloat(e.target.value) || 0)}
                          className="w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs text-right font-medium text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                          required
                        />
                      </div>

                      <div className="col-span-10 sm:col-span-1 text-right">
                        <label className="block text-[10px] font-semibold text-zinc-500 uppercase mb-0.5">
                          Subtotal
                        </label>
                        <span className="text-xs font-bold text-zinc-800">
                          {formatSoles(lineTotal)}
                        </span>
                      </div>

                      <div className="col-span-2 sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1.5 text-zinc-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 transition-colors"
                          title="Eliminar producto"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </motion.div>
                  )
                })}
              </div>
            </div>

            {/* Resumen Totalizador */}
            <div className="flex justify-end pt-2">
              <div className="w-full sm:w-72 bg-zinc-50 rounded-xl border border-zinc-200 p-4 space-y-2 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Base Imponible:</span>
                  <span className="font-semibold text-zinc-800">{formatSoles(subtotalAmount)}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>IGV (18%):</span>
                  <span className="font-semibold text-zinc-800">{formatSoles(igvAmount)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-bold text-zinc-900">
                  <span>Total Compra:</span>
                  <span className="text-[#ed1450] text-base font-extrabold">{formatSoles(totalAmount)}</span>
                </div>
              </div>
            </div>

            {/* Acciones */}
            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-300 px-5 py-2.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-6 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:shadow-lg"
              >
                <ShoppingBag size={18} />
                Guardar e Ingresar a Almacén
              </button>
            </div>
          </form>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
