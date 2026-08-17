import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { EXPECTED_MIGRATION_MANIFEST_SHA256 } from "./migration-config";

const sha256Pattern = /^[a-f0-9]{64}$/;
const migrationIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const migrationManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    migrationsSchema: z.literal("public"),
    migrationsTable: z.literal("__drizzle_migrations"),
    journalSha256: z.string().regex(sha256Pattern),
    migrations: z
      .array(
        z
          .object({
            index: z.number().int().nonnegative(),
            tag: z.string().min(1),
            sqlFile: z.string().regex(/^[a-z0-9_]+\.sql$/),
            sqlSha256: z.string().regex(sha256Pattern),
            snapshotFile: z.string().regex(/^meta\/[a-z0-9_]+\.json$/),
            snapshotSha256: z.string().regex(sha256Pattern),
            createdAt: z.number().int().nonnegative(),
            migrationId: z.string().regex(migrationIdPattern),
            version: z.number().int().positive(),
            minimumReaderVersion: z.number().int().positive(),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

const journalSchema = z
  .object({
    version: z.literal("7"),
    dialect: z.literal("postgresql"),
    entries: z
      .array(
        z
          .object({
            idx: z.number().int().nonnegative(),
            version: z.literal("7"),
            when: z.number().int().nonnegative(),
            tag: z.string().min(1),
            breakpoints: z.literal(true),
          })
          .strict(),
      )
      .min(1),
  })
  .strict();

export type MigrationEntry = z.infer<
  typeof migrationManifestSchema
>["migrations"][number];

export type MigrationPlan = {
  readonly migrations: readonly MigrationEntry[];
};

export class MigrationPlanError extends Error {
  readonly name = "MigrationPlanError";
}

const sha256 = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

const statements = (sql: string): readonly string[] => {
  const parts = sql.split(/\r?\n--> statement-breakpoint\r?\n/);
  if (parts.some((part) => part.trim().length === 0)) {
    throw new MigrationPlanError("migration contains an empty SQL statement");
  }
  return parts.map((part) => part.trim());
};

export const loadMigrationPlan = (
  migrationsFolder: string,
  expectedManifestSha256: string = EXPECTED_MIGRATION_MANIFEST_SHA256,
): MigrationPlan => {
  const folder = resolve(migrationsFolder);
  const manifestPath = join(folder, "manifest.json");
  const manifestBytes = readFileSync(manifestPath);
  if (sha256(manifestBytes) !== expectedManifestSha256) {
    throw new MigrationPlanError("migration manifest hash drifted");
  }
  const manifest = migrationManifestSchema.parse(
    JSON.parse(manifestBytes.toString("utf8")),
  );
  const journalPath = join(folder, "meta", "_journal.json");
  const journalBytes = readFileSync(journalPath);
  if (sha256(journalBytes) !== manifest.journalSha256) {
    throw new MigrationPlanError("migration journal hash drifted");
  }
  const journal = journalSchema.parse(
    JSON.parse(journalBytes.toString("utf8")),
  );
  if (journal.entries.length !== manifest.migrations.length) {
    throw new MigrationPlanError(
      "migration journal and manifest lengths differ",
    );
  }
  const expectedSqlFiles = new Set<string>();
  for (const [index, migration] of manifest.migrations.entries()) {
    const journalEntry = journal.entries[index];
    if (
      journalEntry === undefined ||
      journalEntry.idx !== index ||
      journalEntry.tag !== migration.tag ||
      journalEntry.when !== migration.createdAt
    ) {
      throw new MigrationPlanError("migration journal order or entry drifted");
    }
    expectedSqlFiles.add(migration.sqlFile);
    const sqlPath = join(folder, migration.sqlFile);
    if (!statSync(sqlPath).isFile()) {
      throw new MigrationPlanError(
        `migration SQL is not a regular file: ${migration.sqlFile}`,
      );
    }
    const sqlBytes = readFileSync(sqlPath);
    if (sha256(sqlBytes) !== migration.sqlSha256) {
      throw new MigrationPlanError(
        `migration SQL hash drifted: ${migration.sqlFile}`,
      );
    }
    statements(sqlBytes.toString("utf8"));
    const snapshotPath = join(folder, migration.snapshotFile);
    if (!statSync(snapshotPath).isFile()) {
      throw new MigrationPlanError(
        `migration snapshot is missing: ${migration.tag}`,
      );
    }
    if (sha256(readFileSync(snapshotPath)) !== migration.snapshotSha256) {
      throw new MigrationPlanError(
        `migration snapshot hash drifted: ${migration.tag}`,
      );
    }
  }
  const actualSqlFiles = new Set(
    readdirSync(folder).filter((entry) => entry.endsWith(".sql")),
  );
  if (
    actualSqlFiles.size !== expectedSqlFiles.size ||
    [...actualSqlFiles].some((entry) => !expectedSqlFiles.has(entry))
  ) {
    throw new MigrationPlanError("migration SQL file set drifted");
  }
  return Object.freeze({ migrations: manifest.migrations });
};

export const migrationStatements = (
  migrationsFolder: string,
  migration: MigrationEntry,
): readonly string[] =>
  statements(
    readFileSync(join(resolve(migrationsFolder), migration.sqlFile), "utf8"),
  );
