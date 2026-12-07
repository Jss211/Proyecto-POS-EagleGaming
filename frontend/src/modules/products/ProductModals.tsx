import { useEffect, useState, type FormEvent } from "react"
import { ScanLine } from "lucide-react"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductImageUploader, { type ProductImageValue } from "./ProductImageUploader"
import ProductShowcaseDetail from "./ProductShowcaseDetail"
import ProductSpecsEditor from "./ProductSpecsEditor"
import {
  CATEGORY_SUBCATEGORIES,
  PRODUCT_CATEGORIES,
  createDefaultSpecEntries,
  parseSpecs,
  serializeSpecs,
  type SpecEntry,
} from "./product-specs"
import { emptyFields, normalize, productFields, type Product, type ProductFields } from "./products-demo"

function readProductFields(form: FormData) {
  return Object.fromEntries(productFields.map(({ key }) => [key, String(form.get(key) ?? "").trim()])) as ProductFields
}

export function ProductForm({ barcode = "", product, onClose, onSave }: {
  barcode?: string
  product?: Product
  onClose: () => void
  onSave: (fields: ProductFields) => string | undefined
}) {
  const [error, setError] = useState("")
  const initial = product ?? { ...emptyFields, barcode }
  const parsed = parseSpecs(initial.specs)
  const matchesKnownCategory = PRODUCT_CATEGORIES.some(c => c === initial.category)

  const [selectedCategory, setSelectedCategory] = useState(
    !initial.category ? "" : matchesKnownCategory ? initial.category : "__custom__",
  )
  const [customCategory, setCustomCategory] = useState(
    initial.category && !matchesKnownCategory ? initial.category : "",
  )
  const [subcategory, setSubcategory] = useState(parsed.subcategory)
  const [specEntries, setSpecEntries] = useState<SpecEntry[]>(
    parsed.entries.length > 0 ? parsed.entries : product ? [] : createDefaultSpecEntries(),
  )
  const [image, setImage] = useState<ProductImageValue>({ file: null, url: initial.imageUrl ?? "" })
  const title = !product ? "Publicar nuevo producto" : product.status === "Pendiente" ? "Completar datos pendientes" : "Editar producto"

  const resolvedCategory = selectedCategory === "__custom__" ? customCategory.trim() : selectedCategory
  const subcategoryOptions = CATEGORY_SUBCATEGORIES[resolvedCategory] ?? []

  function readFileAsDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result ?? ""))
      reader.onerror = () => reject(new Error("No se pudo leer la imagen."))
      reader.readAsDataURL(file)
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const fields = readProductFields(form)
    if (productFields.some(field => "required" in field && !fields[field.key])) {
      setError("Completa los campos obligatorios.")
      return
    }
    fields.price = fields.price.replace(",", ".")
    fields.costPrice = fields.costPrice.replace(",", ".")
    if (![fields.price, fields.costPrice].every(value => /^\d{1,8}(\.\d{1,2})?$/.test(value))) {
      setError("Ingresa precio y costo con hasta ocho enteros y dos decimales.")
      return
    }
    if (!/^\d+$/.test(fields.stock) || Number(fields.stock) > 2147483647) {
      setError("Ingresa una cantidad entera de stock entre 0 y 2 147 483 647.")
      return
    }
    fields.brand = String(form.get("brand") ?? "").trim()
    fields.specs = serializeSpecs(specEntries, subcategory)
    fields.imageUrl = image.file ? await readFileAsDataUrl(image.file) : image.url.trim()
    setError(onSave(fields) ?? "")
  }

  return (
    <ProductDialog title={title} maxWidthClass="max-w-3xl" onClose={onClose}>
      <form onSubmit={event => void submit(event)} className="space-y-5">
        {!product && barcode && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-[#a71037]">
            <ScanLine size={16} aria-hidden="true" />
            <span>Código escaneado automáticamente: <span className="font-mono">{barcode}</span></span>
          </div>
        )}

        <ProductImageUploader value={image} onChange={setImage} />

        <input type="hidden" name="category" value={resolvedCategory} />

        <fieldset className="grid min-w-0 gap-4 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
          {productFields.filter(f => f.key !== "category").map(field => (
            <label key={field.key} className={field.key === "description" || field.key === "name" ? "sm:col-span-2" : undefined}>
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">{field.label}{"required" in field ? " *" : ""}</span>
              {field.key === "description"
                ? <textarea name={field.key} defaultValue={initial[field.key]} className={fieldClass} rows={2} />
                : <input
                    name={field.key}
                    defaultValue={initial[field.key]}
                    className={fieldClass}
                    required={"required" in field}
                    inputMode={"mode" in field ? field.mode : undefined}
                    onKeyDown={field.key === "barcode" ? event => { if (event.key === "Enter") event.preventDefault() } : undefined}
                  />}
            </label>
          ))}
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Categoría *</span>
            <select
              required
              value={selectedCategory}
              onChange={event => {
                const next = event.target.value
                setSelectedCategory(next)
                const subs = CATEGORY_SUBCATEGORIES[next]
                setSubcategory(subs ? subs[0] : "")
              }}
              className={fieldClass}
            >
              <option value="" disabled>Selecciona una categoría</option>
              {PRODUCT_CATEGORIES.map(item => (
                <option key={item} value={item}>{item}</option>
              ))}
              <option value="__custom__">+ Otra categoría personalizada</option>
            </select>
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Marca</span>
            <input name="brand" defaultValue={initial.brand ?? ""} placeholder="Ej: Lenovo, ASUS, Logitech" className={fieldClass} />
          </label>
          {selectedCategory === "__custom__" && (
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Nombre de categoría *</span>
              <input required value={customCategory} onChange={event => setCustomCategory(event.target.value)} className={fieldClass} />
            </label>
          )}
          {subcategoryOptions.length > 0 && (
            <label className="sm:col-span-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-blue-900">
                Subcategoría de {resolvedCategory}
              </span>
              <select value={subcategory} onChange={event => setSubcategory(event.target.value)} className={fieldClass}>
                {subcategoryOptions.map(sub => <option key={sub} value={sub}>{sub}</option>)}
              </select>
            </label>
          )}
        </fieldset>

        <ProductSpecsEditor entries={specEntries} category={resolvedCategory} onChange={setSpecEntries} />

        {error && <p role="alert" className="rounded-lg bg-rose-50 p-3 text-sm text-[#a71037]">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={secondaryButton}>Cancelar</button>
          <button type="submit" className={primaryButton}>Publicar producto (DEMO)</button>
        </div>
      </form>
    </ProductDialog>
  )
}

export function ProductDetails({
  product,
  onClose,
  onEdit,
  onChangeStatus,
  onDelete,
}: {
  product: Product
  onClose: () => void
  onEdit?: () => void
  onChangeStatus?: () => void
  onDelete?: () => void
}) {
  return (
    <ProductDialog title="Ficha del producto" maxWidthClass="max-w-5xl" onClose={onClose}>
      <ProductShowcaseDetail
        product={product}
        statusLabel={product.status}
        onEdit={onEdit}
        onChangeStatus={onChangeStatus}
        onDelete={onDelete}
      />
    </ProductDialog>
  )
}

type ScanResult = { kind: "idle" | "error" } | { kind: "reading" | "new"; code: string } | { kind: "found"; product: Product }

export function ProductScan({ products, initialBarcode, onClose, onFound, onNew }: {
  products: Product[]
  initialBarcode?: string
  onClose: () => void
  onFound: (product: Product) => void
  onNew: (barcode: string) => void
}) {
  const [code, setCode] = useState(initialBarcode ?? "")
  const [result, setResult] = useState<ScanResult>(initialBarcode ? { kind: "reading", code: initialBarcode } : { kind: "idle" })

  useEffect(() => {
    if (result.kind !== "reading") return
    const timer = window.setTimeout(() => {
      const product = products.find(item => normalize(item.barcode) === normalize(result.code))
      setResult(product ? { kind: "found", product } : { kind: "new", code: result.code })
    }, 200)
    return () => window.clearTimeout(timer)
  }, [products, result])

  // Si no está registrado, abre automáticamente el modal de nuevo producto
  useEffect(() => {
    if (result.kind === "new") onNew(result.code)
  }, [result, onNew])

  return (
    <ProductDialog title="Escanear código" onClose={onClose}>
      <p className="mb-4 text-sm text-zinc-600">Escanea o escribe un código para consultarlo. Si no existe, se abrirá el registro automático.</p>
      <form onSubmit={event => {
        event.preventDefault()
        const clean = code.trim()
        setResult(clean && !/\s/.test(clean) ? { kind: "reading", code: clean } : { kind: "error" })
      }} className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-sm font-medium">Código de barras</span>
          <input autoFocus className={fieldClass} value={code} onChange={event => { setCode(event.target.value); setResult({ kind: "idle" }) }} />
        </label>
        <button type="submit" className={primaryButton}><ScanLine size={17} aria-hidden="true" />Consultar código</button>
      </form>
      {result.kind === "error" && <p role="alert" className="mt-4 text-sm text-[#a71037]">Ingresa un código de barras sin espacios internos.</p>}
      <div aria-live="polite">
        {result.kind === "reading" && <p className="mt-4 text-sm text-zinc-600">Consultando el catálogo DEMO…</p>}
        {result.kind === "found" && (
          <div className="mt-4 rounded-xl bg-zinc-50 p-4">
            <p className="font-semibold">Producto encontrado</p>
            <p className="my-2 break-words text-sm">{result.product.name || result.product.barcode} · {result.product.status}</p>
            <button type="button" onClick={() => onFound(result.product)} className={secondaryButton}>Ver detalles</button>
          </div>
        )}
      </div>
    </ProductDialog>
  )
}
