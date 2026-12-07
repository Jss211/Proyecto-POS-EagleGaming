// VENT-23 · SHA-256 de un JSON de evidencia de VENT-21 o de un volcado de pg_dump.
//
// Uso: node sha256-evidencia.mjs EVIDENCIA.json
//      node sha256-evidencia.mjs --volcado ARCHIVO.dump
//
// Imprime por la salida estándar solo el SHA-256 de los bytes exactos del archivo, para registrarlo al
// guardarlo y pasarlo después con --sha256 (JSON) o --sha256-dump (volcado) a las herramientas de
// restauración y reversa. Antes comprueba que el JSON procede de evidencia-catalogo-original.sql, o que el
// volcado está en formato custom de pg_dump (firma PGDMP). Lee por bloques y no modifica nada.
import { createHash } from "node:crypto"
import { closeSync, openSync, readSync } from "node:fs"

const dumpMode = process.argv[2] === "--volcado"
const file = dumpMode ? process.argv[3] : process.argv[2]
if (!file) {
  console.error("Uso: node sha256-evidencia.mjs EVIDENCIA.json | --volcado ARCHIVO.dump")
  process.exit(2)
}

const hasher = createHash("sha256")
const parts = []
let size = 0
const handle = openSync(file, "r")
try {
  const chunk = Buffer.alloc(1 << 20)
  for (let read; (read = readSync(handle, chunk, 0, chunk.length, null)) > 0;) {
    const piece = chunk.subarray(0, read)
    hasher.update(piece)
    if (!dumpMode || size === 0) parts.push(Buffer.from(piece))
    size += read
  }
} finally {
  closeSync(handle)
}
const head = Buffer.concat(parts)

if (dumpMode) {
  if (head.subarray(0, 5).toString("latin1") !== "PGDMP") {
    console.error("El archivo no es un volcado en formato custom de pg_dump (falta la firma PGDMP)")
    process.exit(3)
  }
  console.log(hasher.digest("hex"))
  console.error(`${file} · volcado pg_dump formato custom · ${size} bytes`)
} else {
  const bom = String.fromCharCode(0xfeff)
  let text = head.toString("utf8")
  if (text.startsWith(bom)) text = text.slice(1)
  let evidence
  try {
    evidence = JSON.parse(text.trim())
  } catch (error) {
    console.error(`No es un JSON válido: ${error.message}`)
    process.exit(3)
  }
  if (!String(evidence?.meta?.consulta ?? "").startsWith("VENT-21 evidencia-catalogo-original")) {
    console.error("El JSON no procede de evidencia-catalogo-original.sql (falta meta.consulta)")
    process.exit(3)
  }
  console.log(hasher.digest("hex"))
  console.error(`${file} · ${evidence.meta.consulta} · ${evidence.meta.fecha} · ${size} bytes`)
}
