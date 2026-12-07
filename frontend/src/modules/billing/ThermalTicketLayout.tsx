import { forwardRef, type ReactNode } from "react"
import { COMPANY_LOGO_URL } from "@/lib/company"

export function TicketRow({ label, children, emphasis = false, numeric = false }:
  { label: string; children: ReactNode; emphasis?: boolean; numeric?: boolean }) {
  return <div className={emphasis ? "billing-ticket-row billing-ticket-total billing-ticket-emphasis font-bold" : "billing-ticket-row"}>
    <dt>{label}</dt>
    <dd className={numeric ? "billing-ticket-number" : undefined}>{children}</dd>
  </div>
}

export const ThermalTicketPaper = forwardRef<HTMLDivElement, { header: ReactNode; children: ReactNode }>(
  function ThermalTicketPaper({ header, children }, ref) {
    return <div ref={ref} className="billing-ticket-paper bg-white font-mono text-zinc-800">
      <header className="billing-ticket-block text-center">
        <img src={COMPANY_LOGO_URL} className="billing-ticket-logo" alt=""
          onError={event => { event.currentTarget.style.display = "none" }} />
        {header}
      </header>
      {children}
    </div>
  },
)
