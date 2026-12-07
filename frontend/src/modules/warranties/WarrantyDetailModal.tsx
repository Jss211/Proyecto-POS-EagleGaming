import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  ShieldCheck,
  Printer,
  Phone,
} from "lucide-react"
import {
  WARRANTY_STATUS_META,
  formatDate,
  type WarrantyClaim,
  type WarrantyStatus,
} from "./warranties-model"

interface WarrantyDetailModalProps {
  claim: WarrantyClaim | null
  onClose: () => void
  onUpdateStatus: (id: string, newStatus: WarrantyStatus) => void
}

const STATUS_STEPS: WarrantyStatus[] = [
  "INGRESADO",
  "EN_REVISION",
  "DERIVADO_MARCA",
  "APROBADO_CAMBIO",
]

export default function WarrantyDetailModal({
  claim,
  onClose,
  onUpdateStatus,
}: WarrantyDetailModalProps) {
  if (!claim) return null

  const statusMeta = WARRANTY_STATUS_META[claim.status]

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
                <ShieldCheck size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold font-gaming text-white">{claim.ticketCode}</h2>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">Expediente de garantía y trazabilidad técnica</p>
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
          <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
            {/* Pipeline de progreso */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-3 block">
                Progreso de la Garantía
              </span>
              <div className="grid grid-cols-4 gap-2">
                {STATUS_STEPS.map((st, idx) => {
                  const isCurrent = claim.status === st
                  const isPast =
                    claim.status !== "RECHAZADO" &&
                    WARRANTY_STATUS_META[claim.status].step >= WARRANTY_STATUS_META[st].step
                  return (
                    <div
                      key={st}
                      className={`p-2.5 rounded-xl border text-center transition-all ${
                        isCurrent
                          ? "bg-[#ed1450] text-white border-[#ed1450] shadow-sm"
                          : isPast
                          ? "bg-emerald-50 text-emerald-800 border-emerald-200 font-semibold"
                          : "bg-white text-zinc-400 border-zinc-200"
                      }`}
                    >
                      <span className="text-[10px] block opacity-80">Paso {idx + 1}</span>
                      <strong className="text-xs block mt-0.5">{WARRANTY_STATUS_META[st].label.split(" ")[0]}</strong>
                    </div>
                  )
                })}
              </div>
            </div>

            {/* Ficha técnica del reclamo */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Cliente */}
              <div className="bg-zinc-50/70 border border-zinc-200 rounded-xl p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block">
                  Cliente & Contacto
                </span>
                <p className="text-sm font-bold text-zinc-900">{claim.customerName}</p>
                <div className="space-y-1 text-zinc-600">
                  <p><strong>DNI / RUC:</strong> {claim.customerDoc || "No registrado"}</p>
                  <p className="flex items-center gap-1.5">
                    <strong>Teléfono:</strong> {claim.customerPhone}
                    <a
                      href={`https://wa.me/51${claim.customerPhone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-600 hover:text-emerald-700 font-semibold ml-2 underline inline-flex items-center gap-1"
                    >
                      <Phone size={12} /> Contactar WhatsApp
                    </a>
                  </p>
                  <p><strong>Comprobante Origen:</strong> {claim.purchaseInvoice}</p>
                  <p><strong>Fecha de Compra:</strong> {claim.purchaseDate}</p>
                </div>
              </div>

              {/* Hardware */}
              <div className="bg-zinc-50/70 border border-zinc-200 rounded-xl p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block">
                  Hardware Afectado
                </span>
                <p className="text-sm font-bold text-zinc-900">{claim.productName}</p>
                <div className="space-y-1 text-zinc-600">
                  <p className="flex items-center gap-1.5 font-mono">
                    <strong>Número de Serie:</strong>
                    <span className="bg-zinc-200/80 px-2 py-0.5 rounded font-bold text-zinc-900">
                      {claim.productSerial}
                    </span>
                  </p>
                  <p><strong>Ingreso a tienda:</strong> {formatDate(claim.createdAt)}</p>
                  {claim.brandCenter && (
                    <p><strong>Centro Autorizado:</strong> {claim.brandCenter}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Falla reportada y estado físico */}
            <div className="space-y-3">
              <div className="bg-white border border-zinc-200 rounded-xl p-3.5 space-y-1">
                <span className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider block">
                  Falla Técnica Reportada
                </span>
                <p className="text-zinc-700 bg-zinc-50 p-2.5 rounded-lg border border-zinc-100">
                  {claim.issueDescription}
                </p>
              </div>

              <div className="bg-white border border-zinc-200 rounded-xl p-3.5 space-y-1">
                <span className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider block">
                  Estado Físico al Momento de Ingreso
                </span>
                <p className="text-zinc-700 bg-zinc-50 p-2.5 rounded-lg border border-zinc-100">
                  {claim.conditionNotes}
                </p>
              </div>
            </div>

            {/* Acciones de cambio de estado */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-700 block mb-2">
                Actualizar Estado del Trámite:
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateStatus(claim.id, "EN_REVISION")}
                  className="rounded-lg bg-amber-50 text-amber-800 border border-amber-200 px-3 py-1.5 text-xs font-semibold hover:bg-amber-100"
                >
                  Marcar en Diagnóstico
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(claim.id, "DERIVADO_MARCA")}
                  className="rounded-lg bg-purple-50 text-purple-800 border border-purple-200 px-3 py-1.5 text-xs font-semibold hover:bg-purple-100"
                >
                  Derivar a Marca / Proveedor
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(claim.id, "APROBADO_CAMBIO")}
                  className="rounded-lg bg-emerald-600 text-white px-3.5 py-1.5 text-xs font-semibold hover:bg-emerald-700 shadow"
                >
                  Aprobar Cambio de Producto
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(claim.id, "RECHAZADO")}
                  className="rounded-lg bg-rose-50 text-rose-700 border border-rose-200 px-3 py-1.5 text-xs font-semibold hover:bg-rose-100"
                >
                  Rechazar Garantía
                </button>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-200 bg-zinc-50">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              <Printer size={15} />
              Imprimir Ticket de Recepción
            </button>
            <button
              onClick={onClose}
              className="rounded-xl bg-zinc-800 hover:bg-zinc-900 px-5 py-2 text-xs font-semibold text-white"
            >
              Cerrar
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  )
}
