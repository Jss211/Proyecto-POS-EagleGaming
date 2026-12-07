import { useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  Building2,
  Printer,
  CheckCircle2,
  Save,
  Users,
  Store,
  Sliders,
} from "lucide-react"
import { DEFAULT_SETTINGS, type StoreSettings } from "./settings-model"
import { loadStoreSettings, saveStoreSettings } from "./settings-demo"

export default function SettingsPage({ accountEmail = "jordanpmrojasbazan@gmail.com" }: { accountEmail?: string }) {
  const [settings, setSettings] = useState<StoreSettings>(loadStoreSettings)
  const [activeTab, setActiveTab] = useState<"STORE" | "PRINTER" | "STOCK" | "USERS">("STORE")
  const [notice, setNotice] = useState<string | null>(null)

  const showNotification = (msg: string) => {
    setNotice(msg)
    window.setTimeout(() => setNotice(null), 3500)
  }

  const handleChange = <K extends keyof StoreSettings>(field: K, value: StoreSettings[K]) => {
    setSettings(prev => ({ ...prev, [field]: value }))
  }

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    saveStoreSettings(settings)
    showNotification("Preferencias y configuración de EagleGaming guardadas correctamente.")
  }

  const handleResetDefaults = () => {
    setSettings(DEFAULT_SETTINGS)
    saveStoreSettings(DEFAULT_SETTINGS)
    showNotification("Se restauraron los valores por defecto del sistema.")
  }

  return (
    <div className="space-y-6">
      {/* Encabezado */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-gaming text-2xl font-bold tracking-tight text-zinc-900">
              Configuración y Parámetros
            </h1>
            <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-[#ed1450] border border-rose-200">
              EagleGaming ERP
            </span>
          </div>
          <p className="mt-1 text-sm text-zinc-500">
            Ajustes de la tienda, datos fiscales para comprobantes, parámetros de impresora térmica y accesos.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="rounded-xl border border-zinc-300 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 transition-colors"
          >
            Restaurar Valores
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-5 py-2 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
          >
            <Save size={16} />
            Guardar Cambios
          </button>
        </div>
      </div>

      {/* Alerta flotante */}
      <AnimatePresence>
        {notice && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-800 shadow-sm"
          >
            <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
            <span>{notice}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Pestañas de Configuración */}
      <div className="flex items-center gap-2 border-b border-zinc-200 pb-2">
        {[
          { id: "STORE", label: "Datos de Tienda & Boleta", icon: Store },
          { id: "PRINTER", label: "Ticketera & Gaveta", icon: Printer },
          { id: "STOCK", label: "Control de Stock", icon: Sliders },
          { id: "USERS", label: "Cajeros y Roles", icon: Users },
        ].map(tab => {
          const Icon = tab.icon
          const active = activeTab === tab.id
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as typeof activeTab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-all ${
                active
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200"
              }`}
            >
              <Icon size={15} />
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Formulario */}
      <form onSubmit={handleSave} className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        {/* PESTAÑA 1: DATOS DE TIENDA */}
        {activeTab === "STORE" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
              <Building2 size={18} className="text-[#ed1450]" />
              Identidad Fiscal y Comercial
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Nombre Comercial *
                </label>
                <input
                  type="text"
                  required
                  value={settings.tradeName}
                  onChange={e => handleChange("tradeName", e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Razón Social Legal *
                </label>
                <input
                  type="text"
                  required
                  value={settings.legalName}
                  onChange={e => handleChange("legalName", e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  RUC de la Empresa *
                </label>
                <input
                  type="text"
                  required
                  maxLength={11}
                  value={settings.ruc}
                  onChange={e => handleChange("ruc", e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-mono font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Teléfono / WhatsApp de Atención *
                </label>
                <input
                  type="text"
                  value={settings.phone}
                  onChange={e => handleChange("phone", e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Dirección Física de la Tienda *
                </label>
                <input
                  type="text"
                  value={settings.address}
                  onChange={e => handleChange("address", e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Mensaje de Pie de Boleta / Ticket Térmico
                </label>
                <textarea
                  rows={2}
                  value={settings.ticketFooter}
                  onChange={e => handleChange("ticketFooter", e.target.value)}
                  placeholder="Mensaje de garantía o agradecimiento al final de cada ticket impreso"
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
              </div>
            </div>
          </motion.div>
        )}

        {/* PESTAÑA 2: IMPRESORA Y GAVETA */}
        {activeTab === "PRINTER" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
              <Printer size={18} className="text-[#ed1450]" />
              Parámetros de Impresora Térmica POS
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Ancho de Papel Térmico
                </label>
                <select
                  value={settings.paperWidth}
                  onChange={e => handleChange("paperWidth", e.target.value as "80mm" | "58mm")}
                  className="w-full rounded-xl border border-zinc-300 px-3 py-2 text-xs text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                >
                  <option value="80mm">80mm (Estándar EPSON / Bixolon / Xprinter)</option>
                  <option value="58mm">58mm (Ticketera compacta portátil)</option>
                </select>
              </div>

              <div className="space-y-3 pt-2">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.autoCutPaper}
                    onChange={e => handleChange("autoCutPaper", e.target.checked)}
                    className="h-4 w-4 rounded text-[#ed1450] focus:ring-[#ed1450]"
                  />
                  <div>
                    <strong className="text-xs text-zinc-900 block">Corte automático de papel (Auto-cut)</strong>
                    <span className="text-[11px] text-zinc-500">Enviar comando ESC/POS para cortar al imprimir comprobante</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.openDrawerOnSale}
                    onChange={e => handleChange("openDrawerOnSale", e.target.checked)}
                    className="h-4 w-4 rounded text-[#ed1450] focus:ring-[#ed1450]"
                  />
                  <div>
                    <strong className="text-xs text-zinc-900 block">Abrir cajón de dinero automáticamente</strong>
                    <span className="text-[11px] text-zinc-500">Pulso al puerto RJ11 de la gaveta cuando el cobro sea en efectivo</span>
                  </div>
                </label>
              </div>
            </div>
          </motion.div>
        )}

        {/* PESTAÑA 3: STOCK Y ALERTAS */}
        {activeTab === "STOCK" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
              <Sliders size={18} className="text-[#ed1450]" />
              Control de Inventario y Alertas
            </h2>

            <div className="max-w-md space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase tracking-wider mb-1">
                  Umbral de Stock Mínimo Crítico (Unidades)
                </label>
                <input
                  type="number"
                  min="1"
                  max="50"
                  value={settings.lowStockThreshold}
                  onChange={e => handleChange("lowStockThreshold", parseInt(e.target.value) || 1)}
                  className="w-full rounded-xl border border-zinc-300 px-3.5 py-2 text-xs font-bold text-zinc-900 focus:border-[#ed1450] focus:outline-none"
                />
                <p className="mt-1 text-[11px] text-zinc-500">
                  Los productos con menos unidades que este número se marcarán en rojo en el catálogo y dashboard.
                </p>
              </div>

              <label className="flex items-center gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.soundAlerts}
                  onChange={e => handleChange("soundAlerts", e.target.checked)}
                  className="h-4 w-4 rounded text-[#ed1450] focus:ring-[#ed1450]"
                />
                <div>
                  <strong className="text-xs text-zinc-900 block">Sonido al escanear código de barras</strong>
                  <span className="text-[11px] text-zinc-500">Emitir bip auditivo al agregar producto en el punto de venta</span>
                </div>
              </label>
            </div>
          </motion.div>
        )}

        {/* PESTAÑA 4: CAJEROS Y ROLES */}
        {activeTab === "USERS" && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="space-y-4">
            <h2 className="text-sm font-bold text-zinc-900 mb-3 flex items-center gap-2">
              <Users size={18} className="text-[#ed1450]" />
              Sesión Activa y Permisos de Cajero
            </h2>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-zinc-800 block">Jordan Rojas Bazán</span>
                  <span className="text-[11px] text-zinc-500 font-mono">{accountEmail}</span>
                </div>
                <span className="bg-[#ed1450] text-white text-[11px] font-semibold px-2.5 py-0.5 rounded-full">
                  Administrador General
                </span>
              </div>
              <p className="text-xs text-zinc-600 border-t border-zinc-200 pt-2">
                Tiene permisos totales para: Venta POS, Facturación, Inventario, Arqueo de Caja, Garantías, Servicio Técnico y Reportes.
              </p>
            </div>
          </motion.div>
        )}

        {/* Botón de guardado */}
        <div className="flex items-center justify-end gap-3 pt-6 border-t border-zinc-200 mt-6">
          <button
            type="submit"
            className="inline-flex items-center gap-2 rounded-xl bg-[#ed1450] hover:bg-[#d01046] px-6 py-2.5 text-xs font-semibold text-white shadow-md shadow-rose-500/20 transition-all hover:scale-[1.02]"
          >
            <Save size={16} />
            Guardar Configuración
          </button>
        </div>
      </form>
    </div>
  )
}
