import { expect, test } from "bun:test";
import { resolve } from "node:path";
import postgres from "postgres";
import {
  MIGRATION_ADVISORY_LOCK_ID,
  runMigrations,
} from "../../packages/db/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const migrationsFolder = resolve(import.meta.dir, "../../packages/db/drizzle");

test("concurrent migration runners serialize to one metadata row", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    // When
    await Promise.all([
      runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
      runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
    ]);
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;

      // Then
      expect(rows).toEqual([{ count: "10" }]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});

test("migration proceeds after advisory lock holder connection dies", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    const holder = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    await holder`select pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`;

    // When
    await holder.end({ timeout: 0 });
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });

    // Then
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;
      expect(rows).toEqual([{ count: "10" }]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});
