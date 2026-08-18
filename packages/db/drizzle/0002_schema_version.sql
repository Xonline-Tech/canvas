CREATE TABLE "account" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" varchar(36) NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "account_id_uuid_v7_check" CHECK ("account"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("account"."id"::text from 15 for 1) = '7'
    and substring("account"."id"::text from 20 for 1) ~ '^[89ab]$')
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"token" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"user_id" varchar(36) NOT NULL,
	"user_session_version" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "session_id_uuid_v7_check" CHECK ("session"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("session"."id"::text from 15 for 1) = '7'
    and substring("session"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "session_user_session_version_check" CHECK ("session"."user_session_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "auth_setup_state" (
	"id" integer PRIMARY KEY NOT NULL,
	"token_digest" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"state" varchar(16) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "auth_setup_singleton_check" CHECK ("auth_setup_state"."id" = 1),
	CONSTRAINT "auth_setup_digest_check" CHECK ("auth_setup_state"."token_digest" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "auth_setup_state_check" CHECK ("auth_setup_state"."state" in ('pending', 'consumed', 'disabled'))
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" varchar(16) DEFAULT 'Member' NOT NULL,
	"disabled" boolean DEFAULT false NOT NULL,
	"session_version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_id_uuid_v7_check" CHECK ("user"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("user"."id"::text from 15 for 1) = '7'
    and substring("user"."id"::text from 20 for 1) ~ '^[89ab]$'),
	CONSTRAINT "user_role_check" CHECK ("user"."role" in ('Admin', 'Member')),
	CONSTRAINT "user_session_version_check" CHECK ("user"."session_version" > 0)
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "verification_id_uuid_v7_check" CHECK ("verification"."id"::text ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and substring("verification"."id"::text from 15 for 1) = '7'
    and substring("verification"."id"::text from 20 for 1) ~ '^[89ab]$')
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_idx" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "session_token_unique" ON "session" USING btree ("token");--> statement-breakpoint
CREATE INDEX "session_user_id_idx" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_email_unique" ON "user" USING btree ("email");--> statement-breakpoint
CREATE INDEX "verification_identifier_idx" ON "verification" USING btree ("identifier");
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET
	"migration_id" = '0198bb0b-d192-7000-8000-000000000004',
	"version" = 3,
	"minimum_reader_version" = 1,
	"updated_at" = now()
WHERE
	"singleton_id" = 1
	AND "migration_id" = '018f22e2-7c4f-7ccf-9abc-f31d5c8498f4'
	AND "version" = 2;
