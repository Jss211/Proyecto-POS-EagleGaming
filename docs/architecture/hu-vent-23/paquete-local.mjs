import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { mkdir, readFile, realpath, writeFile } from "node:fs/promises"
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path"
import { fileURLToPath } from "node:url"

const directory = dirname(fileURLToPath(import.meta.url))
const root = await realpath(resolve(directory, "../../.."))
const architecture = "docs/architecture"
const lockFile = `${architecture}/hu-vent-23/huellas-paquete.json`

// Lista cerrada. Los DDL de fixtures nunca forman parte del orden de instalación.
const groups = {
  instalacion: [
    "hu-vent-23/contencion-servicio.sql",
    "hu-vent-02/instalacion-ventas.sql",
    "hu-vent-05/instalacion-caja.sql",
    "hu-vent-09/instalacion-historial.sql",
    "hu-vent-10/instalacion-indicadores.sql",
    "hu-vent-17/compatibilidad-kardex-gtin.sql",
    // Prerrequisito de VENT-18 en el original: authenticator alcanza service_role.
    "hu-vent-23/contencion-borrado-servicio.sql",
    "hu-vent-18/proteccion-historial.sql",
    "hu-vent-19/permiso-gtin-estado.sql",
    "hu-vent-20/permiso-gtin-edicion.sql",
    // Prerrequisito del SELECT del editor en el original: service_role ejecuta update_product.
    "hu-vent-23/contencion-edicion-servicio.sql",
    "hu-vent-23/permiso-select-editor.sql",
  ],
  autorizacion_separada: [
    "hu-vent-05/activar-escrituras-caja.sql",
    "hu-vent-21/revocar-anon-delete-product.sql", "hu-vent-21/revocar-anon-delete-product-reversa.sql",
    "hu-vent-18/proteccion-historial-reversa.sql", "hu-vent-23/contencion-borrado-servicio-reversa.sql",
    "hu-vent-23/reversa-caja-historial.sql",
    "hu-vent-23/reversa-permisos-productos.sql", "hu-vent-23/contencion-edicion-servicio-reversa.sql",
  ],
  diagnostico: [
    "hu-vent-02/diagnostico-permisos.sql", "hu-vent-02/dependencias-rutinas.sql",
    "hu-vent-15/diagnostico-esquema.sql", "hu-vent-15/diagnostico-acceso.sql",
    "hu-vent-18/diagnostico.sql", "hu-vent-19/diagnostico.sql", "hu-vent-20/diagnostico.sql",
    "hu-vent-21/precondiciones-cierre.sql", "hu-vent-22/bloque-a-funciones.sql",
    "hu-vent-22/bloque-b-editor.sql", "hu-vent-22/bloque-c-integridad.sql",
    "hu-vent-22/bloque-d-ventas-caja.sql", "hu-vent-23/diagnostico-update-product.sql",
    "hu-vent-23/verificacion-permisos-productos.sql",
  ],
  datos_con_permiso_expreso: [
    "hu-vent-23/diagnostico-turnos-duplicados-pendiente.sql",
    "hu-vent-23/diagnostico-huerfanos-pendiente.sql",
    // Catálogo completo y, desde la v2, el número de filas de Ventas, Líneas y Caja.
    "hu-vent-21/evidencia-catalogo-original.sql",
  ],
  // Se ejecutan en local contra un JSON de evidencia verificado por SHA-256; nunca contra el destino.
  herramientas: [
    "hu-vent-23/restauracion-aislada.mjs", "hu-vent-23/reversa-desde-evidencia.mjs",
    "hu-vent-23/sha256-evidencia.mjs",
  ],
  solo_ensayo: [
    "hu-vent-02/pruebas/base-prisma.sql", "hu-vent-02/pruebas/esquema-sintetico.sql",
    "hu-vent-02/pruebas/confirmacion-transaccional.mjs",
    "hu-prod-02/migracion.sql", "hu-prod-02/edicion-productos.sql", "hu-prod-02/estado-productos.sql",
    "hu-prod-03/eliminar-producto.sql", "hu-prod-03/productos-imagen-y-campos.sql",
    "hu-inv-01/entradas.sql",
    "hu-vent-07/ensayo-piloto.mjs", "hu-vent-09/ensayo-historial.mjs", "hu-vent-10/ensayo-indicadores.mjs",
    "hu-vent-18/ensayo-historial.mjs", "hu-vent-19/ensayo-gtin.mjs", "hu-vent-20/ensayo-edicion.mjs",
    "hu-vent-23/ensayo-cierre.mjs", "hu-vent-23/ensayo-select-editor.mjs",
    "hu-vent-21/fixture-estado-original.sql",
  ],
  documentacion: [
    "hu-vent-23/paquete-local.mjs", "hu-vent-23/paquete-instalacion.md", "hu-vent-23/guion-ventana-hoy.md",
    "hu-vent-23/manifiesto-destino.md", "hu-vent-23/revision-consumidores.md",
    "hu-vent-21/informe-auditoria.md", "hu-vent-22/guia-sql-editor.md",
  ],
}

const files = Object.entries(groups).flatMap(([category, paths]) =>
  paths.map(path => ({ category, path: `${architecture}/${path}` })))
assert.equal(new Set(files.map(file => file.path)).size, files.length)

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex")
const dependencies = {
  validacion: { node: ">=20", postgres: "17.12", paquetesNpm: [] },
  destino: "PostgreSQL 17 con catálogo y procedencia temporal previamente aprobados",
  baseSintetica: "Prisma: backend/prisma/schema.prisma; DDL congelado para el arnés local",
}
const [command, target] = process.argv.slice(2)
if (!["--lock","--export","--verify"].includes(command) || (command === "--export") !== Boolean(target)) {
  throw new Error("Uso: node paquete-local.mjs --lock | --export DIRECTORIO_NUEVO | --verify")
}

const entries = await Promise.all(files.map(async file => {
  const filename = await realpath(join(root, file.path))
  const inside = relative(root, filename)
  assert.ok(!isAbsolute(inside) && inside !== ".." && !inside.startsWith(`..${sep}`), file.path)
  // Las tres órdenes comparan el mismo contenido UTF-8/LF, con independencia de core.autocrlf.
  const raw = await readFile(filename)
  const bytes = Buffer.from(raw.toString("utf8").replace(/\r\n/g, "\n"))
  return { ...file, bytes, hash: sha256(bytes) }
}))
const manifest = {
  version: 1,
  encoding: "UTF-8/LF",
  dependencies,
  files: entries.map(({ category, path, hash }) => ({ category, path, sha256: hash })),
}
const serialized = JSON.stringify(manifest, null, 2) + "\n"

if (command === "--lock") {
  await writeFile(join(root, lockFile), serialized)
} else {
  assert.deepEqual(manifest, JSON.parse(await readFile(join(root, lockFile), "utf8")),
    "Las huellas o dependencias difieren del manifiesto aprobado")
  if (command === "--export") {
    const destination = resolve(target)
    await mkdir(destination)
    for (const entry of entries) {
      const filename = join(destination, entry.path)
      await mkdir(dirname(filename), { recursive: true })
      await writeFile(filename, entry.bytes, { flag: "wx" })
    }
    await writeFile(join(destination, lockFile), serialized, { flag: "wx" })
  }
}
console.log(`OK · ${entries.length} archivos; SHA-256 manifiesto ${sha256(serialized)}`)
