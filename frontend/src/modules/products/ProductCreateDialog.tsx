import {
  Barcode,
  CheckCircle2,
  DollarSign,
  FileText,
  Layers,
  PackagePlus,
  ScanLine,
  Sparkles,
  Tag,
  Wand2,
} from "lucide-react"
import { useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductImageUploader, { type ProductImageValue } from "./ProductImageUploader"
import ProductSpecsEditor from "./ProductSpecsEditor"
import { uploadProductImage } from "./product-image"
import {
  canonicalGtin,
  generateInternalBarcode,
  registerProduct,
  validateRegistration,
  type BarcodeKind,
} from "./product-registration"
import {
  CATEGORY_SUBCATEGORIES,
  PRODUCT_CATEGORIES,
  buildFullTitleWithSpecs,
  createDefaultSpecEntries,
  serializeSpecs,
  type SpecEntry,
} from "./product-specs"

const CUSTOM_CATEGORY = "__custom__"

function buildSuggestedSku(category: string, name: string): string {
  const source = (category && category !== CUSTOM_CATEGORY ? category : name) || "EG"
  const prefix = source
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^a-zA-Z0-9]/g, "")
    .toUpperCase()
    .slice(0, 3) || "EG"
  const suffix = Math.random().toString(36).substring(2, 6).toUpperCase()
  return `EG-${prefix}-${suffix}`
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
  const fromScanner = Boolean(initialBarcode.trim())
  const [name, setName] = useState("")
  const [brand, setBrand] = useState("")
  const [selectedCategory, setSelectedCategory] = useState("")
  const [customCategory, setCustomCategory] = useState("")
  const [subcategory, setSubcategory] = useState("")
  const [barcode, setBarcode] = useState(initialBarcode)
  const [barcodeKind, setBarcodeKind] = useState<BarcodeKind>(
    canonicalGtin(initialBarcode) ? "gtin" : "internal",
  )
  const [sku, setSku] = useState("")
  const [price, setPrice] = useState("")
  const [costPrice, setCostPrice] = useState("")
  const [stock, setStock] = useState("1")
  const [minStock, setMinStock] = useState("5")
  const [isActive, setIsActive] = useState(true)
  const [description, setDescription] = useState("")
  const [specEntries, setSpecEntries] = useState<SpecEntry[]>(createDefaultSpecEntries)
  const [image, setImage] = useState<ProductImageValue>({ file: null, url: "" })
  const [state, setState] = useState<SaveState>({ kind: "idle" })
  const inFlight = useRef(false)
  const nameInputRef = useRef<HTMLInputElement>(null)

  const busy = state.kind === "uploading" || state.kind === "saving"
  const saved = state.kind === "saved"

  const resolvedCategory = selectedCategory === CUSTOM_CATEGORY ? customCategory.trim() : selectedCategory
  const subcategoryOptions = CATEGORY_SUBCATEGORIES[resolvedCategory] ?? []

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

  function handleCategoryChange(nextCategory: string) {
    setSelectedCategory(nextCategory)
    const subs = CATEGORY_SUBCATEGORIES[nextCategory]
    setSubcategory(subs ? subs[0] : "")
  }

  function handleBarcodeChange(nextBarcode: string) {
    setBarcode(nextBarcode)
    const clean = nextBarcode.trim()
    if (canonicalGtin(clean)) {
      setBarcodeKind("gtin")
    } else if (barcodeKind === "gtin" && clean && !/^\d{12,13}$/.test(clean)) {
      setBarcodeKind("internal")
    }
  }

  // Evita que el "Enter" automático del lector de código de barras envíe el formulario incompleto
  function handleBarcodeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault()
      nameInputRef.current?.focus()
    }
  }

  function resetForAnother() {
    setName("")
    setBrand("")
    setSelectedCategory("")
    setCustomCategory("")
    setSubcategory("")
    setBarcode("")
    setBarcodeKind("internal")
    setSku("")
    setPrice("")
    setCostPrice("")
    setStock("1")
    setMinStock("5")
    setIsActive(true)
    setDescription("")
    setSpecEntries(createDefaultSpecEntries())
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

    const serializedSpecs = serializeSpecs(specEntries, subcategory)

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
        specs: serializedSpecs,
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
      <ProductDialog title="Producto publicado" maxWidthClass="max-w-lg" onClose={onClose}>
        <div className="space-y-5 py-2 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <CheckCircle2 size={32} aria-hidden="true" />
          </div>
          <div>
            <h4 className="font-gaming text-xl font-bold text-zinc-900">{state.productName}</h4>
            <p className="mt-1 text-sm text-zinc-600">
              El producto ya está guardado en Supabase y publicado como tarjeta en tu catálogo.
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <button type="button" onClick={resetForAnother} className={secondaryButton}>
              <PackagePlus size={16} aria-hidden="true" />
              Registrar otro producto
            </button>
            <button type="button" onClick={onClose} className={primaryButton}>
              Listo, ver en catálogo
            </button>
          </div>
        </div>
      </ProductDialog>
    )
  }

  return (
    <ProductDialog
      title="Publicar nuevo producto"
      subtitle="Completa la ficha técnica, precio, imágenes y características para el catálogo de EagleGaming."
      maxWidthClass="max-w-3xl"
      onClose={() => { if (!busy) onClose() }}
    >
      <form onSubmit={event => void handleSubmit(event)} className="space-y-5">
        {fromScanner && (
          <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3 text-xs text-[#a71037]">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-[#cf1045] text-white">
              <ScanLine size={16} aria-hidden="true" />
            </span>
            <div>
              <p className="font-bold">Código nuevo detectado automáticamente: <span className="font-mono">{initialBarcode}</span></p>
              <p className="mt-0.5 text-zinc-700">
                Este producto aún no existe en Supabase. Completa el título, categoría, precio y características para registrarlo.
              </p>
            </div>
          </div>
        )}

        {!userId && (
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
            <strong>Modo lectura:</strong> Tu sesión actual no tiene permiso de registro (requiere rol <code>ADMIN</code> o supervisor autorizado en Supabase).
          </div>
        )}

        {/* 1. Datos Principales */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 pb-2.5">
            <div className="flex items-center gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-[#cf1045]">
                <Tag size={15} aria-hidden="true" />
              </span>
              <h4 className="font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
                1. Datos principales
              </h4>
            </div>

            {/* Switch Activo / Visible */}
            <label className="inline-flex cursor-pointer items-center gap-2.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-semibold text-zinc-700">
              <span>{isActive ? "Activo en catálogo" : "Inactivo / Oculto"}</span>
              <button
                type="button"
                role="switch"
                aria-checked={isActive}
                disabled={busy}
                onClick={() => setIsActive(prev => !prev)}
                className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                  isActive ? "bg-[#cf1045]" : "bg-zinc-300"
                }`}
              >
                <span
                  className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                    isActive ? "translate-x-4" : "translate-x-1"
                  }`}
                />
              </button>
            </label>
          </div>

          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="create-name" className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Título / Nombre del producto *
                </label>
                {specEntries.some(e => e.value.trim()) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setName(prev => buildFullTitleWithSpecs(prev, specEntries))}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#cf1045] hover:underline disabled:opacity-50"
                  >
                    <Sparkles size={11} aria-hidden="true" />
                    Anexar características al título
                  </button>
                )}
              </div>
              <input
                id="create-name"
                ref={nameInputRef}
                name="name"
                autoFocus={fromScanner}
                required
                disabled={busy}
                value={name}
                onChange={event => setName(event.target.value)}
                placeholder="Ej: LAPTOP LENOVO THINKPAD E16 GEN 3 16'' | WUXGA IPS | 32GB | 512GB"
                className={fieldClass}
              />
            </div>

            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                Categoría *
              </span>
              <select
                required
                disabled={busy}
                value={selectedCategory}
                onChange={event => handleCategoryChange(event.target.value)}
                className={fieldClass}
              >
                <option value="" disabled>Selecciona una categoría</option>
                {PRODUCT_CATEGORIES.map(item => (
                  <option key={item} value={item}>{item}</option>
                ))}
                <option value={CUSTOM_CATEGORY}>+ Otra categoría personalizada</option>
              </select>
            </label>

            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                Marca (para etiqueta en tarjeta)
              </span>
              <input
                name="brand"
                disabled={busy}
                value={brand}
                onChange={event => setBrand(event.target.value)}
                placeholder="Ej: Lenovo, ASUS, MSI, TEROS, Logitech"
                className={fieldClass}
              />
            </label>

            {selectedCategory === CUSTOM_CATEGORY && (
              <label className="sm:col-span-2">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Nombre de la nueva categoría *
                </span>
                <input
                  required
                  disabled={busy}
                  value={customCategory}
                  onChange={event => setCustomCategory(event.target.value)}
                  placeholder="Ej: Sillas Gamer, Webcams, Cables..."
                  className={fieldClass}
                />
              </label>
            )}

            {subcategoryOptions.length > 0 && (
              <div className="sm:col-span-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3.5">
                <label className="block">
                  <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-blue-900">
                    Subcategoría de {resolvedCategory}
                  </span>
                  <select
                    disabled={busy}
                    value={subcategory}
                    onChange={event => setSubcategory(event.target.value)}
                    className={fieldClass}
                  >
                    {subcategoryOptions.map(sub => (
                      <option key={sub} value={sub}>{sub}</option>
                    ))}
                  </select>
                </label>
                <p className="mt-1.5 text-[11px] text-blue-800/80">
                  Se mostrará como detalle técnico en la tarjeta del producto.
                </p>
              </div>
            )}

            {/* Código de barras y SKU */}
            <div>
              <div className="mb-1 flex items-center justify-between gap-2">
                <label htmlFor="create-barcode" className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Código de barras *
                </label>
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
              <div className="relative">
                <Barcode size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 text-zinc-400" />
                <input
                  id="create-barcode"
                  name="barcode"
                  autoFocus={!fromScanner}
                  required
                  disabled={busy}
                  value={barcode}
                  onChange={event => handleBarcodeChange(event.target.value)}
                  onKeyDown={handleBarcodeKeyDown}
                  placeholder="Escanea con lector o escribe"
                  className={`${fieldClass} pl-9 tabular-nums`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label>
                <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                  Tipo de código *
                </span>
                <select
                  name="barcodeKind"
                  required
                  disabled={busy}
                  value={barcodeKind}
                  onChange={event => setBarcodeKind(event.target.value as BarcodeKind)}
                  className={fieldClass}
                >
                  <option value="internal">Interno</option>
                  <option value="gtin">GTIN (EAN/UPC)</option>
                </select>
              </label>

              <div>
                <div className="mb-1 flex items-center justify-between gap-1">
                  <label htmlFor="create-sku" className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                    SKU
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setSku(buildSuggestedSku(resolvedCategory, name))}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-600 hover:text-[#cf1045] hover:underline disabled:opacity-50"
                  >
                    <Sparkles size={11} aria-hidden="true" />
                    Generar
                  </button>
                </div>
                <input
                  id="create-sku"
                  name="sku"
                  maxLength={128}
                  disabled={busy}
                  value={sku}
                  onChange={event => setSku(event.target.value)}
                  placeholder="Ej: EG-MON-049"
                  className={`${fieldClass} font-mono`}
                />
              </div>
            </div>
          </div>

          {/* Precios y Stock en fila compacta */}
          <div className="grid min-w-0 gap-3 border-t border-zinc-100 pt-4 sm:grid-cols-4">
            <label>
              <span className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-zinc-600">
                <DollarSign size={13} className="text-[#cf1045]" aria-hidden="true" />
                Precio venta (S/) *
              </span>
              <input
                name="price"
                required
                disabled={busy}
                inputMode="decimal"
                value={price}
                onChange={event => setPrice(event.target.value)}
                placeholder="0.00"
                className={`${fieldClass} font-bold text-[#cf1045] tabular-nums`}
              />
            </label>

            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                Costo compra (S/) *
              </span>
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

            <label>
              <span className="mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-zinc-600">
                <Layers size={13} className="text-zinc-500" aria-hidden="true" />
                Stock inicial
              </span>
              <input
                name="stock"
                inputMode="numeric"
                disabled={busy}
                value={stock}
                onChange={event => setStock(event.target.value)}
                className={`${fieldClass} font-bold tabular-nums`}
              />
            </label>

            <label>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">
                Stock mínimo
              </span>
              <input
                name="minStock"
                inputMode="numeric"
                disabled={busy}
                value={minStock}
                onChange={event => setMinStock(event.target.value)}
                className={`${fieldClass} tabular-nums`}
              />
            </label>
          </div>

          {marginSummary && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs ${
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

        {/* 2. Imágenes del producto */}
        <ProductImageUploader value={image} onChange={setImage} disabled={busy} />

        {/* 3. Especificaciones técnicas dinámicas */}
        <ProductSpecsEditor
          entries={specEntries}
          category={resolvedCategory}
          disabled={busy}
          onChange={setSpecEntries}
        />

        {/* 4. Descripción */}
        <section className="rounded-xl border border-zinc-200 bg-white p-4">
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
              <FileText size={15} className="text-[#cf1045]" aria-hidden="true" />
              Descripción o resumen comercial
            </span>
            <span className="text-xs text-zinc-400">Opcional</span>
          </div>
          <textarea
            name="description"
            rows={2}
            disabled={busy}
            value={description}
            onChange={event => setDescription(event.target.value)}
            placeholder="Computadora completa ideal para trabajo, estudios, oficina o gaming competitivo..."
            className={fieldClass}
          />
        </section>

        {busy && (
          <p role="status" className="rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-medium text-zinc-700">
            {state.kind === "uploading" ? "Subiendo imagen a Supabase Storage…" : "Publicando producto en Supabase…"}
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
            {busy ? "Publicando…" : "Publicar producto"}
          </button>
        </div>
      </form>
    </ProductDialog>
  )
}
