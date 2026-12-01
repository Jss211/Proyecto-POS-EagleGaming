import { useRef, useState, type FormEvent } from "react"
import ProductDialog, { fieldClass, primaryButton, secondaryButton } from "./ProductDialog"
import ProductImageUploader, { type ProductImageValue } from "./ProductImageUploader"
import { uploadProductImage } from "./product-image"
import type { CatalogListingProduct } from "./product-lookup"
import { updateProduct, validateProductChanges } from "./product-update"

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

        <fieldset disabled={busy || saved} className="grid min-w-0 gap-4 rounded-xl border border-zinc-200 bg-white p-4 sm:grid-cols-2">
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">Nombre *</span>
            <input name="name" defaultValue={product.name ?? ""} required className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">Marca</span>
            <input name="brand" defaultValue={product.brand ?? ""} placeholder="Ej: Logitech, ASUS" className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">Categoría *</span>
            <input name="category" defaultValue={product.category ?? ""} required className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">Código de barras</span>
            <input value={product.barcode} readOnly className={`${fieldClass} bg-zinc-50 text-zinc-500`} />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">SKU</span>
            <input name="sku" defaultValue={product.sku ?? ""} className={fieldClass} />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">Precio de venta (S/) *</span>
            <input
              name="price"
              defaultValue={product.price ?? ""}
              required
              inputMode="decimal"
              className={`${fieldClass} tabular-nums`}
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-medium">Stock mínimo (alerta)</span>
            <input
              name="minStock"
              defaultValue={product.minStock ?? 5}
              inputMode="numeric"
              className={`${fieldClass} tabular-nums`}
            />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">Descripción</span>
            <textarea name="description" defaultValue={product.description ?? ""} rows={2} className={fieldClass} />
          </label>
          <label className="sm:col-span-2">
            <span className="mb-1 block text-sm font-medium">Especificaciones técnicas</span>
            <textarea name="specs" defaultValue={product.specs ?? ""} rows={2} className={fieldClass} />
          </label>
        </fieldset>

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
