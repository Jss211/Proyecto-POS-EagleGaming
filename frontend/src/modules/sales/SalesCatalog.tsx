import { useId } from "react"
import { Search, Plus, Eye, Cpu, MemoryStick, Keyboard, Mouse, Monitor, Headphones, HardDrive, CircuitBoard, PackageSearch, ScanLine, Package, Check, AlertTriangle, Star } from "lucide-react"
import { buildCardDisplayTitle } from "../products/product-specs"
import type { SalesProduct } from "./sales-product"
import { formatSalesMoney, type CartItem } from "./sales-model"

const productIcons: Record<string, typeof Cpu> = { "Tarjetas gráficas": CircuitBoard, Procesadores: Cpu, "Memorias RAM": MemoryStick, Teclados: Keyboard, Mouse, Monitores: Monitor, Audífonos: Headphones, Almacenamiento: HardDrive }
const STAR_INDICES = [0, 1, 2, 3, 4]

interface CatalogProps {
  demo: boolean
  categories: string[]
  products: SalesProduct[]
  cart: CartItem[]
  query: string
  category: string
  onQueryChange: (value: string) => void
  onCategoryChange: (value: string) => void
  onAdd: (product: SalesProduct) => void
  onDetails: (product: SalesProduct) => void
  onBarcodeScan?: (code: string) => boolean
}

export default function SalesCatalog({ demo, categories, products, cart, query, category, onQueryChange, onCategoryChange, onAdd, onDetails, onBarcodeScan }: CatalogProps) {
  const id = useId()
  return (
    <section aria-labelledby={`${id}-catalog`} className="min-w-0 rounded-2xl border border-zinc-200 bg-white p-4 sm:p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <h3 id={`${id}-catalog`} className="font-semibold text-zinc-900">Catálogo de productos</h3>
          {demo && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
              <ScanLine size={12} aria-hidden="true" />
              Lector POS listo
            </span>
          )}
        </div>
        {demo && <span className="rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-500">DEMO</span>}
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_190px]">
        <label className="block text-xs font-medium text-zinc-600" htmlFor="sales-search-input">
          {demo ? "Buscar o escanear producto" : "Buscar producto"}
          <span className="relative mt-1 block">
            <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-zinc-400" />
            <input
              id="sales-search-input"
              type="search"
              value={query}
              onChange={event => onQueryChange(event.target.value)}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  const code = query.trim()
                  if (code && onBarcodeScan) {
                    const success = onBarcodeScan(code)
                    if (!success && products.length === 1) {
                      onAdd(products[0])
                      onQueryChange("")
                    }
                  }
                }
              }}
              placeholder="Nombre, SKU o código"
              className="sales-input pl-9"
            />
          </span>
        </label>
        <label className="block text-xs font-medium text-zinc-600" htmlFor={`${id}-category`}>
          Categoría
          <select id={`${id}-category`} value={category} onChange={event => onCategoryChange(event.target.value)} className="sales-input mt-1">
            <option value="">Todas las categorías</option>
            {categories.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>
      </div>

      <p role="status" className="my-4 text-xs text-zinc-500">
        {products.length} {products.length === 1 ? "producto encontrado" : "productos encontrados"}
        {demo && " · Disponibilidad de ejemplo"}
      </p>

      {products.length ? (
        <ul className="grid grid-cols-1 justify-items-center gap-3.5 sm:grid-cols-[repeat(auto-fill,minmax(215px,1fr))] sm:justify-items-stretch">
          {products.map(product => {
            const Icon = Object.prototype.hasOwnProperty.call(productIcons, product.category) ? productIcons[product.category] : Package
            const quantity = cart.find(item => item.productId === product.id)?.quantity ?? 0
            const atLimit = quantity >= product.available

            const rawSpecs = product.specifications?.join("\n") || (demo ? product.detail.replace(/ · /g, "\n") : "")
            const { displayTitle, subcategory } = buildCardDisplayTitle(product.name, rawSpecs, product.sku)
            const catalogSubtitle = [product.category, subcategory, product.brand].filter(Boolean).join(", ")

            return (
              <li
                key={product.id}
                className="group flex w-full max-w-[260px] min-w-0 flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white font-sans shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-rose-200 hover:shadow-lg motion-reduce:transition-none"
              >
                {/* Imagen amplia arriba, clicable para ver ficha */}
                <div
                  onClick={() => onDetails(product)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={event => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault()
                      onDetails(product)
                    }
                  }}
                  className="relative flex h-48 cursor-pointer items-center justify-center overflow-hidden bg-white px-3 pt-6 pb-1.5"
                >
                  {quantity > 0 ? (
                    <span className="absolute left-3.5 top-3 z-10 rounded-full bg-zinc-900 px-2.5 py-0.5 text-[10px] font-bold text-white shadow-sm">
                      {quantity} en carrito
                    </span>
                  ) : (
                    <span className="absolute left-3.5 top-3 z-10 text-[10px] font-black tracking-tight text-zinc-400">
                      EAGLE<span className="text-[#ed1450]">GAMING</span>
                    </span>
                  )}

                  {product.brand && (
                    <span className="absolute right-0 top-0 z-10 rounded-bl-xl bg-[#ed1450] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-white shadow-sm">
                      {product.brand}
                    </span>
                  )}

                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      loading="lazy"
                      className="h-40 w-full object-contain transition-transform duration-300 group-hover:scale-105"
                    />
                  ) : (
                    <div className="grid h-32 w-32 place-items-center rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 text-zinc-300 transition-colors group-hover:border-rose-200 group-hover:text-rose-300">
                      <Icon size={44} strokeWidth={1.5} aria-hidden="true" />
                    </div>
                  )}
                </div>

                {/* Cuerpo estilo tarjeta e-commerce */}
                <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-1">
                  <h4
                    onClick={() => onDetails(product)}
                    className="cursor-pointer break-words text-[13px] font-bold uppercase leading-snug text-zinc-800 transition-colors hover:text-[#cf1045]"
                  >
                    {displayTitle}
                  </h4>

                  <p className="mt-1.5 text-xs text-zinc-400">
                    {catalogSubtitle}
                  </p>

                  {/* Fila de 5 estrellas */}
                  <div className="mt-2 flex items-center gap-0.5" aria-hidden="true">
                    {STAR_INDICES.map(idx => (
                      <Star key={idx} size={14} className="text-zinc-300" strokeWidth={1.75} />
                    ))}
                  </div>

                  <div className="mt-auto pt-2.5">
                    {/* Indicador de stock */}
                    <div className="flex items-center gap-1.5 text-xs font-semibold">
                      {product.stockVerified === false ? (
                        <span className="inline-flex items-center gap-1 text-amber-600">
                          <AlertTriangle size={13} aria-hidden="true" />
                          Stock no verificable
                        </span>
                      ) : product.available > 0 ? (
                        <span className="inline-flex items-center gap-1 text-zinc-700">
                          <Check size={14} strokeWidth={2.5} className="text-emerald-600" aria-hidden="true" />
                          En stock <span className="font-normal text-zinc-500">({product.available})</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[#cf1045]">
                          <AlertTriangle size={13} aria-hidden="true" />
                          Agotado
                        </span>
                      )}
                    </div>

                    {/* Precio */}
                    <p className="mt-2 text-lg font-bold tracking-tight text-[#ed1450] tabular-nums">
                      {formatSalesMoney(product.priceCents)}
                    </p>

                    {/* Botón principal Añadir Al Carrito */}
                    <button
                      type="button"
                      disabled={atLimit}
                      onClick={() => onAdd(product)}
                      aria-label={`Agregar ${product.name} al carrito`}
                      className="mt-2.5 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#ed1450] px-3 py-2 text-xs font-bold text-white shadow-sm transition-colors hover:bg-[#d01046] disabled:bg-zinc-200 disabled:text-zinc-500"
                    >
                      <Plus size={15} aria-hidden="true" />
                      {product.stockVerified === false
                        ? "Stock no verificable"
                        : !product.available
                        ? "Sin disponibilidad"
                        : atLimit
                        ? "Límite alcanzado"
                        : "Añadir Al Carrito"}
                    </button>

                    {/* Pie con SKU y botón Ver ficha */}
                    <div className="mt-2.5 flex items-center justify-between gap-2 pt-1 text-xs">
                      <span className="truncate font-semibold text-zinc-700">
                        SKU: <span className="font-normal text-zinc-400">{product.sku || "—"}</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => onDetails(product)}
                        aria-label={`Ver detalles de ${product.name}`}
                        className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold text-zinc-500 transition-colors hover:text-[#cf1045]"
                      >
                        <Eye size={13} aria-hidden="true" />
                        Ver ficha
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="rounded-xl border border-dashed border-zinc-200 px-4 py-12 text-center">
          <PackageSearch size={32} className="mx-auto text-zinc-400" aria-hidden="true" />
          <p className="mt-3 text-sm font-semibold">
            {query.trim() || category ? "No encontramos productos" : "No hay productos disponibles"}
          </p>
          <p className="mt-2 text-xs text-zinc-500">
            {query.trim() || category
              ? "Prueba otro nombre, SKU, código o categoría."
              : "Aquí aparecerán los productos activos con stock."}
          </p>
          {(query.trim() || category) && (
            <button
              type="button"
              className="sales-button sales-button-secondary mt-4"
              onClick={() => { onQueryChange(""); onCategoryChange("") }}
            >
              Limpiar filtros
            </button>
          )}
        </div>
      )}
    </section>
  )
}
