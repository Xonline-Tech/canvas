DROP TRIGGER prompt_references_immutable ON prompt_references;
--> statement-breakpoint
CREATE TRIGGER prompt_references_immutable
BEFORE UPDATE OR DELETE ON prompt_references
FOR EACH ROW EXECUTE FUNCTION reject_prompt_reference_update();
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET "migration_id" = '0198bb0b-d192-7000-8000-000000000009', "version" = 8, "minimum_reader_version" = 1, "updated_at" = now()
WHERE "singleton_id" = 1 AND "migration_id" = '0198bb0b-d192-7000-8000-000000000008' AND "version" = 7 AND "minimum_reader_version" = 1;
