import { expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { rmSync, utimesSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  artifactProof,
  fileProof,
} from "../../packages/testkit/src/evidence/files";
import {
  createEvidenceFixture,
  type EvidenceFixture,
  writeFixtureReceipts,
  writeRawFixtureReceipts,
} from "../../packages/testkit/src/evidence/fixture-model";
import { git } from "../../packages/testkit/src/evidence/git";
import { canonicalJson } from "../../packages/testkit/src/evidence/hash";
import {
  type FailingFirstCommand,
  type PreReceipt,
  preReceiptSchema,
} from "../../packages/testkit/src/evidence/receipt-types";
import {
  verifyReceiptData,
  verifyReceipts,
} from "../../packages/testkit/src/evidence/verify";

const root = resolve(import.meta.dir, "../..");
const verifiedBun = resolve(
  root,
  ".toolchain/bun-linux-x64-baseline/bun-linux-x64-baseline/bun",
);
const bunSha =
  "42e85e0158591bb3d1a2039c3b265fff96d5bb7c09c50cf11dea67adf11759c0";
const historicalPlanSha =
  "24c98884d13532a3fb504c6c61a7e3ec7f7eb0813ea907abf45c9daa35720a30";
const decision68PredecessorSha =
  "74186833ca52e296cc7bbb39f40682e0f635282b3cca12f5ccb29a2c44b64551";
const task55Argv = [
  ["bun", "run", "third-party:verify"],
  ["bun", "run", "test:unit"],
  ["bun", "run", "check"],
  ["bun", "run", "build"],
  ["bun", "run", "third-party:verify"],
] as const;

type Task55Fixture = {
  readonly fixture: EvidenceFixture;
  readonly pre: PreReceipt;
  readonly final: EvidenceFixture["final"];
};

const createTask55Fixture = (): Task55Fixture => {
  const fixture = createEvidenceFixture(root);
  const origin = Date.parse(fixture.pre.taskStartedAtUtc);
  const logName = "task55-red.log";
  const logPath = resolve(fixture.attemptDir, logName);
  writeFileSync(logPath, "genuine Task55 red fixture\n");
  utimesSync(logPath, new Date(origin + 600), new Date(origin + 600));
  const command: FailingFirstCommand = {
    schemaVersion: 1,
    argv: [
      "bun",
      "test",
      "--timeout",
      "120000",
      "tests/unit/evidence-task55.test.ts",
      "tests/unit/third-party-legal-contract.test.ts",
    ],
    exitCode: 1,
    signal: null,
    timedOut: false,
    bunVersion: "1.2.21",
    bunBinarySha256: bunSha,
    startedAtUtc: new Date(origin + 400).toISOString(),
    endedAtUtc: new Date(origin + 600).toISOString(),
    log: fileProof(fixture.attemptDir, logName),
  };
  const commandName = "task55-failing-first-command.json";
  const commandPath = resolve(fixture.attemptDir, commandName);
  writeFileSync(commandPath, canonicalJson(command));
  utimesSync(commandPath, new Date(origin + 700), new Date(origin + 700));
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    task: 55,
    planSha256: historicalPlanSha,
    sourceBase: git(fixture.root, ["rev-parse", `${fixture.final.commitId}^`]),
    commands: fixture.pre.commands.map((evidence, index) => ({
      ...evidence,
      argv: [...(task55Argv[index] ?? [])],
    })),
    tools: { ...fixture.pre.tools, bunBinarySha256: bunSha },
    failingFirst: artifactProof(fixture.attemptDir, commandName),
    failingFirstCommand: command,
  });
  const final = { ...fixture.final, task: 55 };
  writeFixtureReceipts(fixture, pre, final);
  return { fixture, pre, final };
};

test("Task55 receipt accepts exact commands and pinned structured red proof", () => {
  // Given
  const context = createTask55Fixture();

  // When / Then
  expect(() =>
    verifyReceiptData(
      context.fixture.root,
      context.fixture.attemptDir,
      context.pre,
      context.final,
    ),
  ).not.toThrow();
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
});

test("Task55 receipt rejects a mutated mandatory argv sequence", () => {
  // Given
  const context = createTask55Fixture();
  const first = context.pre.commands[0];
  if (first === undefined) throw new Error("Task55 fixture command missing");
  const pre = {
    ...context.pre,
    commands: [{ ...first, argv: ["false"] }, ...context.pre.commands.slice(1)],
  };

  // When / Then
  expect(() =>
    verifyReceiptData(
      context.fixture.root,
      context.fixture.attemptDir,
      pre,
      context.final,
    ),
  ).toThrow("Task 55 mandatory argv sequence is not exact");
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
});

test("Task55 receipt rejects host Bun failing-first provenance", () => {
  // Given
  const context = createTask55Fixture();
  writeRawFixtureReceipts(context.fixture, {
    ...context.pre,
    failingFirstCommand: {
      ...context.pre.failingFirstCommand,
      bunVersion: "9.9.9",
    },
  });

  // When / Then
  expect(() =>
    verifyReceipts({
      root: context.fixture.root,
      prePath: context.fixture.prePath,
      finalPath: context.fixture.finalPath,
    }),
  ).toThrow("receipt schema rejected input");
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
});

test("evidence CLI rejects a mutated structured failing-first log", () => {
  // Given
  const context = createTask55Fixture();
  writeFileSync(
    resolve(context.fixture.attemptDir, "task55-red.log"),
    "tampered\n",
  );

  // When
  const result = spawnSync(
    verifiedBun,
    [
      "scripts/evidence.ts",
      "verify",
      "--root",
      context.fixture.root,
      "--pre",
      context.fixture.prePath,
      "--final",
      context.fixture.finalPath,
    ],
    { cwd: root, encoding: "utf8" },
  );

  // Then
  expect(result.status).not.toBe(0);
  expect(result.stderr).toContain("checksum or size mismatch");
  rmSync(context.fixture.sandbox, { force: true, recursive: true });
});

test("v1 Task2 and Task74 receipts resolve the archived plan", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const task74Pre = preReceiptSchema.parse({
    ...fixture.pre,
    planSha256: historicalPlanSha,
  });
  const task74Final = { ...fixture.final };
  const task2Pre = preReceiptSchema.parse({ ...task74Pre, task: 2 });
  const task2Final = { ...fixture.final, task: 2 };

  // When / Then
  expect(() =>
    verifyReceiptData(fixture.root, fixture.attemptDir, task74Pre, task74Final),
  ).not.toThrow();
  expect(() =>
    verifyReceiptData(fixture.root, fixture.attemptDir, task2Pre, task2Final),
  ).not.toThrow();
  rmSync(fixture.sandbox, { force: true, recursive: true });
});

test("pre-Decision68 receipts resolve the immediate archived plan", () => {
  // Given
  const fixture = createEvidenceFixture(root);
  const pre = preReceiptSchema.parse({
    ...fixture.pre,
    planSha256: decision68PredecessorSha,
  });

  // When / Then
  expect(() =>
    verifyReceiptData(fixture.root, fixture.attemptDir, pre, fixture.final),
  ).not.toThrow();
  rmSync(fixture.sandbox, { force: true, recursive: true });
});
