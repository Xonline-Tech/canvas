import { expect, test } from "bun:test";
import { resolve } from "node:path";
import postgres, { type Sql } from "postgres";
import { runMigrations } from "../../packages/db/src/index";
import { MigrationStateError } from "../../packages/db/src/migration-state";
import { startPostgresFixture } from "../../packages/testkit/src/postgres";

const migrationsFolder = resolve(import.meta.dir, "../../packages/db/drizzle");

const withMigratedDatabase = async (
  mutate: (sql: Sql) => Promise<void>,
  assertDrift: (sql: Sql) => Promise<void>,
): Promise<void> => {
  const fixture = await startPostgresFixture();
  try {
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      await sql`create table preserved_records (id integer primary key)`;
      await sql`insert into preserved_records (id) values (37)`;
      await mutate(sql);

      await expect(
        runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
      ).rejects.toBeInstanceOf(MigrationStateError);
      const marker = await sql<{ readonly id: number }[]>`
        select id from preserved_records
      `;
      expect(marker).toEqual([{ id: 37 }]);
      await assertDrift(sql);
    } finally {
      await sql.end({ timeout: 5 });
    }
  } finally {
    await fixture.stop();
  }
};

test("altered migration hash fails without database mutation", async () => {
  await withMigratedDatabase(
    async (sql) => {
      await sql`
        update __drizzle_migrations set hash = ${"0".repeat(64)} where id = 1
      `;
    },
    async (sql) => {
      const rows = await sql<{ readonly hash: string }[]>`
        select hash from __drizzle_migrations order by id
      `;
      expect(rows[0]).toEqual({ hash: "0".repeat(64) });
      expect(rows).toHaveLength(10);
    },
  );
});

test("altered migration created_at fails without database mutation", async () => {
  await withMigratedDatabase(
    async (sql) => {
      await sql`update __drizzle_migrations set created_at = created_at + 1`;
    },
    async (sql) => {
      const rows = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;
      expect(rows).toEqual([{ count: "10" }]);
    },
  );
});

test("altered application migration ID fails without database mutation", async () => {
  const changed = "018f22e2-7c4f-7ccf-8abc-f31d5c8498f4";
  await withMigratedDatabase(
    async (sql) => {
      await sql`
        update canvas_schema_version set migration_id = ${changed}
        where singleton_id = 1
      `;
    },
    async (sql) => {
      const rows = await sql<{ readonly migration_id: string }[]>`
        select migration_id from canvas_schema_version
      `;
      expect(rows).toEqual([{ migration_id: changed }]);
    },
  );
});

test("missing migration metadata row fails without database mutation", async () => {
  await withMigratedDatabase(
    async (sql) => {
      await sql`delete from __drizzle_migrations`;
    },
    async (sql) => {
      const rows = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;
      expect(rows).toEqual([{ count: "0" }]);
    },
  );
});

test("extra migration metadata row fails without database mutation", async () => {
  await withMigratedDatabase(
    async (sql) => {
      await sql`
        insert into __drizzle_migrations (hash, created_at)
        values (${"f".repeat(64)}, 999)
      `;
    },
    async (sql) => {
      const rows = await sql<{ readonly count: string }[]>`
        select count(*)::text as count from __drizzle_migrations
      `;
      expect(rows).toEqual([{ count: "11" }]);
    },
  );
});
