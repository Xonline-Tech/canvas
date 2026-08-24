import { sql } from "drizzle-orm";
import { check, integer, pgTable } from "drizzle-orm/pg-core";
import { timestamptzColumn, uuidV7Check, uuidV7Column } from "./conventions";

export const CURRENT_SCHEMA_VERSION = 10 as const;
export const MINIMUM_READER_VERSION = 1 as const;
export const SCHEMA_VERSION_SINGLETON_ID = 1 as const;

export const canvasSchemaVersion = pgTable(
  "canvas_schema_version",
  {
    singletonId: integer("singleton_id")
      .primaryKey()
      .default(SCHEMA_VERSION_SINGLETON_ID),
    migrationId: uuidV7Column<string>("migration_id").notNull(),
    version: integer("version").notNull(),
    minimumReaderVersion: integer("minimum_reader_version").notNull(),
    updatedAt: timestamptzColumn("updated_at").defaultNow().notNull(),
  },
  (table) => [
    check("canvas_schema_version_singleton", sql`${table.singletonId} = 1`),
    check("canvas_schema_version_uuid_v7", uuidV7Check(table.migrationId)),
    check("canvas_schema_version_positive", sql`${table.version} > 0`),
    check(
      "canvas_schema_reader_version_positive",
      sql`${table.minimumReaderVersion} > 0`,
    ),
    check(
      "canvas_schema_reader_not_ahead",
      sql`${table.minimumReaderVersion} <= ${table.version}`,
    ),
  ],
);
