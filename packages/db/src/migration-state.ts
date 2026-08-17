import type { Sql, TransactionSql } from "postgres";
import {
  assertSchemaCompatible,
  readSchemaVersion,
  type SchemaVersionState,
} from "./compatibility";
import { MIGRATIONS_SCHEMA, MIGRATIONS_TABLE } from "./migration-config";
import type { MigrationPlan } from "./migration-manifest";
import { CURRENT_SCHEMA_VERSION } from "./schema";

type MigrationSql = Sql | TransactionSql;

export type MigrationDatabaseState = {
  readonly appliedCount: number;
  readonly head?: SchemaVersionState;
};

export class MigrationStateError extends Error {
  readonly name = "MigrationStateError";
}

const relationExists = async (
  sql: MigrationSql,
  qualifiedName: string,
): Promise<boolean> => {
  const rows = await sql<{ readonly relation: string | null }[]>`
    select to_regclass(${qualifiedName})::text as relation
  `;
  return rows[0]?.relation !== null && rows[0]?.relation !== undefined;
};

const assertHead = (
  actual: SchemaVersionState,
  expected: MigrationPlan["migrations"][number],
): void => {
  if (
    actual.migrationId !== expected.migrationId ||
    actual.version !== expected.version ||
    actual.minimumReaderVersion !== expected.minimumReaderVersion
  ) {
    throw new MigrationStateError(
      "application schema head differs from manifest",
    );
  }
};

export const inspectMigrationState = async (
  sql: MigrationSql,
  plan: MigrationPlan,
): Promise<MigrationDatabaseState> => {
  const metadataExists = await relationExists(
    sql,
    `${MIGRATIONS_SCHEMA}.${MIGRATIONS_TABLE}`,
  );
  const applicationExists = await relationExists(
    sql,
    `${MIGRATIONS_SCHEMA}.canvas_schema_version`,
  );
  if (!metadataExists && !applicationExists) return { appliedCount: 0 };
  if (!metadataExists || !applicationExists) {
    throw new MigrationStateError(
      "migration metadata and application schema presence differ",
    );
  }
  const rows = await sql<
    { readonly hash: string; readonly created_at: string }[]
  >`
    select hash, created_at::text as created_at
    from ${sql(MIGRATIONS_SCHEMA)}.${sql(MIGRATIONS_TABLE)}
    order by id
  `;
  if (rows.length === 0 || rows.length > plan.migrations.length) {
    throw new MigrationStateError("migration metadata row count is invalid");
  }
  for (const [index, row] of rows.entries()) {
    const expected = plan.migrations[index];
    if (
      expected === undefined ||
      row.hash !== expected.sqlSha256 ||
      row.created_at !== String(expected.createdAt)
    ) {
      throw new MigrationStateError("migration metadata differs from manifest");
    }
  }
  const head = await readSchemaVersion(sql);
  assertSchemaCompatible(head, CURRENT_SCHEMA_VERSION);
  const expectedHead = plan.migrations[rows.length - 1];
  if (expectedHead === undefined) {
    throw new MigrationStateError("migration manifest head is missing");
  }
  assertHead(head, expectedHead);
  return { appliedCount: rows.length, head };
};

export const assertCurrentMigrationState = (
  state: MigrationDatabaseState,
  plan: MigrationPlan,
): void => {
  if (
    state.appliedCount !== plan.migrations.length ||
    state.head === undefined
  ) {
    throw new MigrationStateError(
      "database is not at the committed migration head",
    );
  }
  const expectedHead = plan.migrations.at(-1);
  if (expectedHead === undefined) {
    throw new MigrationStateError("migration manifest is empty");
  }
  assertHead(state.head, expectedHead);
};
