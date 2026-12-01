import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { ScanLine, ShoppingCart } from "lucide-react"
import { useRealProductCatalog } from "../products/RealProductCatalog"
import { listenForHidBarcode } from "@/utils/hid-barcode"
import { lookupBarcode, type StockCatalogProduct } from "../products/product-lookup"
import SalesWorkspace from "./SalesWorkspace"
import { cashPayment, formatSalesMoney, parseMoneyCents } from "./sales-model"
import { completePreparedSale, type CheckoutState } from "./sales-confirmation"
import { createSupabaseSaleCheckout, realCheckoutEnabled } from "./sales-service"
import SalesDialog from "./SalesDialog"
import { RealSalesHistory } from "./SalesHistory"
import { useOwnCashShift } from "../cash-register/useOwnCashShift"
import { posRpcReadsEnabled } from "@/lib/pos-rpc"
import type { SalesProduct } from "./sales-product"
import useSalesCart from "./useSalesCart"

const saleErrors = {
  SHIFT_NOT_OPEN: "Tu turno de Caja ya no está abierto. Verifica el turno antes de continuar.",
  INVALID_CART: "Revisa los productos y cantidades del carrito.",
  INSUFFICIENT_PAYMENT: "Revisa el efectivo recibido.",
  INSUFFICIENT_STOCK: "El stock cambió. Actualiza el catálogo y revisa las cantidades.",
  PRICE_CHANGED: "Los importes cambiaron. Actualiza el catálogo y revisa el total.",
  PRODUCT_UNAVAILABLE: "Un producto del carrito ya no está disponible.",
  SALE_FORBIDDEN: "Tu sesión no tiene permiso para confirmar esta venta.",
  CHECKOUT_DISABLED: "La confirmación REAL sigue deshabilitada.",
}

function toSalesProduct(product: StockCatalogProduct): SalesProduct | null {
  const priceCents = parseMoneyCents(String(product.price))
  if (product.isActive !== true || !product.stock || product.stock <= 0 || priceCents === null) return null
  return {
    id: product.id,
    name: product.name?.trim() || "Producto sin nombre",
    category: product.category?.trim() || "Sin categoría",
    sku: product.sku ?? "",
    barcode: product.barcode ?? "",
    priceCents,
    available: product.stock,
    brand: product.brand?.trim() || undefined,
    imageUrl: product.imageUrl?.trim() || undefined,
    description: product.description?.trim() || undefined,
    specifications: product.specs?.trim() ? product.specs.split(/\r?\n|·/).map(item => item.trim()).filter(Boolean) : undefined,
    detail: product.description?.trim() || "Sin descripción",
    status: "Activo",
  }
}

export default function RealSalesPage({ accountEmail, sessionIdentity }: { accountEmail?: string; sessionIdentity?: string }) {
  const { catalog, reload } = useRealProductCatalog(accountEmail, false, true, sessionIdentity)
  const [scannedProducts, setScannedProducts] = useState(() => new Map<string, SalesProduct | null>())
  const catalogProducts = useMemo(() => catalog.kind === "ready"
    ? catalog.products.map(toSalesProduct).filter(product => product !== null)
    : [], [catalog])
  const ready = catalog.kind === "ready"
  const products = useMemo(() => {
    if (!ready) return []
    const current = new Map<string, SalesProduct | null>(catalogProducts.map(product => [product.id, product]))
    for (const [id, product] of scannedProducts) current.set(id, product)
    return [...current.values()].filter(product => product !== null)
  }, [ready, catalogProducts, scannedProducts])
  const draft = useSalesCart(products, { allowDiscount: false })
  const { dispatch } = draft
  const turn = useOwnCashShift(sessionIdentity)
  const ownShift = useRef(turn.state.status === "open" ? turn.state.shift : null)
  useLayoutEffect(() => {
    ownShift.current = turn.state.status === "open" ? turn.state.shift : null
  }, [turn.state])
  const [checkout, setCheckout] = useState<ReturnType<typeof createSupabaseSaleCheckout>>()
  const [recovery, setRecovery] = useState<CheckoutState>({ status: "checking" })
  const [cashOpen, setCashOpen] = useState(false)
  const [view, setView] = useState<"cart" | "history">("cart")
  const [cash, setCash] = useState("")
  const [journalError, setJournalError] = useState(false)
  const cashPanelActive = useRef(false)

  useEffect(() => {
    if (!sessionIdentity) return
    let active = true
    const current = createSupabaseSaleCheckout(sessionIdentity, () => ownShift.current)
    setCheckout(current)
    void current.recover().then(state => { if (active) setRecovery(state) })
    return () => { active = false }
  }, [sessionIdentity])

  const recovered = recovery.status === "recovery-blocked" || recovery.status === "reconciling" || recovery.status === "uncertain"
    ? recovery.attempt : undefined
  const reconciliationMessage = recovery.status === "reconciling" ? "Consultando el resultado…"
    : recovery.status === "recovery-blocked" && recovery.reason === "NETWORK" ? "Error de conexión. Puedes volver a consultar."
    : recovery.status === "recovery-blocked" && recovery.reason === "INEXISTENTE"
      ? "No existe un recibo visible. El intento se conserva y el reenvío sigue bloqueado."
      : recovery.status === "recovery-blocked" && recovery.reason === "INCIERTO"
        ? "El servidor aún no ha confirmado el resultado."
        : "El reenvío sigue bloqueado hasta verificar el resultado."
  const canStart = realCheckoutEnabled && !!checkout && turn.state.status === "open"
    && (recovery.status === "idle" || recovery.status === "rejected" || recovery.status === "confirmed")
  const paid = cashPayment(cash, draft.summary.totalCents)

  async function openCheckout() {
    if (!canStart || !checkout || cashPanelActive.current) return
    cashPanelActive.current = true
    setJournalError(false)
    try {
      if (checkout.state.status === "confirmed") setRecovery(await checkout.acknowledgeConfirmed())
      setCash("")
      setCashOpen(true)
    } catch {
      cashPanelActive.current = false
      setJournalError(true)
    }
  }

  function closeCheckout() {
    if (checkout?.state.status === "loading") return
    cashPanelActive.current = false
    setCashOpen(false)
  }

  async function confirmCheckout() {
    if (!canStart || !checkout || !cashPanelActive.current || paid.error) return
    const prepared = checkout.prepareOwnSale(draft.summary, cash)
    setRecovery(prepared)
    if (prepared.status !== "prepared") return
    const result = await completePreparedSale(checkout, setRecovery, () => {
      draft.clear()
      refreshCatalog()
    })
    if (result && result.status !== "rejected") closeCheckout()
  }

  useEffect(() => {
    if (ready) dispatch({ type: "refresh", products: catalogProducts })
  }, [ready, catalogProducts, dispatch])

  useLayoutEffect(() => {
    if (!ready || !sessionIdentity || view !== "cart") return
    const scope = new AbortController()
    let pending = Promise.resolve()

    async function scan(barcode: string) {
      if (scope.signal.aborted || cashPanelActive.current) return
      try {
        const result = await lookupBarcode(barcode, AbortSignal.any([scope.signal, AbortSignal.timeout(10000)]), sessionIdentity)
        if (scope.signal.aborted || cashPanelActive.current) return
        if (result.kind === "error") {
          dispatch({ type: "scan-error", message: result.message })
          return
        }
        if (result.kind === "missing") {
          dispatch({ type: "scan-error", message: `No se encontró un producto visible para el código ${barcode}.` })
          return
        }

        const row = result.product
        const product = toSalesProduct(row)
        setScannedProducts(previous => new Map(previous).set(row.id, product))
        if (product) {
          dispatch({ type: "scan", product })
          return
        }
        dispatch({ type: "remove", productId: row.id })
        const name = row.name?.trim() || barcode
        const reason = row.isActive !== true ? "producto inactivo" : row.stock === null ? "stock no disponible"
          : row.stock <= 0 ? "sin stock disponible" : "precio no válido"
        dispatch({ type: "scan-error", message: `${name}: ${reason}.` })
      } catch {
        if (!scope.signal.aborted) {
          dispatch({ type: "scan-error", message: "No se pudo consultar el código. Revisa tu conexión e inténtalo de nuevo." })
        }
      }
    }

    const stopListening = listenForHidBarcode(barcode => {
      // Preserve every complete scan, including consecutive reads of the same product.
      pending = pending.then(() => scan(barcode))
    })
    return () => {
      stopListening()
      scope.abort()
    }
  }, [ready, sessionIdentity, dispatch, view])

  function refreshCatalog() {
    dispatch({ type: "reset-scan" })
    setScannedProducts(new Map())
    reload()
  }

  return <div className="eagle-sales space-y-5">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <h2 className="font-gaming text-2xl font-bold text-zinc-900">Ventas</h2>
        <p className="mt-1 text-sm text-zinc-500">Punto de venta</p>
      </div>
      {accountEmail && view === "cart" && <div className="flex flex-wrap gap-2">
        <button type="button" onClick={refreshCatalog} disabled={catalog.kind === "loading"} className="sales-button sales-button-secondary">Actualizar catálogo</button>
        {catalog.kind === "ready" && <button type="button" className="sales-button sales-button-primary" onClick={() => {
          const cart = document.getElementById("sales-cart")
          cart?.focus({ preventScroll: true })
          cart?.scrollIntoView({ block: "start" })
        }}><ShoppingCart size={17} aria-hidden="true" />Ver carrito ({draft.summary.units})</button>}
      </div>}
    </header>
    {sessionIdentity && <nav aria-label="Secciones de Ventas" className="flex flex-wrap gap-2">
      <button type="button" className="sales-button sales-button-secondary" aria-pressed={view === "cart"}
        onClick={() => setView("cart")}>Punto de venta</button>
      <button type="button" className="sales-button sales-button-secondary" aria-pressed={view === "history"}
        onClick={() => setView("history")}>Historial REAL</button>
    </nav>}
    {view === "history" && sessionIdentity ? <RealSalesHistory key={sessionIdentity} session={sessionIdentity} /> : <>
    {!accountEmail ? <p role="alert" className="rounded-xl border border-zinc-200 bg-white p-5 text-sm">Inicia sesión para consultar los productos disponibles.</p>
      : catalog.kind === "loading" ? <p role="status" className="rounded-xl border border-zinc-200 bg-white p-5 text-sm">Cargando productos disponibles…</p>
      : catalog.kind === "error" ? <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-[#a71037]">{catalog.message}</p>
      : null}
    {ready && sessionIdentity && <div className="flex flex-wrap items-center gap-3">
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
        <ScanLine size={14} aria-hidden="true" /> Lector LOPEN activo en Ventas
      </span>
      {draft.scanNotice && <p role={draft.scanNotice.kind === "error" ? "alert" : "status"} className={draft.scanNotice.kind === "error" ? "text-sm font-medium text-[#a71037]" : "text-sm font-medium text-emerald-800"}>{draft.scanNotice.message}</p>}
    </div>}
    <div hidden={!ready}>
      {recovery.status === "recovery-unavailable" && <p role="alert" className="mb-3 text-sm text-zinc-600">No se pudo verificar si hay una venta pendiente de conciliación.</p>}
      {recovery.status === "confirmed" && <p role="status" className="mb-3 text-sm text-zinc-600">
        Venta confirmada · {recovery.receipt.folio} · Total {formatSalesMoney(recovery.receipt.totalCents)}
        {" · "}Recibido {formatSalesMoney(recovery.receipt.amountPaidCents)} · Vuelto {formatSalesMoney(recovery.receipt.changeCents)}
      </p>}
      {journalError && <p role="alert" className="mb-3 text-sm text-zinc-600">No se pudo liberar el intento confirmado. Verifica el almacenamiento antes de iniciar otra venta.</p>}
      {recovered && <div className="mb-3 text-sm text-zinc-600">
        <p role="status">Venta pendiente de conciliación · {recovered.request.p_items.length} líneas.
          Total {formatSalesMoney(recovered.request.p_expected_total_cents)} · Efectivo {formatSalesMoney(recovered.request.p_amount_paid_cents)}.
          {" "}{reconciliationMessage}</p>
        <button type="button" className="sales-button sales-button-secondary mt-2"
          disabled={!posRpcReadsEnabled || !checkout || recovery.status === "reconciling"}
          onClick={() => {
            if (!checkout || !posRpcReadsEnabled) return
            const pending = checkout.reconcile()
            setRecovery(checkout.state)
            void pending.then(setRecovery)
          }}>Consultar resultado</button>
      </div>}
      <SalesWorkspace draft={draft} demo={false} onSubmit={() => void openCheckout()} allowRealCheckout={canStart}
        actionLabel="Confirmar venta" actionNote={`${turn.message} Cobro pendiente de habilitación.`} />
    </div>
    {cashOpen && <SalesDialog demo={false} title="Cobro en efectivo" onClose={closeCheckout} footer={<>
      <button type="button" className="sales-button sales-button-secondary" disabled={recovery.status === "loading"}
        onClick={closeCheckout}>Volver al carrito</button>
      <button type="button" className="sales-button sales-button-primary"
        disabled={!canStart || !!paid.error} onClick={() => void confirmCheckout()}>
        {recovery.status === "loading" ? "Confirmando venta…" : "Confirmar venta REAL"}
      </button>
    </>}>
      <p className="text-sm">Total · {formatSalesMoney(draft.summary.totalCents)}</p>
      <label className="mt-3 block text-sm">Efectivo recibido (S/)
        <input className="sales-input mt-1" type="text" inputMode="decimal" autoComplete="off"
          disabled={recovery.status === "loading"} value={cash} onChange={event => setCash(event.target.value)} />
      </label>
      {paid.changeCents !== null && <p className="mt-3 text-sm">Vuelto · {formatSalesMoney(paid.changeCents)}</p>}
      {recovery.status === "rejected" && <p role="alert" className="mt-3 text-sm">{saleErrors[recovery.reason]}</p>}
    </SalesDialog>}
    </>}
  </div>
}
