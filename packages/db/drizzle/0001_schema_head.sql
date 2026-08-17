UPDATE "canvas_schema_version"
SET
	"migration_id" = '018f22e2-7c4f-7ccf-9abc-f31d5c8498f4',
	"version" = 2,
	"minimum_reader_version" = 1,
	"updated_at" = now()
WHERE
	"singleton_id" = 1
	AND "migration_id" = '018f22e2-7c4f-7ccf-b8f2-f31d5c8498f4'
	AND "version" = 1;
