import { AlertTriangle, Power, Trash2 } from "lucide-react"
import { useRef, useState } from "react"
import ProductDialog, { primaryButton, secondaryButton } from "./ProductDialog"
import { deleteProduct } from "./product-delete"

type DeleteState =
  | { kind: "idle" | "deleting" }
  | { kind: "error"; message: string }

export default function ProductDeleteDialog({
  product,
  isDemo = false,
  userId,
  onClose,
  onDeleted,
  onDemoDelete,
  onDeactivateInstead,
}: {
  product: {
    id: string
    name: string | null
    barcode: string
    sku: string | null
    stock?: number | string | null
    isActive?: boolean | null
    status?: string
  }
  isDemo?: boolean
  userId?: string
  onClose: () => void
  onDeleted?: (id: string) => Promise<void>
  onDemoDelete?: () => void
  onDeactivateInstead?: () => void
}) {
  const [state, setState] = useState<DeleteState>({ kind: "idle" })
  const inFlight = useRef(false)
  const deleting = state.kind === "deleting"
  const title = product.name?.trim() || product.barcode
  const numericStock = product.stock !== undefined && product.stock !== null && product.stock !== ""
    ? Number(product.stock)
    : 0
  const isCurrentlyActive = isDemo ? product.status === "Activo" : product.isActive === true

  async function confirmDelete() {
    if (inFlight.current) return
    if (isDemo) {
      onDemoDelete?.()
      return
    }
    if (!userId) return

    inFlight.current = true
    setState({ kind: "deleting" })
    try {
      const result = await deleteProduct(product.id, userId)
      if (!result.ok) {
        setState({ kind: "error", message: result.message })
        return
      }
      await onDeleted?.(result.id)
    } finally {
      inFlight.current = false
    }
  }

  return (
    <ProductDialog
      title="Eliminar producto"
      maxWidthClass="max-w-lg"
      onClose={() => { if (!deleting) onClose() }}
    >
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50/80 p-3.5 text-sm text-[#a71037]">
          <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-bold text-zinc-900">{title}</p>
            <p className="mt-0.5 text-xs text-zinc-600">
              Código: <span className="font-mono">{product.barcode}</span>
              {product.sku ? ` · SKU: ${product.sku}` : ""}
            </p>
            <p className="mt-2 text-xs leading-relaxed text-[#a71037]">
              Esta acción eliminará el producto del catálogo de forma permanente. Si tiene movimientos de inventario o ventas registradas, puedes desactivarlo para conservar el historial.
            </p>
          </div>
        </div>

        {numericStock > 0 && (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">
            Aviso: este producto todavía figura con {numericStock} {numericStock === 1 ? "unidad" : "unidades"} en stock.
          </p>
        )}

        {!isDemo && !userId && (
          <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            Tu sesión no tiene permiso confirmado para eliminar productos (requiere rol <code>ADMIN</code>).
          </p>
        )}

        {deleting && (
          <p role="status" className="text-sm text-zinc-600">Eliminando producto de Supabase…</p>
        )}

        {state.kind === "error" && (
          <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-[#a71037]">
            {state.message}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-zinc-100 pt-3">
          <button type="button" disabled={deleting} onClick={onClose} className={secondaryButton}>
            Cancelar
          </button>
          {isCurrentlyActive && onDeactivateInstead && (
            <button
              type="button"
              disabled={deleting}
              onClick={onDeactivateInstead}
              className={secondaryButton}
            >
              <Power size={15} aria-hidden="true" />
              Desactivar producto
            </button>
          )}
          {(isDemo || userId) && (
            <button
              type="button"
              disabled={deleting}
              onClick={() => void confirmDelete()}
              className={primaryButton}
            >
              <Trash2 size={16} aria-hidden="true" />
              {deleting ? "Eliminando…" : "Eliminar definitivamente"}
            </button>
          )}
        </div>
      </div>
    </ProductDialog>
  )
}
