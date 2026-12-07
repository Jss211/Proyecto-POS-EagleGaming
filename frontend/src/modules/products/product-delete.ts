import { supabase } from "@/lib/supabase"

type DeleteResult = { ok: true; id: string } | { ok: false; message: string }

const unconfirmed = "No se pudo confirmar la eliminación del producto. Revisa el catálogo antes de reintentar."
const expired = "La sesión venció o cambió. Vuelve a iniciar sesión."

export async function deleteProduct(id: string, userId: string): Promise<DeleteResult> {
  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    if (sessionError && (sessionError.status === 0 || (sessionError.status !== undefined && sessionError.status >= 500))) {
      return { ok: false, message: "No se pudo comprobar la sesión. Revisa tu conexión." }
    }
    if (sessionError || session?.user.id !== userId) {
      return { ok: false, message: expired }
    }

    const { data, error, status } = await supabase.rpc("delete_product", {
      p_product_id: id,
    }).setHeader("Authorization", `Bearer ${session.access_token}`)
      .abortSignal(AbortSignal.timeout(12000))

    if (status === 401 || error?.code === "PGRST301" || error?.code === "PGRST303") {
      return { ok: false, message: expired }
    }
    if (status === 403 || error?.code === "42501") {
      return { ok: false, message: "Supabase denegó la eliminación. La operación requiere permiso de ADMIN." }
    }
    if (error?.code === "PGRST202") {
      return { ok: false, message: "La operación de eliminación segura no está disponible." }
    }
    if (error?.code === "23503") {
      return {
        ok: false,
        message: "Este producto tiene movimientos de inventario, líneas de venta u otras referencias que impiden eliminarlo.",
      }
    }
    if (error?.code === "P0002") {
      return { ok: false, message: "El producto ya no está disponible o ya fue eliminado." }
    }
    if (status === 0 || (status !== undefined && status >= 500)) {
      return { ok: false, message: unconfirmed }
    }
    if (error || !data || typeof data !== "object" || !("id" in data) || data.id !== id) {
      return { ok: false, message: "Supabase no confirmó la eliminación del producto." }
    }
    return { ok: true, id }
  } catch {
    return { ok: false, message: unconfirmed }
  }
}
