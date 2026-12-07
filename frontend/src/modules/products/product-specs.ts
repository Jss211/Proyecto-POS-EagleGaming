export interface SpecEntry {
  id: string
  key: string
  value: string
}

export const PRODUCT_CATEGORIES = [
  "PC Completa",
  "Tarjetas de video",
  "Procesadores",
  "Monitores",
  "Placa madre",
  "Laptops",
  "Memoria RAM",
  "Disco SSD",
  "Fuente de poder",
  "Case",
  "Refrigeración líquida",
  "Estabilizador",
  "Periféricos",
] as const

export const CATEGORY_SUBCATEGORIES: Record<string, string[]> = {
  "PC Completa": [
    "PC Gamer (PC COMPLETA GAMER)",
    "PC de Oficina / Trabajo",
    "PC de Ingeniería / Diseño",
    "PC Streaming / Creadores",
  ],
  Laptops: [
    "Laptop Gamer",
    "Laptop Empresarial",
    "Laptop Estudio / Oficina",
  ],
  Periféricos: [
    "Teclado Mecánico / Membrana",
    "Mouse Gamer",
    "Audífonos / Headset",
    "Combo Gamer",
    "Webcam / Micrófono",
  ],
}

export const CATEGORY_SPEC_SUGGESTIONS: Record<string, string[]> = {
  "PC Completa": ["Procesador", "Memoria RAM", "Almacenamiento", "Tarjeta de video", "Placa madre", "Fuente", "Case", "Garantía"],
  Laptops: ["Procesador", "Memoria RAM", "Almacenamiento", "Pantalla", "Gráficos", "Sistema Operativo", "Garantía"],
  "Tarjetas de video": ["Chipset GPU", "Memoria VRAM", "Tipo de memoria", "Interfaz", "Salidas de video", "Garantía"],
  Procesadores: ["Socket", "Núcleos / Hilos", "Frecuencia base / turbo", "Caché", "Gráficos integrados", "Garantía"],
  Monitores: ["Tamaño", "Resolución", "Tasa de refresco", "Tipo de panel", "Tiempo de respuesta", "Puertos", "Garantía"],
  "Placa madre": ["Socket", "Chipset", "Formato", "Soporte RAM", "Ranuras M.2", "Conectividad", "Garantía"],
  "Memoria RAM": ["Capacidad", "Tipo", "Frecuencia", "Latencia", "Iluminación", "Garantía"],
  "Disco SSD": ["Capacidad", "Formato", "Interfaz", "Velocidad lectura", "Velocidad escritura", "Garantía"],
  Periféricos: ["Marca", "Modelo", "Conexión", "Iluminación", "Sensor / Switches", "Garantía"],
}

export const DEFAULT_SPEC_PRESETS = ["Marca", "Modelo", "Garantía", "Color", "Conexión"]

export function createSpecId(): string {
  return `spec-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

export function createDefaultSpecEntries(): SpecEntry[] {
  return [
    { id: createSpecId(), key: "Modelo", value: "" },
    { id: createSpecId(), key: "Garantía", value: "1 año" },
  ]
}

export function serializeSpecs(entries: SpecEntry[], subcategory?: string): string {
  const lines: string[] = []
  const cleanSub = subcategory?.trim()
  if (cleanSub) {
    lines.push(`Tipo: ${cleanSub}`)
  }

  for (const entry of entries) {
    const k = entry.key.trim()
    const v = entry.value.trim()
    if (!k && !v) continue
    if (cleanSub && k.toLowerCase() === "tipo" && v === cleanSub) continue
    lines.push(k && v ? `${k}: ${v}` : k || v)
  }

  return lines.join("\n")
}

export function parseSpecs(raw: string | null | undefined): {
  subcategory: string
  entries: SpecEntry[]
} {
  if (!raw || !raw.trim()) {
    return { subcategory: "", entries: [] }
  }

  // Soporta formato multilínea ("Clave: Valor") y formato clásico separado por "·"
  const rawLines = raw.includes("\n")
    ? raw.split(/\r?\n/)
    : raw.split("·")

  let subcategory = ""
  const entries: SpecEntry[] = []

  for (const segment of rawLines) {
    const line = segment.trim()
    if (!line) continue
    const colonIndex = line.indexOf(":")
    if (colonIndex > 0) {
      const key = line.slice(0, colonIndex).trim()
      const value = line.slice(colonIndex + 1).trim()
      if (key.toLowerCase() === "tipo" && !subcategory) {
        subcategory = value
        continue
      }
      entries.push({ id: createSpecId(), key, value })
    } else {
      entries.push({ id: createSpecId(), key: "Característica", value: line })
    }
  }

  return { subcategory, entries }
}

const SKIP_TITLE_SPEC_KEYS = new Set(["garantía", "garantia", "rawcategoria", "tipo", "marca", "sku"])

export function buildFullTitleWithSpecs(baseTitle: string, entries: SpecEntry[], sku?: string | null): string {
  const cleanBase = baseTitle.trim()
  const cleanSku = sku?.trim().toLowerCase()
  const extras = entries
    .filter(e => e.value.trim() && !SKIP_TITLE_SPEC_KEYS.has(e.key.trim().toLowerCase()))
    .map(e => e.value.trim())
    .filter(val => {
      const lowerVal = val.toLowerCase()
      if (cleanSku && lowerVal === cleanSku) return false
      return !cleanBase.toLowerCase().includes(lowerVal)
    })

  if (!extras.length) return cleanBase
  return cleanBase ? `${cleanBase} | ${extras.join(" | ")}` : extras.join(" | ")
}

export function buildCardDisplayTitle(
  name: string | null | undefined,
  rawSpecs: string | null | undefined,
  sku?: string | null,
): {
  displayTitle: string
  subcategory: string
} {
  const cleanName = name?.trim() || "Producto sin nombre"
  const { subcategory, entries } = parseSpecs(rawSpecs)
  return {
    displayTitle: buildFullTitleWithSpecs(cleanName, entries, sku),
    subcategory,
  }
}
