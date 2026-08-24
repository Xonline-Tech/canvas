CREATE TABLE "audit_checkpoints" (
	"sequence" bigint PRIMARY KEY NOT NULL,
	"checkpoint_id" varchar(36) NOT NULL,
	"audit_sequence" bigint NOT NULL,
	"audit_hash" varchar(64) NOT NULL,
	"previous_hash" varchar(64) NOT NULL,
	"current_hash" varchar(64) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_checkpoints_checkpoint_id_unique" UNIQUE("checkpoint_id"),
	CONSTRAINT "audit_checkpoints_current_hash_unique" UNIQUE("current_hash"),
	CONSTRAINT "audit_checkpoints_id_uuid_v7" CHECK ("audit_checkpoints"."checkpoint_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_checkpoints"."checkpoint_id"::text from 15 for 1) = '7'
    and substring("audit_checkpoints"."checkpoint_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_checkpoints_sequence_positive" CHECK ("audit_checkpoints"."sequence" > 0),
	CONSTRAINT "audit_checkpoints_audit_hash" CHECK ("audit_checkpoints"."audit_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "audit_checkpoints_previous_hash" CHECK ("audit_checkpoints"."previous_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "audit_checkpoints_current_hash" CHECK ("audit_checkpoints"."current_hash" ~ '^[a-f0-9]{64}$')
);
--> statement-breakpoint
CREATE TABLE "audit_records" (
	"sequence" bigint NOT NULL,
	"audit_id" varchar(36) NOT NULL,
	"event_id" varchar(36) NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor_kind" varchar(16) NOT NULL,
	"actor_id" varchar(36) NOT NULL,
	"organization_id" varchar(36) NOT NULL,
	"project_id" varchar(36),
	"event_class" varchar(32) NOT NULL,
	"action" varchar(128) NOT NULL,
	"outcome" varchar(16) NOT NULL,
	"reason" varchar(512) NOT NULL,
	"metadata" jsonb NOT NULL,
	"acl_version" integer NOT NULL,
	"aggregate_id" varchar(36) NOT NULL,
	"aggregate_version" integer NOT NULL,
	"idempotency_key" varchar(36) NOT NULL,
	"canonical_bytes" text NOT NULL,
	"previous_hash" varchar(64) NOT NULL,
	"current_hash" varchar(64) NOT NULL,
	"retention_until" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_records_pkey" PRIMARY KEY("sequence"),
	CONSTRAINT "audit_records_audit_id_unique" UNIQUE("audit_id"),
	CONSTRAINT "audit_records_event_id_unique" UNIQUE("event_id"),
	CONSTRAINT "audit_records_idempotency_unique" UNIQUE("idempotency_key"),
	CONSTRAINT "audit_records_current_hash_unique" UNIQUE("current_hash"),
	CONSTRAINT "audit_records_audit_id_uuid_v7" CHECK ("audit_records"."audit_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_records"."audit_id"::text from 15 for 1) = '7'
    and substring("audit_records"."audit_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_records_event_id_uuid_v7" CHECK ("audit_records"."event_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_records"."event_id"::text from 15 for 1) = '7'
    and substring("audit_records"."event_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_records_org_id_uuid_v7" CHECK ("audit_records"."organization_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_records"."organization_id"::text from 15 for 1) = '7'
    and substring("audit_records"."organization_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_records_project_id_uuid_v7" CHECK ("audit_records"."project_id" is null or "audit_records"."project_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_records"."project_id"::text from 15 for 1) = '7'
    and substring("audit_records"."project_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_records_sequence_positive" CHECK ("audit_records"."sequence" > 0),
	CONSTRAINT "audit_records_acl_nonnegative" CHECK ("audit_records"."acl_version" >= 0),
	CONSTRAINT "audit_records_aggregate_positive" CHECK ("audit_records"."aggregate_version" > 0),
	CONSTRAINT "audit_records_actor_kind" CHECK ("audit_records"."actor_kind" in ('user', 'service', 'system')),
	CONSTRAINT "audit_records_outcome" CHECK ("audit_records"."outcome" in ('succeeded', 'denied', 'failed')),
	CONSTRAINT "audit_records_metadata_object" CHECK (jsonb_typeof("audit_records"."metadata") = 'object'),
	CONSTRAINT "audit_records_metadata_size" CHECK (pg_column_size("audit_records"."metadata") <= 8192),
	CONSTRAINT "audit_records_canonical_size" CHECK (octet_length("audit_records"."canonical_bytes") <= 16384),
	CONSTRAINT "audit_records_previous_hash" CHECK ("audit_records"."previous_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "audit_records_current_hash" CHECK ("audit_records"."current_hash" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "audit_records_retention_order" CHECK ("audit_records"."retention_until" > "audit_records"."occurred_at")
);
--> statement-breakpoint
CREATE TABLE "audit_retention_holds" (
	"hold_id" varchar(36) PRIMARY KEY NOT NULL,
	"hold_key" varchar(36) NOT NULL,
	"audit_id" varchar(36) NOT NULL,
	"version" integer NOT NULL,
	"state" varchar(16) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"reason" varchar(512) NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "audit_retention_holds_key_version_unique" UNIQUE("hold_key","version"),
	CONSTRAINT "audit_retention_holds_id_uuid_v7" CHECK ("audit_retention_holds"."hold_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_retention_holds"."hold_id"::text from 15 for 1) = '7'
    and substring("audit_retention_holds"."hold_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_retention_holds_key_uuid_v7" CHECK ("audit_retention_holds"."hold_key"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_retention_holds"."hold_key"::text from 15 for 1) = '7'
    and substring("audit_retention_holds"."hold_key"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_retention_holds_audit_uuid_v7" CHECK ("audit_retention_holds"."audit_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("audit_retention_holds"."audit_id"::text from 15 for 1) = '7'
    and substring("audit_retention_holds"."audit_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "audit_retention_holds_version_positive" CHECK ("audit_retention_holds"."version" > 0),
	CONSTRAINT "audit_retention_holds_state" CHECK ("audit_retention_holds"."state" in ('active', 'released')),
	CONSTRAINT "audit_retention_holds_kind" CHECK ("audit_retention_holds"."kind" in ('legal', 'backup', 'admin'))
);
--> statement-breakpoint
ALTER TABLE "audit_checkpoints" ADD CONSTRAINT "audit_checkpoints_audit_sequence_audit_records_sequence_fk" FOREIGN KEY ("audit_sequence") REFERENCES "public"."audit_records"("sequence") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_retention_holds" ADD CONSTRAINT "audit_retention_holds_audit_id_audit_records_audit_id_fk" FOREIGN KEY ("audit_id") REFERENCES "public"."audit_records"("audit_id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_records_scope_time_idx" ON "audit_records" USING btree ("organization_id","project_id","occurred_at");--> statement-breakpoint
CREATE INDEX "audit_records_aggregate_version_idx" ON "audit_records" USING btree ("aggregate_id","aggregate_version");--> statement-breakpoint
CREATE INDEX "audit_records_retention_idx" ON "audit_records" USING btree ("retention_until","sequence");--> statement-breakpoint
CREATE INDEX "audit_retention_holds_audit_idx" ON "audit_retention_holds" USING btree ("audit_id","hold_key","version");
--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pgcrypto;
--> statement-breakpoint
CREATE FUNCTION enforce_audit_record_append() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  expected_sequence bigint;
  expected_previous varchar(64);
  expected_current varchar(64);
  expected_payload jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(78007801);
  SELECT coalesce(max(sequence), 0) + 1,
         coalesce((array_agg(current_hash ORDER BY sequence DESC))[1], repeat('0', 64))
    INTO expected_sequence, expected_previous
    FROM audit_records;
  expected_payload := jsonb_strip_nulls(jsonb_build_object(
    'aclVersion', NEW.acl_version,
    'action', NEW.action,
    'actorId', NEW.actor_id,
    'actorKind', NEW.actor_kind,
    'aggregateId', NEW.aggregate_id,
    'aggregateVersion', NEW.aggregate_version,
    'auditId', NEW.audit_id,
    'eventClass', NEW.event_class,
    'eventId', NEW.event_id,
    'idempotencyKey', NEW.idempotency_key,
    'metadata', NEW.metadata,
    'occurredAt', to_char(NEW.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'organizationId', NEW.organization_id,
    'outcome', NEW.outcome,
    'projectId', NEW.project_id,
    'reason', NEW.reason,
    'retentionUntil', to_char(NEW.retention_until AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  ));
  expected_current := encode(digest(
    decode(expected_previous, 'hex') || convert_to(NEW.canonical_bytes, 'UTF8'),
    'sha256'
  ), 'hex');
  IF NEW.canonical_bytes::jsonb <> expected_payload THEN
    RAISE EXCEPTION 'audit canonical payload mismatch' USING ERRCODE = '55000';
  END IF;
  NEW.sequence := expected_sequence;
  NEW.previous_hash := expected_previous;
  NEW.current_hash := expected_current;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION enforce_audit_checkpoint_append() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  expected_sequence bigint;
  expected_previous varchar(64);
  latest_audit_sequence bigint;
  latest_audit_hash varchar(64);
  expected_current varchar(64);
BEGIN
  PERFORM pg_advisory_xact_lock(78007802);
  SELECT coalesce(max(sequence), 0) + 1,
         coalesce((array_agg(current_hash ORDER BY sequence DESC))[1], repeat('0', 64))
    INTO expected_sequence, expected_previous
    FROM audit_checkpoints;
  SELECT sequence, current_hash INTO latest_audit_sequence, latest_audit_hash
    FROM audit_records ORDER BY sequence DESC LIMIT 1;
  expected_current := encode(digest(
    decode(NEW.previous_hash, 'hex') || convert_to(
      NEW.sequence::text || ':' || NEW.checkpoint_id || ':' || NEW.audit_sequence::text || ':' ||
      NEW.audit_hash || ':' || to_char(NEW.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'UTF8'
    ),
    'sha256'
  ), 'hex');
  IF latest_audit_sequence IS NULL OR NEW.sequence <> expected_sequence OR NEW.previous_hash <> expected_previous THEN
    RAISE EXCEPTION 'audit checkpoint predecessor mismatch' USING ERRCODE = '55000';
  END IF;
  IF NEW.audit_sequence <> latest_audit_sequence OR NEW.audit_hash <> latest_audit_hash OR NEW.current_hash <> expected_current THEN
    RAISE EXCEPTION 'audit checkpoint binding mismatch' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION enforce_audit_hold_append() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  latest audit_retention_holds%ROWTYPE;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.hold_key, 78));
  SELECT * INTO latest FROM audit_retention_holds
    WHERE hold_key = NEW.hold_key ORDER BY version DESC LIMIT 1;
  IF latest.hold_id IS NULL AND NEW.version <> 1 THEN
    RAISE EXCEPTION 'audit hold must start at version one' USING ERRCODE = '55000';
  END IF;
  IF latest.hold_id IS NOT NULL AND (
    NEW.version <> latest.version + 1 OR NEW.audit_id <> latest.audit_id OR NEW.kind <> latest.kind
  ) THEN
    RAISE EXCEPTION 'audit hold version or identity mismatch' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE FUNCTION reject_audit_row_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit data is append-only' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE FUNCTION reject_audit_truncate() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit data cannot be truncated' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_records_append_guard BEFORE INSERT ON audit_records
FOR EACH ROW EXECUTE FUNCTION enforce_audit_record_append();
--> statement-breakpoint
CREATE TRIGGER audit_checkpoints_append_guard BEFORE INSERT ON audit_checkpoints
FOR EACH ROW EXECUTE FUNCTION enforce_audit_checkpoint_append();
--> statement-breakpoint
CREATE TRIGGER audit_holds_append_guard BEFORE INSERT ON audit_retention_holds
FOR EACH ROW EXECUTE FUNCTION enforce_audit_hold_append();
--> statement-breakpoint
CREATE TRIGGER audit_records_immutable BEFORE UPDATE OR DELETE ON audit_records
FOR EACH ROW EXECUTE FUNCTION reject_audit_row_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_checkpoints_immutable BEFORE UPDATE OR DELETE ON audit_checkpoints
FOR EACH ROW EXECUTE FUNCTION reject_audit_row_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_holds_immutable BEFORE UPDATE OR DELETE ON audit_retention_holds
FOR EACH ROW EXECUTE FUNCTION reject_audit_row_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_records_no_truncate BEFORE TRUNCATE ON audit_records
FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_checkpoints_no_truncate BEFORE TRUNCATE ON audit_checkpoints
FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_truncate();
--> statement-breakpoint
CREATE TRIGGER audit_holds_no_truncate BEFORE TRUNCATE ON audit_retention_holds
FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_truncate();
--> statement-breakpoint
CREATE ROLE canvas_audit_writer NOLOGIN;
--> statement-breakpoint
GRANT USAGE ON SCHEMA public TO canvas_audit_writer;
--> statement-breakpoint
GRANT SELECT, INSERT ON audit_records, audit_checkpoints, audit_retention_holds TO canvas_audit_writer;
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET "migration_id" = '0198bb0b-d192-7000-8000-000000000010', "version" = 9, "minimum_reader_version" = 1, "updated_at" = now()
WHERE "singleton_id" = 1 AND "migration_id" = '0198bb0b-d192-7000-8000-000000000009' AND "version" = 8 AND "minimum_reader_version" = 1;
