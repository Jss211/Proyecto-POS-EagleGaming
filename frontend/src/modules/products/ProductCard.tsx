import { motion } from "framer-motion"
import { AlertTriangle, Check, ClipboardList, Eye, Package, Pencil, Power, Star, Trash2 } from "lucide-react"
import { buildCardDisplayTitle } from "./product-specs"
import { formatPrice } from "./products-demo"

const STAR_INDICES = [0, 1, 2, 3, 4]

export interface CardProductLike {
  id: string
  name: string | null
  brand?: string | null
  sku: string | null
  barcode: string
  category: string | null
  price: number | string | null
  stock?: number | string | null
  description?: string | null
  specs?: string | null
  imageUrl?: string | null
}

export default function ProductCard({
  product,
  status,
  lowStock,
  pending,
  index = 0,
  onDetails,
  onEdit,
  onChangeStatus,
  onDelete,
}: {
  product: CardProductLike
  status: string
  lowStock: boolean
  pending: boolean
  index?: number
  onDetails: () => void
  onEdit?: () => void
  onChangeStatus?: () => void
  onDelete?: () => void
}) {
  const { displayTitle, subcategory } = buildCardDisplayTitle(product.name, product.specs, product.sku)
  const numericStock = product.stock === "" || product.stock === null || product.stock === undefined
    ? null
    : Number(product.stock)
  const hasStock = numericStock !== null && Number.isFinite(numericStock) && numericStock > 0
  const isActive = status === "Activo"
  const statusAction = isActive ? "Desactivar" : "Activar"

  const catalogSubtitle = [product.category, subcategory, product.brand].filter(Boolean).join(", ")

  return (
    <motion.article
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: Math.min(index * 0.03, 0.25) }}
      className="group flex w-full max-w-[260px] flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white font-sans shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-lg"
    >
      {/* Área superior limpia en blanco con imagen amplia */}
      <div
        onClick={onDetails}
        role="button"
        tabIndex={0}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault()
            onDetails()
          }
        }}
        className="relative flex h-48 cursor-pointer items-center justify-center overflow-hidden bg-white px-3 pt-6 pb-1.5"
      >
        {/* Indicador sutil arriba a la izquierda */}
        <div className="absolute left-3.5 top-3 z-10 flex items-center gap-1.5">
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
              isActive
                ? "bg-zinc-100 text-zinc-700"
                : status === "Pendiente"
                ? "bg-rose-50 text-[#a71037]"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {status}
          </span>
          {pending && (
            <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
              Incompleto
            </span>
          )}
        </div>

        {/* Cinta de marca en la esquina superior derecha */}
        {product.brand && (
          <span className="absolute right-0 top-0 z-10 rounded-bl-xl bg-[#ed1450] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
            {product.brand}
          </span>
        )}

        {product.imageUrl ? (
          <img
            src={product.imageUrl}
            alt={displayTitle}
            loading="lazy"
            className="h-40 w-full object-contain transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="grid h-32 w-32 place-items-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-zinc-300 transition-colors group-hover:border-rose-200 group-hover:text-rose-300">
            <Package size={42} aria-hidden="true" />
          </div>
        )}
      </div>

      {/* Cuerpo limpio de la tarjeta */}
      <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-1">
        <h3
          onClick={onDetails}
          className="cursor-pointer break-words text-[13px] font-bold uppercase leading-snug text-zinc-800 transition-colors hover:text-[#cf1045]"
        >
          {displayTitle}
        </h3>

        <p className="mt-1.5 text-xs text-zinc-400">
          {catalogSubtitle || "Sin categoría"}
        </p>

        {/* Fila de 5 estrellas */}
        <div className="mt-2 flex items-center gap-0.5" aria-hidden="true">
          {STAR_INDICES.map(idx => (
            <Star key={idx} size={14} className="text-zinc-300" strokeWidth={1.75} />
          ))}
        </div>

        <div className="mt-auto pt-2.5">
          {/* Indicador limpio de Stock */}
          <div className="flex items-center gap-1.5 text-xs font-semibold">
            {numericStock === null ? (
              <span className="text-zinc-400">Stock no definido</span>
            ) : lowStock ? (
              <span className="inline-flex items-center gap-1 text-amber-600">
                <AlertTriangle size={13} aria-hidden="true" />
                {numericStock === 0 ? "Agotado" : `Stock bajo (${numericStock})`}
              </span>
            ) : hasStock ? (
              <span className="inline-flex items-center gap-1 text-zinc-700">
                <Check size={14} strokeWidth={2.5} className="text-emerald-600" aria-hidden="true" />
                En stock <span className="font-normal text-zinc-500">({numericStock})</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[#cf1045]">
                <AlertTriangle size={13} aria-hidden="true" />
                Sin stock
              </span>
            )}
          </div>

          {/* Precio limpio */}
          <p className="mt-2 text-lg font-bold tracking-tight text-[#ed1450] tabular-nums">
            {formatPrice(String(product.price ?? ""))}
          </p>

          {/* Botón principal + Acciones de gestión */}
          <div className="mt-3 space-y-2">
            <div className="flex items-center gap-1.5">
              {onEdit ? (
                <button
                  type="button"
                  onClick={onEdit}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#ed1450] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#d01046]"
                >
                  {pending ? <ClipboardList size={14} aria-hidden="true" /> : <Pencil size={13} aria-hidden="true" />}
                  {pending ? "Completar datos" : "Editar producto"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onDetails}
                  className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-black"
                >
                  <Eye size={14} aria-hidden="true" />
                  Ver ficha
                </button>
              )}

              <button
                type="button"
                onClick={onDetails}
                aria-label={`Ver detalles de ${displayTitle}`}
                title="Ver ficha completa"
                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900"
              >
                <Eye size={16} aria-hidden="true" />
              </button>
            </div>

            {(onChangeStatus || onDelete) && (
              <div className="grid grid-cols-2 gap-1.5">
                {onChangeStatus && (
                  <button
                    type="button"
                    onClick={onChangeStatus}
                    aria-label={`${statusAction} ${displayTitle}`}
                    className={`inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                      isActive
                        ? "border-zinc-200 bg-zinc-50/70 text-zinc-600 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
                        : "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                    }`}
                  >
                    <Power size={12} aria-hidden="true" />
                    {statusAction}
                  </button>
                )}

                {onDelete && (
                  <button
                    type="button"
                    onClick={onDelete}
                    aria-label={`Eliminar ${displayTitle}`}
                    className="inline-flex min-h-8 items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1 text-[11px] font-semibold text-zinc-600 transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-[#a71037]"
                  >
                    <Trash2 size={12} aria-hidden="true" />
                    Eliminar
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Pie de tarjeta limpio con SKU y código */}
          <div className="mt-3 flex items-center justify-between gap-2 pt-1 text-xs">
            <span className="truncate font-semibold text-zinc-700">
              SKU: <span className="font-normal text-zinc-400">{product.sku || "—"}</span>
            </span>
            <span className="shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums" title="Código de barras">
              {product.barcode}
            </span>
          </div>
        </div>
      </div>
    </motion.article>
  )
}
