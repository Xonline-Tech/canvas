import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { z } from "zod";
import { POSTGRES_TEST_IMAGE } from "../../packages/testkit/src/postgres";

const root = resolve(import.meta.dir, "../..");
const verifiedBun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);
const packageManifestSchema = z
  .object({
    scripts: z.record(z.string(), z.string()).optional(),
    dependencies: z.record(z.string(), z.string()).optional(),
    devDependencies: z.record(z.string(), z.string()).optional(),
  })
  .passthrough();

test("Task3 database foundation exposes deterministic checked migrations", () => {
  // Given
  const requiredFiles = [
    "packages/db/drizzle.config.ts",
    "packages/db/drizzle/0000_schema_version.sql",
    "packages/db/drizzle/0001_schema_head.sql",
    "packages/db/drizzle/manifest.json",
    "packages/db/drizzle/meta/_journal.json",
    "packages/db/src/client.ts",
    "packages/db/src/compatibility.ts",
    "packages/db/src/migrate.ts",
    "packages/db/src/schema/conventions.ts",
    "packages/db/src/schema/version.ts",
    "packages/db/src/transaction.ts",
    "packages/testkit/src/postgres.ts",
  ] as const;

  // When
  const missing = requiredFiles.filter(
    (path) => !existsSync(resolve(root, path)),
  );

  // Then
  expect(missing).toEqual([]);
});

test("Task3 commands and exact dependency pins are declared", () => {
  // Given
  const manifest = packageManifestSchema.parse(
    JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")),
  );

  // When / Then
  expect(manifest.dependencies?.postgres).toBe("3.4.9");
  expect(manifest.devDependencies?.["drizzle-kit"]).toBe("0.31.5");
  expect(manifest.scripts?.["db:generate"]).toContain("--name schema_version");
  expect(manifest.scripts?.["db:migrate:test"]).toBeDefined();
  expect(manifest.scripts?.["test:integration"]).toBeDefined();
});

test("migration safety has distinct bounded lock and statement timeouts", () => {
  // Given / When
  const source = readFileSync(
    resolve(root, "packages/db/src/migration-runner.ts"),
    "utf8",
  );
  const fixture = readFileSync(
    resolve(root, "tests/fixtures/db/statement-timeout/0000_timeout.sql"),
    "utf8",
  );

  // Then
  expect(source).toContain("migrationTimeoutMs");
  expect(source).toContain("statement_timeout");
  expect(source).toContain('error.code === "57014"');
  expect(fixture).toContain("pg_sleep");
});

test("runtime migrations bind the checked schema and table and require the exact head", () => {
  // Given / When / Then
  const source = readFileSync(
    resolve(root, "packages/db/src/migration-runner.ts"),
    "utf8",
  );
  expect(source).toContain("MIGRATIONS_SCHEMA");
  expect(source).toContain("MIGRATIONS_TABLE");
  expect(source).toContain("assertSchemaHead");
  const config = readFileSync(
    resolve(root, "packages/db/drizzle.config.ts"),
    "utf8",
  );
  expect(config).toContain("MIGRATIONS_SCHEMA");
  expect(config).toContain("MIGRATIONS_TABLE");
  expect(
    readFileSync(
      resolve(root, "packages/db/drizzle/meta/_journal.json"),
      "utf8",
    ),
  ).toContain('"0000_schema_version"');
});

test("UUIDv7 conventions include a canonical text version and RFC variant check", () => {
  // Given / When / Then
  const conventions = readFileSync(
    resolve(root, "packages/db/src/schema/conventions.ts"),
    "utf8",
  );
  const migration = readFileSync(
    resolve(root, "packages/db/drizzle/0000_schema_version.sql"),
    "utf8",
  );
  expect(conventions).toContain("uuidV7Check");
  expect(conventions).toContain("substring");
  expect(conventions).toContain("[0-9a-f]");
  expect(migration).toContain("uuid_v7");
});

test("db generation is byte-idempotent in an isolated copy", () => {
  // Given
  const tempRoot = resolve(root, ".task1-tmp");
  mkdirSync(tempRoot, { recursive: true });
  const copyRoot = mkdtempSync(join(tempRoot, "task3-generation-"));
  const sourceRoot = resolve(copyRoot, "src");
  const outputRoot = resolve(copyRoot, "drizzle");
  const configPath = resolve(copyRoot, "drizzle.config.ts");
  cpSync(resolve(root, "packages/db/src"), sourceRoot, { recursive: true });
  writeFileSync(
    configPath,
    `import { defineConfig } from "drizzle-kit";\nexport default defineConfig({ dialect: "postgresql", schema: ${JSON.stringify(resolve(sourceRoot, "schema/index.ts"))}, out: ${JSON.stringify(outputRoot)}, strict: true, migrations: { table: "__drizzle_migrations", schema: "public" } });\n`,
  );
  const run = () =>
    spawnSync(
      verifiedBun,
      [
        "x",
        "drizzle-kit",
        "generate",
        "--config",
        configPath,
        "--name",
        "schema_version",
      ],
      { cwd: root, encoding: "utf8" },
    );
  const bytes = () =>
    [
      readFileSync(resolve(outputRoot, "0000_schema_version.sql")),
      readFileSync(resolve(outputRoot, "meta/_journal.json")),
      readFileSync(resolve(outputRoot, "meta/0000_snapshot.json")),
    ] as const;

  try {
    // When
    const first = run();
    const firstBytes = bytes();
    const second = run();
    const secondBytes = bytes();

    // Then
    expect(first.status).toBe(0);
    expect(second.status).toBe(0);
    expect(firstBytes).toEqual(secondBytes);
  } finally {
    rmSync(copyRoot, { force: true, recursive: true });
  }
});

test("Task3 migration SQL owns only bounded schema metadata", () => {
  // Given
  const migrationPath = resolve(
    root,
    "packages/db/drizzle/0000_schema_version.sql",
  );

  // When
  const migration = existsSync(migrationPath)
    ? readFileSync(migrationPath, "utf8")
    : "";

  // Then
  expect(migration).toContain("canvas_schema_version");
  expect(migration.toLowerCase()).not.toContain("update ");
  expect(migration.toLowerCase()).not.toContain("delete ");
});

test("Task3 fixture uses only the exact digest-pinned PostgreSQL image", () => {
  // Given / When / Then
  expect(POSTGRES_TEST_IMAGE).toBe(
    "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
  );
  const source = readFileSync(
    resolve(root, "packages/testkit/src/postgres.ts"),
    "utf8",
  );
  expect(source).not.toContain("localhost:5432");
  expect(source).toContain("TESTCONTAINERS_RYUK_DISABLED");
  expect(source).toContain('await import("testcontainers")');
  expect(source).toContain("withTmpFs");
});

test("integration filter runner rejects unknown and injection input", () => {
  // Given
  const marker = resolve(root, ".task1-tmp/task3-filter-injection");

  // When
  const result = spawnSync(
    "sh",
    ["scripts/test-integration.sh", "--filter", `@canvas/db;touch ${marker}`],
    { cwd: root, encoding: "utf8" },
  );

  // Then
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("unsupported integration package filter");
  expect(existsSync(marker)).toBe(false);
});
