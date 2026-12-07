import { ImagePlus, Link2, Trash2, Upload } from "lucide-react"
import { useEffect, useId, useState, type ChangeEvent, type DragEvent } from "react"
import { validateProductImageFile } from "./product-image"
import { fieldClass } from "./ProductDialog"

export interface ProductImageValue {
  file: File | null
  url: string
}

export default function ProductImageUploader({
  value,
  onChange,
  disabled = false,
}: {
  value: ProductImageValue
  onChange: (next: ProductImageValue) => void
  disabled?: boolean
}) {
  const inputId = useId()
  const [mode, setMode] = useState<"file" | "url">(value.url && !value.file ? "url" : "file")
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [localError, setLocalError] = useState("")
  const [previewBroken, setPreviewBroken] = useState(false)

  useEffect(() => {
    if (!value.file) {
      setObjectUrl(null)
      return
    }
    const url = URL.createObjectURL(value.file)
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [value.file])

  const previewSrc = objectUrl || value.url.trim() || null

  function selectFile(file: File | undefined) {
    if (!file || disabled) return
    const validationError = validateProductImageFile(file)
    if (validationError) {
      setLocalError(validationError)
      return
    }
    setLocalError("")
    setPreviewBroken(false)
    onChange({ file, url: "" })
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.target.files?.[0])
    event.target.value = ""
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault()
    setDragActive(false)
    if (disabled) return
    selectFile(event.dataTransfer.files?.[0])
  }

  function clearImage() {
    if (disabled) return
    setLocalError("")
    setPreviewBroken(false)
    onChange({ file: null, url: "" })
  }

  return (
    <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="block text-xs font-bold uppercase tracking-wider text-zinc-700">
            Imagen del producto
          </span>
          <span className="text-[11px] text-zinc-500">
            Se mostrará en el catálogo, detalles y terminal de ventas (opcional)
          </span>
        </div>
        <div className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs">
          <button
            type="button"
            disabled={disabled}
            onClick={() => { setMode("file"); setLocalError("") }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
              mode === "file" ? "bg-[#cf1045] text-white" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Upload size={13} aria-hidden="true" />
            Subir foto
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => { setMode("url"); setLocalError("") }}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 font-semibold transition-colors ${
              mode === "url" ? "bg-[#cf1045] text-white" : "text-zinc-600 hover:text-zinc-900"
            }`}
          >
            <Link2 size={13} aria-hidden="true" />
            Pegar URL
          </button>
        </div>
      </div>

      {previewSrc && !previewBroken ? (
        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-zinc-200 bg-white p-3">
          <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-1.5">
            <img
              src={previewSrc}
              alt="Vista previa del producto"
              onError={() => setPreviewBroken(true)}
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-sm font-semibold text-zinc-900">
              {value.file ? value.file.name : "Imagen por enlace externo"}
            </p>
            <p className="text-xs text-zinc-500">
              {value.file
                ? `${(value.file.size / 1024).toFixed(0)} KB · Lista para subir a Supabase`
                : value.url}
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              {mode === "file" && (
                <label
                  htmlFor={inputId}
                  className="cursor-pointer text-xs font-semibold text-zinc-700 hover:text-[#cf1045] hover:underline"
                >
                  Cambiar archivo
                </label>
              )}
              <button
                type="button"
                disabled={disabled}
                onClick={clearImage}
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#cf1045] hover:underline disabled:opacity-50"
              >
                <Trash2 size={13} aria-hidden="true" />
                Quitar imagen
              </button>
            </div>
          </div>
          {mode === "file" && (
            <input id={inputId} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={handleFileInput} disabled={disabled} className="sr-only" />
          )}
        </div>
      ) : mode === "file" ? (
        <label
          htmlFor={inputId}
          onDragOver={event => { event.preventDefault(); if (!disabled) setDragActive(true) }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed bg-white px-4 py-6 text-center transition-all ${
            dragActive
              ? "border-[#cf1045] bg-rose-50/40"
              : "border-zinc-300 hover:border-[#ed1450] hover:bg-rose-50/20"
          } ${disabled ? "pointer-events-none opacity-60" : ""}`}
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-rose-50 text-[#cf1045]">
            <ImagePlus size={24} aria-hidden="true" />
          </div>
          <p className="mt-2.5 text-sm font-semibold text-zinc-800">
            Haz clic para subir o arrastra una imagen aquí
          </p>
          <p className="mt-0.5 text-xs text-zinc-500">
            PNG, JPG, WEBP o GIF · Máximo 5 MB
          </p>
          <input
            id={inputId}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
            onChange={handleFileInput}
            disabled={disabled}
            className="sr-only"
          />
        </label>
      ) : (
        <div className="space-y-2 rounded-xl border border-zinc-200 bg-white p-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-zinc-700">Enlace de imagen (URL)</span>
            <input
              type="url"
              value={value.url}
              disabled={disabled}
              onChange={event => {
                setPreviewBroken(false)
                setLocalError("")
                onChange({ file: null, url: event.target.value })
              }}
              placeholder="https://ejemplo.com/imagen-producto.png"
              className={fieldClass}
            />
          </label>
          {previewBroken && (
            <p className="text-xs font-medium text-[#a71037]">
              No se pudo cargar la vista previa desde esta URL. Verifica que el enlace sea público y directo a la imagen.
            </p>
          )}
        </div>
      )}

      {localError && (
        <p role="alert" className="mt-2.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-[#a71037]">
          {localError}
        </p>
      )}
    </div>
  )
}
