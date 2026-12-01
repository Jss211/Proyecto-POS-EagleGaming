import ProductCreateDialog from "./ProductCreateDialog"

export default function ProductRegistrationDraft({
  barcode,
  userId,
  onClose,
  onCreated,
}: {
  barcode: string
  userId?: string
  onClose: () => void
  onCreated?: (productId: string) => Promise<void>
}) {
  return (
    <ProductCreateDialog
      initialBarcode={barcode}
      userId={userId}
      onClose={onClose}
      onCreated={onCreated ?? (async () => {})}
    />
  )
}
