import { Sparkles } from "lucide-react"
import { useRef, useState, type FormEvent } from "react"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductImageUploader, { type ProductImageValue } from "./ProductImageUploader"
import ProductSpecsEditor from "./ProductSpecsEditor"
import { uploadProductImage } from "./product-image"
import type { CatalogListingProduct } from "./product-lookup"
import {
  CATEGORY_SUBCATEGORIES,
  PRODUCT_CATEGORIES,
  buildFullTitleWithSpecs,
  parseSpecs,
  serializeSpecs,
  type SpecEntry,
} from "./product-specs"
import { updateProduct, validateProductChanges } from "./product-update"

const CUSTOM_CATEGORY = "__custom__"

type EditState =
  | { kind: "idle" | "uploading" | "saving" }
  | { kind: "saved" | "error"; message: string }

export default function ProductEditDialog({
  product,
  userId,
  onClose,
  onSaved,
}: {
  product: CatalogListingProduct
  userId?: string
  onClose: () => void
  onSaved: (id: string) => Promise<void>
}) {
  const initialCategory = product.category ?? ""
  const matchesKnownCategory = PRODUCT_CATEGORIES.some(c => c === initialCategory)
  const parsedSpecs = parseSpecs(product.specs)

  const [name, setName] = useState(product.name ?? "")
  const [selectedCategory, setSelectedCategory] = useState(
    !initialCategory ? "" : matchesKnownCategory ? initialCategory : CUSTOM_CATEGORY,
  )
  const [customCategory, setCustomCategory] = useState(
    initialCategory && !matchesKnownCategory ? initialCategory : "",
  )
  const [subcategory, setSubcategory] = useState(parsedSpecs.subcategory)
  const [specEntries, setSpecEntries] = useState<SpecEntry[]>(parsedSpecs.entries)

  const [state, setState] = useState<EditState>({ kind: "idle" })
  const [image, setImage] = useState<ProductImageValue>({
    file: null,
    url: product.imageUrl ?? "",
  })
  const inFlight = useRef(false)
  const uploading = state.kind === "uploading"
  const saving = state.kind === "saving"
  const busy = uploading || saving
  const saved = state.kind === "saved"

  const resolvedCategory = selectedCategory === CUSTOM_CATEGORY ? customCategory.trim() : selectedCategory
  const subcategoryOptions = CATEGORY_SUBCATEGORIES[resolvedCategory] ?? []

  function handleCategoryChange(nextCategory: string) {
    setSelectedCategory(nextCategory)
    const subs = CATEGORY_SUBCATEGORIES[nextCategory]
    setSubcategory(subs ? subs[0] : "")
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!userId || inFlight.current || saved) return

    const formData = new FormData(event.currentTarget)
    const validation = validateProductChanges(formData, image.file ? undefined : image.url)
    if (!validation.ok) {
      setState({ kind: "error", message: validation.message })
      return
    }

    inFlight.current = true
    try {
      let nextImageUrl = validation.changes.imageUrl ?? null
      if (image.file) {
        setState({ kind: "uploading" })
        const uploaded = await uploadProductImage(image.file, product.barcode)
        if (!uploaded.ok) {
          setState({ kind: "error", message: uploaded.message })
          return
        }
        nextImageUrl = uploaded.url
      }

      setState({ kind: "saving" })
      const result = await updateProduct(
        product.id,
        product.updatedAt,
        { ...validation.changes, imageUrl: nextImageUrl },
        userId,
      )
      if (!result.ok) {
        setState({ kind: "error", message: result.message })
        return
      }

      setState({ kind: "saved", message: "Cambios guardados correctamente." })
      try {
        await onSaved(result.id)
      } catch {
        setState({ kind: "saved", message: "Cambios guardados. No se pudo consultar la fila actualizada." })
      }
    } finally {
      inFlight.current = false
    }
  }

  return (
    <ProductDialog
      title="Editar producto"
      subtitle={`Código: ${product.barcode}`}
      maxWidthClass="max-w-3xl"
      onClose={() => { if (!inFlight.current || saved) onClose() }}
    >
      <form onSubmit={event => void submit(event)} className="space-y-5">
        {!userId && !saved && (
          <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            La sesión no tiene permiso de edición confirmado (requiere rol <code>ADMIN</code>).
          </p>
        )}

        <ProductImageUploader value={image} onChange={setImage} disabled={busy || saved} />

        <input type="hidden" name="category" value={resolvedCategory} />
        <input type="hidden" name="specs" value={serializeSpecs(specEntries, subcategory)} />

        <fieldset disabled={busy || saved} className="grid min-w-0 gap-4 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="edit-name" className="text-xs font-bold uppercase tracking-wider text-zinc-600">
                Título / Nombre *
              </label>
              {specEntries.some(e => e.value.trim()) && (
                <button
                  type="button"
                  onClick={() => setName(prev => buildFullTitleWithSpecs(prev, specEntries))}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#cf1045] hover:underline"
                >
                  <Sparkles size={11} aria-hidden="true" />
                  Anexar características al título
                </button>
              )}
            </div>
            <input
              id="edit-name"
              name="name"
              value={name}
              onChange={event => setName(event.target.value)}
              required
              className={fieldClass}
            />
          </div>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Marca</span>
            <input name="brand" defaultValue={product.brand ?? ""} placeholder="Ej: Lenovo, ASUS, Logitech" className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Categoría *</span>
            <select
              required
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
          {selectedCategory === CUSTOM_CATEGORY && (
            <label className="sm:col-span-2">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Nombre de categoría *</span>
              <input
                required
                value={customCategory}
                onChange={event => setCustomCategory(event.target.value)}
                className={fieldClass}
              />
            </label>
          )}
          {subcategoryOptions.length > 0 && (
            <label className="sm:col-span-2 rounded-xl border border-blue-200 bg-blue-50/70 p-3">
              <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-blue-900">
                Subcategoría de {resolvedCategory}
              </span>
              <select
                value={subcategory}
                onChange={event => setSubcategory(event.target.value)}
                className={fieldClass}
              >
                <option value="">Sin especificar</option>
                {subcategoryOptions.map(sub => (
                  <option key={sub} value={sub}>{sub}</option>
                ))}
              </select>
            </label>
          )}
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Código de barras</span>
            <input value={product.barcode} readOnly className={`${fieldClass} bg-zinc-50 text-zinc-500`} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">SKU</span>
            <input name="sku" defaultValue={product.sku ?? ""} className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Precio de venta (S/) *</span>
            <input
              name="price"
              defaultValue={product.price ?? ""}
              required
              inputMode="decimal"
              className={`${fieldClass} font-bold text-[#cf1045] tabular-nums`}
            />
          </label>
          <label>
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Stock mínimo (alerta)</span>
            <input
              name="minStock"
              defaultValue={product.minStock ?? 5}
              inputMode="numeric"
              className={`${fieldClass} tabular-nums`}
            />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-xs font-bold uppercase tracking-wider text-zinc-600">Descripción</span>
            <textarea name="description" defaultValue={product.description ?? ""} rows={2} className={fieldClass} />
          </label>
        </fieldset>

        <ProductSpecsEditor
          entries={specEntries}
          category={resolvedCategory}
          disabled={busy || saved}
          onChange={setSpecEntries}
        />

        {busy && (
          <p role="status" className="text-sm text-zinc-600">
            {uploading ? "Subiendo imagen a Supabase…" : "Guardando cambios…"}
          </p>
        )}
        {"message" in state && (
          <p role={saved ? "status" : "alert"} className={`rounded-lg p-3 text-sm ${saved ? "bg-emerald-50 text-emerald-900" : "bg-rose-50 text-[#a71037]"}`}>
            {state.message}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={secondaryButton}>
            {saved ? "Cerrar" : "Cancelar"}
          </button>
          {userId && !saved && (
            <button type="submit" disabled={busy} className={primaryButton}>
              {busy ? "Guardando…" : "Guardar cambios"}
            </button>
          )}
        </div>
      </form>
    </ProductDialog>
  )
}
