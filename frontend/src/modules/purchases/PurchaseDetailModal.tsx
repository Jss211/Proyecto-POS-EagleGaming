import { motion, AnimatePresence } from "framer-motion"
import { X, Building2, Calendar, FileText, CheckCircle2, Printer } from "lucide-react"
import {
  PURCHASE_DOC_LABELS,
  PURCHASE_STATUS_META,
  formatDate,
  formatSoles,
  type PurchaseOrder,
} from "./purchases-model"

interface PurchaseDetailModalProps {
  order: PurchaseOrder | null
  onClose: () => void
  onMarkReceived?: (orderId: string) => void
}

export default function PurchaseDetailModal({
  order,
  onClose,
  onMarkReceived,
}: PurchaseDetailModalProps) {
  if (!order) return null

  const statusMeta = PURCHASE_STATUS_META[order.status]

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
          className="relative w-full max-w-3xl max-h-[90vh] flex flex-col rounded-2xl bg-white shadow-2xl border border-zinc-200 overflow-hidden z-10"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 bg-zinc-900 text-white">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#ed1450] text-white shadow-md">
                <FileText size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold font-gaming text-white">{order.code}</h2>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${statusMeta.badgeClass}`}
                  >
                    {statusMeta.label}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">Detalle de orden de compra y comprobante fiscal</p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors"
            >
              <X size={20} />
            </button>
          </div>

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-sm">
            {/* Metadatos de la orden */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Info Proveedor */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-wider">
                  <Building2 size={14} className="text-[#ed1450]" />
                  Proveedor Mayorista
                </div>
                <p className="text-base font-bold text-zinc-900">{order.supplierName}</p>
                <div className="text-xs text-zinc-600 space-y-1">
                  <p>
                    <span className="font-semibold text-zinc-700">RUC:</span> {order.supplierRuc}
                  </p>
                  <p>
                    <span className="font-semibold text-zinc-700">Comprobante:</span>{" "}
                    {PURCHASE_DOC_LABELS[order.docType]} ({order.invoiceNumber})
                  </p>
                  <p>
                    <span className="font-semibold text-zinc-700">Condición:</span>{" "}
                    {order.paymentTerm.replace("_", " ")}
                  </p>
                </div>
              </div>

              {/* Info Fechas y Logística */}
              <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-zinc-500 uppercase tracking-wider">
                  <Calendar size={14} className="text-[#ed1450]" />
                  Registro y Estado
                </div>
                <div className="text-xs text-zinc-600 space-y-2 pt-1">
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500">Fecha de emisión:</span>
                    <span className="font-medium text-zinc-900">{formatDate(order.orderedAt)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-zinc-500">Recepción en almacén:</span>
                    <span className="font-medium text-zinc-900">
                      {order.receivedAt ? formatDate(order.receivedAt) : "Pendiente de ingreso"}
                    </span>
                  </div>
                  {order.notes && (
                    <div className="pt-2 border-t border-zinc-200 text-zinc-600 italic">
                      &quot;{order.notes}&quot;
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tabla de Artículos Comprados */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">
                Productos Comprados ({order.items.length})
              </h3>
              <div className="overflow-x-auto rounded-xl border border-zinc-200 shadow-sm">
                <table className="w-full text-left text-xs">
                  <thead className="bg-zinc-100 text-zinc-600 font-semibold border-b border-zinc-200 uppercase tracking-wider">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">Producto / Periférico</th>
                      <th className="py-2.5 px-3">Código</th>
                      <th className="py-2.5 px-3 text-center">Cant.</th>
                      <th className="py-2.5 px-3 text-right">Costo Unit.</th>
                      <th className="py-2.5 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {order.items.map((item, idx) => (
                      <tr key={item.id} className="hover:bg-zinc-50">
                        <td className="py-3 px-3 text-zinc-400">{idx + 1}</td>
                        <td className="py-3 px-3 font-semibold text-zinc-800">{item.name}</td>
                        <td className="py-3 px-3 font-mono text-zinc-500">
                          {item.barcode || "—"}
                        </td>
                        <td className="py-3 px-3 text-center font-bold text-zinc-800">
                          {item.quantity}
                        </td>
                        <td className="py-3 px-3 text-right text-zinc-600 font-medium">
                          {formatSoles(item.unitCost)}
                        </td>
                        <td className="py-3 px-3 text-right font-bold text-zinc-900">
                          {formatSoles(item.subtotal)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totales */}
            <div className="flex justify-end">
              <div className="w-full sm:w-64 bg-zinc-50 rounded-xl border border-zinc-200 p-4 space-y-1.5 text-xs">
                <div className="flex justify-between text-zinc-600">
                  <span>Subtotal Imponible:</span>
                  <span className="font-semibold text-zinc-800">{formatSoles(order.subtotal)}</span>
                </div>
                <div className="flex justify-between text-zinc-600">
                  <span>IGV (18%):</span>
                  <span className="font-semibold text-zinc-800">{formatSoles(order.igv)}</span>
                </div>
                <div className="flex justify-between border-t border-zinc-200 pt-2 text-sm font-bold text-zinc-900">
                  <span>Total Liquidado:</span>
                  <span className="text-[#ed1450] text-base font-extrabold">
                    {formatSoles(order.total)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Footer Acciones */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-200 bg-zinc-50">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 transition-colors"
            >
              <Printer size={15} />
              Imprimir Orden
            </button>

            <div className="flex items-center gap-3">
              {order.status !== "RECIBIDA" && onMarkReceived && (
                <button
                  onClick={() => {
                    onMarkReceived(order.id)
                    onClose()
                  }}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-4 py-2 text-xs font-semibold text-white shadow transition-colors"
                >
                  <CheckCircle2 size={16} />
                  Marcar como Recibida en Almacén
                </button>
              )}
              <button
                onClick={onClose}
                className="rounded-xl bg-zinc-800 hover:bg-zinc-900 px-5 py-2 text-xs font-semibold text-white transition-colors"
              >
                Cerrar
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
