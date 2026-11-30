import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  X,
  Wrench,
  Printer,
  MessageSquare,
  CheckCircle2,
} from "lucide-react"
import {
  SERVICE_STATUS_META,
  DEVICE_TYPE_LABELS,
  formatDate,
  formatSoles,
  type ServiceStatus,
  type TechOrder,
} from "./tech-service-model"

interface TechOrderDetailModalProps {
  order: TechOrder | null
  onClose: () => void
  onUpdateStatus: (id: string, newStatus: ServiceStatus, techDiagnosis?: string) => void
}

const ALL_STATUSES: ServiceStatus[] = [
  "POR_REVISAR",
  "EN_DIAGNOSTICO",
  "ESPERANDO_REPUESTO",
  "EN_REPARACION",
  "LISTO_ENTREGA",
  "ENTREGADO",
]

export default function TechOrderDetailModal({
  order,
  onClose,
  onUpdateStatus,
}: TechOrderDetailModalProps) {
  const [diagnosis, setDiagnosis] = useState(order?.techDiagnosis ?? "")

  if (!order) return null

  const statusMeta = SERVICE_STATUS_META[order.status]
  const pendingBalance = Math.max(0, order.costEstimate - order.advancePayment)

  const handleStatusChange = (newStatus: ServiceStatus) => {
    onUpdateStatus(order.id, newStatus, diagnosis.trim() || undefined)
  }

  // Enlace directo de WhatsApp con mensaje pre-redactado
  const whatsappMessage = encodeURIComponent(
    `Hola ${order.customerName}, te saludamos de EagleGaming Store. Tu equipo (${order.brandModel}) se encuentra en estado: *${statusMeta.label.toUpperCase()}*. ${
      order.status === "LISTO_ENTREGA"
        ? `Ya puedes pasar a recogerlo por nuestra tienda. Saldo pendiente: S/ ${pendingBalance.toFixed(2)}.`
        : ""
    }`,
  )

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
                <Wrench size={20} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-bold font-gaming text-white">{order.code}</h2>
                  <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${statusMeta.badgeClass}`}>
                    {statusMeta.label}
                  </span>
                </div>
                <p className="text-xs text-zinc-400">Orden de trabajo de taller y servicio técnico</p>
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
            {/* Pipeline de Estado */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-3 block">
                Fases del Servicio Técnico
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-1.5">
                {ALL_STATUSES.map(st => {
                  const isCurrent = order.status === st
                  return (
                    <button
                      type="button"
                      key={st}
                      onClick={() => handleStatusChange(st)}
                      className={`p-2 rounded-lg border text-center transition-all ${
                        isCurrent
                          ? "bg-[#ed1450] text-white border-[#ed1450] font-bold shadow-sm"
                          : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100"
                      }`}
                    >
                      <span className="text-[11px] block leading-tight">{SERVICE_STATUS_META[st].label}</span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Datos del Cliente y Hardware */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-zinc-50/70 border border-zinc-200 rounded-xl p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block">
                  Cliente & Contacto
                </span>
                <p className="text-sm font-bold text-zinc-900">{order.customerName}</p>
                <div className="space-y-1 text-zinc-600">
                  <p><strong>DNI/RUC:</strong> {order.customerDoc || "No registrado"}</p>
                  <p className="flex items-center gap-1.5">
                    <strong>WhatsApp:</strong> {order.customerPhone}
                    <a
                      href={`https://wa.me/51${order.customerPhone}?text=${whatsappMessage}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200 font-semibold inline-flex items-center gap-1 hover:bg-emerald-100"
                    >
                      <MessageSquare size={12} /> Avisar por WhatsApp
                    </a>
                  </p>
                  <p><strong>Fecha Ingreso:</strong> {formatDate(order.createdAt)}</p>
                  <p><strong>Técnico Asignado:</strong> {order.assignedTechnician}</p>
                </div>
              </div>

              <div className="bg-zinc-50/70 border border-zinc-200 rounded-xl p-4 space-y-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 block">
                  Dispositivo en Taller
                </span>
                <span className="inline-block bg-zinc-200/80 px-2 py-0.5 rounded text-[11px] font-bold text-zinc-800">
                  {DEVICE_TYPE_LABELS[order.deviceType]}
                </span>
                <p className="text-sm font-bold text-zinc-900">{order.brandModel}</p>
                <div className="space-y-1 text-zinc-600">
                  {order.serialNumber && <p><strong>S/N:</strong> {order.serialNumber}</p>}
                  <p><strong>Accesorios dejados:</strong> {order.accessories}</p>
                </div>
              </div>
            </div>

            {/* Falla reportada */}
            <div className="bg-white border border-zinc-200 rounded-xl p-3.5 space-y-1">
              <span className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider block">
                Trabajo Solicitado / Falla Reportada por Cliente
              </span>
              <p className="text-zinc-700 bg-zinc-50 p-2.5 rounded-lg border border-zinc-100">
                {order.customerIssue}
              </p>
            </div>

            {/* Diagnóstico técnico */}
            <div className="bg-white border border-zinc-200 rounded-xl p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-zinc-700 uppercase tracking-wider block">
                  Diagnóstico e Informe del Técnico
                </span>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(order.id, order.status, diagnosis.trim())}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#ed1450] hover:text-[#d01046]"
                >
                  <CheckCircle2 size={13} /> Guardar informe técnico
                </button>
              </div>
              <textarea
                rows={3}
                value={diagnosis}
                onChange={e => setDiagnosis(e.target.value)}
                placeholder="Escribe el diagnóstico final, repuestos reemplazados o pruebas realizadas..."
                className="w-full rounded-lg border border-zinc-300 p-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
              />
            </div>

            {/* Resumen Financiero */}
            <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-6">
                <div>
                  <span className="text-[11px] text-zinc-500 block">Presupuesto Acordado:</span>
                  <span className="text-base font-bold text-zinc-900">{formatSoles(order.costEstimate)}</span>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-500 block">Adelanto Cobrado:</span>
                  <span className="text-base font-bold text-emerald-700 font-mono">
                    {formatSoles(order.advancePayment)}
                  </span>
                </div>
                <div>
                  <span className="text-[11px] text-zinc-500 block">Saldo por Cobrar:</span>
                  <span className="text-base font-extrabold text-[#ed1450] font-mono">
                    {formatSoles(pendingBalance)}
                  </span>
                </div>
              </div>

              {order.status !== "ENTREGADO" && (
                <button
                  type="button"
                  onClick={() => handleStatusChange("ENTREGADO")}
                  className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 text-xs shadow transition-colors"
                >
                  Cobrar y Entregar Equipo
                </button>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between px-6 py-4 border-t border-zinc-200 bg-zinc-50">
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-100"
            >
              <Printer size={15} />
              Imprimir Orden de Trabajo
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
