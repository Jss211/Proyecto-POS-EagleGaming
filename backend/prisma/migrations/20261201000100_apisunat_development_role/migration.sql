BEGIN;

CREATE ROLE eagle_billing_dev NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public, sales_private, billing_private TO eagle_billing_dev;

-- HU-VENT-02 aporta la instantánea original. El payload de la solicitud queda privado.
GRANT SELECT (id, role) ON public.profiles TO eagle_billing_dev;
GRANT SELECT (id, "cashierId", folio, status, "createdAt", "paymentMethod", total, "amountPaid", change)
  ON public.sales TO eagle_billing_dev;
GRANT SELECT (id, "saleId", "productId", quantity, "unitPrice", subtotal) ON public.sale_items TO eagle_billing_dev;
GRANT SELECT (cashier_id, receipt) ON sales_private.requests TO eagle_billing_dev;

CREATE INDEX eagle_billing_receipt_sale_idx ON sales_private.requests (cashier_id, (receipt ->> 'id'))
  WHERE receipt IS NOT NULL;
CREATE POLICY eagle_billing_profile_read ON public.profiles FOR SELECT TO eagle_billing_dev
  USING (role IN ('ADMIN', 'SUPERVISOR'));
CREATE POLICY eagle_billing_sale_read ON public.sales FOR SELECT TO eagle_billing_dev USING (true);
CREATE POLICY eagle_billing_items_read ON public.sale_items FOR SELECT TO eagle_billing_dev USING (true);
CREATE POLICY eagle_billing_receipt_read ON sales_private.requests FOR SELECT TO eagle_billing_dev
  USING (receipt IS NOT NULL);

GRANT SELECT (sale_id, persona_id, environment, file_name, status, provider_document_id, requested_at),
      INSERT (sale_id, persona_id, issuer_ruc, environment, document_type, series, sequence_number),
      UPDATE (status, provider_document_id, error_code, http_status, requested_at, responded_at, reconciled_at)
  ON billing_private.apisunat_documents TO eagle_billing_dev;
CREATE POLICY eagle_billing_documents_access ON billing_private.apisunat_documents TO eagle_billing_dev
  USING (environment = 'DESARROLLO') WITH CHECK (environment = 'DESARROLLO');
CREATE POLICY eagle_billing_documents_dev_only ON billing_private.apisunat_documents AS RESTRICTIVE TO eagle_billing_dev
  USING (environment = 'DESARROLLO') WITH CHECK (environment = 'DESARROLLO');

-- Alta de una serie por un administrador, con el primer número libre verificado manualmente.
-- La tabla se dedica a DESARROLLO y el rol operativo solo puede incrementar el contador.
CREATE TABLE billing_private.apisunat_dev_series (
  issuer_ruc text NOT NULL CHECK (issuer_ruc ~ '^[0-9]{11}$'),
  series text NOT NULL CHECK (series ~ '^B[A-Z0-9]{3}$'),
  next_number integer NOT NULL CHECK (next_number BETWEEN 1 AND 100000000),
  PRIMARY KEY (issuer_ruc, series)
);
ALTER TABLE billing_private.apisunat_dev_series ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON billing_private.apisunat_dev_series FROM PUBLIC, anon, authenticated, authenticator, service_role;
GRANT SELECT (issuer_ruc, series, next_number), UPDATE (next_number)
  ON billing_private.apisunat_dev_series TO eagle_billing_dev;
CREATE POLICY eagle_billing_dev_series_access ON billing_private.apisunat_dev_series TO eagle_billing_dev
  USING (true) WITH CHECK (true);

CREATE FUNCTION billing_private.guard_apisunat_dev_series() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF NEW.next_number <> OLD.next_number + 1 THEN
    RAISE EXCEPTION 'Incremento de correlativo inválido' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION billing_private.guard_apisunat_dev_series()
  FROM PUBLIC, anon, authenticated, authenticator, service_role;
CREATE TRIGGER apisunat_dev_series_increment BEFORE UPDATE OF next_number
  ON billing_private.apisunat_dev_series FOR EACH ROW EXECUTE FUNCTION billing_private.guard_apisunat_dev_series();

COMMIT;
