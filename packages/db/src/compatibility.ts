import type { Sql, TransactionSql } from "postgres";

type CompatibilitySql = Sql | TransactionSql;

export type SchemaVersionState = {
  readonly migrationId: string;
  readonly version: number;
  readonly minimumReaderVersion: number;
};

export class SchemaVersionMissingError extends Error {
  readonly name = "SchemaVersionMissingError";

  constructor() {
    super("database schema version singleton is missing");
  }
}

export class SchemaVersionTooNewError extends Error {
  readonly name = "SchemaVersionTooNewError";

  constructor(
    readonly databaseVersion: number,
    readonly supportedVersion: number,
  ) {
    super(
      `database schema version ${databaseVersion} exceeds supported version ${supportedVersion}`,
    );
  }
}

export class SchemaReaderTooOldError extends Error {
  readonly name = "SchemaReaderTooOldError";

  constructor(
    readonly requiredReaderVersion: number,
    readonly applicationReaderVersion: number,
  ) {
    super(
      `database requires reader version ${requiredReaderVersion} but application is ${applicationReaderVersion}`,
    );
  }
}

export class SchemaHeadMismatchError extends Error {
  readonly name = "SchemaHeadMismatchError";

  constructor(
    readonly databaseVersion: number,
    readonly expectedVersion: number,
  ) {
    super(
      `database schema head ${databaseVersion} does not equal expected version ${expectedVersion}`,
    );
  }
}

export const assertSchemaCompatible = (
  state: SchemaVersionState,
  applicationReaderVersion: number,
): void => {
  if (state.minimumReaderVersion > applicationReaderVersion) {
    throw new SchemaReaderTooOldError(
      state.minimumReaderVersion,
      applicationReaderVersion,
    );
  }
  if (state.version > applicationReaderVersion) {
    throw new SchemaVersionTooNewError(state.version, applicationReaderVersion);
  }
};

export const assertSchemaHead = (
  state: SchemaVersionState,
  expectedVersion: number,
): void => {
  if (state.version !== expectedVersion) {
    throw new SchemaHeadMismatchError(state.version, expectedVersion);
  }
};

export const readSchemaVersion = async (
  sql: CompatibilitySql,
): Promise<SchemaVersionState> => {
  const rows = await sql<
    {
      readonly migration_id: string;
      readonly version: number;
      readonly minimum_reader_version: number;
    }[]
  >`
    select migration_id, version, minimum_reader_version
    from canvas_schema_version
    where singleton_id = 1
  `;
  const row = rows[0];
  if (row === undefined) throw new SchemaVersionMissingError();
  return {
    migrationId: row.migration_id,
    version: row.version,
    minimumReaderVersion: row.minimum_reader_version,
  };
};

export const readSchemaVersionIfPresent = async (
  sql: CompatibilitySql,
): Promise<SchemaVersionState | undefined> => {
  const rows = await sql<{ readonly relation: string | null }[]>`
    select to_regclass('public.canvas_schema_version')::text as relation
  `;
  return rows[0]?.relation === null || rows[0] === undefined
    ? undefined
    : readSchemaVersion(sql);
};
