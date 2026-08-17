CREATE TABLE "canvas_schema_version" (
	"singleton_id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"migration_id" varchar(36) NOT NULL,
	"version" integer NOT NULL,
	"minimum_reader_version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "canvas_schema_version_singleton" CHECK ("canvas_schema_version"."singleton_id" = 1),
	CONSTRAINT "canvas_schema_version_uuid_v7" CHECK ("canvas_schema_version"."migration_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("canvas_schema_version"."migration_id"::text from 15 for 1) = '7'
    and substring("canvas_schema_version"."migration_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "canvas_schema_version_positive" CHECK ("canvas_schema_version"."version" > 0),
	CONSTRAINT "canvas_schema_reader_version_positive" CHECK ("canvas_schema_version"."minimum_reader_version" > 0),
	CONSTRAINT "canvas_schema_reader_not_ahead" CHECK ("canvas_schema_version"."minimum_reader_version" <= "canvas_schema_version"."version")
);
--> statement-breakpoint
INSERT INTO "canvas_schema_version" ("singleton_id", "migration_id", "version", "minimum_reader_version")
VALUES (1, '018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4', 1, 1);
