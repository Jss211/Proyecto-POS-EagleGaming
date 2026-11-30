BEGIN;

-- Backend only, with no runtime role grants in this migration.
CREATE SCHEMA billing_private;
REVOKE ALL ON SCHEMA billing_private FROM PUBLIC, anon, authenticated, authenticator, service_role;

CREATE TABLE billing_private.apisunat_documents (
  sale_id text PRIMARY KEY REFERENCES public.sales(id) ON DELETE RESTRICT,
  persona_id text NOT NULL CHECK (length(btrim(persona_id)) > 0),
  issuer_ruc text NOT NULL CHECK (issuer_ruc ~ '^[0-9]{11}$'),
  environment text NOT NULL CHECK (environment IN ('DESARROLLO', 'PRODUCCIÓN')),
  document_type text NOT NULL CHECK (document_type = '03'),
  series text NOT NULL CHECK (series ~ '^B[A-Z0-9]{3}$'),
  sequence_number text NOT NULL CHECK (sequence_number ~ '^[0-9]{8}$' AND sequence_number <> '00000000'),
  file_name text GENERATED ALWAYS AS (issuer_ruc || '-' || document_type || '-' || series || '-' || sequence_number) STORED,
  status text NOT NULL DEFAULT 'PREPARADO' CHECK (status IN (
    'PREPARADO', 'ENVIANDO', 'PENDIENTE', 'ACEPTADO', 'RECHAZADO',
    'RESULTADO_INCIERTO', 'EXCEPCION', 'ERROR_SOLICITUD'
  )),
  provider_document_id text CHECK (provider_document_id ~ '^[a-zA-Z0-9_-]{1,128}$'),
  prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  requested_at timestamptz,
  responded_at timestamptz,
  reconciled_at timestamptz,
  error_code text CHECK (error_code IN ('SUBMISSION_ERROR', 'UNCERTAIN', 'INTERRUPTED')),
  http_status smallint CHECK (http_status BETWEEN 100 AND 599),
  UNIQUE (issuer_ruc, environment, document_type, series, sequence_number),
  UNIQUE (environment, persona_id, provider_document_id),
  CHECK ((status = 'PREPARADO') = (requested_at IS NULL)),
  CHECK (requested_at IS NULL OR requested_at >= prepared_at),
  CHECK (responded_at IS NULL OR (requested_at IS NOT NULL AND responded_at >= requested_at)),
  CHECK (reconciled_at IS NULL OR (requested_at IS NOT NULL AND reconciled_at >= requested_at)),
  CHECK (provider_document_id IS NULL OR status IN ('PENDIENTE','ACEPTADO','RECHAZADO','EXCEPCION')),
  CHECK ((http_status IS NULL) = (responded_at IS NULL)),
  CHECK (status NOT IN ('PREPARADO','ENVIANDO') OR (responded_at IS NULL AND reconciled_at IS NULL)),
  CHECK (status <> 'PENDIENTE' OR provider_document_id IS NOT NULL OR reconciled_at IS NOT NULL),
  CHECK (status <> 'ERROR_SOLICITUD' OR http_status IS NOT DISTINCT FROM 400),
  CHECK (status NOT IN ('ACEPTADO','RECHAZADO','EXCEPCION') OR reconciled_at IS NOT NULL),
  CHECK (CASE status
    WHEN 'ERROR_SOLICITUD' THEN error_code IS NOT DISTINCT FROM 'SUBMISSION_ERROR'
    WHEN 'RESULTADO_INCIERTO' THEN error_code IS NOT NULL AND error_code IN ('UNCERTAIN', 'INTERRUPTED')
    ELSE error_code IS NULL
  END)
);

CREATE FUNCTION billing_private.guard_apisunat_transition() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'PREPARADO' THEN
      RAISE EXCEPTION 'El comprobante debe comenzar en PREPARADO' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF (NEW.sale_id, NEW.persona_id, NEW.issuer_ruc, NEW.environment, NEW.document_type,
      NEW.series, NEW.sequence_number, NEW.prepared_at) IS DISTINCT FROM
     (OLD.sale_id, OLD.persona_id, OLD.issuer_ruc, OLD.environment, OLD.document_type,
      OLD.series, OLD.sequence_number, OLD.prepared_at)
     OR (OLD.requested_at IS NOT NULL AND NEW.requested_at IS DISTINCT FROM OLD.requested_at)
     OR (OLD.provider_document_id IS NOT NULL AND NEW.provider_document_id IS DISTINCT FROM OLD.provider_document_id)
     OR (OLD.status IN ('PENDIENTE', 'RESULTADO_INCIERTO') AND
         (NEW.responded_at, NEW.http_status) IS DISTINCT FROM (OLD.responded_at, OLD.http_status))
     OR NOT (CASE OLD.status
       WHEN 'PREPARADO' THEN NEW.status = 'ENVIANDO'
       WHEN 'ENVIANDO' THEN NEW.status IN ('PENDIENTE', 'RESULTADO_INCIERTO', 'ERROR_SOLICITUD')
       WHEN 'PENDIENTE' THEN NEW.status IN ('PENDIENTE', 'ACEPTADO', 'RECHAZADO', 'EXCEPCION')
       WHEN 'RESULTADO_INCIERTO' THEN NEW.status IN ('PENDIENTE', 'ACEPTADO', 'RECHAZADO', 'EXCEPCION')
       ELSE false
     END) THEN
    RAISE EXCEPTION 'Transición APISUNAT inválida' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION billing_private.guard_apisunat_transition() FROM PUBLIC, anon, authenticated, authenticator, service_role;
CREATE TRIGGER apisunat_document_transition
  BEFORE INSERT OR UPDATE ON billing_private.apisunat_documents
  FOR EACH ROW EXECUTE FUNCTION billing_private.guard_apisunat_transition();

ALTER TABLE billing_private.apisunat_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE billing_private.apisunat_documents FROM PUBLIC, anon, authenticated, authenticator, service_role;

COMMIT;
