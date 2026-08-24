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
  task10Argv,
  task10FailingArgv,
  verifyTaskReceipt,
} from "../../packages/testkit/src/evidence/task-receipt";
import { verifyReceiptData } from "../../packages/testkit/src/evidence/verify";

const root = resolve(import.meta.dir, "../..");

const task10Fixture = () => {
  const fixture = createEvidenceFixture(root);
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  const failingLogName = "task10-failing-command.log";
  writeFileSync(
    resolve(fixture.attemptDir, failingLogName),
    "Task10 expected missing prompt feature\n",
  );
  const failingFirstCommand = {
    schemaVersion: 1 as const,
    argv: [...task10FailingArgv],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21" as const,
    bunBinarySha256:
      "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    startedAtUtc: new Date(origin + 500).toISOString(),
    endedAtUtc: new Date(origin + 900).toISOString(),
    log: fileProof(fixture.attemptDir, failingLogName),
  };
  const failingJsonName = "task10-failing-first.json";
  writeFileSync(
    resolve(fixture.attemptDir, failingJsonName),
    `${JSON.stringify(failingFirstCommand)}\n`,
  );
  utimesSync(
    resolve(fixture.attemptDir, failingJsonName),
    new Date(origin + 1_000),
    new Date(origin + 1_000),
  );
  const commands = task10Argv.map((argv, index) => {
    const name = `task10-command-${index}.log`;
    const path = resolve(fixture.attemptDir, name);
    const startedAt = origin + 2_000 + index * 500;
    writeFileSync(path, `Task10 command ${index}\n`);
    utimesSync(path, new Date(startedAt + 100), new Date(startedAt + 100));
    return {
      ...fixture.pre.commands[0],
      argv: [...argv],
      startedAtUtc: new Date(startedAt).toISOString(),
      endedAtUtc: new Date(startedAt + 200).toISOString(),
      artifact: artifactProof(fixture.attemptDir, name),
      cache: {
        ...fixture.pre.commands[0]?.cache,
        bun: resolve(fixture.sandbox, `task10-${index}-bun`),
        turbo: resolve(fixture.sandbox, `task10-${index}-turbo`),
        browser: resolve(fixture.sandbox, `task10-${index}-browser`),
        test: resolve(fixture.sandbox, `task10-${index}-test`),
      },
    };
  });
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    task: 10,
    sourceBase: git(fixture.root, ["rev-parse", "HEAD^"]),
    commands,
    failingFirst: artifactProof(fixture.attemptDir, failingJsonName),
    failingFirstCommand,
    tools: {
      ...fixture.pre.tools,
      bunBinarySha256:
        "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0",
    },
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
  const final = {
    ...fixture.final,
    task: 10 as const,
    sourceTree: pre.sourceTree,
  };
  return { fixture, final, pre };
};

test("Given Task10 evidence, when its exact receipt is checked, then the prompt argv and source base pass", () => {
  const context = task10Fixture();
  try {
    verifyTaskReceipt(context.fixture.attemptDir, context.pre);
  } finally {
    removeEvidenceFixture(context.fixture);
  }
});

test("Given Task10 evidence, when mandatory argv or sourceBase changes, then receipt verification rejects it", () => {
  const context = task10Fixture();
  try {
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        commands: [
          { ...context.pre.commands[0], argv: ["false"] },
          ...context.pre.commands.slice(1),
        ],
      }),
    ).toThrow("Task 10 mandatory argv sequence is not exact");
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        sourceBase: undefined,
      }),
    ).toThrow("Task 10 sourceBase is required");
    expect(() =>
      verifyTaskReceipt(context.fixture.attemptDir, {
        ...context.pre,
        databaseEvidence: undefined,
      }),
    ).toThrow("Task 10 explicit Docker lifecycle evidence is missing");
  } finally {
    removeEvidenceFixture(context.fixture);
  }
});

test("Given Task10 parent ownership, when an owned path is omitted, then final receipt verification rejects it", () => {
  const context = task10Fixture();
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
