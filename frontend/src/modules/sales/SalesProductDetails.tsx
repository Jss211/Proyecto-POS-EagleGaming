import { Plus } from "lucide-react"
import ProductShowcaseDetail from "../products/ProductShowcaseDetail"
import type { SalesProduct } from "./sales-product"
import SalesDialog from "./SalesDialog"

export default function SalesProductDetails({
  demo = true,
  product,
  quantity,
  onAdd,
  onClose,
}: {
  demo?: boolean
  product: SalesProduct
  quantity: number
  onAdd: () => void
  onClose: () => void
}) {
  const specsText = product.specifications?.join("\n") || (demo ? product.detail.replace(/ · /g, "\n") : "")

  return (
    <SalesDialog
      demo={demo}
      title="Ficha del producto"
      maxWidthClass="max-w-5xl"
      onClose={onClose}
      footer={
        <>
          <button type="button" onClick={onClose} className="sales-button sales-button-secondary">
            Cerrar
          </button>
          <button
            type="button"
            disabled={quantity >= product.available}
            onClick={onAdd}
            className="sales-button sales-button-primary"
          >
            <Plus size={16} aria-hidden="true" />
            {product.stockVerified === false
              ? "Stock no verificable"
              : !product.available
              ? "Sin disponibilidad"
              : quantity >= product.available
              ? "Límite alcanzado"
              : demo
              ? "Agregar al carrito DEMO"
              : "Añadir al carrito"}
          </button>
        </>
      }
    >
      <ProductShowcaseDetail
        product={{
          id: product.id,
          name: product.name,
          brand: product.brand ?? null,
          sku: product.sku || null,
          barcode: product.barcode || "—",
          category: product.category,
          price: (product.priceCents / 100).toFixed(2),
          stock: product.available,
          description: product.description ?? product.detail,
          specs: specsText,
          imageUrl: product.imageUrl ?? null,
        }}
        statusLabel={product.status ?? "Activo"}
      />
    </SalesDialog>
  )
}
