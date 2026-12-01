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

    let { data, error, status } = await supabase.rpc("delete_product", {
      p_product_id: id,
    }).setHeader("Authorization", `Bearer ${session.access_token}`)
      .abortSignal(AbortSignal.timeout(12000))

    // Si la función RPC aún no está creada en Supabase, intenta borrado directo si RLS lo permite
    if (error?.code === "PGRST202") {
      const direct = await supabase
        .from("products")
        .delete()
        .eq("id", id)
        .select("id")
        .setHeader("Authorization", `Bearer ${session.access_token}`)
        .abortSignal(AbortSignal.timeout(12000))
        .maybeSingle()

      if (direct.error) {
        if (direct.status === 403 || direct.error.code === "42501") {
          return {
            ok: false,
            message: "Falta ejecutar el script SQL 'docs/architecture/hu-prod-03/eliminar-producto.sql' en Supabase para habilitar la eliminación segura.",
          }
        }
        error = direct.error
        status = direct.status
      } else if (direct.data && typeof direct.data === "object" && "id" in direct.data && direct.data.id === id) {
        return { ok: true, id }
      } else {
        return {
          ok: false,
          message: "Falta ejecutar el script SQL 'docs/architecture/hu-prod-03/eliminar-producto.sql' en Supabase para habilitar la eliminación.",
        }
      }
    }

    if (status === 401 || error?.code === "PGRST301" || error?.code === "PGRST303") {
      return { ok: false, message: expired }
    }
    if (status === 403 || error?.code === "42501") {
      return { ok: false, message: "Solo ADMIN puede eliminar productos." }
    }
    if (error?.code === "23503") {
      return {
        ok: false,
        message: "Este producto ya tiene ventas registradas y no se puede eliminar para conservar el historial. Puedes desactivarlo en su lugar.",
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
