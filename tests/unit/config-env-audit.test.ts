import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dir, "../..");
const allowedRuntimeReaders = [
  "deploy/runtime/src/config.ts",
  "e2e/setup-browser.ts",
  "e2e/setup.test.ts",
  "packages/config/src/server.ts",
  "packages/testkit/src/evidence/fixture-lifecycle-cases.ts",
  "packages/testkit/src/evidence/fresh.ts",
  "packages/testkit/src/evidence/git.ts",
  "packages/testkit/src/postgres.ts",
  "packages/testkit/src/minio.ts",
  "scripts/third-party/git-runtime.ts",
  "scripts/task4-browser-evidence.mjs",
  "tests/unit/config-env-audit.test.ts",
  "tests/unit/deploy-runtime-contract.test.ts",
  "tests/unit/third-party-security.test.ts",
  "tests/unit/third-party-lifecycle.test.ts",
  "tests/unit/tooling.test.ts",
] as const;

const environmentReaderExtensions = ["*.ts", "*.mjs"] as const;

test("@canvas/config is the sole product runtime process.env reader", () => {
  // Given
  const tracked = spawnSync(
    "git",
    [
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "--",
      ...environmentReaderExtensions,
    ],
    {
      cwd: root,
      encoding: "utf8",
    },
  );
  expect(tracked.status).toBe(0);

  // When
  const readers = tracked.stdout
    .trim()
    .split("\n")
    .filter((path) => path.length > 0)
    .filter((path) =>
      readFileSync(resolve(root, path), "utf8").includes("process.env"),
    )
    .sort();

  // Then
  expect(readers).toEqual([...allowedRuntimeReaders].sort());
});

test("Task4 E2E tooling does not propagate the complete host environment", () => {
  // Given
  const setupTest = readFileSync(resolve(root, "e2e/setup.test.ts"), "utf8");

  // When
  const propagatesAllEnvironment = setupTest.includes("...process.env");

  // Then
  expect(propagatesAllEnvironment).toBe(false);
});
