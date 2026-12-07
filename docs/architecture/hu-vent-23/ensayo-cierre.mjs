import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

export async function prepareObservedAcl({ query, installer, historicalData, bootstrap, repo }) {
  const tables = "public.sales, public.sale_items, public.cash_register_shifts"
  const rights = "SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES,MAINTAIN"
  const effective = (role, targets) => `SELECT bool_and(has_table_privilege('${role}', t, p))
    FROM unnest(ARRAY[${targets.map(name => `'public.${name}'`).join(",")}]) t,
         unnest(string_to_array('${rights}', ',')) p`
  const names = ["sales", "sale_items", "cash_register_shifts"]
  const acl = () => query(`SELECT jsonb_agg(jsonb_build_array(c.relname,c.relacl,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,a.attacl) ORDER BY a.attnum)
      FROM pg_attribute a WHERE a.attrelid = c.oid AND a.attacl IS NOT NULL)) ORDER BY c.relname)
     FROM pg_class c WHERE c.oid IN ('public.sales'::regclass,'public.sale_items'::regclass,'public.cash_register_shifts'::regclass)`)
  const containment = await readFile(join(repo, "docs/architecture/hu-vent-23/contencion-servicio.sql"), "utf8")

  query(`ALTER ROLE service_role BYPASSRLS;
    GRANT ${rights} ON ${tables} TO authenticated, service_role;
    GRANT SELECT (id) ON public.cash_register_shifts TO service_role;
    CREATE TABLE public.vent23_fuera_alcance (id integer);
    GRANT SELECT ON public.vent23_fuera_alcance TO service_role;`, bootstrap)
  const initialAcl = acl()
  const history = historicalData()
  assert.equal(query(effective("authenticated", names)), "t")
  assert.equal(query(effective("service_role", names)), "t")
  query(installer, "postgres", /Caja conserva ACL efectiva de service_role/)
  assert.equal(acl(), initialAcl)
  assert.equal(historicalData(), history)

  query(`CREATE ROLE vent23_caja_heredada;
    GRANT MAINTAIN ON public.cash_register_shifts TO vent23_caja_heredada;
    GRANT vent23_caja_heredada TO service_role WITH INHERIT FALSE, SET TRUE;`, bootstrap)
  const inheritedAcl = acl()
  query(containment, "postgres", /VENT-23 detectó acceso residual/)
  assert.equal(acl(), inheritedAcl)
  assert.equal(query(effective("service_role", names)), "t")
  query("REVOKE MAINTAIN ON public.cash_register_shifts FROM vent23_caja_heredada; DROP ROLE vent23_caja_heredada;", bootstrap)

  query(`CREATE VIEW public.vent23_vista_caja AS SELECT id FROM public.cash_register_shifts;
    GRANT SELECT ON public.vent23_vista_caja TO service_role;`)
  query(containment, "postgres", /VENT-23 detectó una vista de Ventas o Caja/)
  assert.equal(acl(), initialAcl)
  query("DROP VIEW public.vent23_vista_caja")

  query(containment)
  assert.equal(query(effective("authenticated", names)), "t")
  const serviceClosed = () => query(`SELECT bool_and(
       NOT has_table_privilege('service_role', t, '${rights}')
       AND NOT has_any_column_privilege('service_role', t, 'SELECT,INSERT,UPDATE,REFERENCES'))
    FROM unnest(ARRAY['public.sales','public.sale_items','public.cash_register_shifts']) t`)
  assert.equal(serviceClosed(), "t")
  assert.equal(query(`SELECT rolbypassrls AND has_table_privilege(oid,'public.vent23_fuera_alcance','SELECT')
    FROM pg_roles WHERE rolname = 'service_role'`), "t")
  assert.equal(historicalData(), history)

  return () => {
    assert.equal(query(`SELECT bool_or(has_table_privilege('authenticated', t, '${rights}')
      OR has_any_column_privilege('authenticated', t, 'SELECT,INSERT,UPDATE,REFERENCES'))
      FROM unnest(ARRAY['public.sales','public.sale_items','public.cash_register_shifts']) t`), "f")
    assert.equal(serviceClosed(), "t")
    assert.equal(historicalData(), history)
    console.log("OK · VENT-23: ACL observadas, bloqueo heredado y de vistas, cierre y preservación histórica")
  }

}
