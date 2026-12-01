import { CheckCircle2, DollarSign, Layers, PackagePlus, Sparkles, Tag, Wand2 } from "lucide-react"
import { useMemo, useRef, useState, type FormEvent } from "react"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductImageUploader, { type ProductImageValue } from "./ProductImageUploader"
import { uploadProductImage } from "./product-image"
import {
  canonicalGtin,
  generateInternalBarcode,
  registerProduct,
  validateRegistration,
  type BarcodeKind,
} from "./product-registration"

const PRODUCT_CATEGORIES = [
  "PC Gamer",
  "PC de Oficina",
  "PC de Ingeniería",
  "Tarjetas gráficas",
  "Procesadores",
  "Memorias RAM",
  "Almacenamiento",
  "Monitores",
  "Teclados",
  "Mouse",
  "Audífonos",
  "Fuentes de poder",
  "Accesorios",
] as const

const CUSTOM_CATEGORY = "__custom__"

function buildSuggestedSku(category: string, name: string): string {
  const source = (category && category !== CUSTOM_CATEGORY ? category : name) || "PRD"
  const prefix = source
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 3) || "PRD"
  const suffix = Math.floor(1000 + Math.random() * 9000)
  return `${prefix}-${suffix}`
}

type SaveState =
  | { kind: "idle" }
  | { kind: "uploading" | "saving" }
  | { kind: "error"; message: string }
  | { kind: "saved"; productId: string; productName: string }

export default function ProductCreateDialog({
  initialBarcode = "",
  userId,
  onClose,
  onCreated,
}: {
  initialBarcode?: string
  userId?: string
  onClose: () => void
  onCreated: (productId: string) => Promise<void>
}) {
  const [name, setName] = useState("")
  const [brand, setBrand] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("")
  const [customCategory, setCustomCategory] = useState("")
  const [barcode, setBarcode] = useState(initialBarcode)
  const [barcodeKind, setBarcodeKind] = useState<BarcodeKind>(
    canonicalGtin(initialBarcode) ? "gtin" : "internal",
  )
  const [sku, setSku] = useState("")
  const [price, setPrice] = useState("")
  const [costPrice, setCostPrice] = useState("")
  const [stock, setStock] = useState("0")
  const [minStock, setMinStock] = useState("5")
  const [isActive, setIsActive] = useState(true)
  const [description, setDescription] = useState("")
  const [specs, setSpecs] = useState("")
  const [image, setImage] = useState<ProductImageValue>({ file: null, url: "" })
  const [state, setState] = useState<SaveState>({ kind: "idle" })
  const inFlight = useRef(false)

  const busy = state.kind === "uploading" || state.kind === "saving"
  const saved = state.kind === "saved"

  const resolvedCategory = selectedCategory === CUSTOM_CATEGORY ? customCategory.trim() : selectedCategory

  const marginSummary = useMemo(() => {
    const sale = Number(price.replace(",", "."))
    const cost = Number(costPrice.replace(",", "."))
    if (!price.trim() || !costPrice.trim() || !Number.isFinite(sale) || !Number.isFinite(cost) || sale < 0 || cost < 0) {
      return null
    }
    const profit = sale - cost
    const marginPct = sale > 0 ? (profit / sale) * 100 : 0
    return { profit, marginPct }
  }, [price, costPrice])

  function handleBarcodeChange(nextBarcode: string) {
    setBarcode(nextBarcode)
    const clean = nextBarcode.trim()
    if (canonicalGtin(clean)) {
      setBarcodeKind("gtin")
    } else if (barcodeKind === "gtin" && clean && !/^\d{12,13}$/.test(clean)) {
      setBarcodeKind("internal")
    }
  }

  function resetForAnother() {
    setName("")
    setBrand("")
    setSelectedCategory("")
    setCustomCategory("")
    setBarcode("")
    setBarcodeKind("internal")
    setSku("")
    setPrice("")
    setCostPrice("")
    setStock("0")
    setMinStock("5")
    setIsActive(true)
    setDescription("")
    setSpecs("")
    setImage({ file: null, url: "" })
    setState({ kind: "idle" })
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (inFlight.current || saved) return
    if (!userId) {
      setState({
        kind: "error",
        message: "Tu cuenta no tiene permiso ADMIN confirmado para registrar productos en Supabase.",
      })
      return
    }

    const validation = validateRegistration(
      {
        name,
        barcode: barcode.trim(),
        sku: sku.trim(),
        brand,
        category: resolvedCategory,
        price,
        costPrice,
        stock,
        minStock,
        isActive,
        imageUrl: image.url,
        specs,
        description,
      },
      barcodeKind,
    )

    if (!validation.ok) {
      setState({ kind: "error", message: validation.error.message })
      return
    }

    inFlight.current = true
    try {
      let finalImageUrl = validation.request.imageUrl ?? null

      if (image.file) {
        setState({ kind: "uploading" })
        const uploaded = await uploadProductImage(image.file, validation.request.barcode)
        if (!uploaded.ok) {
          setState({ kind: "error", message: uploaded.message })
          return
        }
        finalImageUrl = uploaded.url
      }

      setState({ kind: "saving" })
      const response = await registerProduct(
        {
          ...validation.request,
          imageUrl: finalImageUrl,
        },
        userId,
      )

      if (!response.ok) {
        setState({ kind: "error", message: response.error.message })
        return
      }

      setState({ kind: "saved", productId: response.productId, productName: validation.request.name })
      try {
        await onCreated(response.productId)
      } catch {
        // El producto ya se creó; si falla la reconsulta puntual, igual queda reflejado al recargar.
      }
    } finally {
      inFlight.current = false
    }
  }

  if (saved) {
    return (
      <ProductDialog title="Producto registrado" maxWidthClass="max-w-lg" onClose={onClose}>
        <div className="space-y-5 py-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={32} aria-hidden="true" />
          </div>
          <div>
            <h4 className="font-gaming text-xl font-bold text-zinc-900">{state.productName}</h4>
            <p className="mt-1 text-sm text-zinc-600">
              El producto se guardó correctamente en el catálogo de Supabase.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button type="button" onClick={resetForAnother} className={secondaryButton}>
              <PackagePlus size={16} aria-hidden="true" />
              Agregar otro producto
            </button>
            <button type="button" onClick={onClose} className={primaryButton}>
              Listo, volver al catálogo
            </button>
          </div>
        </div>
      </ProductDialog>
    )
  }

  return (
    <ProductDialog
      title="Registrar nuevo producto"
      subtitle="Completa la ficha comercial, sube una imagen y guarda en el catálogo de EagleGaming."
      maxWidthClass="max-w-3xl"
      onClose={() => { if (!busy) onClose() }}
    >
      <form onSubmit={event => void handleSubmit(event)} className="space-y-5">
        {!userId && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
            <strong>Modo lectura:</strong> Tu sesión actual no tiene permiso de registro (requiere rol <code>ADMIN</code> o supervisor autorizado en Supabase).
          </div>
        )}

        {/* 1. Imagen del producto */}
        <ProductImageUploader value={image} onChange={setImage} disabled={busy} />

        {/* 2. Identificación y Categoría */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="mb-3.5 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-[#cf1045]">
              <Tag size={15} aria-hidden="true" />
            </span>
            <h4 className="font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
              Identificación y categoría
            </h4>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label className="sm:col-span-2">
              <span className="mb-1 block text-sm font-medium">Nombre del producto *</span>
              <input
                name="name"
                required
                disabled={busy}
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Ej: Monitor Gaming TEROS TE-2417S 23.8 pulgadas"
                className={fieldClass}
              />
            </label>

            <label>
              <span className="mb-1 block text-sm font-medium">Marca</span>
              <input
                name="brand"
                disabled={busy}
                value={brand}
                onChange={event => setBrand(event.target.value)}
                placeholder="Ej: Logitech, ASUS, TEROS, Kingston"
                className={fieldClass}
              />
            </label>

            <label>
              <span className="mb-1 block text-sm font-medium">Categoría *</span>
              <select
                required
                disabled={busy}
                value={selectedCategory}
                onChange={event => setSelectedCategory(event.target.value)}
                className={fieldClass}
              >
                <option value="" disabled>Selecciona una categoría</option>
                {PRODUCT_CATEGORIES.map(item => (
                  <option key={item} value={item}>{item}</option>
                ))}
                <option value={CUSTOM_CATEGORY}>+ Otra categoría personalizada</option>
              </select>
            </label>

            {selectedCategory === CUSTOM_CATEGORY && (
              <label className="sm:col-span-2">
                <span className="mb-1 block text-sm font-medium">Nombre de la nueva categoría *</span>
                <input
                  required
                  disabled={busy}
                  value={customCategory}
                  onChange={event => setCustomCategory(event.target.value)}
                  placeholder="Ej: Sillas Gamer, Refrigeración líquida..."
                  className={fieldClass}
                />
              </label>
            )}

            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="create-barcode" className="text-sm font-medium">Código de barras *</label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setBarcode(generateInternalBarcode("EG"))
                    setBarcodeKind("internal")
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#cf1045] hover:underline disabled:opacity-50"
                >
                  <Wand2 size={12} aria-hidden="true" />
                  Generar código
                </button>
              </div>
              <input
                id="create-barcode"
                name="barcode"
                required
                disabled={busy}
                value={barcode}
                onChange={event => handleBarcodeChange(event.target.value)}
                placeholder="Escanea o escribe el código"
                className={`${fieldClass} tabular-nums`}
              />
            </div>

            <label>
              <span className="mb-1 block text-sm font-medium">Tipo de código *</span>
              <select
                name="barcodeKind"
                required
                disabled={busy}
                value={barcodeKind}
                onChange={event => setBarcodeKind(event.target.value as BarcodeKind)}
                className={fieldClass}
              >
                <option value="internal">Código interno</option>
                <option value="gtin">GTIN (UPC-A o EAN-13)</option>
              </select>
            </label>

            <div className="sm:col-span-2">
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="create-sku" className="text-sm font-medium">SKU interno (opcional)</label>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setSku(buildSuggestedSku(resolvedCategory, name))}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-[#cf1045] hover:underline disabled:opacity-50"
                >
                  <Sparkles size={12} aria-hidden="true" />
                  Sugerir SKU
                </button>
              </div>
              <input
                id="create-sku"
                name="sku"
                maxLength={128}
                disabled={busy}
                value={sku}
                onChange={event => setSku(event.target.value)}
                placeholder="Ej: MON-TE2417S"
                className={fieldClass}
              />
            </div>
          </div>
        </section>

        {/* 3. Precios y Rentabilidad */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="mb-3.5 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-[#cf1045]">
              <DollarSign size={15} aria-hidden="true" />
            </span>
            <h4 className="font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
              Precios y rentabilidad
            </h4>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <label>
              <span className="mb-1 block text-sm font-medium">Precio de venta (S/) *</span>
              <input
                name="price"
                required
                disabled={busy}
                inputMode="decimal"
                value={price}
                onChange={event => setPrice(event.target.value)}
                placeholder="0.00"
                className={`${fieldClass} tabular-nums`}
              />
            </label>

            <label>
              <span className="mb-1 block text-sm font-medium">Costo de compra (S/) *</span>
              <input
                name="costPrice"
                required
                disabled={busy}
                inputMode="decimal"
                value={costPrice}
                onChange={event => setCostPrice(event.target.value)}
                placeholder="0.00"
                className={`${fieldClass} tabular-nums`}
              />
            </label>
          </div>

          {marginSummary && (
            <div
              className={`mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs ${
                marginSummary.profit > 0
                  ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                  : "border-amber-200 bg-amber-50 text-amber-900"
              }`}
            >
              <span>
                Ganancia estimada por unidad:{" "}
                <strong className="tabular-nums">
                  {marginSummary.profit >= 0 ? "+" : ""}S/ {marginSummary.profit.toFixed(2)}
                </strong>
              </span>
              <span className="font-semibold tabular-nums">
                Margen: {marginSummary.marginPct.toFixed(1)}%
              </span>
            </div>
          )}
        </section>

        {/* 4. Stock, Alerta y Estado */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="mb-3.5 flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-[#cf1045]">
              <Layers size={15} aria-hidden="true" />
            </span>
            <h4 className="font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
              Inventario y disponibilidad
            </h4>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-3">
            <label>
              <span className="mb-1 block text-sm font-medium">Stock inicial</span>
              <input
                name="stock"
                inputMode="numeric"
                disabled={busy}
                value={stock}
                onChange={event => setStock(event.target.value)}
                className={`${fieldClass} tabular-nums`}
              />
            </label>

            <label>
              <span className="mb-1 block text-sm font-medium">Stock mínimo (alerta)</span>
              <input
                name="minStock"
                inputMode="numeric"
                disabled={busy}
                value={minStock}
                onChange={event => setMinStock(event.target.value)}
                className={`${fieldClass} tabular-nums`}
              />
            </label>

            <div>
              <span className="mb-1 block text-sm font-medium">Estado en catálogo</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 p-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setIsActive(true)}
                  className={`min-h-9 rounded-md text-xs font-semibold transition-colors ${
                    isActive ? "bg-zinc-900 text-white shadow-xs" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  Activo
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setIsActive(false)}
                  className={`min-h-9 rounded-md text-xs font-semibold transition-colors ${
                    !isActive ? "bg-zinc-900 text-white shadow-xs" : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  Inactivo
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* 5. Descripción y Especificaciones */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Descripción comercial</span>
            <textarea
              name="description"
              rows={2}
              disabled={busy}
              value={description}
              onChange={event => setDescription(event.target.value)}
              placeholder="Resumen atractivo del producto para el catálogo y el ticket..."
              className={fieldClass}
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-sm font-medium">Especificaciones técnicas (opcional)</span>
            <textarea
              name="specs"
              rows={2}
              disabled={busy}
              value={specs}
              onChange={event => setSpecs(event.target.value)}
              placeholder="Ej: 144Hz · 1ms · Panel IPS · HDMI + DisplayPort · Base metálica"
              className={fieldClass}
            />
          </label>
        </section>

        {busy && (
          <p role="status" className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-700">
            {state.kind === "uploading" ? "Subiendo imagen a Supabase Storage…" : "Guardando producto en PostgreSQL…"}
          </p>
        )}

        {state.kind === "error" && (
          <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-[#a71037]">
            {state.message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 pt-4">
          <button type="button" disabled={busy} onClick={onClose} className={secondaryButton}>
            Cancelar
          </button>
          <button type="submit" disabled={busy || !userId} className={primaryButton}>
            <PackagePlus size={17} aria-hidden="true" />
            {busy ? "Guardando…" : "Guardar producto"}
          </button>
        </div>
      </form>
    </ProductDialog>
  )
}
