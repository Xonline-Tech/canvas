import type { SecretValue } from "@canvas/contracts";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres, { type Sql } from "postgres";
import * as schema from "./schema";

export type Database = ReturnType<typeof createDatabase>["db"];

export type DatabaseClientOptions = {
  readonly databaseUrl: SecretValue;
  readonly maxConnections?: number;
};

export type DatabaseClient = {
  readonly db: ReturnType<typeof drizzle<typeof schema>>;
  readonly sql: Sql;
  readonly close: () => Promise<void>;
};

export const createDatabase = (
  options: DatabaseClientOptions,
): DatabaseClient => {
  const sql = postgres(options.databaseUrl.reveal(), {
    max: options.maxConnections ?? 10,
    connect_timeout: 10,
    idle_timeout: 20,
    max_lifetime: 1_800,
  });
  return Object.freeze({
    db: drizzle(sql, { schema }),
    sql,
    close: () => sql.end({ timeout: 5 }),
  });
};
