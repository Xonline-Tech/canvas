import type { SecretValue } from "@canvas/contracts";
import postgres from "postgres";
import { assertSchemaCompatible, assertSchemaHead } from "./compatibility";
import {
  EXPECTED_MIGRATION_MANIFEST_SHA256,
  MIGRATIONS_SCHEMA,
  MIGRATIONS_TABLE,
} from "./migration-config";
import { loadMigrationPlan, migrationStatements } from "./migration-manifest";
import {
  assertCurrentMigrationState,
  inspectMigrationState,
  MigrationStateError,
} from "./migration-state";
import { CURRENT_SCHEMA_VERSION } from "./schema";

export const MIGRATION_ADVISORY_LOCK_ID = 7_410_683_3 as const;
const DEFAULT_LOCK_TIMEOUT_MS = 5_000 as const;
const DEFAULT_MIGRATION_TIMEOUT_MS = 30_000 as const;

export type MigrationOptions = {
  readonly databaseUrl: SecretValue;
  readonly migrationsFolder: string;
  readonly lockTimeoutMs?: number;
  readonly migrationTimeoutMs?: number;
};

export class MigrationLockTimeoutError extends Error {
  readonly name = "MigrationLockTimeoutError";

  constructor(
    readonly timeoutMs: number,
    options?: ErrorOptions,
  ) {
    super(
      `migration advisory lock was not acquired within ${timeoutMs}ms`,
      options,
    );
  }
}

export class InvalidMigrationOptionsError extends Error {
  readonly name = "InvalidMigrationOptionsError";

  constructor(
    readonly optionName: "lockTimeoutMs" | "migrationTimeoutMs",
    readonly timeoutMs: number,
  ) {
    super(`${optionName} is outside its bounded range: ${timeoutMs}`);
  }
}

export class MigrationStatementTimeoutError extends Error {
  readonly name = "MigrationStatementTimeoutError";

  constructor(
    readonly timeoutMs: number,
    options?: ErrorOptions,
  ) {
    super(`migration statement exceeded ${timeoutMs}ms`, options);
  }
}

const timeout = (
  name: "lockTimeoutMs" | "migrationTimeoutMs",
  value: number,
  maximum: number,
): number => {
  if (!Number.isInteger(value) || value < 1 || value > maximum) {
    throw new InvalidMigrationOptionsError(name, value);
  }
  return value;
};

export const runCheckedMigrations = async (
  options: MigrationOptions,
  expectedManifestSha256: string = EXPECTED_MIGRATION_MANIFEST_SHA256,
): Promise<void> => {
  const lockTimeoutMs = timeout(
    "lockTimeoutMs",
    options.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS,
    60_000,
  );
  const migrationTimeoutMs = timeout(
    "migrationTimeoutMs",
    options.migrationTimeoutMs ?? DEFAULT_MIGRATION_TIMEOUT_MS,
    300_000,
  );
  const plan = loadMigrationPlan(
    options.migrationsFolder,
    expectedManifestSha256,
  );
  const client = postgres(options.databaseUrl.reveal(), {
    max: 1,
    connect_timeout: 10,
    idle_timeout: 20,
    max_lifetime: 1_800,
  });
  let locked = false;
  try {
    await client`select set_config('lock_timeout', ${`${lockTimeoutMs}ms`}, false)`;
    try {
      await client`select pg_advisory_lock(${MIGRATION_ADVISORY_LOCK_ID})`;
      locked = true;
    } catch (error) {
      if (error instanceof postgres.PostgresError && error.code === "55P03") {
        throw new MigrationLockTimeoutError(lockTimeoutMs, { cause: error });
      }
      throw error;
    }
    await client`select set_config('statement_timeout', ${`${migrationTimeoutMs}ms`}, false)`;
    const before = await inspectMigrationState(client, plan);
    if (before.head !== undefined) {
      assertSchemaCompatible(before.head, CURRENT_SCHEMA_VERSION);
    }
    const pending = plan.migrations.slice(before.appliedCount);
    if (pending.length > 0) {
      try {
        await client.begin(async (transaction) => {
          if (before.appliedCount === 0) {
            await transaction`create schema if not exists ${transaction(MIGRATIONS_SCHEMA)}`;
            await transaction`
              create table ${transaction(MIGRATIONS_SCHEMA)}.${transaction(MIGRATIONS_TABLE)} (
                id serial primary key,
                hash text not null,
                created_at bigint not null
              )
            `;
          }
          for (const migration of pending) {
            for (const statement of migrationStatements(
              options.migrationsFolder,
              migration,
            )) {
              await transaction.unsafe(statement);
            }
            await transaction`
              insert into ${transaction(MIGRATIONS_SCHEMA)}.${transaction(MIGRATIONS_TABLE)}
                (hash, created_at)
              values (${migration.sqlSha256}, ${migration.createdAt})
            `;
          }
          assertCurrentMigrationState(
            await inspectMigrationState(transaction, plan),
            plan,
          );
        });
      } catch (error) {
        if (error instanceof postgres.PostgresError && error.code === "57014") {
          throw new MigrationStatementTimeoutError(migrationTimeoutMs, {
            cause: error,
          });
        }
        throw error;
      }
    }
    const finalState = await inspectMigrationState(client, plan);
    assertCurrentMigrationState(finalState, plan);
    if (finalState.head === undefined) {
      throw new MigrationStateError("migration head missing after validation");
    }
    assertSchemaCompatible(finalState.head, CURRENT_SCHEMA_VERSION);
    assertSchemaHead(finalState.head, CURRENT_SCHEMA_VERSION);
  } finally {
    try {
      if (locked) {
        await client`select pg_advisory_unlock(${MIGRATION_ADVISORY_LOCK_ID})`;
      }
    } finally {
      await client.end({ timeout: 5 });
    }
  }
};
