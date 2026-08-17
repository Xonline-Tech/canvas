import { expect, test } from "bun:test";
import { resolve } from "node:path";
import postgres from "postgres";
import {
  CURRENT_SCHEMA_VERSION,
  loadMigrationPlan,
  migrationStatements,
  runMigrations,
} from "../../packages/db/src/index";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const migrationsFolder = resolve(import.meta.dir, "../../packages/db/drizzle");

test("validated older schema prefix migrates to the exact current head", async () => {
  // Given
  const fixture = await startPostgresFixture();
  try {
    const plan = loadMigrationPlan(migrationsFolder);
    const first = plan.migrations[0];
    if (first === undefined) throw new Error("first migration missing");
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      await sql.begin(async (transaction) => {
        await transaction`
          create table public.__drizzle_migrations (
            id serial primary key,
            hash text not null,
            created_at bigint not null
          )
        `;
        for (const statement of migrationStatements(migrationsFolder, first)) {
          await transaction.unsafe(statement);
        }
        await transaction`
          insert into public.__drizzle_migrations (hash, created_at)
          values (${first.sqlSha256}, ${first.createdAt})
        `;
      });

      // When
      await runMigrations({
        databaseUrl: fixture.databaseUrl,
        migrationsFolder,
      });
      const rows = await sql<
        { readonly version: number; readonly migration_id: string }[]
      >`
        select version, migration_id from canvas_schema_version
      `;
      const metadata = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;

      // Then
      expect(rows).toEqual([
        {
          version: CURRENT_SCHEMA_VERSION,
          migration_id: "018f22e2-7c4f-7ccf-9abc-f31d5c8498f4",
        },
      ]);
      expect(metadata).toEqual([{ count: "2" }]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
});
