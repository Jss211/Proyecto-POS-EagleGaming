import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  ClipboardList,
  Eye,
  Filter,
  LayoutGrid,
  List,
  Package,
  PackageCheck,
  PackageSearch,
  Pencil,
  Plus,
  Power,
  ScanLine,
  Search,
  Trash2,
} from "lucide-react"
import { useEffect, useState, type FormEvent } from "react"
import { listenForHidBarcode } from "@/utils/hid-barcode"
import CatalogScan, { CatalogDetails } from "./CatalogScan"
import ProductCard from "./ProductCard"
import ProductCreateDialog from "./ProductCreateDialog"
import ProductDeleteDialog from "./ProductDeleteDialog"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductEditDialog from "./ProductEditDialog"
import { ProductDetails, ProductForm, ProductScan } from "./ProductModals"
import ProductPermissionCheck, { useProductPermission } from "./ProductPermissionCheck"
import ProductRegistrationDraft from "./ProductRegistrationDraft"
import ProductStatusDialog from "./ProductStatusDialog"
import { isPendingProduct, isRealStockLow, useRealProductCatalog } from "./RealProductCatalog"
import { readCatalogProduct, type CatalogListingProduct } from "./product-lookup"
import { demoProducts, formatPrice, isLowStock, normalize, type Product, type ProductFields } from "./products-demo"

type Modal =
  | { kind: "scan" | "demo-scan"; barcode?: string }
  | { kind: "details" | "edit" | "demo-delete"; product: Product }
  | { kind: "register" | "draft" | "create-real"; barcode?: string }
  | { kind: "real-details" | "real-edit" | "change-status" | "real-delete"; product: CatalogListingProduct }

type CatalogRow = ({ source: "demo"; product: Product } | { source: "real"; product: CatalogListingProduct }) & {
  status: string
  lowStock: boolean
  pending: boolean
}

const pageSize = 12
const columnNames = ["Producto", "SKU", "Código de barras", "Categoría", "Precio", "Stock", "Estado", "Acciones"]

function ProductRow({ row, onDetails, onEdit, onChangeStatus, onDelete }: {
  row: CatalogRow
  onDetails: () => void
  onEdit?: () => void
  onChangeStatus?: () => void
  onDelete?: () => void
}) {
  const { product, status, lowStock, pending } = row
  const name = product.name || "Producto sin nombre"
  const statusAction = status === "Activo" ? "Desactivar" : "Activar"
  const cells = [
    <div className="flex items-start gap-3">
      {product.imageUrl ? (
        <img
          src={product.imageUrl}
          alt={name}
          className="h-11 w-11 shrink-0 rounded-lg border border-zinc-200 bg-zinc-50 object-contain p-0.5"
        />
      ) : (
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-400">
          <Package size={18} aria-hidden="true" />
        </span>
      )}
      <div className="min-w-0">
        <p className="break-words font-semibold text-zinc-900">{name}</p>
        {product.brand && <p className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{product.brand}</p>}
        {product.description && <p className="mt-1 break-words text-xs text-zinc-600">{product.description}</p>}
        {row.source === "real" && pending && <p className="mt-1 text-xs font-semibold text-[#a71037]">Datos incompletos</p>}
      </div>
    </div>,
    product.sku || "—",
    <span className="break-all tabular-nums">{product.barcode}</span>,
    product.category || "—",
    <span className="font-semibold tabular-nums">{formatPrice(String(product.price ?? ""))}</span>,
    <span className={lowStock ? "font-semibold text-[#a71037]" : undefined}>
      {product.stock === "" ? "—" : product.stock ?? "—"}
      {lowStock && <span className="block text-xs">Stock bajo</span>}
    </span>,
    <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${status === "Activo" ? "bg-zinc-900 text-white" : status === "Pendiente" ? "bg-rose-50 text-[#a71037]" : "bg-zinc-100 text-zinc-700"}`}>
      {status}
    </span>,
    <div className="flex flex-wrap gap-1">
      <button type="button" onClick={onDetails} aria-label={`Ver detalles de ${name}, ${product.barcode}`} title="Ver detalles" className={`${secondaryButton} w-11 px-0`}>
        <Eye size={17} aria-hidden="true" />
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`${pending ? "Completar datos pendientes" : "Editar producto"} de ${name}, ${product.barcode}`}
          title={pending ? "Completar datos pendientes" : "Editar producto"}
          className={pending ? secondaryButton : `${secondaryButton} w-11 px-0`}
        >
          {pending ? <><ClipboardList size={17} aria-hidden="true" />Completar</> : <Pencil size={17} aria-hidden="true" />}
        </button>
      )}
      {onChangeStatus && (
        <button type="button" onClick={onChangeStatus} aria-label={`${statusAction} ${name}, ${product.barcode}`} className={secondaryButton}>
          <Power size={16} aria-hidden="true" />{statusAction}
        </button>
      )}
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Eliminar ${name}, ${product.barcode}`}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-sm font-semibold text-[#a71037] transition-colors hover:bg-rose-100"
        >
          <Trash2 size={16} aria-hidden="true" />Eliminar
        </button>
      )}
    </div>,
  ]

  return (
    <tr className="block rounded-xl border border-zinc-200 bg-white p-4 lg:table-row lg:rounded-none lg:border-x-0 lg:border-b-0 lg:p-0 lg:hover:bg-zinc-50">
      {cells.map((cell, index) => (
        <td
          key={columnNames[index]}
          className="grid min-w-0 grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] items-start gap-2 break-words py-2 align-top text-sm text-zinc-700 first:block first:border-b first:border-zinc-100 first:pb-3 lg:table-cell lg:px-3 lg:py-4 lg:first:table-cell lg:first:w-[22%] lg:first:border-0 lg:first:py-4"
        >
          {index > 0 && <span aria-hidden="true" className="font-medium text-zinc-500 lg:hidden">{columnNames[index]}</span>}
          {cell}
        </td>
      ))}
    </tr>
  )
}

export default function ProductsPage({ accountEmail, demo = false }: { accountEmail?: string; demo?: boolean }) {
  const { permission, retry } = useProductPermission(accountEmail)
  const { permission: editPermission, retry: retryEdit } = useProductPermission(accountEmail, "edición")
  const { permission: statusPermission, retry: retryStatus } = useProductPermission(accountEmail, "cambio de estado")
  const { catalog, reload } = useRealProductCatalog(accountEmail, permission.kind === "checking")

  const [products, setProducts] = useState(demoProducts)
  const [query, setQuery] = useState("")
  const [category, setCategory] = useState("")
  const [status, setStatus] = useState("")
  const [onlyLowStock, setOnlyLowStock] = useState(false)
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards")
  const [page, setPage] = useState(1)
  const [modal, setModal] = useState<Modal>()
  const [notice, setNotice] = useState("")

  // Escucha global del lector de código de barras (HID) cuando no hay modales abiertos
  useEffect(() => {
    if (modal) return
    return listenForHidBarcode(barcode => setModal({ kind: demo ? "demo-scan" : "scan", barcode }))
  }, [modal, demo])

  const rows: CatalogRow[] = demo
    ? products.map(product => ({
        source: "demo",
        product,
        status: product.status,
        lowStock: isLowStock(product),
        pending: product.status === "Pendiente",
      }))
    : catalog.kind === "ready"
    ? catalog.products.map(product => ({
        source: "real",
        product,
        status: product.isActive === null ? "Sin estado" : product.isActive ? "Activo" : "Inactivo",
        lowStock: isRealStockLow(product),
        pending: isPendingProduct(product),
      }))
    : []

  const catalogReady = demo || catalog.kind === "ready"

  const categoryCounts = new Map<string, number>()
  for (const row of rows) {
    const cat = row.product.category?.trim()
    if (cat) {
      categoryCounts.set(cat, (categoryCounts.get(cat) ?? 0) + 1)
    }
  }
  const categories = [...categoryCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))

  const needle = normalize(query)
  const filtered = rows.filter(row =>
    (!category || row.product.category === category) &&
    (!status || row.status === status) &&
    (!onlyLowStock || row.lowStock) &&
    [row.product.name, row.product.brand, row.product.sku, row.product.barcode].some(value =>
      normalize(value ?? "").includes(needle),
    ),
  )

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize))
  const currentPage = Math.min(page, pages)
  const offset = (currentPage - 1) * pageSize
  const visibleRows = filtered.slice(offset, offset + pageSize)

  const activeCount = rows.filter(row => row.status === "Activo").length
  const lowStockCount = rows.filter(row => row.lowStock).length
  const inactiveCount = rows.filter(row => row.status === "Inactivo").length
  const pendingCount = rows.filter(row => row.pending).length

  const indicators = [
    { label: demo ? "Total de productos" : "Total de productos", value: rows.length, Icon: Package },
    { label: "Productos activos", value: activeCount, Icon: PackageCheck },
    { label: "Stock bajo", value: lowStockCount, Icon: AlertTriangle },
    { label: "Por completar", value: pendingCount, Icon: ClipboardList },
  ]

  const close = () => setModal(undefined)

  async function refreshCatalog(id: string, resetFilters = true) {
    try {
      await readCatalogProduct(id)
    } finally {
      if (resetFilters) clearFilters()
      reload()
    }
  }

  function clearFilters() {
    setQuery("")
    setCategory("")
    setStatus("")
    setOnlyLowStock(false)
    setPage(1)
  }

  // Si se escanea o presiona Enter en el buscador con un código que no existe, abre registro automáticamente
  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = query.trim()
    if (!trimmed || !/^\S{3,128}$/.test(trimmed)) return

    const exact = rows.find(
      row =>
        normalize(row.product.barcode) === normalize(trimmed) ||
        normalize(row.product.sku ?? "") === normalize(trimmed),
    )

    if (exact) {
      setModal(
        exact.source === "demo"
          ? { kind: "details", product: exact.product }
          : { kind: "real-details", product: exact.product },
      )
      return
    }

    setModal({ kind: demo ? "demo-scan" : "scan", barcode: trimmed })
  }

  function save(fields: ProductFields, existing?: Product) {
    if (/\s/.test(fields.barcode)) return "El código de barras no puede contener espacios internos."
    const others = products.filter(product => product.id !== existing?.id)
    if (others.some(product => normalize(product.barcode) === normalize(fields.barcode))) {
      return "Ya existe un producto DEMO con ese código de barras."
    }
    if (fields.sku && others.some(product => normalize(product.sku) === normalize(fields.sku))) {
      return "Ya existe un producto DEMO con ese SKU."
    }
    const product: Product = {
      ...fields,
      id: existing?.id ?? crypto.randomUUID(),
      minStock: existing?.minStock ?? 5,
      status: existing?.status === "Inactivo" ? "Inactivo" : "Activo",
    }
    setProducts(existing ? products.map(item => (item.id === existing.id ? product : item)) : [product, ...products])
    clearFilters()
    setNotice(existing ? `${product.name} se actualizó en el catálogo DEMO.` : `${product.name} se publicó en el catálogo DEMO.`)
    close()
  }

  return (
    <div className="min-w-0 space-y-5 text-zinc-900">
      {/* Encabezado principal */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-gaming text-2xl font-bold">Gestión de Productos</h2>
          <p className="mt-1 text-sm text-zinc-600">
            {catalogReady
              ? `${rows.length} productos en la base de datos (${filtered.length} mostrados) · Escanea un código en cualquier momento para buscar o registrar.`
              : "Administra el catálogo, fichas técnicas, imágenes y disponibilidad."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setModal({ kind: demo ? "demo-scan" : "scan" })}
            className={secondaryButton}
          >
            <ScanLine size={18} aria-hidden="true" />
            Escanear código
          </button>
          {demo ? (
            <button type="button" onClick={() => setModal({ kind: "register" })} className={primaryButton}>
              <Plus size={18} aria-hidden="true" />
              Publicar Nuevo Producto
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setModal({ kind: "create-real" })}
              disabled={permission.kind === "checking"}
              className={primaryButton}
            >
              <Plus size={18} aria-hidden="true" />
              Publicar Nuevo Producto
            </button>
          )}
        </div>
      </header>

      {demo && (
        <p className="rounded-lg border border-rose-100 bg-rose-50 px-4 py-3 text-sm text-[#a71037]">
          <strong>Datos de demostración.</strong> Los cambios se reinician al salir del módulo o recargar la página.
        </p>
      )}
      {accountEmail && <ProductPermissionCheck permission={permission} onRetry={retry} />}
      {editPermission.kind === "error" && <ProductPermissionCheck permission={editPermission} onRetry={retryEdit} />}
      {statusPermission.kind === "error" && <ProductPermissionCheck permission={statusPermission} onRetry={retryStatus} />}
      {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900">{notice}</p>}

      {/* KPIs */}
      <dl className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {indicators.map(({ label, value, Icon }) => (
          <div key={label} className="relative flex min-w-0 flex-col justify-between gap-3 rounded-2xl border border-zinc-200 bg-white p-3.5 sm:p-4">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-rose-50 text-[#cf1045]">
              <Icon size={19} aria-hidden="true" />
            </span>
            <div>
              <dt className="text-xs font-medium text-zinc-600 sm:text-sm">{label}</dt>
              <dd className="mt-1 font-gaming text-2xl font-bold tabular-nums">{catalogReady ? value : "—"}</dd>
            </div>
          </div>
        ))}
      </dl>

      {/* Pestañas rápidas de estado */}
      <div className="inline-flex flex-wrap items-center gap-1 rounded-2xl border border-zinc-200 bg-zinc-100/80 p-1">
        <button
          type="button"
          onClick={() => { setStatus(""); setOnlyLowStock(false); setPage(1) }}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
            !status && !onlyLowStock ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Todos los Productos
          <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] tabular-nums text-zinc-700">{rows.length}</span>
        </button>

        <button
          type="button"
          onClick={() => { setStatus("Activo"); setOnlyLowStock(false); setPage(1) }}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
            status === "Activo" && !onlyLowStock ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Activos
          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] tabular-nums text-emerald-700">{activeCount}</span>
        </button>

        <button
          type="button"
          onClick={() => { setStatus(""); setOnlyLowStock(true); setPage(1) }}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
            onlyLowStock ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Stock Bajo
          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] tabular-nums text-amber-800">{lowStockCount}</span>
        </button>

        <button
          type="button"
          onClick={() => { setStatus("Inactivo"); setOnlyLowStock(false); setPage(1) }}
          className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
            status === "Inactivo" ? "bg-white text-zinc-900 shadow-sm" : "text-zinc-600 hover:text-zinc-900"
          }`}
        >
          Inactivos
          <span className="rounded-full bg-zinc-200/70 px-2 py-0.5 text-[11px] tabular-nums text-zinc-700">{inactiveCount}</span>
        </button>
      </div>

      {/* Filtro rápido por categoría en pills (estilo administrador web) */}
      {categories.length > 0 && (
        <section className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-zinc-700">
              <Filter size={14} className="text-[#cf1045]" aria-hidden="true" />
              Filtrar por categoría
            </div>
            <button
              type="button"
              onClick={() => { setCategory(""); setPage(1) }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors ${
                !category ? "bg-zinc-900 text-white" : "bg-zinc-100 text-zinc-700 hover:bg-zinc-200"
              }`}
            >
              Ver Todas ({rows.length})
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {categories.map(([cat, count]) => {
              const selected = category === cat
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => { setCategory(selected ? "" : cat); setPage(1) }}
                  className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-all ${
                    selected
                      ? "border-[#cf1045] bg-[#cf1045] text-white shadow-sm"
                      : "border-zinc-200 bg-zinc-50/70 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-100"
                  }`}
                >
                  <span>{cat}</span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                      selected ? "bg-white/20 text-white" : "bg-white text-zinc-600 border border-zinc-200"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              )
            })}
          </div>
        </section>
      )}

      {/* Buscador y Selector de Vista (Tarjetas / Tabla) */}
      <section aria-labelledby="products-catalog" className="min-w-0 space-y-4">
        <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm lg:flex-row lg:items-center lg:justify-between">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 flex-wrap items-center gap-2">
            <label className="relative min-w-[240px] flex-1">
              <span className="sr-only">Buscar o escanear código de producto</span>
              <Search size={17} aria-hidden="true" className="pointer-events-none absolute left-3.5 top-3.5 text-zinc-400" />
              <input
                type="search"
                className={`${fieldClass} pl-10`}
                placeholder="Buscar por nombre, marca, SKU o escanea un código de barras + Enter..."
                value={query}
                onChange={event => { setQuery(event.target.value); setPage(1) }}
              />
            </label>
            <button type="submit" className={secondaryButton}>
              <ScanLine size={16} aria-hidden="true" />
              Buscar / Registrar código
            </button>
            {(query || category || status || onlyLowStock) && (
              <button type="button" onClick={clearFilters} className={secondaryButton}>
                Limpiar
              </button>
            )}
          </form>

          <div className="flex items-center justify-between gap-3 lg:justify-end">
            {catalogReady && (
              <p id="products-catalog" role="status" className="text-xs font-medium text-zinc-500">
                {filtered.length} {filtered.length === 1 ? "producto" : "productos"}
              </p>
            )}

            <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-50 p-1">
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                aria-label="Vista en tarjetas"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  viewMode === "cards" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <LayoutGrid size={14} aria-hidden="true" />
                Tarjetas
              </button>
              <button
                type="button"
                onClick={() => setViewMode("table")}
                aria-label="Vista en tabla"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-colors ${
                  viewMode === "table" ? "bg-zinc-900 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-900"
                }`}
              >
                <List size={14} aria-hidden="true" />
                Tabla
              </button>
            </div>
          </div>
        </div>

        {!catalogReady ? (
          <div className="rounded-2xl border border-zinc-200 bg-white p-6">
            {catalog.kind === "error" ? (
              <div className="flex flex-wrap items-center gap-3">
                <p role="alert" className="text-sm text-[#a71037]">{catalog.message}</p>
                <button type="button" onClick={reload} className={secondaryButton}>Reintentar catálogo</button>
              </div>
            ) : (
              <p role="status" className="text-sm text-zinc-600">Cargando catálogo de Supabase…</p>
            )}
          </div>
        ) : filtered.length > 0 ? (
          <>
            {viewMode === "cards" ? (
              <div className="grid grid-cols-1 justify-items-center gap-4 sm:grid-cols-[repeat(auto-fill,minmax(215px,1fr))] sm:justify-items-stretch">
                {visibleRows.map((row, index) => (
                  <ProductCard
                    key={row.product.id}
                    product={row.product}
                    status={row.status}
                    lowStock={row.lowStock}
                    pending={row.pending}
                    index={index}
                    onDetails={() =>
                      setModal(
                        row.source === "demo"
                          ? { kind: "details", product: row.product }
                          : { kind: "real-details", product: row.product },
                      )
                    }
                    onEdit={() =>
                      setModal(
                        row.source === "demo"
                          ? { kind: "edit", product: row.product }
                          : { kind: "real-edit", product: row.product },
                      )
                    }
                    onChangeStatus={() => {
                      if (row.source === "demo") {
                        const nextStatus = row.product.status === "Activo" ? "Inactivo" : "Activo"
                        setProducts(prev =>
                          prev.map(item => (item.id === row.product.id ? { ...item, status: nextStatus } : item)),
                        )
                        setNotice(`${row.product.name || row.product.barcode} marcado como ${nextStatus} en DEMO.`)
                      } else {
                        setModal({ kind: "change-status", product: row.product })
                      }
                    }}
                    onDelete={() =>
                      setModal(
                        row.source === "demo"
                          ? { kind: "demo-delete", product: row.product }
                          : { kind: "real-delete", product: row.product },
                      )
                    }
                  />
                ))}
              </div>
            ) : (
              <div className="min-w-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white p-3 lg:overflow-x-auto">
                <table aria-label={demo ? "Productos del catálogo DEMO" : "Productos del catálogo de Supabase"} className="block w-full lg:table lg:min-w-[800px]">
                  <thead className="sr-only lg:not-sr-only lg:table-header-group">
                    <tr>
                      {columnNames.map(name => (
                        <th key={name} scope="col" className="bg-zinc-50 px-3 py-3 text-left text-xs font-semibold text-zinc-600">
                          {name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="grid gap-3 lg:table-row-group">
                    {visibleRows.map(row => (
                      <ProductRow
                        key={row.product.id}
                        row={row}
                        onDetails={() =>
                          setModal(
                            row.source === "demo"
                              ? { kind: "details", product: row.product }
                              : { kind: "real-details", product: row.product },
                          )
                        }
                        onEdit={() =>
                          setModal(
                            row.source === "demo"
                              ? { kind: "edit", product: row.product }
                              : { kind: "real-edit", product: row.product },
                          )
                        }
                        onChangeStatus={() => {
                          if (row.source === "demo") {
                            const nextStatus = row.product.status === "Activo" ? "Inactivo" : "Activo"
                            setProducts(prev =>
                              prev.map(item => (item.id === row.product.id ? { ...item, status: nextStatus } : item)),
                            )
                            setNotice(`${row.product.name || row.product.barcode} marcado como ${nextStatus} en DEMO.`)
                          } else {
                            setModal({ kind: "change-status", product: row.product })
                          }
                        }}
                        onDelete={() =>
                          setModal(
                            row.source === "demo"
                              ? { kind: "demo-delete", product: row.product }
                              : { kind: "real-delete", product: row.product },
                          )
                        }
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <nav aria-label="Paginación de productos" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-200 bg-white px-4 py-3">
              <p className="text-sm text-zinc-600">
                Mostrando {offset + 1}–{Math.min(offset + pageSize, filtered.length)} de {filtered.length}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Página anterior"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage === 1}
                  className={`${secondaryButton} w-11 px-0`}
                >
                  <ArrowLeft size={17} aria-hidden="true" />
                </button>
                <span className="text-sm font-medium tabular-nums">
                  Página {currentPage} de {pages}
                </span>
                <button
                  type="button"
                  aria-label="Página siguiente"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage === pages}
                  className={`${secondaryButton} w-11 px-0`}
                >
                  <ArrowRight size={17} aria-hidden="true" />
                </button>
              </div>
            </nav>
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-zinc-300 bg-white py-12 text-center">
            <PackageSearch size={36} aria-hidden="true" className="mx-auto text-zinc-400" />
            <p className="mt-3 font-semibold text-zinc-900">
              {rows.length
                ? "No encontramos productos para estos filtros"
                : demo
                ? "El catálogo DEMO está vacío"
                : "No hay productos visibles para tu sesión"}
            </p>
            <p className="mt-1 text-sm text-zinc-600">
              {rows.length
                ? "Si escaneaste un código nuevo, presiona Enter o usa el botón de abajo para publicarlo."
                : demo
                ? "Registra un producto para comenzar."
                : "Supabase muestra solo los registros que tu sesión tiene permiso para consultar."}
            </p>
            {query.trim() && /^\S{3,128}$/.test(query.trim()) && (
              <button
                type="button"
                onClick={() => setModal({ kind: demo ? "register" : "create-real", barcode: query.trim() })}
                className={`${primaryButton} mt-4`}
              >
                <Plus size={17} aria-hidden="true" />
                Registrar código {query.trim()} como nuevo producto
              </button>
            )}
          </div>
        )}
      </section>

      {modal?.kind === "scan" && (
        <CatalogScan
          initialBarcode={modal.barcode}
          onClose={close}
          onNew={barcode => setModal({ kind: "draft", barcode })}
        />
      )}
      {modal?.kind === "demo-scan" && (
        <ProductScan
          products={products}
          initialBarcode={modal.barcode}
          onClose={close}
          onFound={product => setModal({ kind: "details", product })}
          onNew={barcode => setModal({ kind: "register", barcode })}
        />
      )}
      {modal?.kind === "details" && (
        <ProductDetails
          product={modal.product}
          onClose={close}
          onEdit={() => setModal({ kind: "edit", product: modal.product })}
          onChangeStatus={() => {
            const target = modal.product
            const nextStatus = target.status === "Activo" ? "Inactivo" : "Activo"
            setProducts(prev => prev.map(item => (item.id === target.id ? { ...item, status: nextStatus } : item)))
            setModal({ kind: "details", product: { ...target, status: nextStatus } })
            setNotice(`${target.name || target.barcode} marcado como ${nextStatus} en DEMO.`)
          }}
          onDelete={() => setModal({ kind: "demo-delete", product: modal.product })}
        />
      )}
      {modal?.kind === "real-details" && (
        <ProductDialog title="Ficha del producto" maxWidthClass="max-w-5xl" onClose={close}>
          <CatalogDetails
            product={modal.product}
            onEdit={() => setModal({ kind: "real-edit", product: modal.product })}
            onChangeStatus={() => setModal({ kind: "change-status", product: modal.product })}
            onDelete={() => setModal({ kind: "real-delete", product: modal.product })}
          />
        </ProductDialog>
      )}
      {modal?.kind === "real-edit" && (
        <ProductEditDialog
          product={modal.product}
          onClose={close}
          onSaved={refreshCatalog}
          userId={editPermission.kind === "allowed" ? editPermission.userId : undefined}
        />
      )}
      {modal?.kind === "change-status" && (
        <ProductStatusDialog
          product={modal.product}
          onClose={close}
          onSaved={id => refreshCatalog(id, false)}
          userId={statusPermission.kind === "allowed" ? statusPermission.userId : undefined}
        />
      )}
      {modal?.kind === "real-delete" && (
        <ProductDeleteDialog
          product={modal.product}
          userId={editPermission.kind === "allowed" ? editPermission.userId : undefined}
          onClose={close}
          onDeactivateInstead={statusPermission.kind === "allowed"
            ? () => setModal({ kind: "change-status", product: modal.product })
            : undefined}
          onDeleted={async () => {
            close()
            setNotice("Producto eliminado de Supabase.")
            reload()
          }}
        />
      )}
      {modal?.kind === "demo-delete" && (
        <ProductDeleteDialog
          product={modal.product}
          isDemo
          onClose={close}
          onDeactivateInstead={() => {
            const target = modal.product
            setProducts(prev => prev.map(item => (item.id === target.id ? { ...item, status: "Inactivo" } : item)))
            close()
            setNotice(`${target.name || target.barcode} marcado como Inactivo en DEMO.`)
          }}
          onDemoDelete={() => {
            const target = modal.product
            setProducts(prev => prev.filter(item => item.id !== target.id))
            close()
            setNotice(`${target.name || target.barcode} eliminado del catálogo DEMO.`)
          }}
        />
      )}
      {modal?.kind === "edit" && (
        <ProductForm product={modal.product} onClose={close} onSave={fields => save(fields, modal.product)} />
      )}
      {modal?.kind === "register" && <ProductForm barcode={modal.barcode} onClose={close} onSave={save} />}
      {modal?.kind === "create-real" && (
        <ProductCreateDialog
          initialBarcode={modal.barcode}
          userId={permission.kind === "allowed" ? permission.userId : undefined}
          onClose={close}
          onCreated={async id => {
            setNotice("Producto publicado en Supabase.")
            await refreshCatalog(id)
          }}
        />
      )}
      {modal?.kind === "draft" && (
        <ProductRegistrationDraft
          barcode={modal.barcode ?? ""}
          userId={permission.kind === "allowed" ? permission.userId : undefined}
          onClose={close}
          onCreated={async id => {
            setNotice("Producto publicado en Supabase.")
            await refreshCatalog(id)
          }}
        />
      )}
    </div>
  )
}
