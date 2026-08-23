CREATE TABLE "canvases" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"project_id" varchar(36) NOT NULL,
	"name" text NOT NULL,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "canvases_id_uuid_v7_check" CHECK ("canvases"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("canvases"."id"::text from 15 for 1) = '7'
    and substring("canvases"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "canvases_project_uuid_v7_check" CHECK ("canvases"."project_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("canvases"."project_id"::text from 15 for 1) = '7'
    and substring("canvases"."project_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "canvases_lifecycle_check" CHECK ("canvases"."deleted_at" is null or "canvases"."archived_at" is null)
);
--> statement-breakpoint
CREATE TABLE "organizations" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_singleton_unique" UNIQUE("singleton"),
	CONSTRAINT "organizations_id_uuid_v7_check" CHECK ("organizations"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("organizations"."id"::text from 15 for 1) = '7'
    and substring("organizations"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "organizations_singleton_check" CHECK ("organizations"."singleton" = true)
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"organization_id" varchar(36) NOT NULL,
	"name" text NOT NULL,
	"slug" varchar(63) NOT NULL,
	"acl_version" integer DEFAULT 1 NOT NULL,
	"archived_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "projects_id_uuid_v7_check" CHECK ("projects"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("projects"."id"::text from 15 for 1) = '7'
    and substring("projects"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "projects_acl_version_check" CHECK ("projects"."acl_version" > 0),
	CONSTRAINT "projects_lifecycle_check" CHECK ("projects"."deleted_at" is null or "projects"."archived_at" is null)
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" varchar(36) NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"role" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_members_project_id_user_id_pk" PRIMARY KEY("project_id","user_id"),
	CONSTRAINT "project_members_project_uuid_v7_check" CHECK ("project_members"."project_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("project_members"."project_id"::text from 15 for 1) = '7'
    and substring("project_members"."project_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "project_members_user_uuid_v7_check" CHECK ("project_members"."user_id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("project_members"."user_id"::text from 15 for 1) = '7'
    and substring("project_members"."user_id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "project_members_role_check" CHECK ("project_members"."role" in ('Owner', 'Editor', 'Viewer'))
);
--> statement-breakpoint
ALTER TABLE "canvases" ADD CONSTRAINT "canvases_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "canvases_project_active_idx" ON "canvases" USING btree ("project_id","deleted_at");--> statement-breakpoint
CREATE UNIQUE INDEX "projects_organization_slug_unique" ON "projects" USING btree ("organization_id","slug");--> statement-breakpoint
CREATE INDEX "projects_organization_active_idx" ON "projects" USING btree ("organization_id","deleted_at");--> statement-breakpoint
CREATE INDEX "project_members_user_idx" ON "project_members" USING btree ("user_id","project_id");
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET
	"migration_id" = '0198bb0b-d192-7000-8000-000000000006',
	"version" = 5,
	"minimum_reader_version" = 1,
	"updated_at" = now()
WHERE
	"singleton_id" = 1
	AND "migration_id" = '0198bb0b-d192-7000-8000-000000000005'
	AND "version" = 4
	AND "minimum_reader_version" = 1;
