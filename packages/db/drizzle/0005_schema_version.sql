CREATE TABLE "storage_objects" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"project_id" varchar(36) NOT NULL,
	"object_key" text NOT NULL,
	"object_sha256" varchar(64) NOT NULL,
	"size_bytes" bigint NOT NULL,
	"content_type" varchar(128) NOT NULL,
	"encryption" varchar(32) NOT NULL,
	"probe_receipt_sha256" varchar(64),
	"multipart_upload_id" text,
	"state" varchar(16) DEFAULT 'initiated' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finalized_at" timestamp with time zone,
	"orphaned_at" timestamp with time zone,
	CONSTRAINT "storage_objects_id_uuid_v7_check" CHECK ("storage_objects"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("storage_objects"."id"::text from 15 for 1) = '7'
    and substring("storage_objects"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "storage_objects_sha256_check" CHECK ("storage_objects"."object_sha256" ~ '^[a-f0-9]{64}$'),
	CONSTRAINT "storage_objects_size_check" CHECK ("storage_objects"."size_bytes" >= 0),
	CONSTRAINT "storage_objects_state_check" CHECK ("storage_objects"."state" in ('initiated', 'finalized', 'orphaned', 'deleted')),
	CONSTRAINT "storage_objects_lifecycle_check" CHECK ("storage_objects"."state" <> 'finalized' or "storage_objects"."finalized_at" is not null)
);
--> statement-breakpoint
ALTER TABLE "storage_objects" ADD CONSTRAINT "storage_objects_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "storage_objects_project_key_unique" ON "storage_objects" USING btree ("project_id","object_key");--> statement-breakpoint
CREATE UNIQUE INDEX "storage_objects_project_digest_unique" ON "storage_objects" USING btree ("project_id","object_sha256");--> statement-breakpoint
CREATE INDEX "storage_objects_state_idx" ON "storage_objects" USING btree ("state","orphaned_at");
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET "migration_id" = '0198bb0b-d192-7000-8000-000000000007', "version" = 6, "minimum_reader_version" = 1, "updated_at" = now()
WHERE "singleton_id" = 1 AND "migration_id" = '0198bb0b-d192-7000-8000-000000000006' AND "version" = 5 AND "minimum_reader_version" = 1;
