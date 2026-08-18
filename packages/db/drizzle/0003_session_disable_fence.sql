CREATE FUNCTION "canvas_enforce_session_user_state"() RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
	user_disabled boolean;
	current_session_version integer;
BEGIN
	SELECT "disabled", "session_version"
	INTO user_disabled, current_session_version
	FROM "user"
	WHERE "id" = NEW."user_id"
	FOR UPDATE;

	IF NOT FOUND
		OR user_disabled
		OR current_session_version <> NEW."user_session_version" THEN
		RAISE EXCEPTION USING
			ERRCODE = '23514',
			MESSAGE = 'session user state rejected',
			CONSTRAINT = 'session_user_state_fence';
	END IF;

	RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER "session_user_state_fence"
BEFORE INSERT ON "session"
FOR EACH ROW
EXECUTE FUNCTION "canvas_enforce_session_user_state"();
--> statement-breakpoint
UPDATE "canvas_schema_version"
SET
	"migration_id" = '0198bb0b-d192-7000-8000-000000000005',
	"version" = 4,
	"minimum_reader_version" = 1,
	"updated_at" = now()
WHERE
	"singleton_id" = 1
	AND "migration_id" = '0198bb0b-d192-7000-8000-000000000004'
	AND "version" = 3;
