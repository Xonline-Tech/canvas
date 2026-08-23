import { expect, test } from "bun:test";
import { resolve } from "node:path";
import postgres from "postgres";
import {
  CURRENT_SCHEMA_VERSION,
  runMigrations,
  SchemaReaderTooOldError,
} from "../../packages/db/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const migrationsFolder = resolve(import.meta.dir, "../../packages/db/drizzle");

test("SQL boundary preserves lowercase UUIDv7 lexical bytes", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      // When
      await sql`
        update canvas_schema_version
        set migration_id = '018f22e2-7c4f-7ccf-8abc-f31d5c8498f4'
        where singleton_id = 1
      `;
      const rows = await sql<{ readonly migration_id: string }[]>`
        select migration_id from canvas_schema_version where singleton_id = 1
      `;

      // Then
      expect(rows).toEqual([
        { migration_id: "018f22e2-7c4f-7ccf-8abc-f31d5c8498f4" },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});

test("SQL boundary rejects uppercase, v4, and invalid-variant identifiers", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      // When / Then
      for (const migrationId of [
        "018F22E2-7C4F-7CCF-B8F2-F31D5C8498F4",
        "018f22e2-7c4f-4ccf-b8f2-f31d5c8498f4",
        "018f22e2-7c4f-7ccf-78f2-f31d5c8498f4",
      ]) {
        await expect(
          sql`
            update canvas_schema_version
            set migration_id = ${migrationId}
            where singleton_id = 1
          `.execute(),
        ).rejects.toThrow();
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});

test("SQL boundary enforces all schema-version invariants", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      // When / Then
      for (const statement of [
        sql`update canvas_schema_version set version = 0 where singleton_id = 1`,
        sql`update canvas_schema_version set minimum_reader_version = 0 where singleton_id = 1`,
        sql`update canvas_schema_version set minimum_reader_version = version + 1 where singleton_id = 1`,
      ]) {
        await expect(statement.execute()).rejects.toThrow();
      }
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});

test("valid future state with matching minimum reader reports reader too old", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const futureVersion = CURRENT_SCHEMA_VERSION + 1;
      await sql`
        update canvas_schema_version
        set version = ${futureVersion}, minimum_reader_version = ${futureVersion}
        where singleton_id = 1
      `;

      // When / Then
      await expect(
        runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
      ).rejects.toBeInstanceOf(SchemaReaderTooOldError);
      const rows = await sql<
        { readonly version: number; readonly minimum_reader_version: number }[]
      >`
        select version, minimum_reader_version from canvas_schema_version
      `;
      expect(rows).toEqual([
        {
          version: futureVersion,
          minimum_reader_version: futureVersion,
        },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});
