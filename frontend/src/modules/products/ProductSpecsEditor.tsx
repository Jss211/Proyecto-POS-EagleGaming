import { Plus, Sparkles, Trash2 } from "lucide-react"
import {
  CATEGORY_SPEC_SUGGESTIONS,
  DEFAULT_SPEC_PRESETS,
  createSpecId,
  type SpecEntry,
} from "./product-specs"

export default function ProductSpecsEditor({
  entries,
  category,
  disabled = false,
  onChange,
}: {
  entries: SpecEntry[]
  category?: string
  disabled?: boolean
  onChange: (next: SpecEntry[]) => void
}) {
  const presets = (category && CATEGORY_SPEC_SUGGESTIONS[category]) || DEFAULT_SPEC_PRESETS
  const usedKeys = new Set(entries.map(e => e.key.trim().toLowerCase()))

  function addEntry(key = "", value = "") {
    if (disabled) return
    onChange([...entries, { id: createSpecId(), key, value }])
  }

  function updateEntry(id: string, field: "key" | "value", val: string) {
    onChange(entries.map(entry => (entry.id === id ? { ...entry, [field]: val } : entry)))
  }

  function removeEntry(id: string) {
    if (disabled) return
    onChange(entries.filter(entry => entry.id !== id))
  }

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-4 space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-[#cf1045]">
              <Sparkles size={15} aria-hidden="true" />
            </span>
            <h4 className="font-gaming text-sm font-bold uppercase tracking-wide text-zinc-800">
              Especificaciones técnicas (dinámicas)
            </h4>
          </div>
          <p className="mt-1 text-xs text-zinc-500">
            Edita valores (ej. Procesador, RAM, GPU, Pantalla) o añade nuevas características.
          </p>
        </div>

        <button
          type="button"
          disabled={disabled}
          onClick={() => addEntry()}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 disabled:opacity-50"
        >
          <Plus size={15} aria-hidden="true" />
          Agregar característica
        </button>
      </div>

      {/* Sugerencias rápidas según la categoría elegida */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400 mr-1">
          Sugeridos:
        </span>
        {presets.map(preset => {
          const alreadyAdded = usedKeys.has(preset.toLowerCase())
          return (
            <button
              key={preset}
              type="button"
              disabled={disabled || alreadyAdded}
              onClick={() => addEntry(preset, "")}
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                alreadyAdded
                  ? "border-zinc-200 bg-zinc-100 text-zinc-400 cursor-default"
                  : "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-[#ed1450] hover:bg-rose-50 hover:text-[#cf1045]"
              }`}
            >
              + {preset}
            </button>
          )
        })}
      </div>

      {entries.length === 0 ? (
        <div className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 px-4 py-4 text-center text-xs text-zinc-500">
          No hay características agregadas todavía. Usa <strong>+ Agregar característica</strong> o un campo sugerido.
        </div>
      ) : (
        <div className="space-y-2">
          {entries.map(entry => (
            <div
              key={entry.id}
              className="flex flex-col gap-2 rounded-xl border border-zinc-200 bg-zinc-50/60 p-2 sm:flex-row sm:items-center"
            >
              <input
                type="text"
                disabled={disabled}
                value={entry.key}
                onChange={event => updateEntry(entry.id, "key", event.target.value)}
                placeholder="Característica (ej. Procesador)"
                className="min-h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-900 placeholder:font-normal placeholder:text-zinc-400 focus:border-[#cf1045] focus:outline-none focus:ring-1 focus:ring-[#cf1045] sm:w-44 sm:shrink-0"
              />
              <span className="hidden text-xs font-bold text-zinc-400 sm:inline">:</span>
              <input
                type="text"
                disabled={disabled}
                value={entry.value}
                onChange={event => updateEntry(entry.id, "value", event.target.value)}
                placeholder="Valor (ej. Intel Core i7 / 16GB DDR4 / 1 año)"
                className="min-h-9 flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#cf1045] focus:outline-none focus:ring-1 focus:ring-[#cf1045]"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => removeEntry(entry.id)}
                aria-label={`Eliminar característica ${entry.key || "sin nombre"}`}
                title="Eliminar característica"
                className="grid h-9 w-9 shrink-0 place-items-center self-end rounded-lg text-zinc-400 transition-colors hover:bg-rose-50 hover:text-[#cf1045] disabled:opacity-50 sm:self-auto"
              >
                <Trash2 size={15} aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
