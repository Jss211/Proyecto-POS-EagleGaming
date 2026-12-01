import { supabase } from "@/lib/supabase"

export const PRODUCT_IMAGE_BUCKET = "product-images"
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const ALLOWED_MIME_TYPES = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"])

export type ImageUploadResult =
  | { ok: true; url: string }
  | { ok: false; message: string }

export function validateProductImageFile(file: File): string | null {
  if (!ALLOWED_MIME_TYPES.has(file.type)) {
    return "Formato no compatible. Sube una imagen PNG, JPG, WEBP o GIF."
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return "La imagen supera los 5 MB permitidos. Elige un archivo más ligero."
  }
  return null
}

/**
 * Sube una imagen de producto al bucket público `product-images` de Supabase Storage.
 */
export async function uploadProductImage(file: File, barcodeOrSlug: string): Promise<ImageUploadResult> {
  const validationError = validateProductImageFile(file)
  if (validationError) return { ok: false, message: validationError }

  try {
    const { data: { session }, error: sessionError } = await supabase.auth.getSession()
    if (sessionError || !session) {
      return { ok: false, message: "Inicia sesión nuevamente para subir imágenes a Supabase." }
    }

    const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "png"
    const safePrefix = barcodeOrSlug.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "producto"
    const filePath = `${session.user.id}/${safePrefix}-${Date.now()}.${extension}`

    const { error: uploadError } = await supabase.storage
      .from(PRODUCT_IMAGE_BUCKET)
      .upload(filePath, file, {
        cacheControl: "3600",
        contentType: file.type,
        upsert: false,
      })

    if (uploadError) {
      const msg = uploadError.message.toLowerCase()
      if (msg.includes("bucket") || msg.includes("not found")) {
        return {
          ok: false,
          message: "Falta crear el bucket 'product-images' en Supabase. Ejecuta el script SQL en Supabase o pega una URL de imagen.",
        }
      }
      if (msg.includes("row-level security") || msg.includes("unauthorized") || msg.includes("permission")) {
        return {
          ok: false,
          message: "Tu cuenta no tiene permiso en Storage para subir imágenes. Revisa las políticas del bucket 'product-images'.",
        }
      }
      return { ok: false, message: `No se pudo subir la imagen: ${uploadError.message}` }
    }

    const { data } = supabase.storage.from(PRODUCT_IMAGE_BUCKET).getPublicUrl(filePath)
    if (!data?.publicUrl) {
      return { ok: false, message: "La imagen se subió pero no se obtuvo su URL pública." }
    }

    return { ok: true, url: data.publicUrl }
  } catch {
    return { ok: false, message: "No se pudo conectar con Supabase Storage para subir la imagen." }
  }
}
