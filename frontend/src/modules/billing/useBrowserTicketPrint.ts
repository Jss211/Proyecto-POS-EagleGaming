import { useEffect, useRef, useState } from "react"
import { prepareTicketPrint, type TicketPrintJob } from "./billing-ticket-print"

let activeRequest: symbol | undefined
export const ticketPrintInstructions = "Papel continuo de 80 mm, escala 100 % y encabezados y pies desactivados."

export function useBrowserTicketPrint(key: unknown) {
  const [phase, setPhase] = useState<"idle" | "preparing" | "dialog">("idle")
  const [notice, setNotice] = useState<string | null>(null)
  const job = useRef<TicketPrintJob>()
  const request = useRef<symbol>()

  function dispose() {
    if (request.current && activeRequest === request.current) {
      activeRequest = undefined
      document.body.classList.remove("billing-ticket-printing")
    }
    request.current = undefined
    job.current?.dispose()
    job.current = undefined
  }

  useEffect(() => {
    setPhase("idle")
    setNotice(null)
    const finish = () => {
      if (!job.current) return
      dispose()
      setPhase("idle")
      setNotice("El cuadro se cerró. El navegador no confirma si imprimiste o cancelaste.")
    }
    const media = window.matchMedia("print")
    const changed = (event: MediaQueryListEvent) => { if (!event.matches) finish() }
    window.addEventListener("afterprint", finish)
    media.addEventListener("change", changed)
    return () => {
      window.removeEventListener("afterprint", finish)
      media.removeEventListener("change", changed)
      dispose()
    }
  }, [key])

  async function print(source: HTMLElement | null) {
    if (!source || activeRequest) return
    const token = Symbol("ticket")
    request.current = activeRequest = token
    setPhase("preparing")
    setNotice("Preparando el ticket…")
    try {
      const prepared = await prepareTicketPrint(source)
      if (request.current !== token) { prepared.dispose(); return }
      job.current = prepared
      document.body.classList.add("billing-ticket-printing")
      setPhase("dialog")
      setNotice(`Formato solicitado: 80 × ${prepared.pageHeightMm.toLocaleString("es-PE")} mm. ${ticketPrintInstructions}`)
      window.print()
      return true
    } catch {
      if (request.current !== token) return
      dispose()
      setPhase("idle")
      setNotice("No se pudo abrir la impresión del navegador. Puedes volver a intentarlo.")
    }
  }

  return { phase, busy: phase !== "idle", notice, print }
}
