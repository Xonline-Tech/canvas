import { expect, test } from "bun:test";
import { resolve } from "node:path";
import postgres from "postgres";
import {
  CURRENT_SCHEMA_VERSION,
  MIGRATION_ADVISORY_LOCK_ID,
  MigrationLockTimeoutError,
  MigrationStatementTimeoutError,
  runMigrations,
  SchemaVersionTooNewError,
} from "../../packages/db/src/index";
import { runCheckedMigrations } from "../../packages/db/src/migration-runner";
import {
  type PostgresFixture,
  startPostgresFixture,
} from "../../packages/testkit/src/postgres";

const root = resolve(import.meta.dir, "../..");
const migrationsFolder = resolve(root, "packages/db/drizzle");
const rollbackMigrationsFolder = resolve(root, "tests/fixtures/db/rollback");
const statementTimeoutMigrationsFolder = resolve(
  root,
  "tests/fixtures/db/statement-timeout",
);
const ROLLBACK_MANIFEST_SHA256 =
  "93db29f28cee1634ed21fa943be9f7b8ead5b4b9534ff150add846818a8b2b8a";
const TIMEOUT_MANIFEST_SHA256 =
  "d64c9104e357956bc0a8e2e918c2a1aba4105ad6d499ad73d2371f04b1337ee1";

const withPostgres = async (
  action: (fixture: PostgresFixture) => Promise<void>,
): Promise<void> => {
  const fixture = await startPostgresFixture();
  try {
    await action(fixture);
  } finally {
    await fixture.stop();
  }
};

test("fresh database migrates to head and reruns idempotently", async () => {
  await withPostgres(async (fixture) => {
    // Given / When
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<
        { readonly version: number; readonly migration_id: string }[]
      >`
        select version, migration_id
        from canvas_schema_version where singleton_id = 1
      `;
      const migrationTable = await sql<{ readonly relation: string | null }[]>`
        select to_regclass('public.__drizzle_migrations')::text as relation
      `;
      const metadata = await sql<
        { readonly hash: string; readonly created_at: string }[]
      >`
        select hash, created_at::text as created_at
        from __drizzle_migrations order by id
      `;

      // Then
      expect(rows).toEqual([
        {
          version: CURRENT_SCHEMA_VERSION,
          migration_id: "0198bb0b-d192-7000-8000-000000000011",
        },
      ]);
      expect(migrationTable).toEqual([{ relation: "__drizzle_migrations" }]);
      expect(metadata).toEqual([
        {
          hash: "5e5fd84bc5eee397362184feaebc2ca83118eeb8dbfc46bb96aa54687587b82a",
          created_at: "1786940224479",
        },
        {
          hash: "60c8b9ac837fba7622b01ed2a8c24d2ed681d8337fe9e5ea53a7632c959f5886",
          created_at: "1786940224480",
        },
        {
          hash: "ffcee06f77bae14183a2e09962910e3c3413633954fc92a853905ba5b324a9e1",
          created_at: "1787030960722",
        },
        {
          hash: "7fdf44174d53177cfac64a9518cdd49afdbccea76e757da5da20fa1cbafeff57",
          created_at: "1787479688941",
        },
        {
          hash: "6919de7abcbdfb24146389e306eec600d6d2154916aad10259a6dcd5b4a5728e",
          created_at: "1787494781493",
        },
        {
          hash: "cdfce0dd69de6585070a4bbadc481b35bb9e30950f849db8566d2c677673a401",
          created_at: "1787553097587",
        },
        {
          hash: "63d81c38b00712f0ce0dc16e60a9c5263774120c30fcf2d83f656f1b61df2091",
          created_at: "1787563137133",
        },
        {
          hash: "433aadf66b1fda87e8076901b4ec0f3ca62897cb72bf7852361c21bf558c243b",
          created_at: "1787567433469",
        },
        {
          hash: "168564636807c04d4d9121d7ef97a110d14ce4ad4833ccc9cbfbd901cccb724d",
          created_at: "1787570191725",
        },
        {
          hash: "8c106ed3f179fa3cf0d0ce0286522b3e2918fb0a6b9815e921023237e09a67f3",
          created_at: "1787576400000",
        },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

test("migration preserves production-shaped unrelated data", async () => {
  await withPostgres(async (fixture) => {
    // Given
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      await sql`create table existing_records (id integer primary key, value text not null)`;
      await sql`insert into existing_records (id, value) values (7, 'preserve')`;

      // When
      await runMigrations({
        databaseUrl: fixture.databaseUrl,
        migrationsFolder,
      });
      const rows = await sql<{ readonly id: number; readonly value: string }[]>`
        select id, value from existing_records
      `;

      // Then
      expect(rows).toEqual([{ id: 7, value: "preserve" }]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

test("failed migration transaction leaves no table or rows", async () => {
  await withPostgres(async (fixture) => {
    // Given / When
    await expect(
      runCheckedMigrations(
        {
          databaseUrl: fixture.databaseUrl,
          migrationsFolder: rollbackMigrationsFolder,
        },
        ROLLBACK_MANIFEST_SHA256,
      ),
    ).rejects.toThrow();
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<
        {
          readonly relation: string | null;
          readonly schemaVersion: string | null;
          readonly metadata: string | null;
        }[]
      >`
        select
          to_regclass('public.task3_rollback_probe')::text as relation,
          to_regclass('public.canvas_schema_version')::text as "schemaVersion",
          to_regclass('public.__drizzle_migrations')::text as metadata
      `;

      // Then
      expect(rows).toEqual([
        { relation: null, schemaVersion: null, metadata: null },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

test("long migration statement times out and rolls back its transaction", async () => {
  await withPostgres(async (fixture) => {
    // Given / When
    await expect(
      runCheckedMigrations(
        {
          databaseUrl: fixture.databaseUrl,
          migrationsFolder: statementTimeoutMigrationsFolder,
          migrationTimeoutMs: 100,
        },
        TIMEOUT_MANIFEST_SHA256,
      ),
    ).rejects.toBeInstanceOf(MigrationStatementTimeoutError);
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      const rows = await sql<
        {
          readonly relation: string | null;
          readonly schemaVersion: string | null;
          readonly metadata: string | null;
        }[]
      >`
        select
          to_regclass('public.task3_statement_timeout_probe')::text as relation,
          to_regclass('public.canvas_schema_version')::text as "schemaVersion",
          to_regclass('public.__drizzle_migrations')::text as metadata
      `;

      // Then
      expect(rows).toEqual([
        { relation: null, schemaVersion: null, metadata: null },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

test("held advisory lock causes bounded refusal without mutation", async () => {
  await withPostgres(async (fixture) => {
    // Given
    const holder = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    await holder`create table existing_records (id integer primary key)`;
    await holder`insert into existing_records (id) values (9)`;
    await holder`select pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`;
    try {
      // When / Then
      await expect(
        runMigrations({
          databaseUrl: fixture.databaseUrl,
          migrationsFolder,
          lockTimeoutMs: 100,
        }),
      ).rejects.toBeInstanceOf(MigrationLockTimeoutError);
      const rows = await holder<{ readonly id: number }[]>`
        select id from existing_records
      `;
      expect(rows).toEqual([{ id: 9 }]);
    } finally {
      await holder`select pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`;
      await holder.end({ timeout: 5 });
    }
  });
});

test("future schema version refuses startup without mutation", async () => {
  await withPostgres(async (fixture) => {
    // Given
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    await sql`
      update canvas_schema_version
      set version = ${CURRENT_SCHEMA_VERSION + 1}, updated_at = '2026-01-01T00:00:00Z'
      where singleton_id = 1
    `;
    try {
      // When / Then
      await expect(
        runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder }),
      ).rejects.toBeInstanceOf(SchemaVersionTooNewError);
      const rows = await sql<
        { readonly version: number; readonly updated_at: string }[]
      >`
        select version, updated_at::text from canvas_schema_version
        where singleton_id = 1
      `;
      expect(rows).toEqual([
        {
          version: CURRENT_SCHEMA_VERSION + 1,
          updated_at: "2026-01-01 00:00:00+00",
        },
      ]);
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});

test("schema version UUIDv7 constraint rejects a direct non-v7 value", async () => {
  await withPostgres(async (fixture) => {
    // Given
    await runMigrations({ databaseUrl: fixture.databaseUrl, migrationsFolder });
    const sql = postgres(fixture.databaseUrl.reveal(), { max: 1 });
    try {
      // When / Then
      await expect(
        sql`
          update canvas_schema_version
          set migration_id = '018f22e2-7c4f-4ccf-b8f2-f31d5c8498f4'
          where singleton_id = 1
        `.execute(),
      ).rejects.toThrow();
    } finally {
      await sql.end({ timeout: 5 });
    }
  });
});
