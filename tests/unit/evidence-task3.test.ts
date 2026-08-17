import { expect, test } from "bun:test";
import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import { createEvidenceFixture } from "../../packages/testkit/src/evidence/fixture-model";
import { canonicalJson } from "../../packages/testkit/src/evidence/hash";
import { failingFirstCommandSchema } from "../../packages/testkit/src/evidence/receipt-types";
import {
  task3Argv,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";

const root = resolve(import.meta.dir, "../..");

test("Task3 receipt rejects an omitted mandatory database command", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const pre = {
    ...fixture.pre,
    task: 3,
    commands: fixture.pre.commands.map((command) => ({
      ...command,
      argv: ["bun", "run", "plan:lint"],
    })),
  };

  // When / Then
  expect(() => verifyTaskReceipt(fixture.attemptDir, pre)).toThrow(
    "Task 3 mandatory argv sequence is not exact",
  );
  rmSync(fixture.sandbox, { force: true, recursive: true });
});

test("Task3 receipt accepts exact commands and verified runtime evidence", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  const logName = "task3-red.log";
  writeFileSync(resolve(fixture.attemptDir, logName), "verified Task3 red\n");
  utimesSync(
    resolve(fixture.attemptDir, logName),
    new Date(origin + 100),
    new Date(origin + 100),
  );
  const command = failingFirstCommandSchema.parse({
    schemaVersion: 1,
    argv: [
      "bun",
      "test",
      "--timeout",
      "120000",
      "tests/unit/evidence-task3.test.ts",
    ],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21",
    bunBinarySha256:
      "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    startedAtUtc: new Date(origin + 50).toISOString(),
    endedAtUtc: new Date(origin + 100).toISOString(),
    log: fileProof(fixture.attemptDir, logName),
  });
  const commandName = "task3-failing-command.json";
  writeFileSync(
    resolve(fixture.attemptDir, commandName),
    canonicalJson(command),
  );
  const base = fixture.pre.commands[0];
  if (base === undefined) throw new Error("fixture command missing");
  const pre = {
    ...fixture.pre,
    task: 3,
    tools: {
      ...fixture.pre.tools,
      bunBinarySha256:
        "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    },
    commands: task3Argv.map((argv, index) => ({
      ...base,
      argv: [...argv],
      cache: {
        ...base.cache,
        bun: resolve(fixture.sandbox, `task3-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task3-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task3-${index}-browser`),
        test: resolve(fixture.sandbox, `task3-${index}-test`),
      },
    })),
    failingFirst: artifactProof(fixture.attemptDir, commandName),
    failingFirstCommand: command,
    databaseEvidence: {
      image:
        "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
      containerIds: ["a".repeat(64)],
      networkIds: [],
      volumeNames: [],
      lifecycleMode: "explicit-label-reaper-v1" as const,
      ryukDisabled: true as const,
      dockerCli: "/usr/bin/docker" as const,
    },
  };

  // When / Then
  expect(() => verifyTaskReceipt(fixture.attemptDir, pre)).not.toThrow();
  rmSync(fixture.sandbox, { force: true, recursive: true });
});
