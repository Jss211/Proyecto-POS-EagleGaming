import { supabase } from "@/lib/supabase"

export interface SupabaseSaleItem {
  id: string
  saleId: string
  productId: string
  quantity: number
  unitPrice: number
  subtotal: number
}

export interface SupabaseSaleRecord {
  id: string
  folio: string
  cashierId: string
  shiftId?: string | null
  total: number
  amountPaid: number
  change: number
  paymentMethod: string
  status: string
  createdAt: string
  items?: SupabaseSaleItem[]
}

/**
 * Consulta ventas de Supabase en un rango de fechas.
 */
export async function fetchSalesFromSupabase(
  startDateIso: string,
  endDateIso: string
): Promise<SupabaseSaleRecord[]> {
  try {
    const { data, error } = await supabase
      .from("sales")
      .select("*, items:sale_items(*)")
      .gte("createdAt", `${startDateIso}T00:00:00Z`)
      .lte("createdAt", `${endDateIso}T23:59:59Z`)
      .order("createdAt", { ascending: false })

    if (error || !data) {
      return []
    }
    return data as SupabaseSaleRecord[]
  } catch {
    return []
  }
}
