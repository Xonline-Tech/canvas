import { expect, test } from "bun:test";
import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import {
  createEvidenceFixture,
  removeEvidenceFixture,
} from "../../packages/testkit/src/evidence/fixture-model";
import { git } from "../../packages/testkit/src/evidence/git";
import {
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import {
  task78Argv,
  task78FailingArgv,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";
import { verifyReceiptData } from "../../packages/testkit/src/evidence/verify";

const root = resolve(import.meta.dir, "../..");
const bunSha =
  "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0";

const task78Fixture = () => {
  const fixture = createEvidenceFixture(root);
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  const failingLogName = "task78-failing-command.log";
  writeFileSync(
    resolve(fixture.attemptDir, failingLogName),
    "Task78 writer absent\n",
  );
  const failingFirstCommand = {
    schemaVersion: 1 as const,
    argv: [...task78FailingArgv],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21" as const,
    bunBinarySha256: bunSha,
    startedAtUtc: new Date(origin + 500).toISOString(),
    endedAtUtc: new Date(origin + 900).toISOString(),
    log: fileProof(fixture.attemptDir, failingLogName),
  };
  const failingJsonName = "task78-failing-first.json";
  writeFileSync(
    resolve(fixture.attemptDir, failingJsonName),
    `${JSON.stringify(failingFirstCommand)}\n`,
  );
  utimesSync(
    resolve(fixture.attemptDir, failingJsonName),
    new Date(origin + 1_000),
    new Date(origin + 1_000),
  );
  const commands = task78Argv.map((argv, index) => {
    const name = `task78-command-${index}.log`;
    const path = resolve(fixture.attemptDir, name);
    const startedAt = origin + 2_000 + index * 500;
    writeFileSync(path, `Task78 command ${index}\n`);
    utimesSync(path, new Date(startedAt + 100), new Date(startedAt + 100));
    return {
      ...fixture.pre.commands[0],
      argv: [...argv],
      startedAtUtc: new Date(startedAt).toISOString(),
      endedAtUtc: new Date(startedAt + 200).toISOString(),
      artifact: artifactProof(fixture.attemptDir, name),
      cache: {
        ...fixture.pre.commands[0]?.cache,
        bun: resolve(fixture.sandbox, `task78-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task78-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task78-${index}-browser`),
        test: resolve(fixture.sandbox, `task78-${index}-test`),
      },
    };
  });
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    task: 78,
    sourceBase: git(fixture.root, ["rev-parse", "HEAD^"]),
    commands,
    failingFirst: artifactProof(fixture.attemptDir, failingJsonName),
    failingFirstCommand,
    tools: { ...fixture.pre.tools, bunBinarySha256: bunSha },
    databaseEvidence: {
      image:
        "postgres:17-bookworm@sha256:84560e3b9c6874893fc4e2854f5dc3e7c1a37bc9d1dfd7a8c641310ae22ba5ad",
      containerIds: ["a".repeat(64)],
      networkIds: [],
      volumeNames: [],
      lifecycleMode: "explicit-label-reaper-v1",
      ryukDisabled: true,
      dockerCli: "/usr/bin/docker",
    },
    createdAtUtc: new Date(origin + 7_000).toISOString(),
  });
  return {
    fixture,
    pre,
    final: { ...fixture.final, task: 78 as const, sourceTree: pre.sourceTree },
  };
};

test("Given Task78 evidence, when checked, then exact policy and source base pass", () => {
  const context = task78Fixture();
  try {
    verifyTaskReceipt(context.fixture.attemptDir, context.pre);
  } finally {
    removeEvidenceFixture(context.fixture);
  }
});

test("Given Task78 evidence, when argv, sourceBase or Docker proof drifts, then it is rejected", () => {
  const context = task78Fixture();
  try {
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        commands: [
          { ...context.pre.commands[0], argv: ["false"] },
          ...context.pre.commands.slice(1),
        ],
      }),
    ).toThrow("Task 78 mandatory argv sequence is not exact");
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        sourceBase: undefined,
      }),
    ).toThrow("Task 78 sourceBase is required");
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        databaseEvidence: undefined,
      }),
    ).toThrow("Task 78 explicit Docker lifecycle evidence is missing");
  } finally {
    removeEvidenceFixture(context.fixture);
  }
});

test("Given Task78 parent ownership, when an owned path is omitted, then final verification rejects it", () => {
  const context = task78Fixture();
  try {
    const invalid: PreReceipt = { ...context.pre, ownedFiles: ["extra.txt"] };
    expect(() =>
      verifyReceiptData(
        context.fixture.root,
        context.fixture.attemptDir,
        invalid,
        context.final,
      ),
    ).toThrow("owned files differ from amended parent diff");
  } finally {
    rmSync(context.fixture.sandbox, { force: true, recursive: true });
  }
});
