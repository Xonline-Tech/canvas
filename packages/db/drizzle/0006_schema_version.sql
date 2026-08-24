CREATE TABLE "prompts" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"project_id" varchar(36) NOT NULL,
	"name" text NOT NULL,
	"slug" varchar(63) NOT NULL,
	"next_version" integer DEFAULT 1 NOT NULL,
	"hidden_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompts_project_id_id_unique" UNIQUE("project_id","id"),
	CONSTRAINT "prompts_id_uuid_v7_check" CHECK ("prompts"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompts"."id"::text from 15 for 1) = '7'
    and substring("prompts"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompts_project_uuid_v7_check" CHECK ("prompts"."project_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompts"."project_id"::text from 15 for 1) = '7'
    and substring("prompts"."project_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompts_next_version_check" CHECK ("prompts"."next_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "prompt_references" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"project_id" varchar(36) NOT NULL,
	"prompt_id" varchar(36) NOT NULL,
	"prompt_version_id" varchar(36) NOT NULL,
	"canvas_id" varchar(36) NOT NULL,
	"reference_key" varchar(120) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompt_references_canvas_key_unique" UNIQUE("canvas_id","reference_key"),
	CONSTRAINT "prompt_references_id_uuid_v7_check" CHECK ("prompt_references"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_references"."id"::text from 15 for 1) = '7'
    and substring("prompt_references"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_references_project_uuid_v7_check" CHECK ("prompt_references"."project_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_references"."project_id"::text from 15 for 1) = '7'
    and substring("prompt_references"."project_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_references_prompt_uuid_v7_check" CHECK ("prompt_references"."prompt_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_references"."prompt_id"::text from 15 for 1) = '7'
    and substring("prompt_references"."prompt_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_references_version_uuid_v7_check" CHECK ("prompt_references"."prompt_version_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_references"."prompt_version_id"::text from 15 for 1) = '7'
    and substring("prompt_references"."prompt_version_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_references_canvas_uuid_v7_check" CHECK ("prompt_references"."canvas_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_references"."canvas_id"::text from 15 for 1) = '7'
    and substring("prompt_references"."canvas_id"::text from 20 for 1) ~ '^[89ab]$')
);
--> statement-breakpoint
CREATE TABLE "prompt_versions" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"prompt_id" varchar(36) NOT NULL,
	"version" integer NOT NULL,
	"body" text NOT NULL,
	"variables" jsonb NOT NULL,
	"metadata" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "prompt_versions_prompt_version_unique" UNIQUE("prompt_id","version"),
	CONSTRAINT "prompt_versions_prompt_id_id_unique" UNIQUE("prompt_id","id"),
	CONSTRAINT "prompt_versions_id_uuid_v7_check" CHECK ("prompt_versions"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_versions"."id"::text from 15 for 1) = '7'
    and substring("prompt_versions"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_versions_prompt_uuid_v7_check" CHECK ("prompt_versions"."prompt_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("prompt_versions"."prompt_id"::text from 15 for 1) = '7'
    and substring("prompt_versions"."prompt_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "prompt_versions_number_check" CHECK ("prompt_versions"."version" > 0),
	CONSTRAINT "prompt_versions_body_bytes_check" CHECK (octet_length("prompt_versions"."body") between 1 and 65536),
	CONSTRAINT "prompt_versions_variables_check" CHECK (jsonb_typeof("prompt_versions"."variables") = 'array' and pg_column_size("prompt_versions"."variables") <= 32768),
	CONSTRAINT "prompt_versions_metadata_check" CHECK (jsonb_typeof("prompt_versions"."metadata") = 'object' and pg_column_size("prompt_versions"."metadata") <= 16384)
);
--> statement-breakpoint
ALTER TABLE "prompts" ADD CONSTRAINT "prompts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_references" ADD CONSTRAINT "prompt_references_canvas_id_canvases_id_fk" FOREIGN KEY ("canvas_id") REFERENCES "public"."canvases"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_references" ADD CONSTRAINT "prompt_references_project_prompt_fk" FOREIGN KEY ("project_id","prompt_id") REFERENCES "public"."prompts"("project_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_references" ADD CONSTRAINT "prompt_references_prompt_version_fk" FOREIGN KEY ("prompt_id","prompt_version_id") REFERENCES "public"."prompt_versions"("prompt_id","id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "prompt_versions" ADD CONSTRAINT "prompt_versions_prompt_id_prompts_id_fk" FOREIGN KEY ("prompt_id") REFERENCES "public"."prompts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "prompts_project_slug_unique" ON "prompts" USING btree ("project_id","slug");--> statement-breakpoint
CREATE INDEX "prompts_project_visible_idx" ON "prompts" USING btree ("project_id","hidden_at");--> statement-breakpoint
CREATE INDEX "prompt_references_version_idx" ON "prompt_references" USING btree ("prompt_version_id");--> statement-breakpoint
CREATE INDEX "prompt_references_project_idx" ON "prompt_references" USING btree ("project_id","id");--> statement-breakpoint
CREATE INDEX "prompt_versions_prompt_created_idx" ON "prompt_versions" USING btree ("prompt_id","created_at");
--> statement-breakpoint
CREATE FUNCTION reject_prompt_version_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'prompt versions are immutable' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER prompt_versions_immutable
BEFORE UPDATE OR DELETE ON prompt_versions
FOR EACH ROW EXECUTE FUNCTION reject_prompt_version_mutation();
--> statement-breakpoint
CREATE FUNCTION validate_prompt_reference_scope() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	IF NOT EXISTS (
		SELECT 1 FROM canvases
		WHERE id = NEW.canvas_id AND project_id = NEW.project_id AND deleted_at IS NULL
	) THEN
		RAISE EXCEPTION 'prompt reference scope is invalid' USING ERRCODE = '23514';
	END IF;
	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER prompt_references_scope
BEFORE INSERT ON prompt_references
FOR EACH ROW EXECUTE FUNCTION validate_prompt_reference_scope();
--> statement-breakpoint
CREATE FUNCTION reject_prompt_reference_update() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
	RAISE EXCEPTION 'prompt references are immutable' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER prompt_references_immutable
BEFORE UPDATE ON prompt_references
FOR EACH ROW EXECUTE FUNCTION reject_prompt_reference_update();
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET "migration_id" = '0198bb0b-d192-7000-8000-000000000008', "version" = 7, "minimum_reader_version" = 1, "updated_at" = now()
WHERE "singleton_id" = 1 AND "migration_id" = '0198bb0b-d192-7000-8000-000000000007' AND "version" = 6 AND "minimum_reader_version" = 1;
