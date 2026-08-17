CREATE TABLE "task3_statement_timeout_probe" (
	"id" integer PRIMARY KEY
);
--> statement-breakpoint
SELECT pg_sleep(1);
