BEGIN;

-- Vínculo fiscal aprobado por el backend. El rol de emisión solo puede leerlo.
CREATE TABLE billing_private.apisunat_sale_buyers (
  sale_id text PRIMARY KEY REFERENCES public.sales(id) ON DELETE RESTRICT,
  buyer jsonb NOT NULL CHECK (jsonb_typeof(buyer) = 'object')
);

-- El registro padre conserva ambiente, tipo, serie, correlativo y file_name inmutables.
-- Las reservas anteriores permanecen intactas y no adquieren un cuerpo retroactivamente.
CREATE TABLE billing_private.apisunat_fiscal_snapshots (
  sale_id text PRIMARY KEY REFERENCES billing_private.apisunat_documents(sale_id) ON DELETE RESTRICT,
  document_body text NOT NULL CHECK (jsonb_typeof(document_body::jsonb) = 'object'),
  body_sha256 text NOT NULL CHECK (body_sha256 = encode(sha256(convert_to(document_body, 'UTF8')), 'hex')),
  issuer jsonb NOT NULL CHECK (jsonb_typeof(issuer) = 'object'),
  buyer jsonb NOT NULL CHECK (jsonb_typeof(buyer) = 'object'),
  issued_at timestamptz NOT NULL,
  stored_at timestamptz NOT NULL DEFAULT clock_timestamp()
);

ALTER TABLE billing_private.apisunat_sale_buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing_private.apisunat_fiscal_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.apisunat_sale_buyers, billing_private.apisunat_fiscal_snapshots
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT SELECT (sale_id, buyer) ON billing_private.apisunat_sale_buyers TO eagle_billing_dev;
GRANT SELECT (sale_id, document_body, body_sha256),
  INSERT (sale_id, document_body, body_sha256, issuer, buyer, issued_at)
  ON billing_private.apisunat_fiscal_snapshots TO eagle_billing_dev;
CREATE POLICY eagle_billing_buyer_read ON billing_private.apisunat_sale_buyers FOR SELECT
  TO eagle_billing_dev USING (true);
CREATE POLICY eagle_billing_snapshot_read ON billing_private.apisunat_fiscal_snapshots FOR SELECT
  TO eagle_billing_dev USING (EXISTS (
    SELECT FROM billing_private.apisunat_documents d
    WHERE d.sale_id = apisunat_fiscal_snapshots.sale_id AND d.environment = 'DESARROLLO'
  ));
CREATE POLICY eagle_billing_snapshot_insert ON billing_private.apisunat_fiscal_snapshots FOR INSERT
  TO eagle_billing_dev WITH CHECK (EXISTS (
    SELECT FROM billing_private.apisunat_documents d
    WHERE d.sale_id = apisunat_fiscal_snapshots.sale_id AND d.environment = 'DESARROLLO' AND d.status = 'PREPARADO'
      AND (document_body::jsonb #>> '{cbc:ID,_text}') = split_part(d.file_name, '-', 3) || '-' || split_part(d.file_name, '-', 4)
  ));

CREATE FUNCTION billing_private.reject_fiscal_snapshot_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  RAISE EXCEPTION 'FISCAL_SNAPSHOT_IMMUTABLE' USING ERRCODE = '23514';
END
$$;
REVOKE ALL ON FUNCTION billing_private.reject_fiscal_snapshot_mutation()
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
CREATE TRIGGER eagle_billing_snapshot_immutable BEFORE UPDATE OR DELETE OR TRUNCATE
  ON billing_private.apisunat_fiscal_snapshots FOR EACH STATEMENT
  EXECUTE FUNCTION billing_private.reject_fiscal_snapshot_mutation();

CREATE FUNCTION billing_private.require_snapshot_for_submission() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.status = 'ENVIANDO' AND NOT EXISTS (
    SELECT FROM billing_private.apisunat_fiscal_snapshots s WHERE s.sale_id = NEW.sale_id
  ) THEN
    RAISE EXCEPTION 'FISCAL_SNAPSHOT_REQUIRED' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END
$$;
REVOKE ALL ON FUNCTION billing_private.require_snapshot_for_submission()
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
CREATE TRIGGER eagle_billing_snapshot_required BEFORE UPDATE OF status ON billing_private.apisunat_documents
  FOR EACH ROW EXECUTE FUNCTION billing_private.require_snapshot_for_submission();

COMMIT;
