// VENT-23 · Reversa del cierre de Ventas generada desde la evidencia de VENT-21.
//
// Uso: node reversa-desde-evidencia.mjs --evidencia EVIDENCIA.json --sha256 HASH --salida REVERSA.sql
//
// --sha256 es obligatorio: el SHA-256 de los bytes del JSON, registrado al guardarlo (sha256-evidencia.mjs).
// Si no coincide, el script termina sin generar nada: la reversa reproduce fielmente lo que diga el JSON.
//
// Genera un único script transaccional (BEGIN ... COMMIT), para revisar y ejecutar como el usuario de la
// evidencia (postgres en el SQL Editor), que devuelve Ventas, Líneas y Caja al estado de la evidencia:
//   1. Se detiene si confirm_sale ya escribió datos: solicitudes en sales_private.requests o Kardex con
//      saleItemId. En ese caso la reversa perdería recibos y requiere otra decisión.
//   2. Elimina los objetos del instalador de Ventas: confirm_sale, privilegios y políticas de
//      eagle_sale_writer (DROP OWNED), el rol, el esquema sales_private y la columna saleItemId.
//   3. Restaura políticas y ACL de tabla y de columna de las tres tablas tal como figuran en la
//      evidencia. Deshace también la contención de service_role y PUBLIC.
//   4. Restaura la pertenencia de esas tablas a las publicaciones de la evidencia.
//   5. Comprueba dentro de la transacción que ACL, políticas y publicaciones coinciden con la evidencia.
// No se conecta a ninguna base de datos. Escribe solo el archivo --salida, que debe quedar fuera del repo.
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync, realpathSync, writeFileSync } from "node:fs"
import { dirname, isAbsolute, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const repo = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), "../../.."))
const option = name => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined }
const [evidenceFile, output] = ["evidencia", "salida"].map(option)
assert.ok(evidenceFile && output, "Faltan --evidencia o --salida")
const target = relative(repo, resolve(realpathSync(dirname(resolve(output))), "x"))
assert.ok(target.startsWith("..") || isAbsolute(target), "--salida debe quedar fuera del repositorio")

// Integridad del JSON antes de cualquier otra acción.
const expectedHash = String(option("sha256") ?? "").toLowerCase()
if (!/^[0-9a-f]{64}$/.test(expectedHash)) {
  console.error("Falta --sha256 con el SHA-256 del JSON de evidencia (obtenerlo con sha256-evidencia.mjs)")
  process.exit(2)
}
const evidenceBytes = readFileSync(evidenceFile)
const actualHash = createHash("sha256").update(evidenceBytes).digest("hex")
if (actualHash !== expectedHash) {
  console.error(`El SHA-256 del JSON no coincide. Esperado ${expectedHash}, calculado ${actualHash}. No se genera la reversa.`)
  process.exit(3)
}
const evidence = JSON.parse(evidenceBytes.toString("utf8").replace(/^\uFEFF/, "").trim())
for (const section of ["meta", "politicas", "privilegios_ventas_caja", "publicaciones"]) {
  assert.ok(evidence[section], `La evidencia no tiene la sección ${section}`)
}
const ident = name => `"${String(name).replaceAll('"', '""')}"`
const literal = value => `'${String(value).replaceAll("'", "''")}'`
const role = name => (name === "PUBLIC" ? "PUBLIC" : name) // regrole::text ya viene citado cuando hace falta.
const tables = evidence.privilegios_ventas_caja.filter(t => t.existe)
const names = tables.map(t => t.relacion)
assert.ok(names.length > 0, "La evidencia no contiene Ventas, Líneas ni Caja")
const normalize = relation => (relation.includes(".") ? relation : `public.${relation}`)
const policies = evidence.politicas.filter(p => names.includes(normalize(p.relacion)))
const publications = evidence.publicaciones
const user = evidence.meta.usuario
const commands = { "*": "ALL", r: "SELECT", a: "INSERT", w: "UPDATE", d: "DELETE" }
const tableList = names.map(n => `${literal(n)}::regclass`).join(", ")

// Agrupar privilegios por otorgante, beneficiario y opción de concesión para emitir GRANT compactos.
const grants = []
for (const table of tables) {
  const groups = new Map()
  const add = (entry, column) => {
    if (!column && entry.beneficiario === table.propietario) return // privilegios implícitos del propietario
    const key = JSON.stringify([entry.otorgante, entry.beneficiario, entry.con_grant_option, column ?? null])
    groups.set(key, [...(groups.get(key) ?? []), entry.privilegio])
  }
  table.acl_tabla.forEach(e => add(e))
  table.acl_columnas.forEach(e => add(e, e.columna))
  for (const [key, privileges] of groups) {
    const [grantor, grantee, grantable, column] = JSON.parse(key)
    const list = [...new Set(privileges)].join(", ")
    const statement = `GRANT ${column ? `${list} (${ident(column)})` : list} ON TABLE ${table.relacion} TO ${role(grantee)}` +
      `${grantable ? " WITH GRANT OPTION" : ""};`
    grants.push(grantor === user ? statement : `SET LOCAL ROLE ${role(grantor)};\n${statement}\nRESET ROLE;`)
  }
}

const createPolicies = policies.map(p =>
  `CREATE POLICY ${ident(p.politica)} ON ${normalize(p.relacion)} AS ${p.permisiva ? "PERMISSIVE" : "RESTRICTIVE"}` +
  ` FOR ${commands[p.comando]} TO ${p.roles.map(role).join(", ")}` +
  `${p.using === null ? "" : ` USING (${p.using})`}${p.with_check === null ? "" : ` WITH CHECK (${p.with_check})`};`)

// Mismas expresiones y orden que evidencia-catalogo-original.sql para la comprobación final.
const expected = {
  tablas: tables.map(t => ({ relacion: t.relacion, acl_tabla: t.acl_tabla, acl_columnas: t.acl_columnas })),
  politicas: policies,
  publicaciones: publications,
}
const grantee = "CASE WHEN x.grantee = 0 THEN 'PUBLIC' ELSE x.grantee::regrole::text END"
const sql = `-- REVERSA DEL CIERRE DE VENTAS generada por hu-vent-23/reversa-desde-evidencia.mjs.
-- Evidencia: ${evidence.meta.consulta} · ${evidence.meta.fecha} · base ${evidence.meta.base} · usuario ${user}
-- SHA-256 del JSON verificado: ${actualHash}
-- ${String(evidence.meta.version).split(",")[0]}
-- Revisar antes de ejecutar. Ejecutar completo, en una sola sesión, como ${user}. Es una única transacción:
-- si cualquier comprobación falla, no queda ningún cambio.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL search_path = pg_catalog, public, pg_temp;

-- 1. Condiciones de detención.
DO $guardia$
BEGIN
  IF current_user <> ${literal(user)} THEN
    RAISE EXCEPTION 'Ejecutar como %', ${literal(user)};
  END IF;
  IF to_regclass('sales_private.requests') IS NOT NULL THEN
    IF EXISTS (SELECT FROM sales_private.requests) THEN
      RAISE EXCEPTION 'confirm_sale ya registró solicitudes: la reversa perdería recibos';
    END IF;
  END IF;
  IF EXISTS (SELECT FROM pg_attribute WHERE attrelid = 'public.inventory_movements'::regclass
             AND attname = 'saleItemId' AND NOT attisdropped) THEN
    IF EXISTS (SELECT FROM public.inventory_movements WHERE "saleItemId" IS NOT NULL) THEN
      RAISE EXCEPTION 'Kardex ya enlaza líneas de venta: la reversa perdería trazabilidad';
    END IF;
  END IF;
END;
$guardia$;

LOCK TABLE ${names.join(", ")} IN ACCESS EXCLUSIVE MODE;

-- 2. Objetos del instalador de Ventas.
DO $instalador$
BEGIN
  IF to_regrole('eagle_sale_writer') IS NOT NULL THEN
    GRANT eagle_sale_writer TO CURRENT_USER WITH INHERIT TRUE, SET TRUE;
    DROP OWNED BY eagle_sale_writer;
    REVOKE eagle_sale_writer FROM CURRENT_USER;
    DROP ROLE eagle_sale_writer;
  END IF;
END;
$instalador$;
DROP SCHEMA IF EXISTS sales_private CASCADE;
ALTER TABLE public.inventory_movements DROP COLUMN IF EXISTS "saleItemId";

-- 3. Políticas y ACL de tabla y columna: vaciar lo actual y reponer la evidencia.
DO $vaciar$
DECLARE r record;
BEGIN
  FOR r IN SELECT DISTINCT c.oid::regclass AS t, x.grantee FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) x
           WHERE c.oid IN (${tableList}) AND x.grantee <> c.relowner LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES ON TABLE %s FROM %s CASCADE', r.t,
                   CASE WHEN r.grantee = 0 THEN 'PUBLIC' ELSE r.grantee::regrole::text END);
  END LOOP;
  FOR r IN SELECT DISTINCT a.attrelid::regclass AS t, a.attname, x.grantee
           FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
           WHERE a.attrelid IN (${tableList}) AND a.attnum > 0 AND NOT a.attisdropped LOOP
    EXECUTE format('REVOKE ALL PRIVILEGES (%I) ON TABLE %s FROM %s CASCADE', r.attname, r.t,
                   CASE WHEN r.grantee = 0 THEN 'PUBLIC' ELSE r.grantee::regrole::text END);
  END LOOP;
  FOR r IN SELECT p.polname, p.polrelid::regclass AS t FROM pg_policy p WHERE p.polrelid IN (${tableList}) LOOP
    EXECUTE format('DROP POLICY %I ON %s', r.polname, r.t);
  END LOOP;
END;
$vaciar$;

${grants.join("\n")}

${createPolicies.join("\n")}

-- 4. Publicaciones de la evidencia para estas tablas.
DO $publicaciones$
DECLARE
  esperadas jsonb := ${literal(JSON.stringify(publications))}::jsonb;
  r record;
BEGIN
  FOR r IN SELECT e->>'publicacion' AS pub, e->>'tabla' AS tabla FROM jsonb_array_elements(esperadas) e LOOP
    IF NOT EXISTS (SELECT FROM pg_publication WHERE pubname = r.pub) THEN
      RAISE EXCEPTION 'No existe la publicación %', r.pub;
    END IF;
    IF NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname = r.pub
                   AND schemaname || '.' || tablename = r.tabla) THEN
      EXECUTE format('ALTER PUBLICATION %I ADD TABLE %s', r.pub, r.tabla);
    END IF;
  END LOOP;
  FOR r IN SELECT pubname AS pub, schemaname || '.' || tablename AS tabla FROM pg_publication_tables
           WHERE (schemaname || '.' || tablename) IN (${names.map(literal).join(", ")}) LOOP
    IF NOT esperadas @> jsonb_build_array(jsonb_build_object('publicacion', r.pub, 'tabla', r.tabla)) THEN
      EXECUTE format('ALTER PUBLICATION %I DROP TABLE %s', r.pub, r.tabla);
    END IF;
  END LOOP;
END;
$publicaciones$;

-- 5. Comprobación: ACL, políticas y publicaciones deben coincidir exactamente con la evidencia.
DO $comprobacion$
DECLARE
  esperado jsonb := $evidencia$${JSON.stringify(expected)}$evidencia$::jsonb;
  actual jsonb;
BEGIN
  SELECT jsonb_build_object(
    'tablas', (SELECT jsonb_agg(jsonb_build_object('relacion', o.nombre,
      'acl_tabla', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                      'otorgante', x.grantor::regrole::text, 'beneficiario', ${grantee},
                      'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                    ORDER BY ${grantee}, x.privilege_type), '[]')
                    FROM aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) x),
      'acl_columnas', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                         'columna', a.attname, 'otorgante', x.grantor::regrole::text, 'beneficiario', ${grantee},
                         'privilegio', x.privilege_type, 'con_grant_option', x.is_grantable)
                       ORDER BY a.attnum, ${grantee}, x.privilege_type), '[]')
                       FROM pg_attribute a CROSS JOIN LATERAL aclexplode(a.attacl) x
                       WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped))
      ORDER BY o.nombre)
      FROM unnest(ARRAY[${names.map(literal).join(", ")}]) o(nombre) JOIN pg_class c ON c.oid = o.nombre::regclass),
    'politicas', (SELECT coalesce(jsonb_agg(jsonb_build_object(
      'relacion', p.polrelid::regclass::text, 'politica', p.polname, 'comando', p.polcmd, 'permisiva', p.polpermissive,
      'roles', to_jsonb(ARRAY(SELECT CASE WHEN r = 0 THEN 'PUBLIC' ELSE r::regrole::text END FROM unnest(p.polroles) r ORDER BY 1)),
      'using', pg_get_expr(p.polqual, p.polrelid), 'with_check', pg_get_expr(p.polwithcheck, p.polrelid),
      'rls_activa', c.relrowsecurity, 'rls_forzada', c.relforcerowsecurity)
      ORDER BY p.polrelid::regclass::text, p.polname), '[]')
      FROM pg_policy p JOIN pg_class c ON c.oid = p.polrelid WHERE p.polrelid IN (${tableList})),
    'publicaciones', (SELECT coalesce(jsonb_agg(jsonb_build_object('publicacion', pt.pubname,
      'tabla', pt.schemaname || '.' || pt.tablename) ORDER BY pt.pubname, pt.schemaname, pt.tablename), '[]')
      FROM pg_publication_tables pt WHERE (pt.schemaname || '.' || pt.tablename) IN (${names.map(literal).join(", ")}))
  ) INTO actual;
  IF actual IS DISTINCT FROM esperado THEN
    RAISE EXCEPTION 'La reversa no reproduce la evidencia. Esperado: % Actual: %', esperado, actual;
  END IF;
  IF to_regrole('eagle_sale_writer') IS NOT NULL OR to_regnamespace('sales_private') IS NOT NULL
     OR to_regprocedure('public.confirm_sale(uuid,jsonb,text,bigint,bigint,bigint)') IS NOT NULL THEN
    RAISE EXCEPTION 'Quedan objetos del instalador de Ventas';
  END IF;
END;
$comprobacion$;

COMMIT;
`
writeFileSync(output, sql)
console.log(`Reversa generada en ${output}: ${grants.length} GRANT, ${createPolicies.length} políticas, ` +
  `${publications.length} publicaciones, tablas ${names.join(", ")}`)
