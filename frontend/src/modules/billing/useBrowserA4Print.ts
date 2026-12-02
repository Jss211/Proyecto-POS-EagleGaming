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

  function print(source: HTMLDivElement) {
    if (root.current || document.getElementById("billing-a4-print-root")) return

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
    }
  }

  return { busy, notice, print }
}
