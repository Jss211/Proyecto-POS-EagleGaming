import { motion, useReducedMotion } from "framer-motion"
import { X } from "lucide-react"
import { useEffect, useId, useRef, type ReactNode } from "react"

export const primaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#cf1045] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#ad0d3a] disabled:opacity-50"
export const secondaryButton = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 disabled:opacity-40"
export const fieldClass = "min-h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#cf1045] focus:outline-none focus:ring-1 focus:ring-[#cf1045]"

export default function ProductDialog({
  title,
  subtitle,
  maxWidthClass = "max-w-2xl",
  onClose,
  children,
}: {
  title: string
  subtitle?: string
  maxWidthClass?: string
  onClose: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const dialog = ref.current
    const previousFocus = document.activeElement
    dialog?.showModal()
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      dialog?.close()
      document.body.style.overflow = previousOverflow
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus()
    }
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        onClose()
      }}
      className={`m-auto max-h-[92dvh] w-[calc(100%-2rem)] ${maxWidthClass} overflow-y-auto rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-black/60`}
    >
      <motion.div initial={reduceMotion ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
        <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-100 bg-white/95 px-4 py-3.5 backdrop-blur sm:px-6">
          <div className="min-w-0">
            <h3 id={titleId} className="font-gaming text-lg font-bold text-zinc-900">{title}</h3>
            {subtitle && <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar diálogo" className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900">
            <X size={20} aria-hidden="true" />
          </button>
        </header>
        <div className="p-4 sm:p-6">{children}</div>
      </motion.div>
    </dialog>
  )
}
