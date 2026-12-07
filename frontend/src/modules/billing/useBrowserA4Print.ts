import { useEffect, useRef, useState } from "react"

export function useBrowserA4Print(key: unknown) {
  const root = useRef<HTMLDivElement>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    setBusy(false)
    setNotice(null)
    function finish() {
      if (!root.current) return
      root.current.remove()
      root.current = undefined
      setBusy(false)
    }
    window.addEventListener("afterprint", finish)
    return () => {
      window.removeEventListener("afterprint", finish)
      root.current?.remove()
      root.current = undefined
    }
  }, [key])

  // Imprime la hoja DEMO de Facturación o el comprobante interno de una venta REAL (get_pos_sale).
  function print(source: HTMLDivElement | null) {
    if (root.current || document.getElementById("billing-a4-print-root")) return false
    if (!source) {
      setNotice("La hoja A4 aún no está lista. Vuelve a intentarlo.")
      return false
    }

    const output = document.createElement("div")
    output.id = "billing-a4-print-root"
    output.append(source.cloneNode(true))
    document.body.append(output)
    root.current = output
    setBusy(true)
    setNotice(null)
    try {
      window.print()
    } catch {
      output.remove()
      root.current = undefined
      setBusy(false)
      setNotice("No se pudo abrir la impresión A4. Puedes volver a intentarlo.")
      return false
    }
    return true
  }

  return { busy, notice, print }
}
