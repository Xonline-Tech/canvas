CREATE TABLE "task3_rollback_probe" (
	"id" integer PRIMARY KEY,
	"value" text NOT NULL
);
--> statement-breakpoint
INSERT INTO "task3_rollback_probe" ("id", "value") VALUES (1, 'must roll back');
--> statement-breakpoint
SELECT missing_task3_rollback_function();
