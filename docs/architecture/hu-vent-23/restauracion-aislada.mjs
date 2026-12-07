// VENT-23 · Restauración aislada comprobada. SOLO LOCAL.
//
// Uso:
//   node restauracion-aislada.mjs --bin "C:/Program Files/PostgreSQL/17/bin" --dump ARCHIVO.dump
//        --sha256-dump HASH --evidencia EVIDENCIA.json --sha256 HASH --trabajo DIRECTORIO_FUERA_DEL_REPO
//        [--conteos CONTEOS.json] [--informe ARCHIVO.txt] [--conservar]
//
// --dump      volcado en formato custom (pg_dump -Fc) del destino.
// --sha256-dump obligatorio: SHA-256 de los bytes del volcado, registrado al crearlo
//             (sha256-evidencia.mjs --volcado). Si no coincide, el script termina antes de crear el clúster.
// --evidencia jsonb devuelto por hu-vent-21/evidencia-catalogo-original.sql en el MISMO destino.
// --sha256    obligatorio: SHA-256 de los bytes del JSON (sha256-evidencia.mjs). Si no coincide, el script
//             termina antes de crear el clúster: roles y membresías se recrean desde ese JSON.
// --trabajo   directorio fuera del repositorio donde se crea y elimina el clúster temporal.
// --conteos   opcional: {"esquema.tabla": filas} esperado para comparar con lo restaurado.
// --informe   opcional: archivo, fuera del repositorio, con la lista completa de diferencias agrupada por
//             sección. Por defecto, diferencias-restauracion-FECHA.txt junto al JSON de evidencia.
//
// Pasos: crea un clúster temporal en 127.0.0.1 con el superusuario de arranque del destino;
// recrea roles, atributos, configuración y membresías desde la evidencia (pg_dump no incluye objetos
// globales); fija propietario y ACL de la base; crea un stub mínimo de auth si el destino lo tiene y el
// volcado no; restaura; reaplica ACL por defecto ausentes; ejecuta la misma consulta de evidencia con la
// ruta de búsqueda del usuario del destino y compara sección por sección; cuenta filas; detiene y elimina
// el clúster. La comparación ignora los prefijos public. y product_registration_private. y las comillas de
// rolconfig, y solo cuenta como diferencia lo que el volcado cubre: sus esquemas, los roles y membresías
// recreados y las ACL por defecto globales o de esos esquemas. Lo demás (esquemas de plataforma como
// storage o realtime, sus políticas y ACL) se registra como fuera del alcance del volcado.
// No se conecta a ningún servidor remoto: solo usa el clúster que crea. No necesita contraseñas.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { closeSync, mkdtempSync, openSync, readFileSync, readSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:net"
import { dirname, isAbsolute, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repo = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../.."))
const evidenceSql = readFileSync(join(repo, "docs/architecture/hu-vent-21/evidencia-catalogo-original.sql"), "utf8")
const option = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined }
const [binDir, dumpFile, evidenceFile, workRoot] = ["bin", "dump", "evidencia", "trabajo"].map(option)
assert.ok(binDir && dumpFile && evidenceFile && workRoot, "Faltan --bin, --dump, --evidencia o --trabajo")
const insideRepo = path => { const r = relative(repo, realpathSync(path)); return r === "" || (!r.startsWith("..") && !isAbsolute(r)) }
assert.ok(!insideRepo(workRoot), "--trabajo debe estar fuera del repositorio")
assert.ok(!insideRepo(dumpFile), "El volcado debe estar fuera del repositorio")
// Integridad del JSON antes de crear nada.
const expectedHash = String(option("sha256") ?? "").toLowerCase()
if (!/^[0-9a-f]{64}$/.test(expectedHash)) {
  console.error("Falta --sha256 con el SHA-256 del JSON de evidencia (obtenerlo con sha256-evidencia.mjs)")
  process.exit(2)
}
const evidenceBytes = readFileSync(evidenceFile)
const evidenceHash = createHash("sha256").update(evidenceBytes).digest("hex")
if (evidenceHash !== expectedHash) {
  console.error(`El SHA-256 del JSON no coincide. Esperado ${expectedHash}, calculado ${evidenceHash}. No se crea el clúster.`)
  process.exit(3)
}
console.log(`SHA-256 del JSON verificado: ${evidenceHash}`)
// Integridad del volcado antes de crear nada. Se lee por bloques: el volcado puede ser grande.
const expectedDumpHash = String(option("sha256-dump") ?? "").toLowerCase()
if (!/^[0-9a-f]{64}$/.test(expectedDumpHash)) {
  console.error("Falta --sha256-dump con el SHA-256 del volcado (obtenerlo con sha256-evidencia.mjs --volcado)")
  process.exit(2)
}
const dumpHasher = createHash("sha256")
const dumpHandle = openSync(dumpFile, "r")
const chunk = Buffer.alloc(1 << 20)
let dumpSignature = ""
try {
  for (let read; (read = readSync(dumpHandle, chunk, 0, chunk.length, null)) > 0;) {
    if (!dumpSignature) dumpSignature = chunk.subarray(0, 5).toString("latin1")
    dumpHasher.update(chunk.subarray(0, read))
  }
} finally {
  closeSync(dumpHandle)
}
const dumpHash = dumpHasher.digest("hex")
if (dumpHash !== expectedDumpHash) {
  console.error(`El SHA-256 del volcado no coincide. Esperado ${expectedDumpHash}, calculado ${dumpHash}. No se crea el clúster.`)
  process.exit(3)
}
if (dumpSignature !== "PGDMP") {
  console.error("El volcado no está en formato custom de pg_dump (falta la firma PGDMP). No se crea el clúster.")
  process.exit(3)
}
console.log(`SHA-256 del volcado verificado: ${dumpHash}`)
const expected = JSON.parse(evidenceBytes.toString("utf8").replace(/^\uFEFF/, "").trim())
const expectedCounts = option("conteos") ? JSON.parse(readFileSync(option("conteos"), "utf8")) : undefined
const exe = name => join(resolve(binDir), name + (process.platform === "win32" ? ".exe" : ""))
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^PG/i.test(name)))
const ident = name => `"${String(name).replaceAll('"', '""')}"`
const literal = value => `'${String(value).replaceAll("'", "''")}'`
const warnings = []
// Un parámetro con lista (search_path, session_preload_libraries) se repone como lista, tal como lo guarda
// pg_roles; entre comillas simples quedaría como un único elemento. Solo con caracteres seguros.
const settingValue = value => (/[,"]/.test(value) && /^[\w\s"$\\,.:\/-]+$/.test(value) ? value : literal(value))

// El superusuario de arranque del destino es el otorgante de las membresías predefinidas de pg_monitor.
const bootstrap = expected.membresias.find(m => m.miembro === "pg_monitor")?.otorgante ?? "vent23_restauracion"
const port = await new Promise((done, fail) => {
  const server = createServer().once("error", fail)
  server.listen(0, "127.0.0.1", () => { const p = server.address().port; server.close(() => done(p)) })
})
const work = mkdtempSync(join(resolve(workRoot), "restauracion-"))
const cluster = join(work, "datos")
const run = (name, args, input) => {
  const result = spawnSync(exe(name), args, { env, input, encoding: "utf8", windowsHide: true, timeout: 300000 })
  assert.ifError(result.error)
  return result
}
// pg_ctl deja al servidor con los descriptores heredados: sin stdio "ignore", spawnSync esperaría a que se cerraran.
const control = args => {
  const result = spawnSync(exe("pg_ctl"), args, { env, stdio: "ignore", windowsHide: true, timeout: 120000 })
  assert.ifError(result.error)
  return result.status
}
const psql = (sql, { tolerate = false } = {}) => {
  const result = run("psql", ["-X", "-qAt", "-h", "127.0.0.1", "-p", String(port), "-U", bootstrap,
    "-d", expected.meta.base, "-v", "ON_ERROR_STOP=1"], sql)
  if (result.status !== 0) {
    if (!tolerate) throw new Error(result.stderr)
    warnings.push(result.stderr.trim())
  }
  return result.stdout.trim()
}

let started = false
let exitCode = 1
try {
  const init = run("initdb", ["-D", cluster, "-U", bootstrap, "--no-locale", "-E", "UTF8", "-A", "trust"])
  assert.equal(init.status, 0, init.stderr)
  started = true
  assert.equal(control(["-D", cluster, "-l", join(work, "postgres.log"), "-w", "-o", `-h 127.0.0.1 -p ${port}`, "start"]), 0,
    "No se inició el clúster temporal")
  if (expected.meta.base !== "postgres") psql(`CREATE DATABASE ${ident(expected.meta.base)}`)
  console.log(`Clúster temporal 127.0.0.1:${port} · ${psql("SELECT version()")}`)
  console.log(`Destino de la evidencia: ${expected.meta.version}`)

  // 1. Roles y atributos (sin contraseñas). Los roles predefinidos pg_* ya existen.
  const flag = (on, word) => (on ? word : `NO${word}`)
  for (const role of expected.roles) {
    const attributes = [flag(role.rolsuper, "SUPERUSER"), flag(role.rolinherit, "INHERIT"),
      flag(role.rolcreaterole, "CREATEROLE"), flag(role.rolcreatedb, "CREATEDB"), flag(role.rolcanlogin, "LOGIN"),
      flag(role.rolreplication, "REPLICATION"), flag(role.rolbypassrls, "BYPASSRLS"),
      `CONNECTION LIMIT ${Number(role.rolconnlimit)}`].join(" ")
    const exists = psql(`SELECT 1 FROM pg_roles WHERE rolname = ${literal(role.rolname)}`) === "1"
    psql(`${exists ? "ALTER" : "CREATE"} ROLE ${ident(role.rolname)} WITH ${attributes}`, { tolerate: exists })
    for (const setting of role.rolconfig ?? []) {
      const at = setting.indexOf("=")
      psql(`ALTER ROLE ${ident(role.rolname)} SET ${ident(setting.slice(0, at))} = ${settingValue(setting.slice(at + 1))}`,
        { tolerate: true })
    }
  }

  // 2. Membresías con sus opciones y otorgante. Se reintenta por orden de dependencias de ADMIN.
  const versionNum = Number(psql("SHOW server_version_num"))
  let pending = expected.membresias.filter(m => !(m.rol.startsWith("pg_") && m.miembro.startsWith("pg_")))
  for (let pass = 0; pending.length && pass < 10; pass++) {
    pending = pending.filter(m => {
      const options = [`ADMIN ${m.admin_option ? "TRUE" : "FALSE"}`]
      if (versionNum >= 160000 && m.inherit_option !== undefined) options.push(`INHERIT ${m.inherit_option ? "TRUE" : "FALSE"}`)
      if (versionNum >= 160000 && m.set_option !== undefined) options.push(`SET ${m.set_option ? "TRUE" : "FALSE"}`)
      const result = run("psql", ["-X", "-qAt", "-h", "127.0.0.1", "-p", String(port), "-U", bootstrap, "-d",
        expected.meta.base, "-v", "ON_ERROR_STOP=1"],
        `GRANT ${ident(m.rol)} TO ${ident(m.miembro)} WITH ${options.join(", ")} GRANTED BY ${ident(m.otorgante)}`)
      return result.status !== 0
    })
  }
  for (const m of pending) warnings.push(`Membresía no recreada: ${m.rol} -> ${m.miembro} (otorgante ${m.otorgante})`)

  // 3. Propietario y ACL de la base.
  if (expected.meta.propietario_base) {
    psql(`ALTER DATABASE ${ident(expected.meta.base)} OWNER TO ${ident(expected.meta.propietario_base)}`)
  }
  for (const acl of expected.meta.acl_base ?? []) {
    const grantee = acl.beneficiario === "PUBLIC" ? "PUBLIC" : ident(acl.beneficiario)
    psql(`SET ROLE ${ident(acl.otorgante)}; GRANT ${acl.privilegio} ON DATABASE ${ident(expected.meta.base)} TO ${grantee}` +
      `${acl.con_grant_option ? " WITH GRANT OPTION" : ""}`, { tolerate: true })
  }

  // 4. Stub mínimo de auth: Supabase lo gestiona fuera del volcado y las políticas dependen de auth.uid().
  const dumpList = run("pg_restore", ["--list", dumpFile])
  assert.equal(dumpList.status, 0, dumpList.stderr)
  const dumpHasAuth = /\bSCHEMA - auth\b/.test(dumpList.stdout)
  // Esquemas que cubre el volcado (public siempre): delimitan qué se reaplica y qué se compara.
  const covered = new Set(["public", ...[...dumpList.stdout.matchAll(/\bSCHEMA - (\S+)/g)].map(m => m[1])])
  if (expected.esquemas.some(s => s.esquema === "auth") && !dumpHasAuth) {
    psql(`CREATE SCHEMA IF NOT EXISTS auth;
      CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
        AS $$ SELECT (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
      CREATE OR REPLACE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE
        AS $$ SELECT nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role' $$;
      CREATE OR REPLACE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE
        AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
      CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text,
        raw_user_meta_data jsonb NOT NULL DEFAULT '{}');`)
    console.log("Stub de auth creado (uid, role, jwt, users). Sus objetos no forman parte de la comparación.")
  }

  // 5. Restauración. Los errores se informan y hacen fallar la comprobación.
  const restore = run("pg_restore", ["-h", "127.0.0.1", "-p", String(port), "-U", bootstrap, "-d", expected.meta.base,
    "--no-password", dumpFile])
  // pg_dump --schema=public emite CREATE SCHEMA public, que ya existe en una base nueva: error esperado.
  const benign = /schema "public" already exists|el esquema «public» ya existe/
  const errorLines = restore.stderr.split(/\r?\n/).filter(line => /error:/i.test(line))
  const restoreErrors = errorLines.filter(line => !benign.test(line))
  console.log(`pg_restore: estado ${restore.status}, errores ${restoreErrors.length}, esperados ${errorLines.length - restoreErrors.length}`)
  errorLines.slice(0, 20).forEach(line => console.log(`  ${benign.test(line) ? "(esperado) " : ""}${line}`))

  // 6. Evidencia restaurada, con la identidad del destino.
  // Misma ruta de búsqueda que la sesión del destino (la del rol del usuario de la evidencia), porque de ella
  // depende cómo se imprimen nombres y expresiones.
  const userPath = (expected.roles.find(r => r.rolname === expected.meta.usuario)?.rolconfig ?? [])
    .find(s => s.startsWith("search_path="))?.slice("search_path=".length)
  const pathSql = userPath ? `SET search_path TO ${settingValue(userPath)};\n` : ""
  const evidence = () => JSON.parse(psql(`${pathSql}SET ROLE ${ident(expected.meta.usuario)};\n${evidenceSql}`))
  let actual = evidence()

  // 7. ACL por defecto: pg_dump con --schema no incluye las globales. Se reaplican tras la restauración
  //    para que no alteren los objetos restaurados.
  const key = a => `${a.rol}|${a.esquema ?? ""}|${a.tipo_objeto}`
  const groups = list => list.reduce((map, a) => map.set(key(a), [...(map.get(key(a)) ?? []), JSON.stringify(a)]), new Map())
  const wanted = groups(expected.acl_por_defecto)
  const present = groups(actual.acl_por_defecto)
  const kinds = { r: "TABLES", S: "SEQUENCES", f: "FUNCTIONS", T: "TYPES", n: "SCHEMAS" }
  for (const [group, entries] of wanted) {
    if (JSON.stringify([...(present.get(group) ?? [])].sort()) === JSON.stringify([...entries].sort())) continue
    const [role, schema, type] = group.split("|")
    if (schema && !covered.has(schema)) continue // esquema de plataforma fuera del volcado: no existe aquí
    const scope = `ALTER DEFAULT PRIVILEGES FOR ROLE ${ident(role)}${schema ? ` IN SCHEMA ${ident(schema)}` : ""}`
    const statements = schema ? [] : [`${scope} REVOKE ALL ON ${kinds[type]} FROM PUBLIC, ${ident(role)}`]
    for (const a of entries.map(e => JSON.parse(e))) {
      const grantee = a.beneficiario === "PUBLIC" ? "PUBLIC" : ident(a.beneficiario)
      statements.push(`${scope} GRANT ${a.privilegio} ON ${kinds[type]} TO ${grantee}${a.con_grant_option ? " WITH GRANT OPTION" : ""}`)
    }
    psql(statements.join(";\n"), { tolerate: true })
    console.log(`ACL por defecto reaplicada: ${group}`)
  }

  // 7b. Publicaciones: el volcado se toma con --no-publications (supabase_realtime la gestiona Supabase).
  //     Se recrea la pertenencia de Ventas, Líneas y Caja que registra la evidencia.
  for (const { publicacion, tabla } of expected.publicaciones ?? []) {
    if (psql(`SELECT 1 FROM pg_publication WHERE pubname = ${literal(publicacion)}`) !== "1") {
      psql(`CREATE PUBLICATION ${ident(publicacion)}`)
    }
    if (psql(`SELECT 1 FROM pg_publication_tables WHERE pubname = ${literal(publicacion)}
              AND schemaname || '.' || tablename = ${literal(tabla)}`) !== "1") {
      psql(`ALTER PUBLICATION ${ident(publicacion)} ADD TABLE ${tabla}`)
      console.log(`Publicación recreada: ${publicacion} · ${tabla}`)
    }
  }
  actual = evidence()

  // 8. Comparación sección por sección, limitada a lo que cubre el volcado.
  //    Normalización: los prefijos public. y product_registration_private. dependen de la ruta de búsqueda
  //    de cada sesión, y las comillas de rolconfig de cómo se escribió la lista; ninguno es una diferencia real.
  //    Las listas sin orden con significado (ACL, roles, ejecutores) se ordenan: la evidencia las ordena por
  //    nombre y ese orden depende de la collation de cada clúster. Las columnas de una FK conservan su orden.
  const unordered = new Set(["acl", "acl_base", "acl_tabla", "acl_columnas", "roles", "ejecutores",
    "ejecutores_no_superusuario", "alcanzado_por", "tablas_origen", "reglas", "firmas", "privilegios"])
  const strip = value => typeof value === "string"
    ? value.replace(/(^|[^\w".])(?:public|product_registration_private)\.(?=["\w])/g, "$1")
    : Array.isArray(value) ? value.map(strip)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).map(([k, v]) =>
        [k, k === "rolconfig" && Array.isArray(v) ? normalizeConfig(v)
          : unordered.has(k) && Array.isArray(v) ? strip(v).map(x => JSON.stringify(x)).sort().map(x => JSON.parse(x))
          : strip(v)]))
    : value
  const normalizeConfig = list => list.map(s => {
    const at = s.indexOf("=")
    return `${s.slice(0, at)}=${s.slice(at + 1).replace(/["\\]/g, "").replace(/\s*,\s*/g, ",").trim()}`
  }).sort()
  // Alcance: esquemas incluidos en el volcado (public siempre), roles y membresías recreados desde la
  // evidencia, y ACL por defecto globales o de esos esquemas. El resto se registra como fuera del alcance.
  const schemaOf = name => { const m = String(name).match(/^"?([^".]+)"?\./); return m ? m[1] : "public" }
  const inScope = (section, item) => {
    if (!item || typeof item !== "object") return true
    if (section === "membresias") return !(item.rol?.startsWith("pg_") && item.miembro?.startsWith("pg_"))
    if (section === "esquemas") return covered.has(item.esquema)
    if (section === "acl_por_defecto") return item.esquema === null || covered.has(item.esquema)
    const name = item.relacion ?? item.tabla ?? item.vista ?? item.firma
    return name === undefined || covered.has(schemaOf(name))
  }
  const show = value => (typeof value === "string" ? value : JSON.stringify(value))
  const bySection = new Map()
  const note = (section, kind, value) => {
    const entry = bySection.get(section) ?? { destino: [], restauracion: [], distinto: [], fuera: [] }
    entry[kind].push(show(value))
    bySection.set(section, entry)
  }
  for (const k of ["base", "usuario", "propietario_base", "acl_base"]) {
    const a = JSON.stringify(strip({ [k]: expected.meta[k] })); const b = JSON.stringify(strip({ [k]: actual.meta[k] }))
    if (a !== b) note(`meta.${k}`, "distinto", `destino ${a} | restauración ${b}`)
  }
  for (const section of new Set([...Object.keys(expected), ...Object.keys(actual)].filter(k => k !== "meta"))) {
    const a = expected[section]; const b = actual[section]
    if (Array.isArray(a) && Array.isArray(b)) {
      a.filter(x => !inScope(section, x)).forEach(x => note(section, "fuera", { origen: "destino", ...x }))
      b.filter(x => !inScope(section, x)).forEach(x => note(section, "fuera", { origen: "restauración", ...x }))
      const sa = a.filter(x => inScope(section, x)).map(x => JSON.stringify(strip(x)))
      const sb = b.filter(x => inScope(section, x)).map(x => JSON.stringify(strip(x)))
      sa.filter(x => !sb.includes(x)).forEach(x => note(section, "destino", x))
      sb.filter(x => !sa.includes(x)).forEach(x => note(section, "restauracion", x))
    } else if (JSON.stringify(strip(a)) !== JSON.stringify(strip(b))) {
      note(section, "distinto", `destino ${JSON.stringify(strip(a))} | restauración ${JSON.stringify(strip(b))}`)
    }
  }
  const realCount = e => e.destino.length + e.restauracion.length + e.distinto.length
  const differences = [...bySection.values()].reduce((n, e) => n + realCount(e), 0)
  const outside = [...bySection.values()].reduce((n, e) => n + e.fuera.length, 0)
  console.log(`Comparación de evidencia: ${differences} diferencias en el alcance del volcado · ${outside} elementos fuera del alcance`)
  console.log(`  Alcance: esquemas ${[...covered].join(", ")}; roles, membresías y ACL por defecto globales recreados desde la evidencia`)
  for (const [section, e] of [...bySection].sort()) {
    console.log(`  · ${section.padEnd(26)} diferencias ${String(realCount(e)).padStart(4)} ` +
      `(solo destino ${e.destino.length}, solo restauración ${e.restauracion.length}, distintos ${e.distinto.length}) · fuera del alcance ${e.fuera.length}`)
  }
  // Lista completa en un archivo fuera del repositorio (por defecto, junto al JSON de evidencia).
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..*$/, "").replace("T", "-")
  const reportFile = resolve(option("informe") ?? join(dirname(resolve(evidenceFile)), `diferencias-restauracion-${stamp}.txt`))
  assert.ok(!insideRepo(dirname(reportFile)), "--informe debe quedar fuera del repositorio")
  const report = [`Restauración aislada · ${new Date().toISOString()}`,
    `Evidencia ${evidenceFile} · SHA-256 ${evidenceHash}`, `Volcado ${dumpFile} · SHA-256 ${dumpHash}`,
    `Destino ${expected.meta.version}`, `Alcance del volcado: esquemas ${[...covered].join(", ")}`,
    `Diferencias en el alcance: ${differences} · fuera del alcance: ${outside}`, ""]
  for (const [section, e] of [...bySection].sort()) {
    report.push(`=== ${section} · diferencias ${realCount(e)} · fuera del alcance ${e.fuera.length}`)
    e.distinto.forEach(x => report.push(`  distinto            ${x}`))
    e.destino.forEach(x => report.push(`  solo en el destino  ${x}`))
    e.restauracion.forEach(x => report.push(`  solo en restaurado  ${x}`))
    e.fuera.forEach(x => report.push(`  fuera del alcance   ${x}`))
    report.push("")
  }
  writeFileSync(reportFile, report.join("\n"))
  console.log(`Lista completa: ${reportFile}`)

  // 9. Conteos de filas de las tablas restauradas (excluye el stub de auth).
  const counts = JSON.parse(psql(`SELECT coalesce(jsonb_object_agg(n.nspname || '.' || c.relname,
      (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint
      ORDER BY n.nspname, c.relname), '{}')
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p') AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname NOT IN ('information_schema', 'auth')`))
  console.log(`Conteos restaurados: ${JSON.stringify(counts)}`)
  let countMismatches = 0
  if (expectedCounts) {
    for (const table of new Set([...Object.keys(expectedCounts), ...Object.keys(counts)])) {
      if (Number(expectedCounts[table]) !== Number(counts[table])) {
        countMismatches++
        console.log(`  · conteo distinto ${table}: esperado ${expectedCounts[table]}, restaurado ${counts[table]}`)
      }
    }
    console.log(`Comparación de conteos: ${countMismatches} diferencias`)
  }
  warnings.forEach(w => console.log(`Aviso: ${w}`))
  exitCode = restoreErrors.length === 0 && differences === 0 && countMismatches === 0 ? 0 : 1
  console.log(exitCode === 0 ? "RESTAURACION COMPROBADA" : "RESTAURACION CON DIFERENCIAS PENDIENTES DE REVISION")
} finally {
  if (started) control(["-D", cluster, "-m", "fast", "-w", "stop"])
  if (process.argv.includes("--conservar")) console.log(`Clúster conservado en ${work}`)
  else { rmSync(work, { recursive: true, force: true }); console.log(`Clúster temporal eliminado: ${work}`) }
}
process.exit(exitCode)
