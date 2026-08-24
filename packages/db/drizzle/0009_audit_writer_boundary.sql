CREATE FUNCTION public.canvas_audit_uuid_v7_valid(value text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT value ~ '^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_canonical_json(value jsonb) RETURNS text
LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  kind text := jsonb_typeof(value);
  result text;
BEGIN
  IF kind IN ('null', 'boolean', 'number') THEN
    RETURN value::text;
  END IF;
  IF kind = 'string' THEN
    RETURN to_jsonb(value #>> '{}')::text;
  END IF;
  IF kind = 'array' THEN
    SELECT '[' || coalesce(string_agg(public.canvas_audit_canonical_json(item), ',' ORDER BY ordinal), '') || ']'
      INTO result
      FROM jsonb_array_elements(value) WITH ORDINALITY AS entries(item, ordinal);
    RETURN result;
  END IF;
  IF kind = 'object' THEN
    SELECT '{' || coalesce(string_agg(to_jsonb(key)::text || ':' || public.canvas_audit_canonical_json(item), ',' ORDER BY key COLLATE "C"), '') || '}'
      INTO result
      FROM jsonb_each(value) AS entries(key, item);
    RETURN result;
  END IF;
  RAISE EXCEPTION 'unsupported audit JSON value' USING ERRCODE = '22023';
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_metadata_safe(value jsonb, depth integer) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  kind text := jsonb_typeof(value);
  entry record;
  count_entries integer;
  text_value text;
BEGIN
  IF depth > 8 THEN RETURN false; END IF;
  IF kind = 'object' THEN
    SELECT count(*) INTO count_entries FROM jsonb_object_keys(value);
    IF count_entries > 64 THEN RETURN false; END IF;
    FOR entry IN SELECT key, item FROM jsonb_each(value) AS entries(key, item) LOOP
       IF (entry.key ~* '(password|passcode|secret|credential|hash|token|cookie|authorization|auth[-_ ]?header|prompt|signed[-_ ]?url|api[-_ ]?key)' AND
           NOT (jsonb_typeof(entry.item) = 'string' AND entry.item #>> '{}' = '[REDACTED]')) OR
         NOT public.canvas_audit_metadata_safe(entry.item, depth + 1) THEN
        RETURN false;
      END IF;
    END LOOP;
    RETURN true;
  END IF;
  IF kind = 'array' THEN
    SELECT jsonb_array_length(value) INTO count_entries;
    IF count_entries > 64 THEN RETURN false; END IF;
    FOR entry IN SELECT item FROM jsonb_array_elements(value) AS entries(item) LOOP
      IF NOT public.canvas_audit_metadata_safe(entry.item, depth + 1) THEN RETURN false; END IF;
    END LOOP;
    RETURN true;
  END IF;
  IF kind = 'string' THEN
    text_value := value #>> '{}';
    RETURN text_value !~* '(https?://|^(bearer|basic)[[:space:]]+[^[:space:]]+|-----BEGIN [A-Z ]*PRIVATE KEY-----|^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$)';
  END IF;
  RETURN kind IN ('null', 'boolean', 'number');
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_event_action_valid(event_class text, action text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog, public, pg_temp
AS $$
  SELECT CASE event_class
    WHEN 'auth' THEN action = ANY (ARRAY['auth.login','auth.logout','auth.password_changed','auth.setup_completed'])
    WHEN 'role' THEN action = ANY (ARRAY['role.granted','role.changed','role.revoked'])
    WHEN 'session' THEN action = ANY (ARRAY['session.issued','session.rotated','session.revoked'])
    WHEN 'oidc' THEN action = ANY (ARRAY['oidc.linked','oidc.unlinked','oidc.login'])
    WHEN 'project' THEN action = ANY (ARRAY['project.created','project.updated','project.archived'])
    WHEN 'library' THEN action = ANY (ARRAY['library.created','library.version_created','library.hidden'])
    WHEN 'publication' THEN action = ANY (ARRAY['publication.published','publication.hidden','publication.restored'])
    WHEN 'provider' THEN action = ANY (ARRAY['provider.created','provider.updated','provider.disabled'])
    WHEN 'template' THEN action = ANY (ARRAY['template.created','template.version_created','template.disabled'])
    WHEN 'domain' THEN action = ANY (ARRAY['domain.allowed','domain.revoked'])
    WHEN 'plugin' THEN action = ANY (ARRAY['plugin.installed','plugin.approved','plugin.revoked'])
    WHEN 'signed_url' THEN action = ANY (ARRAY['signed_url.issued','signed_url.revoked'])
    WHEN 'job' THEN action = ANY (ARRAY['job.submitted','job.cancelled','job.failed','job.completed'])
    WHEN 'quota' THEN action = ANY (ARRAY['quota.reserved','quota.settled','quota.overridden'])
    WHEN 'deletion' THEN action = ANY (ARRAY['deletion.requested','deletion.eligible'])
    WHEN 'restore' THEN action = ANY (ARRAY['restore.requested','restore.completed','restore.failed'])
    WHEN 'gc' THEN action = ANY (ARRAY['gc.previewed','gc.executed','gc.aborted'])
    WHEN 'backup' THEN action = ANY (ARRAY['backup.started','backup.completed','backup.failed','backup.verified'])
    WHEN 'admin_override' THEN action = ANY (ARRAY['admin_override.applied','admin_override.revoked'])
    ELSE false
  END
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_append_event(event jsonb)
RETURNS TABLE(audit_id varchar, event_id varchar, sequence bigint, current_hash varchar, canonical_bytes text, duplicate boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  keys text[];
  occurred_at_text text;
  retention_until_text text;
  occurred_at_value timestamptz;
  retention_until_value timestamptz;
  actor_kind_value text;
  actor_id_value text;
  organization_id_value text;
  project_id_value text;
  event_class_value text;
  action_value text;
  outcome_value text;
  reason_value text;
  acl_version_value integer;
  aggregate_id_value text;
  aggregate_version_value integer;
  idempotency_key_value text;
  expected_payload jsonb;
  expected_canonical text;
  expected_sequence bigint;
  expected_previous varchar(64);
  expected_current varchar(64);
  existing public.audit_records%ROWTYPE;
BEGIN
  IF jsonb_typeof(event) <> 'object' THEN
    RAISE EXCEPTION 'audit event must be an object' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(key ORDER BY key COLLATE "C") INTO keys FROM jsonb_object_keys(event) AS entries(key);
  IF keys <> ARRAY['aclVersion','action','actorId','actorKind','aggregateId','aggregateVersion','auditId','eventClass','eventId','idempotencyKey','metadata','occurredAt','organizationId','outcome','projectId','reason','retentionUntil'] AND
     keys <> ARRAY['aclVersion','action','actorId','actorKind','aggregateId','aggregateVersion','auditId','eventClass','eventId','idempotencyKey','metadata','occurredAt','organizationId','outcome','reason','retentionUntil'] THEN
    RAISE EXCEPTION 'audit event keys are not canonical' USING ERRCODE = '22023';
  END IF;
  occurred_at_text := event ->> 'occurredAt';
  retention_until_text := event ->> 'retentionUntil';
  actor_kind_value := event ->> 'actorKind';
  actor_id_value := event ->> 'actorId';
  organization_id_value := event ->> 'organizationId';
  project_id_value := event ->> 'projectId';
  event_class_value := event ->> 'eventClass';
  action_value := event ->> 'action';
  outcome_value := event ->> 'outcome';
  reason_value := event ->> 'reason';
  aggregate_id_value := event ->> 'aggregateId';
  idempotency_key_value := event ->> 'idempotencyKey';
  IF jsonb_typeof(event -> 'aclVersion') <> 'number' OR
     jsonb_typeof(event -> 'aggregateVersion') <> 'number' OR
     (event ->> 'aclVersion') !~ '^[0-9]+$' OR
     (event ->> 'aggregateVersion') !~ '^[1-9][0-9]*$' THEN
    RAISE EXCEPTION 'audit versions must be integers' USING ERRCODE = '22023';
  END IF;
  acl_version_value := (event ->> 'aclVersion')::integer;
  aggregate_version_value := (event ->> 'aggregateVersion')::integer;
  IF occurred_at_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' OR
     retention_until_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' THEN
    RAISE EXCEPTION 'audit timestamps must be canonical UTC' USING ERRCODE = '22023';
  END IF;
  occurred_at_value := occurred_at_text::timestamptz;
  retention_until_value := retention_until_text::timestamptz;
  IF to_char(occurred_at_value AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') <> occurred_at_text OR
     to_char(retention_until_value AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') <> retention_until_text OR
     retention_until_value - occurred_at_value < interval '30 days' OR
     retention_until_value - occurred_at_value > interval '3650 days' THEN
    RAISE EXCEPTION 'audit retention timestamp is invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT public.canvas_audit_uuid_v7_valid(event ->> 'auditId') OR
     NOT public.canvas_audit_uuid_v7_valid(event ->> 'eventId') OR
     NOT public.canvas_audit_uuid_v7_valid(organization_id_value) OR
     (project_id_value IS NOT NULL AND NOT public.canvas_audit_uuid_v7_valid(project_id_value)) OR
     NOT public.canvas_audit_uuid_v7_valid(aggregate_id_value) OR
     NOT public.canvas_audit_uuid_v7_valid(idempotency_key_value) THEN
    RAISE EXCEPTION 'audit identifier is invalid' USING ERRCODE = '22023';
  END IF;
  IF NOT ((actor_kind_value IN ('user','service') AND public.canvas_audit_uuid_v7_valid(actor_id_value)) OR
          (actor_kind_value = 'system' AND actor_id_value = 'system')) OR
     outcome_value NOT IN ('succeeded','denied','failed') OR
     reason_value IS NULL OR btrim(reason_value) = '' OR octet_length(reason_value) > 512 OR
     NOT public.canvas_audit_event_action_valid(event_class_value, action_value) OR
     jsonb_typeof(event -> 'metadata') <> 'object' OR
     NOT public.canvas_audit_metadata_safe(event -> 'metadata', 0) THEN
    RAISE EXCEPTION 'audit event contract is invalid' USING ERRCODE = '22023';
  END IF;
  expected_payload := jsonb_strip_nulls(jsonb_build_object(
    'aclVersion', acl_version_value,
    'action', action_value,
    'actorId', actor_id_value,
    'actorKind', actor_kind_value,
    'aggregateId', aggregate_id_value,
    'aggregateVersion', aggregate_version_value,
    'auditId', event ->> 'auditId',
    'eventClass', event_class_value,
    'eventId', event ->> 'eventId',
    'idempotencyKey', idempotency_key_value,
    'metadata', event -> 'metadata',
    'occurredAt', occurred_at_text,
    'organizationId', organization_id_value,
    'outcome', outcome_value,
    'projectId', project_id_value,
    'reason', reason_value,
    'retentionUntil', retention_until_text
  ));
  expected_canonical := public.canvas_audit_canonical_json(expected_payload);
  IF octet_length(expected_canonical) > 16384 OR pg_column_size(event -> 'metadata') > 8192 THEN
    RAISE EXCEPTION 'audit event exceeds storage bounds' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(78007801);
  SELECT records.* INTO existing FROM public.audit_records AS records
    WHERE records.event_id = event ->> 'eventId'
       OR records.audit_id = event ->> 'auditId'
       OR records.idempotency_key = idempotency_key_value
    ORDER BY records.sequence LIMIT 1;
  IF FOUND THEN
    IF existing.audit_id <> event ->> 'auditId' OR existing.event_id <> event ->> 'eventId' OR
       existing.canonical_bytes <> expected_canonical THEN
      RAISE EXCEPTION 'audit duplicate identity conflict' USING ERRCODE = '23505';
    END IF;
    audit_id := existing.audit_id;
    event_id := existing.event_id;
    sequence := existing.sequence;
    current_hash := existing.current_hash;
    canonical_bytes := existing.canonical_bytes;
    duplicate := true;
    RETURN NEXT;
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.audit_records AS records
    WHERE records.aggregate_id = aggregate_id_value AND records.aggregate_version >= aggregate_version_value
  ) THEN
    RAISE EXCEPTION 'audit aggregate version is stale' USING ERRCODE = '40001';
  END IF;
  IF project_id_value IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.audit_records AS records
    WHERE records.project_id = project_id_value AND records.acl_version > acl_version_value
  ) THEN
    RAISE EXCEPTION 'audit ACL version is stale' USING ERRCODE = '40001';
  END IF;
  SELECT coalesce(max(records.sequence), 0) + 1,
         coalesce((array_agg(records.current_hash ORDER BY records.sequence DESC))[1], repeat('0', 64))
    INTO expected_sequence, expected_previous
    FROM public.audit_records AS records;
  expected_current := encode(public.digest(
    decode(expected_previous, 'hex') || convert_to(expected_canonical, 'UTF8'), 'sha256'
  ), 'hex');
  INSERT INTO public.audit_records (
    sequence, audit_id, event_id, occurred_at, actor_kind, actor_id,
    organization_id, project_id, event_class, action, outcome, reason,
    metadata, acl_version, aggregate_id, aggregate_version, idempotency_key,
    canonical_bytes, previous_hash, current_hash, retention_until
  ) VALUES (
    expected_sequence, event ->> 'auditId', event ->> 'eventId', occurred_at_value,
    actor_kind_value, actor_id_value, organization_id_value, project_id_value,
    event_class_value, action_value, outcome_value, reason_value, event -> 'metadata',
    acl_version_value, aggregate_id_value, aggregate_version_value, idempotency_key_value,
    expected_canonical, expected_previous, expected_current, retention_until_value
  );
  audit_id := event ->> 'auditId';
  event_id := event ->> 'eventId';
  sequence := expected_sequence;
  current_hash := expected_current;
  canonical_bytes := expected_canonical;
  duplicate := false;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_append_checkpoint(checkpoint_id_input text, created_at_input text)
RETURNS TABLE(checkpoint_id varchar, sequence bigint, audit_sequence bigint, audit_hash varchar, current_hash varchar, duplicate boolean)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  created_at_value timestamptz;
  expected_sequence bigint;
  expected_previous varchar(64);
  latest_audit_sequence bigint;
  latest_audit_hash varchar(64);
  expected_current varchar(64);
  existing public.audit_checkpoints%ROWTYPE;
BEGIN
  IF NOT public.canvas_audit_uuid_v7_valid(checkpoint_id_input) OR
     created_at_input !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' THEN
    RAISE EXCEPTION 'audit checkpoint input is invalid' USING ERRCODE = '22023';
  END IF;
  created_at_value := created_at_input::timestamptz;
  IF to_char(created_at_value AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') <> created_at_input THEN
    RAISE EXCEPTION 'audit checkpoint timestamp is invalid' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(78007802);
  SELECT checkpoints.* INTO existing FROM public.audit_checkpoints AS checkpoints
    WHERE checkpoints.checkpoint_id = checkpoint_id_input;
  IF FOUND THEN
    checkpoint_id := existing.checkpoint_id;
    sequence := existing.sequence;
    audit_sequence := existing.audit_sequence;
    audit_hash := existing.audit_hash;
    current_hash := existing.current_hash;
    duplicate := true;
    RETURN NEXT;
    RETURN;
  END IF;
  SELECT records.sequence, records.current_hash INTO latest_audit_sequence, latest_audit_hash
    FROM public.audit_records AS records ORDER BY records.sequence DESC LIMIT 1;
  IF latest_audit_sequence IS NULL THEN
    RAISE EXCEPTION 'audit checkpoint requires an audit row' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(max(checkpoints.sequence), 0) + 1,
         coalesce((array_agg(checkpoints.current_hash ORDER BY checkpoints.sequence DESC))[1], repeat('0', 64))
    INTO expected_sequence, expected_previous
    FROM public.audit_checkpoints AS checkpoints;
  expected_current := encode(public.digest(
    decode(expected_previous, 'hex') || convert_to(
      expected_sequence::text || ':' || checkpoint_id_input || ':' || latest_audit_sequence::text || ':' ||
      latest_audit_hash || ':' || created_at_input, 'UTF8'
    ), 'sha256'
  ), 'hex');
  INSERT INTO public.audit_checkpoints (
    sequence, checkpoint_id, audit_sequence, audit_hash, previous_hash, current_hash, created_at
  ) VALUES (
    expected_sequence, checkpoint_id_input, latest_audit_sequence, latest_audit_hash,
    expected_previous, expected_current, created_at_value
  );
  checkpoint_id := checkpoint_id_input;
  sequence := expected_sequence;
  audit_sequence := latest_audit_sequence;
  audit_hash := latest_audit_hash;
  current_hash := expected_current;
  duplicate := false;
  RETURN NEXT;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION public.canvas_audit_append_hold(hold jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  keys text[];
  created_at_text text;
  created_at_value timestamptz;
  version_value integer;
BEGIN
  IF jsonb_typeof(hold) <> 'object' THEN
    RAISE EXCEPTION 'audit hold must be an object' USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(key ORDER BY key COLLATE "C") INTO keys FROM jsonb_object_keys(hold) AS entries(key);
  IF keys <> ARRAY['auditId','createdAt','holdId','holdKey','kind','reason','state','version'] OR
     NOT public.canvas_audit_uuid_v7_valid(hold ->> 'holdId') OR
     NOT public.canvas_audit_uuid_v7_valid(hold ->> 'holdKey') OR
     NOT public.canvas_audit_uuid_v7_valid(hold ->> 'auditId') OR
     jsonb_typeof(hold -> 'version') <> 'number' OR
     (hold ->> 'version') !~ '^[1-9][0-9]*$' OR
     hold ->> 'state' NOT IN ('active','released') OR
     hold ->> 'kind' NOT IN ('legal','backup','admin') OR
     btrim(hold ->> 'reason') = '' OR octet_length(hold ->> 'reason') > 512 THEN
    RAISE EXCEPTION 'audit hold contract is invalid' USING ERRCODE = '22023';
  END IF;
  created_at_text := hold ->> 'createdAt';
  IF created_at_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z$' THEN
    RAISE EXCEPTION 'audit hold timestamp is invalid' USING ERRCODE = '22023';
  END IF;
  created_at_value := created_at_text::timestamptz;
  IF to_char(created_at_value AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') <> created_at_text THEN
    RAISE EXCEPTION 'audit hold timestamp is not canonical' USING ERRCODE = '22023';
  END IF;
  version_value := (hold ->> 'version')::integer;
  INSERT INTO public.audit_retention_holds (
    hold_id, hold_key, audit_id, version, state, kind, reason, created_at
  ) VALUES (
    hold ->> 'holdId', hold ->> 'holdKey', hold ->> 'auditId', version_value,
    hold ->> 'state', hold ->> 'kind', hold ->> 'reason', created_at_value
  );
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION public.enforce_audit_record_append() RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  expected_sequence bigint;
  expected_previous varchar(64);
  expected_current varchar(64);
  expected_payload jsonb;
  expected_canonical text;
BEGIN
  PERFORM pg_advisory_xact_lock(78007801);
  SELECT coalesce(max(records.sequence), 0) + 1,
         coalesce((array_agg(records.current_hash ORDER BY records.sequence DESC))[1], repeat('0', 64))
    INTO expected_sequence, expected_previous
    FROM public.audit_records AS records;
  expected_payload := jsonb_strip_nulls(jsonb_build_object(
    'aclVersion', NEW.acl_version, 'action', NEW.action, 'actorId', NEW.actor_id,
    'actorKind', NEW.actor_kind, 'aggregateId', NEW.aggregate_id,
    'aggregateVersion', NEW.aggregate_version, 'auditId', NEW.audit_id,
    'eventClass', NEW.event_class, 'eventId', NEW.event_id,
    'idempotencyKey', NEW.idempotency_key, 'metadata', NEW.metadata,
    'occurredAt', to_char(NEW.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'organizationId', NEW.organization_id, 'outcome', NEW.outcome,
    'projectId', NEW.project_id, 'reason', NEW.reason,
    'retentionUntil', to_char(NEW.retention_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ));
  expected_canonical := public.canvas_audit_canonical_json(expected_payload);
  expected_current := encode(public.digest(
    decode(expected_previous, 'hex') || convert_to(expected_canonical, 'UTF8'), 'sha256'
  ), 'hex');
  IF NEW.sequence <> expected_sequence OR NEW.previous_hash <> expected_previous OR
     NEW.current_hash <> expected_current OR NEW.canonical_bytes <> expected_canonical THEN
    RAISE EXCEPTION 'audit row bytes or chain fields are not authoritative' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
REVOKE INSERT ON public.audit_records, public.audit_checkpoints, public.audit_retention_holds FROM canvas_audit_writer;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_uuid_v7_valid(text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_canonical_json(jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_metadata_safe(jsonb, integer) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_event_action_valid(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_append_event(jsonb) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_append_checkpoint(text, text) FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public.canvas_audit_append_hold(jsonb) FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.canvas_audit_append_event(jsonb) TO canvas_audit_writer;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.canvas_audit_append_checkpoint(text, text) TO canvas_audit_writer;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION public.canvas_audit_append_hold(jsonb) TO canvas_audit_writer;
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET "migration_id" = '0198bb0b-d192-7000-8000-000000000011', "version" = 10, "minimum_reader_version" = 1, "updated_at" = now()
WHERE "singleton_id" = 1 AND "migration_id" = '0198bb0b-d192-7000-8000-000000000010' AND "version" = 9 AND "minimum_reader_version" = 1;
