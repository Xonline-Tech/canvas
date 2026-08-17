import { expect, test } from "bun:test";
import {
  cpSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import postgres from "postgres";
import { runMigrations } from "../../packages/db/src/index";
import { MigrationPlanError } from "../../packages/db/src/migration-manifest";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const source = resolve(import.meta.dir, "../../packages/db/drizzle");

test("manifest drift fails before creating bookkeeping or application tables", async () => {
  // Given
  const sandbox = mkdtempSync(join(tmpdir(), "canvas-manifest-sql-"));
  const migrationsFolder = resolve(sandbox, "drizzle");
  cpSync(source, migrationsFolder, { recursive: true });
  const manifestPath = resolve(migrationsFolder, "manifest.json");
  writeFileSync(manifestPath, `${readFileSync(manifestPath, "utf8")}\n`);
  const fixture = await startPostgresFixture();

  try {
    // When
    await expect(
      runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
    ).rejects.toBeInstanceOf(MigrationPlanError);
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<
        {
          readonly metadata: string | null;
          readonly application: string | null;
        }[]
      >`
        select
          to_regclass('public.__drizzle_migrations')::text as metadata,
          to_regclass('public.canvas_schema_version')::text as application
      `;

      // Then
      expect(rows).toEqual([{ metadata: null, application: null }]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
    rmSync(sandbox, { force: true, recursive: true });
  }
});
