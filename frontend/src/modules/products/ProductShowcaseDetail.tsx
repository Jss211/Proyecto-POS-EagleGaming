import { AlertTriangle, CheckCircle2, Package, Pencil, Power, Search, Trash2 } from "lucide-react"
import { useState, type MouseEvent } from "react"
import { parseSpecs } from "./product-specs"
import { formatPrice } from "./products-demo"

export interface ShowcaseProduct {
  id: string
  name: string | null
  brand?: string | null
  sku: string | null
  barcode: string
  category: string | null
  price: number | string | null
  stock?: number | string | null
  minStock?: number | null
  description?: string | null
  specs?: string | null
  imageUrl?: string | null
}

export default function ProductShowcaseDetail({
  product,
  statusLabel,
  onEdit,
  onChangeStatus,
  onDelete,
}: {
  product: ShowcaseProduct
  statusLabel?: string | null
  onEdit?: () => void
  onChangeStatus?: () => void
  onDelete?: () => void
}) {
  const [zoomed, setZoomed] = useState(false)
  const [origin, setOrigin] = useState("50% 50%")

  const title = product.name?.trim() || "Producto sin nombre"
  const { subcategory, entries: specEntries } = parseSpecs(product.specs)
  const numericStock = product.stock === "" || product.stock === null || product.stock === undefined
    ? null
    : Number(product.stock)
  const hasStock = numericStock !== null && Number.isFinite(numericStock) && numericStock > 0
  const isActive = statusLabel === "Activo"
  const statusAction = isActive ? "Desactivar" : "Activar"

  function handleMouseMove(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - rect.left) / rect.width) * 100
    const y = ((event.clientY - rect.top) / rect.height) * 100
    setOrigin(`${x.toFixed(1)}% ${y.toFixed(1)}%`)
  }

  // Lista limpia de especificaciones en viñetas
  const bulletSpecs: { label: string; value: string }[] = []
  if (product.brand) bulletSpecs.push({ label: "Marca", value: product.brand })
  if (product.category) {
    bulletSpecs.push({
      label: "Categoría",
      value: subcategory ? `${product.category} (${subcategory})` : product.category,
    })
  }
  for (const entry of specEntries) {
    // Evitar duplicar marca/categoría si ya vinieron repetidas en specs
    const lower = entry.key.trim().toLowerCase()
    if (lower === "marca" && product.brand && entry.value.toLowerCase() === product.brand.toLowerCase()) continue
    if ((lower === "categoría" || lower === "categoria") && product.category && entry.value.toLowerCase() === product.category.toLowerCase()) continue
    bulletSpecs.push({ label: entry.key, value: entry.value })
  }

  return (
    <div className="grid gap-7 lg:grid-cols-12 lg:items-start">
      {/* Columna izquierda: Imagen grande con lupa al pasar el cursor */}
      <div className="lg:col-span-5">
        <div
          onMouseEnter={() => { if (product.imageUrl) setZoomed(true) }}
          onMouseLeave={() => setZoomed(false)}
          onMouseMove={handleMouseMove}
          className={`relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-2xl border border-zinc-200 bg-white p-6 sm:min-h-[390px] ${
            product.imageUrl ? "cursor-zoom-in" : ""
          }`}
        >
          {product.brand && (
            <span className="absolute right-0 top-0 z-10 rounded-bl-xl bg-[#ed1450] px-3.5 py-1 text-xs font-extrabold uppercase tracking-wider text-white shadow-sm">
              {product.brand}
            </span>
          )}

          {statusLabel && (
            <span
              className={`absolute left-3.5 top-3.5 z-10 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isActive ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-700"
              }`}
            >
              {statusLabel}
            </span>
          )}

          {product.imageUrl ? (
            <>
              <img
                src={product.imageUrl}
                alt={title}
                style={{ transformOrigin: origin }}
                className={`max-h-[340px] w-full object-contain transition-transform duration-200 ease-out ${
                  zoomed ? "scale-[1.75]" : "scale-100"
                }`}
              />
              {!zoomed && (
                <div className="pointer-events-none absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-zinc-900/75 px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-sm backdrop-blur-sm">
                  <Search size={12} aria-hidden="true" />
                  Pasa el cursor para ampliar
                </div>
              )}
            </>
          ) : (
            <div className="grid h-44 w-44 place-items-center rounded-2xl border border-dashed border-zinc-300 bg-zinc-50 text-zinc-300">
              <Package size={56} aria-hidden="true" />
            </div>
          )}
        </div>
      </div>

      {/* Columna derecha: Título, SKU | En Stock, Precio, Viñetas y Descripción */}
      <div className="lg:col-span-7 flex flex-col">
        <h2 className="font-gaming text-xl font-extrabold uppercase leading-snug tracking-tight text-zinc-900 sm:text-2xl">
          {title}
        </h2>

        {/* Línea SKU | En Stock | Código */}
        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
          <span>
            SKU: <strong className="font-mono font-bold text-zinc-800">{product.sku || "—"}</strong>
          </span>
          <span aria-hidden="true" className="text-zinc-300">|</span>
          {numericStock === null ? (
            <span>Stock no definido</span>
          ) : hasStock ? (
            <span className="inline-flex items-center gap-1 font-semibold text-emerald-600">
              <CheckCircle2 size={14} aria-hidden="true" />
              En Stock ({numericStock} {numericStock === 1 ? "ud." : "uds."})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 font-semibold text-[#cf1045]">
              <AlertTriangle size={14} aria-hidden="true" />
              Sin Stock (0 uds.)
            </span>
          )}
          <span aria-hidden="true" className="text-zinc-300">|</span>
          <span className="font-mono text-zinc-400">Cód: {product.barcode}</span>
        </div>

        {/* Precio grande destacado */}
        <p className="mt-4 font-gaming text-3xl font-black tracking-tight text-[#ed1450] tabular-nums sm:text-4xl">
          {formatPrice(String(product.price ?? ""))}
        </p>

        {/* Lista en viñetas de especificaciones */}
        {bulletSpecs.length > 0 && (
          <ul className="mt-5 space-y-2 text-sm text-zinc-700">
            {bulletSpecs.map((item, idx) => (
              <li key={`${item.label}-${idx}`} className="flex items-start gap-2.5">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-zinc-400" aria-hidden="true" />
                <span>
                  <span className="font-medium text-zinc-800">{item.label}:</span>{" "}
                  <span className="text-zinc-600">{item.value || "—"}</span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {/* Separador y Descripción del producto */}
        <div className="mt-6 border-t border-zinc-200 pt-5">
          <h3 className="text-sm font-bold text-zinc-900">Descripción del producto</h3>
          <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-600">
            {product.description?.trim() || "Sin descripción comercial registrada para este producto."}
          </p>
        </div>

        {/* Acciones rápidas desde la ficha */}
        {(onEdit || onChangeStatus || onDelete) && (
          <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
            {onEdit && (
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#ed1450] px-4 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#d01046]"
              >
                <Pencil size={14} aria-hidden="true" />
                Editar producto
              </button>
            )}
            {onChangeStatus && (
              <button
                type="button"
                onClick={onChangeStatus}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 transition-colors hover:bg-zinc-50"
              >
                <Power size={14} aria-hidden="true" />
                {statusAction}
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                onClick={onDelete}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50/70 px-3.5 py-2 text-xs font-semibold text-[#a71037] transition-colors hover:bg-rose-100"
              >
                <Trash2 size={14} aria-hidden="true" />
                Eliminar
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
